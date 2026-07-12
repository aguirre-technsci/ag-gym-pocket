// ============================================================
// TreinoStatusHeader — Strip de estado fisiológico na tela /treino.
//
// Mostra um resumo curto da prontidão e da sugestão do orquestrador
// para que o usuário entenda o "porquê" de progredir/manter/reduzir
// ANTES de abrir a sessão.
// ============================================================

import { Activity, ShieldCheck, AlertTriangle } from "lucide-react";
import { useDecisionEngine } from "@/lib/useDecisionEngine";
import { SignalChip } from "@/components/ui/SignalChip";
import { ConfidenceDot } from "@/components/ui/ConfidenceDot";

const ACTION_LABEL: Record<string, string> = {
  progress: "Pronto para progredir",
  maintain: "Manter carga",
  reduce_volume: "Reduzir volume",
  deload: "Deload sugerido",
};

const ACTION_STATE: Record<string, "good" | "warn" | "alert" | "info"> = {
  progress: "good",
  maintain: "info",
  reduce_volume: "warn",
  deload: "alert",
};

function fatigueState(s: string): "good" | "warn" | "alert" {
  if (s === "low") return "good";
  if (s === "moderate") return "warn";
  return "alert";
}

function fatigueLabel(s: string): string {
  return s === "low"
    ? "Fadiga baixa"
    : s === "moderate"
      ? "Fadiga moderada"
      : s === "high"
        ? "Fadiga alta"
        : "Fadiga crítica";
}

export function TreinoStatusHeader() {
  const { decision, readiness, dampedReadinessScore, systemicFatigue, volumeAboveMRV } =
    useDecisionEngine();

  const action = decision.trainingAction;
  const actionLabel = ACTION_LABEL[action];
  const actionState = ACTION_STATE[action];
  const Icon =
    action === "deload" || action === "reduce_volume"
      ? AlertTriangle
      : action === "progress"
        ? Activity
        : ShieldCheck;

  return (
    <section className="rounded-2xl border border-border bg-card p-3.5 shadow-card">
      <header className="flex items-center gap-2 mb-2">
        <Icon className="h-3.5 w-3.5 text-primary" />
        <span className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
          Estado de treino
        </span>
        <div className="ml-auto">
          <ConfidenceDot level={decision.overallConfidence} />
        </div>
      </header>

      <div className="flex items-baseline gap-3 mb-2">
        <p className="font-display text-2xl leading-none">{actionLabel}</p>
        {!readiness.insufficient && (
          <span className="text-[11px] text-muted-foreground">
            Readiness {dampedReadinessScore}/100
          </span>
        )}
      </div>

      <p className="text-[11px] text-muted-foreground leading-snug mb-2.5">
        {decision.trainingActionReasons[0] ?? decision.stateSummary}
      </p>

      <div className="flex flex-wrap gap-1.5">
        <SignalChip state={actionState}>{action.replace("_", " ")}</SignalChip>
        <SignalChip state={fatigueState(systemicFatigue.state)}>
          {fatigueLabel(systemicFatigue.state)}
        </SignalChip>
        {volumeAboveMRV.length > 0 && (
          <SignalChip state="warn">MRV: {volumeAboveMRV[0]}</SignalChip>
        )}
        {decision.volumeReductionPct > 0 && (
          <SignalChip state="alert">−{decision.volumeReductionPct}% volume</SignalChip>
        )}
      </div>
    </section>
  );
}
