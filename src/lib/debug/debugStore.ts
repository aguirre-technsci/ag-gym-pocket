// ============================================================
// Debug Session Store — estado global do modo debug.
//
// Usa useSyncExternalStore (padrão do projeto) — SEM Zustand.
// Persiste em localStorage (chave isolada, sem Dexie).
// Separado do estado de produção por design.
// ============================================================

import { useSyncExternalStore } from "react";
import { isDebugAuthorized, revokeDebugSession } from "./debugAuth";
import { debugDb, resetDebugDb, saveDebugSnapshot } from "./debugDb";
import {
  generateSyntheticData,
  hashDataset,
  GENERATOR_VERSION,
  SCENARIO_VERSION,
  type SyntheticDataset,
} from "./syntheticGenerator";
import {
  injectDebugDataset,
  clearDebugDataset,
  reloadDecisionEngine,
  getStoreSnapshotForReport,
  getCurrentProfile,
} from "@/lib/today-store";
import { computeDecisionEngine } from "@/lib/useDecisionEngine";
import { buildDebugReport, VALIDATION_SUITE, extractVerdict } from "./reportGenerator";
import { SCHEMA_VERSION } from "@/lib/db";
import { queryClient } from "@/lib/queryClient";
import type { DebugScenario } from "./debugDb";

export type DebugState = {
  enabled: boolean;
  scenario: DebugScenario;
  seed: number;
  loading: boolean;
  message: string;
};

const SCENARIO_KEY = "ag_debug_scenario";
const SEED_KEY = "ag_debug_seed";

// ── Store singleton ───────────────────────────────────────

let state: DebugState = {
  enabled: false,
  scenario: "static_lab",
  seed: 918273,
  loading: false,
  message: "",
};

const listeners = new Set<() => void>();

// Último dataset gerado — usado pelo export de relatório geral.
let lastDataset: SyntheticDataset | null = null;
let lastDays: 30 | 90 | null = null;

function notify() {
  listeners.forEach((fn) => fn());
}

function setState(patch: Partial<DebugState>) {
  state = { ...state, ...patch };
  notify();
}

function getSnapshot(): DebugState {
  return state;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ── Actions ───────────────────────────────────────────────

export function debugInit(): void {
  const authorized = isDebugAuthorized();
  const scenario = (localStorage.getItem(SCENARIO_KEY) ?? "static_lab") as DebugScenario;
  const seed = Number(localStorage.getItem(SEED_KEY)) || 918273;
  setState({ enabled: authorized, scenario, seed });
}

export async function debugSetScenario(scenario: DebugScenario): Promise<void> {
  localStorage.setItem(SCENARIO_KEY, scenario);
  setState({ scenario, message: "Cenário alterado — limpando caches…", loading: true });

  // Invalida todas as queries em cache do React Query e reseta o debugDb
  // para garantir que nenhum dado do cenário anterior vaze.
  await queryClient.invalidateQueries();
  await resetDebugDb();
  clearDebugDataset();
  reloadDecisionEngine();

  setState({ message: "", loading: false });
}

export async function debugGenerateData(days: 30 | 90): Promise<void> {
  const { scenario, seed } = state;
  if (scenario === "disabled") return;

  setState({ loading: true, message: "Gerando dados sintéticos…" });
  try {
    await resetDebugDb();
    const dataset = generateSyntheticData(scenario, days, seed);

    await debugDb.wellness.bulkPut(dataset.wellness);
    await debugDb.sessions.bulkPut(dataset.sessions);
    await debugDb.weightLogs.bulkPut(dataset.weightLogs);
    await debugDb.meals.bulkPut(dataset.meals);
    await debugDb.cardioSessions.bulkPut(dataset.cardioSessions);
    await debugDb.dailyAct.bulkPut(dataset.dailyActivities);
    await debugDb.checks.bulkPut(dataset.checks);
    await debugDb.water.put({ key: "water", value: dataset.water });

    await saveDebugSnapshot({
      scenario,
      seed,
      generatedAt: new Date().toISOString(),
      days,
      datasetHash: hashDataset(dataset),
      generatorVersion: GENERATOR_VERSION,
      schemaVersion: SCHEMA_VERSION,
      scenarioVersion: SCENARIO_VERSION,
      ...dataset,
    });

    // Injeta os dados na memória do today-store para que todos os
    // hooks e gráficos do app enxerguem imediatamente.
    injectDebugDataset(dataset);
    lastDataset = dataset;
    lastDays = days;

    setState({ message: `✓ ${days} dias gerados (seed ${seed}, cenário "${scenario}")` });
  } catch (e) {
    setState({ message: `Erro: ${String(e)}` });
  } finally {
    setState({ loading: false });
  }
}

export async function debugResetData(): Promise<void> {
  setState({ loading: true, message: "Limpando banco debug…" });
  await resetDebugDb();
  clearDebugDataset(); // limpa dados sintéticos da memória e recarrega dados reais
  lastDataset = null;
  lastDays = null;
  setState({ loading: false, message: "Banco debug limpo." });
}

export async function debugExportSnapshot(): Promise<string> {
  const { scenario, seed } = state;
  const rows = await debugDb.wellness.count();
  return JSON.stringify(
    {
      scenario,
      seed,
      generatedAt: new Date().toISOString(),
      rows,
      generatorVersion: GENERATOR_VERSION,
      schemaVersion: SCHEMA_VERSION,
      scenarioVersion: SCENARIO_VERSION,
    },
    null,
    2,
  );
}

/**
 * Exporta um relatório geral combinando o dataset sintético gerado
 * com o resultado completo do motor de decisão (computeDecisionEngine)
 * rodando sobre esses dados — útil para validar se cada cenário de
 * debug produz o comportamento esperado nos algoritmos do app.
 */
export async function debugExportReport(): Promise<string> {
  const { scenario, seed } = state;

  if (!lastDataset || lastDays == null) {
    return JSON.stringify(
      {
        error:
          'Nenhum dataset sintético gerado nesta sessão. Gere dados em "Gerar Dados Sintéticos" antes de exportar o relatório.',
      },
      null,
      2,
    );
  }

  const snapshot = getStoreSnapshotForReport();
  const decision = computeDecisionEngine({ ...snapshot, waterMap: snapshot.water });

  const report = buildDebugReport({
    scenario,
    seed,
    days: lastDays,
    dataset: lastDataset,
    profile: snapshot.profile,
    decision,
  });

  return JSON.stringify(report, null, 2);
}

/**
 * Roda a Validation Suite: gera, injeta e avalia (via
 * computeDecisionEngine) os 6 cenários definidos em VALIDATION_SUITE,
 * coleta um "veredito" compacto de cada um, e ao final restaura os
 * dados reais (clearDebugDataset). Não altera o cenário selecionado
 * no DebugConsole.
 */
export async function debugRunValidationSuite(days: 30 | 90 = 90): Promise<string> {
  const { seed } = state;
  // Perfil real — só pra contexto/comparação no relatório. A geração em si
  // não depende mais dele (cada cenário usa sua própria identidade sintética).
  const realProfile = getCurrentProfile();

  type ScenarioResult = {
    key: string;
    label: string;
    scenario: DebugScenario;
    expected: string;
    /** Identidade sintética usada nesse cenário (peso/altura/idade/sexo/etc). */
    simulatedProfile: ReturnType<typeof buildDebugReport>["profile"];
    verdict: ReturnType<typeof extractVerdict>;
    datasetSummary: ReturnType<typeof buildDebugReport>["datasetSummary"];
  };
  type ScenarioFailure = {
    key: string;
    label: string;
    scenario: DebugScenario;
    expected: string;
    error: string;
  };

  const results: ScenarioResult[] = [];
  const failures: ScenarioFailure[] = [];

  setState({ loading: true, message: "Rodando Validation Suite…" });
  try {
    for (let i = 0; i < VALIDATION_SUITE.length; i++) {
      const item = VALIDATION_SUITE[i];
      setState({
        message: `Validation Suite (${i + 1}/${VALIDATION_SUITE.length}): ${item.label}`,
      });

      try {
        const dataset = generateSyntheticData(item.scenario, days, seed);
        injectDebugDataset(dataset);

        const snapshot = getStoreSnapshotForReport();
        const decision = computeDecisionEngine({ ...snapshot, waterMap: snapshot.water });
        const report = buildDebugReport({
          scenario: item.scenario,
          seed,
          days,
          dataset,
          profile: snapshot.profile,
          decision,
        });

        results.push({
          key: item.key,
          label: item.label,
          scenario: item.scenario,
          expected: item.expected,
          simulatedProfile: report.profile,
          verdict: extractVerdict(decision),
          datasetSummary: report.datasetSummary,
        });
      } catch (e) {
        // Cenário falhou — registra e continua os demais
        console.error(`[ValidationSuite] ${item.scenario} falhou:`, e);
        failures.push({
          key: item.key,
          label: item.label,
          scenario: item.scenario,
          expected: item.expected,
          error: e instanceof Error ? `${e.message}\n${e.stack ?? ""}` : String(e),
        });
      }
    }

    const passed = results.length;
    const failed = failures.length;
    const total = VALIDATION_SUITE.length;

    setState({
      message:
        failed === 0
          ? `✓ Validation Suite: ${passed}/${total} cenários passaram — dados reais restaurados.`
          : `⚠ Validation Suite: ${passed} passaram, ${failed} falharam — dados reais restaurados.`,
    });

    return JSON.stringify(
      {
        meta: {
          generatedAt: new Date().toISOString(),
          seed,
          days,
          generatorVersion: GENERATOR_VERSION,
          scenarioVersion: SCENARIO_VERSION,
          schemaVersion: SCHEMA_VERSION,
          // Perfil real do Ag — apenas contexto. Cada item em `results`
          // tem seu próprio `simulatedProfile` (pessoa sintética por seed).
          realProfile,
          summary: { total, passed, failed },
        },
        results,
        failures,
      },
      null,
      2,
    );
  } finally {
    clearDebugDataset();
    lastDataset = null;
    lastDays = null;
    setState({ loading: false });
  }
}

export function debugDisable(): void {
  revokeDebugSession();
  clearDebugDataset(); // restaura dados reais do PhysioDB na memória
  lastDataset = null;
  lastDays = null;
  setState({ enabled: false, scenario: "disabled", message: "" });
}

export function debugRegenerateSeed(): void {
  const seed = Math.floor(Math.random() * 999999) + 1;
  localStorage.setItem(SEED_KEY, String(seed));
  setState({ seed, message: "" });
}

// ── React hook ────────────────────────────────────────────

export function useDebugStore(): DebugState {
  return useSyncExternalStore(subscribe, getSnapshot);
}

// ── Init (chamado em main.tsx antes do render) ────────────

export function initDebugStore(): void {
  debugInit();
}
