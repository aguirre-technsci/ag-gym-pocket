import { TrendingDown, TrendingUp, AlertTriangle, Droplet, ShieldCheck, Zap } from "lucide-react";
import {
  avgDailyKcal,
  calcTargets,
  useMeals,
  useProfile,
  useSessions,
  useWeightLogs,
  useDailyActivity,
} from "@/lib/today-store";
import { computeWeeklyAdjust } from "@/lib/science";
import { weightTrend, detectWaterRetention } from "@/domain/statistics";
import { computeEA, volumeLoadTrainingKcal } from "@/domain/physiology";
import { CARDIO_KCAL } from "@/domain/activity";

export function AjusteSemanal() {
  const profile = useProfile();
  const logs = useWeightLogs();
  const meals = useMeals();
  const sessions = useSessions();
  const act = useDailyActivity();
  const targets = calcTargets(profile);
  const adj = computeWeeklyAdjust(profile, logs, profile.targetDate);
  const trend = weightTrend(logs, 21);
  const flags = detectWaterRetention(logs, 14);
  const recentFlag = flags[flags.length - 1];

  // EA: gasto de treino estimado por sessão = volume·0.04 kcal (heurístico,
  // centralizado em domain/physiology::volumeLoadTrainingKcal).
  const last7 = sessions.filter((s) => {
    const dt = (Date.now() - new Date(s.date).getTime()) / 86400000;
    return dt <= 7 && dt >= 0;
  });
  const trainingKcalAvg = volumeLoadTrainingKcal(last7) / 7;
  // Cardio do dia entra na EA (limitação do modelo anterior).
  const cardioKcalAvg = CARDIO_KCAL[act.cardio];
  const exerciseKcalAvg = trainingKcalAvg + cardioKcalAvg;
  const bf = profile.currentBodyFat ?? (profile.sex === "m" ? 20 : 28);
  const lbm = profile.weight * (1 - bf / 100);
  const intake = avgDailyKcal(meals, 7) || targets.kcal;
  const ea = computeEA({ intakeKcal: intake, exerciseKcal: exerciseKcalAvg, lbmKg: lbm });

  if (!adj) {
    const missing: string[] = [];
    if (!profile.targetWeight) missing.push("Peso alvo — configure em Metas → Sobre mim");
    if (logs.length < 2) missing.push("Ao menos 2 registros de peso");
    return (
      <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
        <div className="flex items-center gap-2 text-muted-foreground mb-2">
          <AlertTriangle className="h-4 w-4 text-state-warn" />
          <span className="text-[11px] uppercase tracking-widest font-semibold">
            Ajuste calórico indisponível
          </span>
        </div>
        <p className="text-[12px] text-muted-foreground leading-relaxed">
          Para calcular o ajuste semanal, configure:
        </p>
        <ul className="mt-1.5 space-y-1">
          {missing.map((m) => (
            <li key={m} className="flex items-center gap-1.5 text-[11px] text-state-warn">
              <span className="h-1 w-1 rounded-full bg-state-warn shrink-0" />
              {m}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const Icon = adj.suggestedKcalDelta < 0 ? TrendingDown : TrendingUp;
  const sign = adj.suggestedKcalDelta > 0 ? "+" : "";
  const confColor =
    trend.confidenceLabel === "alta"
      ? "text-state-good"
      : trend.confidenceLabel === "média"
        ? "text-state-warn"
        : "text-muted-foreground";
  const eaColor =
    ea.zone === "ok"
      ? "text-state-good"
      : ea.zone === "subotima"
        ? "text-state-warn"
        : "text-state-alert";

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className="h-4 w-4" />
        <span className="text-[11px] uppercase tracking-widest font-semibold">Ajuste sugerido</span>
        {!adj.withinSafeLimit && <AlertTriangle className="h-3.5 w-3.5 ml-auto text-state-alert" />}
      </div>
      <p className="font-display text-3xl mt-1">
        {sign}
        {adj.suggestedKcalDelta}
        <span className="text-base text-muted-foreground"> kcal/dia</span>
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
        <Pill
          label="Tendência"
          value={`${adj.trendKgPerWeek >= 0 ? "+" : ""}${adj.trendKgPerWeek} kg/sem`}
        />
        <Pill
          label="Meta"
          value={`${adj.targetKgPerWeek >= 0 ? "+" : ""}${adj.targetKgPerWeek} kg/sem`}
        />
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-[10px]">
        <ShieldCheck className={`h-3 w-3 ${confColor}`} />
        <span className={`font-semibold uppercase tracking-wider ${confColor}`}>
          Confiança {trend.confidenceLabel}
        </span>
        <span className="text-muted-foreground">
          · {trend.n} pesagens · σ={trend.volatility} kg · R²={trend.r2}
        </span>
      </div>
      {recentFlag && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-state-info/10 border border-state-info/20 px-2 py-1.5 text-[10px] text-state-info">
          <Droplet className="h-3 w-3 mt-0.5 shrink-0" />
          <span>
            <b>
              {recentFlag.delta > 0 ? "+" : ""}
              {recentFlag.delta} kg em {recentFlag.date.slice(5)}
            </b>{" "}
            · {recentFlag.reason}
          </span>
        </div>
      )}
      {ea.zone !== "ok" && (
        <div
          className={`mt-2 flex items-start gap-1.5 rounded-lg border px-2 py-1.5 text-[10px] ${
            ea.zone === "subotima"
              ? "bg-state-warn/10 border-state-warn/20 text-state-warn"
              : "bg-state-alert/10 border-state-alert/30 text-state-alert"
          }`}
        >
          <Zap className={`h-3 w-3 mt-0.5 shrink-0 ${eaColor}`} />
          <span>
            <b>Energia disponível {ea.ea} kcal/kg LBM</b> · {ea.message}
          </span>
        </div>
      )}
      <p className="mt-2 text-[10px] text-muted-foreground">
        Alvo atual: {targets.kcal} kcal · novo alvo {targets.kcal + adj.suggestedKcalDelta} kcal ·{" "}
        {adj.reason}
      </p>
    </div>
  );
}

function Pill({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-secondary/50 px-2 py-1.5">
      <span className="text-muted-foreground">{label}: </span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}
