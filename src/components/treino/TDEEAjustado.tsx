import { useMemo } from "react";
import {
  useProfile,
  useSessions,
  useDailyActivity,
  calcTargets,
  calcAdjustedTDEE,
  estimateTrainingKcal,
} from "@/lib/today-store";
import { Flame, Info, Zap, Heart, Footprints } from "lucide-react";

const CARDIO_LABEL: Record<string, string> = {
  none: "Sem cardio",
  leve: "Cardio leve (~30 min)",
  mod: "Cardio moderado (~45 min)",
  int: "Cardio intenso (~45 min)",
};

export function TDEEAjustado() {
  const profile = useProfile();
  const sessions = useSessions();
  const activity = useDailyActivity();

  const targets = useMemo(() => calcTargets(profile), [profile]);

  const today = new Date().toISOString().slice(0, 10);
  const todaySessions = useMemo(() => sessions.filter((s) => s.date === today), [sessions, today]);

  // Duração estimada da sessão de hoje
  const durationSec = useMemo(() => {
    const total = todaySessions.reduce((a, s) => a + (s.durationSec ?? 0), 0);
    // Fallback: 4 min por série se não tiver durationSec
    if (total > 0) return total;
    const totalSeries = todaySessions.reduce((a, s) => a + s.series, 0);
    return totalSeries * 240;
  }, [todaySessions]);

  const trainKcal = useMemo(
    () =>
      estimateTrainingKcal({
        sessions: todaySessions,
        durationSec,
        weightKg: profile.weight,
      }),
    [todaySessions, durationSec, profile.weight],
  );

  const { tdeeAdjusted, cardioKcal, stepsKcal } = useMemo(
    () =>
      calcAdjustedTDEE({
        tdeeBase: targets.tdee,
        trainKcal,
        cardioLevel: activity.cardio,
        weightKg: profile.weight,
        steps: activity.steps,
      }),
    [targets.tdee, trainKcal, activity.cardio, profile.weight, activity.steps],
  );

  const goalKcal = targets.kcal;

  // Meta ajustada ao dia
  const adjustedGoal = useMemo(() => {
    if (activity.trained || trainKcal > 0) {
      return goalKcal + trainKcal + cardioKcal + stepsKcal;
    }
    return goalKcal + stepsKcal;
  }, [goalKcal, trainKcal, cardioKcal, stepsKcal, activity.trained]);

  const hasTrain = todaySessions.length > 0 || activity.trained;

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <div className="flex items-center gap-2 mb-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ember shadow-ember">
          <Flame className="h-4 w-4 text-primary-foreground" />
        </span>
        <div>
          <p className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
            Energia do dia
          </p>
          <p className="text-sm font-semibold">TDEE Ajustado</p>
        </div>
      </div>

      {/* Decomposição */}
      <div className="space-y-2 mb-3">
        {/* TDEE base */}
        <div className="flex items-center justify-between rounded-xl bg-secondary/30 px-3 py-2">
          <div className="flex items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">TDEE base</span>
          </div>
          <span className="text-xs font-semibold tabular-nums">
            {targets.tdee.toLocaleString("pt-BR")} kcal
          </span>
        </div>

        {/* Treino */}
        <div
          className={`flex items-center justify-between rounded-xl px-3 py-2 transition-colors ${
            hasTrain ? "bg-ember/10 border border-ember/20" : "bg-secondary/20 opacity-50"
          }`}
        >
          <div className="flex items-center gap-2">
            <Flame className={`h-3.5 w-3.5 ${hasTrain ? "text-ember" : "text-muted-foreground"}`} />
            <span className="text-xs text-muted-foreground">Treino</span>
          </div>
          <span
            className={`text-xs font-semibold tabular-nums ${hasTrain ? "text-ember" : "text-muted-foreground"}`}
          >
            {hasTrain ? `+${trainKcal.toLocaleString("pt-BR")} kcal` : "—"}
          </span>
        </div>

        {/* Cardio */}
        <div
          className={`flex items-center justify-between rounded-xl px-3 py-2 transition-colors ${
            cardioKcal > 0 ? "bg-primary/10 border border-primary/20" : "bg-secondary/20 opacity-50"
          }`}
        >
          <div className="flex items-center gap-2">
            <Heart
              className={`h-3.5 w-3.5 ${cardioKcal > 0 ? "text-primary" : "text-muted-foreground"}`}
            />
            <div>
              <span className="text-xs text-muted-foreground">Cardio</span>
              {cardioKcal > 0 && (
                <p className="text-[9px] text-muted-foreground">{CARDIO_LABEL[activity.cardio]}</p>
              )}
            </div>
          </div>
          <span
            className={`text-xs font-semibold tabular-nums ${cardioKcal > 0 ? "text-primary" : "text-muted-foreground"}`}
          >
            {cardioKcal > 0 ? `+${cardioKcal.toLocaleString("pt-BR")} kcal` : "—"}
          </span>
        </div>

        {/* Passos / NEAT */}
        <div
          className={`flex items-center justify-between rounded-xl px-3 py-2 transition-colors ${
            stepsKcal > 0
              ? "bg-orange-400/10 border border-orange-400/20"
              : "bg-secondary/20 opacity-50"
          }`}
        >
          <div className="flex items-center gap-2">
            <Footprints
              className={`h-3.5 w-3.5 ${stepsKcal > 0 ? "text-orange-400" : "text-muted-foreground"}`}
            />
            <div>
              <span className="text-xs text-muted-foreground">Passos (NEAT)</span>
              {activity.steps != null && activity.steps > 0 && (
                <p className="text-[9px] text-muted-foreground">
                  {activity.steps.toLocaleString("pt-BR")} passos
                </p>
              )}
            </div>
          </div>
          <span
            className={`text-xs font-semibold tabular-nums ${stepsKcal > 0 ? "text-orange-400" : "text-muted-foreground"}`}
          >
            {stepsKcal > 0 ? `+${stepsKcal.toLocaleString("pt-BR")} kcal` : "—"}
          </span>
        </div>

        {/* Separator */}
        <div className="border-t border-border/50" />

        {/* TDEE ajustado */}
        <div className="flex items-center justify-between rounded-xl bg-ember/5 border border-ember/30 px-3 py-2.5">
          <span className="text-sm font-semibold">TDEE hoje</span>
          <span className="text-sm font-bold text-ember tabular-nums">
            {tdeeAdjusted.toLocaleString("pt-BR")} kcal
          </span>
        </div>

        {/* Meta ajustada */}
        {(hasTrain || cardioKcal > 0 || stepsKcal > 0) && (
          <div className="flex items-center justify-between rounded-xl bg-primary/5 border border-primary/20 px-3 py-2.5">
            <div>
              <span className="text-xs font-semibold">Meta calórica hoje</span>
              <p className="text-[9px] text-muted-foreground">
                Meta base{hasTrain ? " + treino" : ""}
                {cardioKcal > 0 ? " + cardio" : ""}
                {stepsKcal > 0 ? " + passos" : ""}
              </p>
            </div>
            <span className="text-sm font-bold text-primary tabular-nums">
              {adjustedGoal.toLocaleString("pt-BR")} kcal
            </span>
          </div>
        )}
      </div>

      {/* Info box */}
      <div className="rounded-xl bg-secondary/30 border border-border/50 p-2.5 flex gap-2">
        <Info className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5" />
        <p className="text-[10px] text-muted-foreground leading-relaxed">
          Estimativa com MET ajustado por RPE, compostos e grupo muscular. Mais preciso que FC
          isolada — mas ainda estimativa. Ajuste conforme sua resposta real ao longo das semanas.
        </p>
      </div>
    </div>
  );
}
