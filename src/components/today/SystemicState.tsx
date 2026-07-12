// ============================================================
// SystemicState — card fundido de Readiness · Recovery · Fadiga.
//
// Três indicadores lado a lado em uma única superfície.
// Cada bloco mostra: score + nível + breve interpretação.
// Toque expande para detalhes em /insights.
// ============================================================

import { Link } from "@tanstack/react-router";
import { useDecisionEngine } from "@/lib/useDecisionEngine";
import { useProfile, useCycleLogs, todayStr } from "@/lib/today-store";
import { cyclePhaseFromLogs, cyclePhaseInsight } from "@/domain/physiology";
import { MetricBlock } from "@/components/ui/MetricBlock";
import { ConfidenceDot } from "@/components/ui/ConfidenceDot";
import { Activity, ChevronRight, ShieldCheck, Droplet } from "lucide-react";

type State = "good" | "warn" | "alert" | "info" | "neutral";

function readinessState(level: string, insufficient: boolean): State {
  if (insufficient) return "info";
  if (level === "pronto") return "good";
  if (level === "cauteloso") return "warn";
  return "alert";
}

function recoveryState(score: number): State {
  if (score >= 75) return "good";
  if (score >= 55) return "warn";
  if (score >= 35) return "alert";
  return "alert";
}

function fatigueState(s: string): State {
  if (s === "low") return "good";
  if (s === "moderate") return "warn";
  return "alert";
}

function fatigueLabel(s: string): string {
  return s === "low" ? "Baixa" : s === "moderate" ? "Moderada" : s === "high" ? "Alta" : "Crítica";
}

export function SystemicState() {
  const {
    readiness,
    readinessConf,
    recovery,
    dampedRecoveryScore,
    dampedReadinessScore,
    systemicFatigue,
    deload,
  } = useDecisionEngine();

  const profile = useProfile();
  const cycleLogs = useCycleLogs();
  const cycleInsight =
    profile.sex === "f"
      ? cyclePhaseInsight(
          cyclePhaseFromLogs(
            cycleLogs.map((c) => c.date),
            todayStr(),
          ),
        )
      : null;

  const rState = readinessState(readiness.level, readiness.insufficient);
  const cState = recoveryState(dampedRecoveryScore);
  const fState = fatigueState(systemicFatigue.state);

  return (
    <Link
      to="/insights"
      className="block rounded-2xl border border-border bg-card p-4 shadow-card active:scale-[0.99] transition"
    >
      <header className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-primary" />
          <span className="text-[10px] uppercase tracking-widest font-semibold">
            Estado sistêmico
          </span>
        </div>
        <div className="flex items-center gap-2">
          <ConfidenceDot level={readinessConf.confidence} label={false} />
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
        </div>
      </header>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-border/50 bg-[var(--surface-1)] p-2.5">
          <MetricBlock
            label="Readiness"
            value={readiness.insufficient ? "—" : dampedReadinessScore}
            unit={readiness.insufficient ? undefined : "/100"}
            state={rState}
            size="md"
          />
          <p className="mt-1 text-[10px] text-muted-foreground capitalize">
            {readiness.insufficient ? "Sem dados" : readiness.level}
          </p>
        </div>

        <div className="rounded-xl border border-border/50 bg-[var(--surface-1)] p-2.5">
          <MetricBlock
            label="Recovery"
            value={dampedRecoveryScore}
            unit="/100"
            state={cState}
            size="md"
          />
          <p className="mt-1 text-[10px] text-muted-foreground">
            {recovery.trendAlert ? "Caindo" : "Estável"}
          </p>
        </div>

        <div className="rounded-xl border border-border/50 bg-[var(--surface-1)] p-2.5">
          <MetricBlock
            label="Fadiga"
            value={Math.round(systemicFatigue.score)}
            unit="/100"
            state={fState}
            size="md"
          />
          <p className="mt-1 text-[10px] text-muted-foreground">
            {fatigueLabel(systemicFatigue.state)}
          </p>
        </div>
      </div>

      {cycleInsight && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-border/50 bg-[var(--surface-1)] px-3 py-2">
          <Droplet className="h-3.5 w-3.5 mt-0.5 shrink-0 text-rose-400" />
          <p className="text-[11px] leading-snug text-muted-foreground">{cycleInsight}</p>
        </div>
      )}

      {deload.count >= 3 && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-[color:var(--state-alert-bd)] bg-[var(--state-alert-bg)] px-3 py-2">
          <Activity className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[color:var(--state-alert)]" />
          <p className="text-[11px] leading-snug text-[color:var(--state-alert)]">
            <span className="font-semibold">{deload.count}/5 marcadores de overreaching</span>
            {" · "}
            {deload.recommendation === "deload_forte" ? "Deload forte sugerido" : "Deload sugerido"}
          </p>
        </div>
      )}
    </Link>
  );
}
