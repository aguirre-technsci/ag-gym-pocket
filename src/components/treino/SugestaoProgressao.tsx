import { useMemo } from "react";
import { Brain, TrendingUp, Repeat, Minus, AlertTriangle, Sparkles, BedDouble } from "lucide-react";
import {
  findExercise,
  useSessions,
  useProfile,
  useWellness,
  useMeals,
  useTodayWorkoutKcal,
  calcTargets,
  sumMacros,
  todayStr,
  effectiveMuscleVolume,
} from "@/lib/today-store";
import { isHardSet, loadListLabel } from "@/domain/training";
import {
  ACTION_LABELS,
  suggestProgression,
  trainingMaturity,
  type ProgressionAction,
  type ProgressionSuggestion,
} from "@/domain/progression";
import { classifyVolume, type VolumeZone, dynamicMRVFor } from "@/domain/training";
import { computeEA } from "@/domain/physiology";
import { useDecisionEngine } from "@/lib/useDecisionEngine";

const LOOKBACK_DAYS = 60;

function actionIcon(a: ProgressionAction) {
  switch (a) {
    case "add_carga":
      return TrendingUp;
    case "add_rep":
      return Repeat;
    case "reduzir_volume":
    case "deload":
      return AlertTriangle;
    case "sem_dados":
      return Brain;
    default:
      return Minus;
  }
}

function actionTone(a: ProgressionAction): string {
  switch (a) {
    case "add_carga":
      return "text-state-good";
    case "add_rep":
      return "text-state-info";
    case "reduzir_volume":
    case "deload":
      return "text-state-warn";
    case "sem_dados":
      return "text-muted-foreground";
    default:
      return "text-foreground";
  }
}

function confidenceBar(c: number): string {
  if (c >= 70) return "bg-state-good";
  if (c >= 40) return "bg-state-warn";
  return "bg-state-alert";
}

export function SugestaoProgressao() {
  const sessions = useSessions();
  const profile = useProfile();
  const wellness = useWellness();
  const meals = useMeals();
  const todayWorkoutKcal = useTodayWorkoutKcal();

  const maturity = useMemo(() => trainingMaturity(sessions), [sessions]);

  // Decision Engine — fonte única de verdade para readiness e EA
  const engine = useDecisionEngine();
  const { readiness, ea } = engine;

  // Volume hard-sets/semana por grupo (últimos 7 dias).
  // Usa effectiveMuscleVolume → considera contribuições sinergistas
  // (Bíceps em remada, Tríceps em supino, Ombros em terra, etc.)
  // em vez de contar só o grupo principal do exercício.
  const weeklyHardSetsByGroup = useMemo(() => {
    const since = Date.now() - 7 * 86400_000;
    const hardSessions = sessions.filter(
      (s) => new Date(s.date).getTime() >= since && isHardSet(s),
    );
    const eff = effectiveMuscleVolume(hardSessions, 7);
    const map = new Map<string, number>();
    for (const row of eff) map.set(row.group, row.effectiveSets);
    return map;
  }, [sessions]);

  // Constrói lista de exercícios com histórico nos últimos N dias.
  const suggestions = useMemo(() => {
    const since = Date.now() - LOOKBACK_DAYS * 86400_000;
    const byExercise = new Map<string, typeof sessions>();
    for (const s of sessions) {
      if (new Date(s.date).getTime() < since) continue;
      const arr = byExercise.get(s.exerciseId) ?? [];
      arr.push(s);
      byExercise.set(s.exerciseId, arr);
    }
    const rows: Array<{
      exerciseId: string;
      name: string;
      group: string;
      lastReps: number;
      lastLoad: number;
      zone: VolumeZone;
      suggestion: ProgressionSuggestion;
    }> = [];
    for (const [exerciseId, list] of byExercise) {
      const ex = findExercise(exerciseId);
      if (!ex) continue;
      const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
      const last = sorted[sorted.length - 1];
      const hard = weeklyHardSetsByGroup.get(ex.group) ?? 0;

      // MRV dinâmico com EA — bloqueia progressão se EA crítica
      const w7 = wellness.filter((w) => new Date(w.date).getTime() >= Date.now() - 7 * 86400_000);
      const mrvResult = dynamicMRVFor(ex.group, profile, w7, ea.ea);
      const zone = classifyVolume(hard, ex.group, mrvResult.adjustedMRV);

      let suggestion = suggestProgression({
        history: sorted,
        plannedReps: last.reps,
        maturity: maturity.level,
        goal: profile.goal,
        volumeZone: zone,
      });

      // ── AUTORIDADE DO DECISION ENGINE ─────────────────────
      // trainingAction é a única fonte de verdade.
      // Este componente é EXECUTOR — não decide nada sozinho.
      const { trainingAction, trainingActionReasons, volumeReductionPct } = engine.decision;

      if (trainingAction === "deload") {
        suggestion = {
          ...suggestion,
          action: "deload",
          message: `Deload recomendado${volumeReductionPct > 0 ? ` — reduzir ${volumeReductionPct}% do volume` : ""}.`,
          reasons: [...trainingActionReasons],
        };
      } else if (trainingAction === "reduce_volume" && suggestion.action === "add_carga") {
        suggestion = {
          ...suggestion,
          action: "reduzir_volume",
          message: `Reduzir volume em ${volumeReductionPct}%.`,
          reasons: [...trainingActionReasons],
        };
      } else if (trainingAction === "maintain" && suggestion.action === "add_carga") {
        suggestion = {
          ...suggestion,
          action: "manter",
          message: "Manter carga atual.",
          reasons: [...trainingActionReasons],
        };
      }
      // trainingAction === "progress" → deixa suggestion intacta (progressão normal)

      // Gate local residual: EA crítica (guarda de segurança para dados em trânsito)
      if (mrvResult.blockProgression && suggestion.action === "add_carga") {
        suggestion = {
          ...suggestion,
          action: "manter",
          message: `EA ${ea.ea} kcal/kg LBM — progressão bloqueada (IOC 2023).`,
          reasons: [...suggestion.reasons, `EA ${ea.ea} kcal/kg LBM — risco RED-S`],
        };
      }

      rows.push({
        exerciseId,
        name: ex.name,
        group: ex.group,
        lastReps: last.reps,
        lastLoad: last.carga,
        zone,
        suggestion,
      });
    }
    // Mais relevantes: maior confiança e ação não-trivial.
    return rows.sort((a, b) => {
      const aScore = a.suggestion.confidence + (a.suggestion.action === "manter" ? -10 : 0);
      const bScore = b.suggestion.confidence + (b.suggestion.action === "manter" ? -10 : 0);
      return bScore - aScore;
    });
  }, [sessions, weeklyHardSetsByGroup, maturity.level, profile, wellness, ea.ea, engine.decision]);

  if (sessions.length === 0) return null;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h2 className="font-display text-lg leading-none">Próxima sessão</h2>
        </div>
        <div className="flex items-center gap-2">
          {readiness.level !== "pronto" && (
            <span
              className={`text-[10px] uppercase tracking-wider font-semibold ${
                readiness.level === "deload" ? "text-state-alert" : "text-state-warn"
              }`}
            >
              {readiness.level === "deload" ? "Deload" : "Cauteloso"}
            </span>
          )}
          <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
            {labelMaturity(maturity.level)}
            {!maturity.confident && " · estimado"}
          </span>
        </div>
      </header>

      {suggestions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Sem sessões nos últimos {LOOKBACK_DAYS} dias. Registre um treino para gerar sugestões.
        </p>
      ) : (
        <ul className="space-y-2">
          {suggestions.map((r) => {
            const Icon = actionIcon(r.suggestion.action);
            const tone = actionTone(r.suggestion.action);
            return (
              <li
                key={r.exerciseId}
                className="rounded-xl border border-border bg-secondary/30 p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Icon className={`h-4 w-4 shrink-0 ${tone}`} />
                      <p className="text-sm font-medium truncate">{r.name}</p>
                      <span className="text-[10px] text-muted-foreground">{r.group}</span>
                    </div>
                    <p className={`text-sm mt-1 ${tone}`}>
                      {ACTION_LABELS[r.suggestion.action]}
                      {r.suggestion.nextLoad !== undefined &&
                        r.suggestion.nextReps !== undefined && (
                          <span className="text-muted-foreground font-normal">
                            {" · "}
                            {r.suggestion.nextReps} ×{" "}
                            {loadListLabel(
                              r.suggestion.nextLoad,
                              profile.weight,
                              findExercise(r.exerciseId),
                            )}
                          </span>
                        )}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{r.suggestion.message}</p>
                    {r.suggestion.reasons.length > 0 && (
                      <ul className="mt-1.5 space-y-0.5">
                        {r.suggestion.reasons.map((why, i) => (
                          <li
                            key={i}
                            className="text-[10px] text-muted-foreground/80 before:content-['·_'] before:opacity-60"
                          >
                            {why}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Conf.
                    </p>
                    <p className="font-display text-lg leading-none">
                      {r.suggestion.confidence}
                      <span className="text-[10px] text-muted-foreground ml-0.5">%</span>
                    </p>
                    <div className="mt-1 h-1 w-12 rounded-full bg-secondary overflow-hidden">
                      <div
                        className={`h-full ${confidenceBar(r.suggestion.confidence)}`}
                        style={{ width: `${r.suggestion.confidence}%` }}
                      />
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-3 text-[10px] text-muted-foreground/80 leading-relaxed">
        Progride apenas com topo da faixa de reps + RIR ≤ 2 + volume controlado. Cutting reduz
        incrementos automaticamente.
      </p>
    </section>
  );
}

function labelMaturity(m: "iniciante" | "intermediario" | "avancado"): string {
  if (m === "iniciante") return "Iniciante";
  if (m === "intermediario") return "Intermediário";
  return "Avançado";
}
