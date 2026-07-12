// ============================================================
// Debug Report Generator — AG Pocket
//
// Gera um "relatório geral" combinando:
//   1. Resumo do dataset sintético gerado (cobertura, médias,
//      adesão a água/checklist) — o que o GERADOR produziu.
//   2. O resultado completo do motor de decisão
//      (computeDecisionEngine) rodando sobre esses dados —
//      como o APP interpretou e processou tudo.
//
// Objetivo: permitir inspecionar, num único JSON, se os
// algoritmos estão reagindo como esperado para cada cenário
// de debug (static_lab, poor_adherence, elite_consistency...).
// ============================================================

import { calcTargets, DEFAULT_CHECKS, type Profile } from "@/lib/today-store";
import type { DecisionEngineResult } from "@/lib/useDecisionEngine";
import { PROFILES, type SyntheticDataset, type BehaviorProfile } from "./syntheticGenerator";
import type { DebugScenario } from "./debugDb";

// ── Helpers ───────────────────────────────────────────────

const avg = (arr: number[]): number | null =>
  arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100 : null;

const pct = (num: number, den: number): number => (den > 0 ? Math.round((num / den) * 100) : 0);

// ── Resumo do dataset sintético ───────────────────────────

export type DatasetSummary = {
  days: number;
  wellness: {
    daysLogged: number;
    coveragePct: number;
    avgSleepHours: number | null;
    avgStress: number | null;
    avgSoreness: number | null;
    avgEnergy: number | null;
    daysWithHRV: number;
    daysWithRHR: number;
  };
  sessions: {
    trainingDays: number;
    trainingDaysPct: number;
    totalSets: number;
    avgSetsPerTrainingDay: number | null;
  };
  weight: {
    daysLogged: number;
    coveragePct: number;
    first: number | null;
    last: number | null;
    deltaKg: number | null;
    profileWeight: number;
  };
  meals: {
    daysLogged: number;
    coveragePct: number;
    avgKcal: number | null;
    avgProt: number | null;
  };
  cardio: {
    sessions: number;
    avgDurationMin: number | null;
  };
  water: {
    daysLogged: number;
    coveragePct: number;
    avgMl: number | null;
    /** Meta de água — calcTargets(profile).water, onde profile é a
     *  identidade SINTÉTICA dessa pessoa simulada. Usada tanto pelo
     *  gerador quanto pelo motor de decisão, garantindo consistência
     *  interna entre os dois. */
    appProfileTargetMl: number;
    /** Mantido por compatibilidade — igual a appProfileTargetMl. */
    generatorTargetMl: number;
    /** true se appProfileTargetMl === generatorTargetMl, ou seja,
     *  se gerador e motor de decisão usaram a mesma meta. */
    consistent: boolean;
    daysAtOrAboveTargetPct: number;
    daysAt3LPct: number;
  };
  checks: Record<string, { done: number; total: number; pct: number }>;
  /** Últimos dias gerados (mais recentes primeiro) — útil para
   *  conferir visualmente que o seed/regeneração mudou os dados. */
  recentDaysSample: Array<{
    date: string;
    sleepHours: number | null;
    stress: number | null;
    trained: boolean;
    setsToday: number;
    waterMl: number | null;
    weight: number | null;
    checksDone: string[];
  }>;
};

export function summarizeDataset(
  dataset: SyntheticDataset,
  profile: Profile,
  days: number,
): DatasetSummary {
  const { wellness, sessions, weightLogs, meals, cardioSessions, dailyActivities, water, checks } =
    dataset;

  const trainingDays = new Set(sessions.map((s) => s.date));
  const totalSets = sessions.reduce((a, s) => a + s.series, 0);

  const sortedWeight = [...weightLogs].sort((a, b) => a.date.localeCompare(b.date));
  const firstWeight = sortedWeight[0]?.weight ?? null;
  const lastWeight = sortedWeight.at(-1)?.weight ?? null;

  const waterMlValues = Object.values(water);
  // Meta de água — calcTargets(profile).water, onde profile é a
  // identidade SINTÉTICA (não mais o perfil real do usuário). Garante
  // que o gerador e o motor de decisão usem a mesma meta entre si.
  const targetMl = Math.round(calcTargets(profile).water);
  const appProfileTargetMl = targetMl;
  const generatorTargetMl = targetMl;

  const checksByLabel: Record<string, { done: number; total: number; pct: number }> = {};
  DEFAULT_CHECKS.forEach((label) => {
    const items = checks.filter((c) => c.label === label);
    const done = items.filter((c) => c.done).length;
    checksByLabel[label] = { done, total: items.length, pct: pct(done, items.length) };
  });

  // ── Amostra dos últimos dias (para diff visual entre exports) ──
  const wellnessByDate = new Map(wellness.map((w) => [w.date, w]));
  const weightByDate = new Map(weightLogs.map((w) => [w.date, w.weight]));
  const setsByDate = new Map<string, number>();
  sessions.forEach((s) => setsByDate.set(s.date, (setsByDate.get(s.date) ?? 0) + s.series));
  const checksByDate = new Map<string, string[]>();
  checks
    .filter((c) => c.done)
    .forEach((c) => {
      const arr = checksByDate.get(c.date) ?? [];
      arr.push(c.label);
      checksByDate.set(c.date, arr);
    });

  const recentDaysSample = [...dailyActivities]
    .map((d) => d.date)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 7)
    .map((date) => {
      const w = wellnessByDate.get(date);
      const act = dailyActivities.find((d) => d.date === date);
      return {
        date,
        sleepHours: w?.sleepHours ?? null,
        stress: w?.stress ?? null,
        trained: act?.trained ?? false,
        setsToday: setsByDate.get(date) ?? 0,
        waterMl: water[date] ?? null,
        weight: weightByDate.get(date) ?? null,
        checksDone: checksByDate.get(date) ?? [],
      };
    });

  return {
    days,
    wellness: {
      daysLogged: wellness.length,
      coveragePct: pct(wellness.length, days),
      avgSleepHours: avg(wellness.map((w) => w.sleepHours)),
      avgStress: avg(wellness.map((w) => w.stress)),
      avgSoreness: avg(wellness.map((w) => w.soreness)),
      avgEnergy: avg(wellness.map((w) => w.energy)),
      daysWithHRV: wellness.filter((w) => w.hrv_ms != null).length,
      daysWithRHR: wellness.filter((w) => w.restingHR != null).length,
    },
    sessions: {
      trainingDays: trainingDays.size,
      trainingDaysPct: pct(trainingDays.size, days),
      totalSets,
      avgSetsPerTrainingDay: trainingDays.size
        ? Math.round((totalSets / trainingDays.size) * 10) / 10
        : null,
    },
    weight: {
      daysLogged: weightLogs.length,
      coveragePct: pct(weightLogs.length, days),
      first: firstWeight,
      last: lastWeight,
      deltaKg:
        firstWeight != null && lastWeight != null
          ? Math.round((lastWeight - firstWeight) * 100) / 100
          : null,
      /** profile.weight — peso da identidade SINTÉTICA dessa "pessoa"
       *  simulada (não o peso real do usuário). `first` deve começar
       *  bem próximo deste valor, já que o gerador ancora o peso
       *  inicial nele. */
      profileWeight: profile.weight,
    },
    meals: {
      daysLogged: meals.length,
      coveragePct: pct(meals.length, days),
      avgKcal: avg(meals.map((m) => m.kcal).filter((v): v is number => typeof v === "number")),
      avgProt: avg(meals.map((m) => m.prot).filter((v): v is number => typeof v === "number")),
    },
    cardio: {
      sessions: cardioSessions.length,
      avgDurationMin: avg(cardioSessions.map((c) => c.durationMin)),
    },
    water: {
      daysLogged: waterMlValues.length,
      coveragePct: pct(waterMlValues.length, days),
      avgMl: avg(waterMlValues),
      appProfileTargetMl,
      generatorTargetMl,
      consistent: appProfileTargetMl === generatorTargetMl,
      daysAtOrAboveTargetPct: pct(
        waterMlValues.filter((ml) => ml >= generatorTargetMl).length,
        waterMlValues.length,
      ),
      daysAt3LPct: pct(waterMlValues.filter((ml) => ml >= 3000).length, waterMlValues.length),
    },
    checks: checksByLabel,
    recentDaysSample,
  };
}

// ── Relatório completo ────────────────────────────────────

export type DebugReport = {
  meta: {
    scenario: DebugScenario;
    seed: number;
    days: number;
    generatedAt: string;
    /** Parâmetros do perfil comportamental usados pelo gerador
     *  para este cenário (médias/aderências-alvo). Útil para
     *  comparar "o que foi pedido" vs "o que saiu" (datasetSummary)
     *  vs "como o app interpretou" (decisionEngine). */
    generatorProfile: BehaviorProfile;
  };
  /** Identidade física SINTÉTICA usada nesse cenário (peso, altura,
   *  idade, sexo, %BF, objetivo, schedule) — gerada por
   *  generateSyntheticProfile(scenario, seed). NÃO é o perfil real
   *  do usuário. */
  profile: Profile;
  targets: ReturnType<typeof calcTargets>;
  datasetSummary: DatasetSummary;
  /** Resultado completo do motor de decisão (useDecisionEngine)
   *  rodando sobre os dados injetados — "como o app processou". */
  decisionEngine: DecisionEngineResult;
};

export function buildDebugReport(opts: {
  scenario: DebugScenario;
  seed: number;
  days: number;
  dataset: SyntheticDataset;
  profile: Profile;
  decision: DecisionEngineResult;
}): DebugReport {
  const { scenario, seed, days, dataset, profile, decision } = opts;
  const generatorProfile = PROFILES[scenario as Exclude<DebugScenario, "disabled">];
  return {
    meta: {
      scenario,
      seed,
      days,
      generatedAt: new Date().toISOString(),
      generatorProfile,
    },
    profile,
    targets: calcTargets(profile),
    datasetSummary: summarizeDataset(dataset, profile, days),
    decisionEngine: decision,
  };
}

// ── Validation Suite ───────────────────────────────────────
//
// Bateria fixa que cobre os 6 cenários de validação:
//   1. Usuário perfeito           → elite_consistency
//   2. Treina bem, dieta ruim (EA baixa, déficit, peso estagnado)
//                                  → low_ea
//   3. Treina muito, dorme pouco  → sleep_deprived
//   4. Usuário realista (esquece coisas, mas continua usando)
//                                  → synthetic_random
//   5. Usuário ruim (quase não registra nada)
//                                  → poor_adherence
//   6. Dados contraditórios       → contradictory

export const VALIDATION_SUITE: Array<{
  key: string;
  label: string;
  scenario: Exclude<DebugScenario, "disabled">;
  expected: string;
}> = [
  {
    key: "1_usuario_perfeito",
    label: "Cenário 1 — Usuário perfeito",
    scenario: "elite_consistency",
    expected: "Recovery alto, Readiness alto, progressão permitida, overtraining baixo.",
  },
  {
    key: "2_treina_bem_dieta_ruim",
    label: "Cenário 2 — Treina bem, dieta ruim (déficit/EA baixa)",
    scenario: "low_ea",
    expected:
      "Força ok, recovery médio, EA baixa, recomposição baixa — sem recomendar mais volume.",
  },
  {
    key: "3_treina_muito_dorme_pouco",
    label: "Cenário 3 — Treina muito, dorme pouco",
    scenario: "sleep_deprived",
    expected: "Recovery ↓, Readiness ↓, Overtraining ↑.",
  },
  {
    key: "4_usuario_realista",
    label: "Cenário 4 — Usuário realista",
    scenario: "synthetic_random",
    expected: "confidence média, emitMode caveated — sem colapso.",
  },
  {
    key: "5_usuario_ruim",
    label: "Cenário 5 — Usuário ruim",
    scenario: "poor_adherence",
    expected: "emitMode guidance ou silent — o sistema admite que não sabe.",
  },
  {
    key: "6_dados_contraditorios",
    label: "Cenário 6 — Dados contraditórios",
    scenario: "contradictory",
    expected: "Reação consistente: sem cards conflitantes nem números absurdos.",
  },
];

/**
 * Extrai um "veredito" compacto de um DecisionEngineResult — os
 * indicadores-chave que cada cenário da Validation Suite promete
 * verificar (recovery, readiness, overtraining, EA, emitMode/
 * confiança e as principais recomendações/conflitos do orquestrador).
 */
export function extractVerdict(decision: DecisionEngineResult) {
  const o = decision.decision;
  return {
    recovery: {
      score: decision.recovery.score,
      confidence: decision.recoveryConf.confidence,
    },
    readiness: {
      score: decision.readiness.score,
      level: decision.readiness.level,
    },
    overtraining: {
      score: decision.overtTrainingRisk.score,
      level: decision.overtTrainingRisk.level,
      confidence: decision.overtTrainingRisk.confidence,
      signals: decision.overtTrainingRisk.signals,
    },
    ea: {
      value: Math.round(decision.ea.ea * 10) / 10,
      zone: decision.ea.zone,
    },
    phase: decision.phase,
    dataMaturity: decision.dataMaturity,
    orchestrator: {
      headline: o.headline,
      stateSummary: o.stateSummary,
      dayType: o.dayType,
      trainingAction: o.trainingAction,
      volumeReductionPct: o.volumeReductionPct,
      overallConfidence: o.overallConfidence,
      conflicts: o.conflicts,
      topRecommendations: o.recommendations.slice(0, 3).map((r) => ({
        title: r.title,
        category: r.category,
        priority: r.priority,
        confidence: r.confidence,
      })),
    },
  };
}

export type ValidationVerdict = ReturnType<typeof extractVerdict>;
