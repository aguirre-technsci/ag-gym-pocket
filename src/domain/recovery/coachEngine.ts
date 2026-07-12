// ============================================================
// coachEngine.ts — PRESENTATION ADAPTER (somente)
//
// ⚠ Este arquivo NÃO toma decisões fisiológicas.
// ⚠ Toda lógica decisória está em src/domain/orchestrator/
//
// Função única: transformar o output do OrchestratorOutput
// em texto amigável, cards e linguagem natural para a UI.
//
// PROIBIDO aqui:
//   - calcular readiness
//   - calcular fadiga
//   - calcular recovery
//   - sugerir deload com lógica própria
//   - possuir thresholds científicos
// ============================================================

import type { OrchestratorOutput, OrchestratorRecommendation } from "@/domain/orchestrator";

// Re-exporta os tipos do orquestrador para compatibilidade de UI
export type { OrchestratorRecommendation as CoachRecommendation };
export type { OrchestratorOutput as CoachOutput };

// ── Formatação de linguagem natural ──────────────────────

export type FormattedInsight = {
  headline: string;
  subline: string;
  urgency: "normal" | "attention" | "critical";
};

/** Formata headline do orquestrador em insight amigável para UI. */
export function formatDecisionHeadline(decision: OrchestratorOutput): FormattedInsight {
  const urgency: FormattedInsight["urgency"] =
    decision.dayType === "deload"
      ? "critical"
      : decision.dayType === "recuperacao"
        ? "attention"
        : "normal";

  return {
    headline: decision.headline,
    subline: decision.stateSummary,
    urgency,
  };
}

/** Formata trainingAction em texto para exibição. */
export function formatTrainingAction(decision: OrchestratorOutput): {
  label: string;
  description: string;
  tone: "positive" | "neutral" | "warning" | "critical";
} {
  switch (decision.trainingAction) {
    case "progress":
      return {
        label: "Progredir",
        description: decision.trainingActionReasons[0] ?? "Condições favoráveis à progressão.",
        tone: "positive",
      };
    case "maintain":
      return {
        label: "Manter carga",
        description: decision.trainingActionReasons[0] ?? "Mantenha a carga atual.",
        tone: "neutral",
      };
    case "reduce_volume":
      return {
        label: `Reduzir volume ${decision.volumeReductionPct}%`,
        description: decision.trainingActionReasons[0] ?? "Reduza o volume desta sessão.",
        tone: "warning",
      };
    case "deload":
      return {
        label: `Deload${decision.volumeReductionPct > 0 ? ` −${decision.volumeReductionPct}%` : ""}`,
        description: decision.trainingActionReasons[0] ?? "Semana de recuperação.",
        tone: "critical",
      };
  }
}

/** Formata conflitos detectados em texto explicativo. */
export function formatConflicts(decision: OrchestratorOutput): string[] {
  return decision.conflicts.map((c) => `${c.description} (${c.signalA} × ${c.signalB})`);
}

/** Filtra recomendações por categoria para exibição seletiva. */
export function filterRecommendations(
  decision: OrchestratorOutput,
  category: OrchestratorRecommendation["category"],
): OrchestratorRecommendation[] {
  return decision.recommendations.filter((r) => r.category === category);
}
