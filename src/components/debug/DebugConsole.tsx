// Debug Console — painel oculto acessível apenas após autenticação.
// Invisível para usuários comuns.

import { useState } from "react";
import {
  FlaskConical,
  RefreshCw,
  Trash2,
  Download,
  FileText,
  Shuffle,
  ChevronDown,
  X,
} from "lucide-react";
import { useBackHandler } from "@/lib/back-stack";
import {
  useDebugStore,
  debugSetScenario,
  debugGenerateData,
  debugResetData,
  debugExportSnapshot,
  debugExportReport,
  debugRunValidationSuite,
  debugDisable,
  debugRegenerateSeed,
} from "@/lib/debug/debugStore";
import type { DebugScenario } from "@/lib/debug/debugDb";
import { GENERATOR_VERSION, SCENARIO_VERSION } from "@/lib/debug/syntheticGenerator";

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? "dev";

const SCENARIOS: { value: Exclude<DebugScenario, "disabled">; label: string; desc: string }[] = [
  {
    value: "static_lab",
    label: "Static Lab",
    desc: "Dados fixos e determinísticos. Ideal para comparar algoritmos e validar regressões.",
  },
  {
    value: "synthetic_random",
    label: "Synthetic Random",
    desc: "Pessoa real imperfeita com variabilidade normal, missing data e comportamento humano.",
  },
  {
    value: "poor_adherence",
    label: "Poor Adherence",
    desc: "Usuário inconsistente: sono ruim, dieta falha, alto missing data. Testa robustez.",
  },
  {
    value: "diet_fail",
    label: "Diet Fail",
    desc: "Treina bem, falha na nutrição. Valida EA, recomposição, RED-S risk.",
  },
  {
    value: "low_ea",
    label: "Low EA (déficit)",
    desc: "Treina bem, mas come pouco e mal (déficit real) e o peso fica estagnado. Valida EA baixa sem recomendar mais volume.",
  },
  {
    value: "sleep_deprived",
    label: "Sleep Deprived",
    desc: "Treina muito, dorme pouco (4–6h crônico). Testa readiness decay, overtraining e confidence degradation.",
  },
  {
    value: "elite_consistency",
    label: "Elite Consistency",
    desc: "Usuário altamente aderente. Testa teto do algoritmo, MRV e overreaching.",
  },
  {
    value: "contradictory",
    label: "Contradictory Data",
    desc: "Dados propositalmente contraditórios (sono bom + energia baixa, superávit + perda de peso, recovery alto + overtraining alto). Testa consistência do motor de decisão.",
  },
];

export function DebugConsole({ onClose }: { onClose: () => void }) {
  const { scenario, seed, loading, message } = useDebugStore();
  const [copied, setCopied] = useState(false);
  const [reportState, setReportState] = useState<"idle" | "exporting" | "done" | "error">("idle");
  const [reportJson, setReportJson] = useState<string | null>(null);
  const [reportCopied, setReportCopied] = useState(false);
  const [suiteState, setSuiteState] = useState<"idle" | "running" | "done" | "error">("idle");
  const [suiteJson, setSuiteJson] = useState<string | null>(null);
  const [suiteCopied, setSuiteCopied] = useState(false);
  const [scenarioOpen, setScenarioOpen] = useState(false);

  useBackHandler(true, onClose);

  const selectedDef = SCENARIOS.find((s) => s.value === scenario) ?? SCENARIOS[0];

  // Copia para a área de transferência (funciona em qualquer plataforma)
  // e tenta um download direto como bônus (best-effort em desktop).
  async function copyAndDownload(json: string, filename: string) {
    await navigator.clipboard.writeText(json).catch(() => {});
    try {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // ignora — a prévia + clipboard cobrem esse caso
    }
  }

  async function handleExport() {
    const json = await debugExportSnapshot();
    await navigator.clipboard.writeText(json).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleExportReport() {
    setReportState("exporting");
    try {
      const json = await debugExportReport();
      const parsed = JSON.parse(json);
      if (parsed?.error) {
        setReportJson(null);
        setReportState("error");
        setTimeout(() => setReportState("idle"), 2500);
        return;
      }

      setReportJson(json);
      await copyAndDownload(
        json,
        `ag-pocket-debug-report-${scenario}-seed${seed}-${Date.now()}.json`,
      );

      setReportState("done");
      setTimeout(() => setReportState("idle"), 2000);
    } catch {
      setReportJson(null);
      setReportState("error");
      setTimeout(() => setReportState("idle"), 2500);
    }
  }

  async function handleRunValidationSuite() {
    setSuiteState("running");
    setSuiteJson(null);
    try {
      const json = await debugRunValidationSuite(90);
      setSuiteJson(json);
      await copyAndDownload(json, `ag-pocket-validation-suite-seed${seed}-${Date.now()}.json`);
      setSuiteState("done");
      setTimeout(() => setSuiteState("idle"), 2500);
    } catch {
      setSuiteState("error");
      setTimeout(() => setSuiteState("idle"), 2500);
    }
  }

  async function handleCopySuite() {
    if (!suiteJson) return;
    await navigator.clipboard.writeText(suiteJson).catch(() => {});
    setSuiteCopied(true);
    setTimeout(() => setSuiteCopied(false), 2000);
  }

  async function handleCopyReport() {
    if (!reportJson) return;
    await navigator.clipboard.writeText(reportJson).catch(() => {});
    setReportCopied(true);
    setTimeout(() => setReportCopied(false), 2000);
  }

  return (
    <div className="fixed inset-0 z-[200] flex flex-col bg-background/98 backdrop-blur-xl">
      {/* Header — sticky com safe-area no próprio elemento */}
      <div
        className="flex items-center justify-between border-b border-border px-4 pb-3 sticky top-0 bg-background z-10 shrink-0"
        style={{ paddingTop: "max(env(safe-area-inset-top), 0.75rem)" }}
      >
        <div className="flex items-center gap-2">
          <FlaskConical className="h-5 w-5 text-primary" />
          <p className="font-display text-xl tracking-wide">Developer Console</p>
        </div>
        <button
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-border active:scale-95"
          aria-label="Fechar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="overflow-y-auto flex-1">
        <div
          className="px-4 py-4 space-y-5 max-w-md mx-auto w-full"
          style={{ paddingBottom: "max(env(safe-area-inset-bottom), 3rem)" }}
        >
          {/* Status badge */}
          <div className="flex items-center gap-2 rounded-xl bg-state-good/10 border border-state-good/30 px-3 py-2">
            <div className="h-2 w-2 rounded-full bg-state-good animate-pulse" />
            <p className="text-[11px] font-semibold text-state-good uppercase tracking-wider">
              Debug Mode Ativo — Banco Isolado (PhysioDebugDB)
            </p>
          </div>

          {/* Seed */}
          <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
              Seed Determinística
            </p>
            <div className="flex items-center gap-3">
              <p className="font-mono text-2xl text-foreground flex-1">{seed}</p>
              <button
                onClick={debugRegenerateSeed}
                className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs active:scale-95"
              >
                <Shuffle className="h-3 w-3" /> Nova seed
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Mesmo seed → mesmos dados. Mude para explorar variações.
            </p>
          </div>

          {/* Scenario selector */}
          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
              Cenário
            </p>
            <button
              onClick={() => setScenarioOpen((o) => !o)}
              className="w-full flex items-center justify-between rounded-xl border border-border bg-secondary/50 px-3 py-2.5 active:scale-[0.98]"
            >
              <span className="text-sm font-semibold text-foreground">{selectedDef.label}</span>
              <ChevronDown
                className={`h-4 w-4 text-muted-foreground transition-transform ${scenarioOpen ? "rotate-180" : ""}`}
              />
            </button>
            {scenarioOpen && (
              <div className="space-y-1.5 mt-1">
                {SCENARIOS.map((s) => (
                  <button
                    key={s.value}
                    onClick={() => {
                      void debugSetScenario(s.value);
                      setScenarioOpen(false);
                    }}
                    className={`w-full text-left rounded-xl border px-3 py-2.5 transition-colors active:scale-[0.98] ${
                      scenario === s.value
                        ? "border-primary bg-primary/10"
                        : "border-border bg-secondary/30"
                    }`}
                  >
                    <p className="text-sm font-semibold text-foreground">{s.label}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">
                      {s.desc}
                    </p>
                  </button>
                ))}
              </div>
            )}
            {!scenarioOpen && (
              <p className="text-[11px] text-muted-foreground leading-snug">{selectedDef.desc}</p>
            )}
          </div>

          {/* Generate buttons */}
          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
              Gerar Dados Sintéticos
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={loading}
                onClick={() => debugGenerateData(30)}
                className="flex items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 py-3 text-sm font-semibold text-primary active:scale-95 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                30 dias
              </button>
              <button
                disabled={loading}
                onClick={() => debugGenerateData(90)}
                className="flex items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 py-3 text-sm font-semibold text-primary active:scale-95 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                90 dias
              </button>
            </div>

            {message && (
              <p
                className={`text-[11px] px-2 py-1.5 rounded-lg ${
                  message.startsWith("✓")
                    ? "bg-state-good/10 text-state-good"
                    : message.startsWith("Erro")
                      ? "bg-destructive/10 text-destructive"
                      : "bg-secondary text-muted-foreground"
                }`}
              >
                {message}
              </p>
            )}
          </div>

          {/* Actions */}
          <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
              Ações
            </p>
            <button
              onClick={debugResetData}
              disabled={loading}
              className="w-full flex items-center gap-2 rounded-xl border border-border px-3 py-2.5 text-sm active:scale-95 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4 text-destructive" />
              <span>Resetar Banco Debug</span>
            </button>
            <button
              onClick={handleExport}
              className="w-full flex items-center gap-2 rounded-xl border border-border px-3 py-2.5 text-sm active:scale-95"
            >
              <Download className="h-4 w-4 text-sky-400" />
              <span>{copied ? "✓ Copiado!" : "Exportar Snapshot (JSON)"}</span>
            </button>
            <button
              onClick={handleExportReport}
              disabled={reportState === "exporting"}
              className="w-full flex items-center gap-2 rounded-xl border border-border px-3 py-2.5 text-sm active:scale-95 disabled:opacity-50"
            >
              <FileText className="h-4 w-4 text-emerald-400" />
              <span>
                {reportState === "exporting"
                  ? "Gerando relatório…"
                  : reportState === "done"
                    ? "✓ Relatório copiado!"
                    : reportState === "error"
                      ? "Gere os dados primeiro"
                      : "Exportar Relatório Geral (JSON)"}
              </span>
            </button>

            {reportJson && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] text-muted-foreground leading-snug">
                    JSON copiado para a área de transferência. O download automático também foi
                    tentado (pode não funcionar dentro do app). Prévia abaixo:
                  </p>
                </div>
                <pre className="max-h-64 overflow-auto rounded-xl border border-border bg-secondary/30 p-2 text-[9px] leading-snug font-mono whitespace-pre-wrap break-all">
                  {reportJson}
                </pre>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={handleCopyReport}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs active:scale-95"
                  >
                    <Download className="h-3.5 w-3.5 text-sky-400" />
                    {reportCopied ? "✓ Copiado!" : "Copiar JSON"}
                  </button>
                  <button
                    onClick={() => setReportJson(null)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs active:scale-95"
                  >
                    <X className="h-3.5 w-3.5" />
                    Fechar prévia
                  </button>
                </div>
              </div>
            )}

            <div className="border-t border-border pt-2" />

            <button
              onClick={handleRunValidationSuite}
              disabled={suiteState === "running" || loading}
              className="w-full flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2.5 text-sm font-semibold text-primary active:scale-95 disabled:opacity-50"
            >
              <FlaskConical
                className={`h-4 w-4 ${suiteState === "running" ? "animate-pulse" : ""}`}
              />
              <span>
                {suiteState === "running"
                  ? "Rodando Validation Suite…"
                  : suiteState === "done"
                    ? "✓ Suite concluída — copiada!"
                    : suiteState === "error"
                      ? "Erro na suite — tente de novo"
                      : "Run Validation Suite (6 cenários)"}
              </span>
            </button>
            <p className="text-[10px] text-muted-foreground leading-snug">
              Gera e avalia os 6 cenários de validação (90 dias cada, mesmo seed) e restaura seus
              dados reais ao final.
            </p>

            {suiteJson && (
              <div className="space-y-2 pt-1">
                <p className="text-[10px] text-muted-foreground leading-snug">
                  Relatório da suite copiado para a área de transferência (e download tentado).
                  Prévia abaixo:
                </p>
                <pre className="max-h-64 overflow-auto rounded-xl border border-border bg-secondary/30 p-2 text-[9px] leading-snug font-mono whitespace-pre-wrap break-all">
                  {suiteJson}
                </pre>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={handleCopySuite}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs active:scale-95"
                  >
                    <Download className="h-3.5 w-3.5 text-sky-400" />
                    {suiteCopied ? "✓ Copiado!" : "Copiar JSON"}
                  </button>
                  <button
                    onClick={() => setSuiteJson(null)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs active:scale-95"
                  >
                    <X className="h-3.5 w-3.5" />
                    Fechar prévia
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Warning + disable */}
          <div className="rounded-2xl border border-state-warn/30 bg-state-warn/5 p-4 space-y-3">
            <p className="text-[10px] uppercase tracking-widest text-state-warn font-semibold">
              ⚠ Isolamento de Dados
            </p>
            <p className="text-[11px] text-muted-foreground leading-snug">
              Os dados sintéticos nunca tocam o banco de produção (PhysioDB). O app usa
              automaticamente PhysioDebugDB enquanto o debug está ativo. Desative abaixo para
              retornar aos seus dados reais.
            </p>
            <button
              onClick={debugDisable}
              className="w-full rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm font-semibold text-destructive active:scale-95"
            >
              Desativar Debug Mode
            </button>
          </div>

          {/* Rodapé de versão */}
          <div className="pt-1 pb-2 text-center space-y-0.5">
            <p className="text-[10px] text-muted-foreground/50 font-mono tracking-wide">
              AG Pocket v{APP_VERSION}
            </p>
            <p className="text-[9px] text-muted-foreground/35 font-mono">
              generator {GENERATOR_VERSION} · profiles v{SCENARIO_VERSION}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
