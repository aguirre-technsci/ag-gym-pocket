// ============================================================
// DecisionPanel — Painel de decisões do orquestrador
//
// Exibe as recomendações priorizadas usando o contrato
//   Métrica → Interpretação → Decisão → Ação
// com layout próprio (ConfidenceDot + SignalChip inline) — não
// usa mais o componente CausalRow (removido por estar órfão,
// ver STATE.md).
// ============================================================

import {
  AlertTriangle,
  ShieldCheck,
  Zap,
  Moon,
  Utensils,
  TrendingDown,
  TrendingUp,
  Activity,
  Info,
  ChevronRight,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useDecisionEngine } from "@/lib/useDecisionEngine";
import type { OrchestratorRecommendation } from "@/domain/orchestrator";
import { ConfidenceDot } from "@/components/ui/ConfidenceDot";
import { SignalChip } from "@/components/ui/SignalChip";

const CATEGORY_ICON: Record<string, typeof AlertTriangle> = {
  recuperacao: ShieldCheck,
  treino: Activity,
  nutricao: Utensils,
  composicao: TrendingUp,
  fadiga: TrendingDown,
  sono: Moon,
  energia: Zap,
};

type State = "good" | "warn" | "alert" | "info" | "neutral";

function priorityState(p: string): State {
  if (p === "critica") return "alert";
  if (p === "alta") return "warn";
  if (p === "media") return "info";
  return "neutral";
}

function priorityLabel(p: string): string {
  return p === "critica" ? "Crítica" : p === "alta" ? "Alta" : p === "media" ? "Média" : "Baixa";
}

function RecommendationRow({ rec }: { rec: OrchestratorRecommendation }) {
  const Icon = CATEGORY_ICON[rec.category] ?? Info;
  const state = priorityState(rec.priority);

  const body = (
    <div className="rounded-xl border border-border bg-[var(--surface-1)] p-3 space-y-1.5">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <span className="text-[11px] font-semibold text-foreground truncate">{rec.title}</span>
        </div>
        <SignalChip state={state}>{priorityLabel(rec.priority)}</SignalChip>
      </header>

      <p className="text-[12px] leading-relaxed text-foreground/90">{rec.body}</p>

      {rec.action && (
        <p className="text-[11px] leading-relaxed text-muted-foreground">→ {rec.action}</p>
      )}

      <footer className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2 min-w-0">
          <ConfidenceDot level={rec.confidence} />
          <span className="text-[9px] uppercase tracking-wider text-muted-foreground/70 truncate">
            {rec.evidence}
          </span>
        </div>
        {rec.route && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
      </footer>
    </div>
  );

  if (rec.route) {
    return (
      <Link to={rec.route as "/treino" | "/nutricao" | "/insights" | "/tendencias"}>{body}</Link>
    );
  }
  return body;
}

export function DecisionPanel() {
  const { decision, dataMaturity } = useDecisionEngine();

  // Sem dados: exibe orientação de onboarding, não painel vazio
  if (dataMaturity === "sem_dados" || dataMaturity === "insuficiente") {
    const rec = decision.recommendations[0];
    if (!rec) return null;
    return (
      <section className="rounded-2xl border border-border bg-card p-4 shadow-card animate-scale-in">
        <header className="flex items-center gap-2 mb-3">
          <Info className="h-3.5 w-3.5 text-[color:var(--state-info)]" />
          <span className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
            Primeiros passos
          </span>
        </header>
        <p className="text-[13px] font-medium text-foreground mb-1">{rec.title}</p>
        <p className="text-[12px] leading-relaxed text-foreground/80">{rec.body}</p>
        {rec.action && rec.route && (
          <Link
            to={rec.route as "/treino" | "/nutricao" | "/insights" | "/tendencias"}
            className="mt-3 inline-block text-[11px] text-primary font-medium"
          >
            → {rec.action}
          </Link>
        )}
      </section>
    );
  }

  if (decision.recommendations.length === 0 && decision.conflicts.length === 0) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card animate-scale-in">
      <header className="flex items-center gap-2 mb-3">
        <ShieldCheck className="h-3.5 w-3.5 text-primary" />
        <span className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
          Decisões do dia
        </span>
        <div className="ml-auto">
          <ConfidenceDot level={decision.overallConfidence} />
        </div>
      </header>

      <p className="text-[12px] text-muted-foreground mb-3 leading-relaxed">
        {decision.stateSummary}
      </p>

      <div className="space-y-2">
        {decision.recommendations.map((rec) => (
          <RecommendationRow key={rec.id} rec={rec} />
        ))}
      </div>

      {decision.conflicts.length > 0 && (
        <div className="mt-3 space-y-1.5">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
            Sinais em conflito
          </p>
          {decision.conflicts.map((c, i) => (
            <div
              key={i}
              className="rounded-lg border border-[color:var(--state-info-bd)] bg-[var(--state-info-bg)] px-3 py-2"
            >
              <p className="text-[11px] text-[color:var(--state-info)] leading-snug">
                {c.description}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {c.signalA} · {c.signalB}
              </p>
            </div>
          ))}
        </div>
      )}

      {decision.recommendations.some((r) => r.signals.includes("acwr")) && (
        <p className="mt-3 text-[9px] text-muted-foreground/60 leading-relaxed italic">
          ACWR usado como indicador auxiliar de distribuição de carga, não como preditor isolado de
          lesão (Impellizzeri et al. 2021).
        </p>
      )}
    </section>
  );
}
