import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { Compass, TrendingUp, CalendarClock, ShieldCheck } from "lucide-react";
import {
  calcTargets,
  lastNDates,
  sumMacros,
  useMeals,
  useProfile,
  useSessions,
  useWaterToday,
  useDailyActivity,
  useWeightLogs,
  waterTargetFor,
  todayStr,
} from "@/lib/today-store";
import { weightTrend } from "@/domain/statistics";
import { computeStreak, dailyAdherence } from "@/lib/science";
import { composition } from "@/domain/composition";
import { ProjecaoComposicao } from "@/components/today/ProjecaoComposicao";
import { TrajetoriaTimeline } from "@/components/trajetoria/TrajetoriaTimeline";

export const Route = createFileRoute("/trajetoria")({
  head: () => ({
    meta: [
      { title: "Trajetória — para onde você está indo" },
      {
        name: "description",
        content: "Aderência, tendência semanal e previsão para atingir sua meta.",
      },
    ],
  }),
  component: TrajetoriaPage,
});

function TrajetoriaPage() {
  const profile = useProfile();
  const meals = useMeals();
  const sessions = useSessions();
  const water = useWaterToday();
  const act = useDailyActivity();
  const logs = useWeightLogs();
  const targets = calcTargets(profile);
  const waterTarget = waterTargetFor(profile, act);

  const trend = weightTrend(logs, 21);

  const adherence = useMemo(() => {
    const dates = lastNDates(30);
    const today = todayStr();
    const scores = dates.map((d) => {
      const dayMeals = meals.filter((m) => m.date === d);
      const macros = sumMacros(dayMeals);
      const adh = dailyAdherence({
        date: d,
        kcal: macros.kcal,
        prot: macros.prot,
        waterMl: d === today ? water : targets.water,
        targets,
      });
      return adh.score;
    });
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length));
    const streak = computeStreak(dates.map((d, i) => ({ date: d, score: scores[i] })));
    return { avg, streak };
  }, [meals, water, targets]);

  const trainedDays = useMemo(() => {
    const last30 = new Set(lastNDates(30));
    const set = new Set<string>();
    sessions.forEach((s) => {
      if (last30.has(s.date)) set.add(s.date);
    });
    return set.size;
  }, [sessions]);

  const forecast = useMemo(() => {
    if (!profile.targetWeight) return null;
    const dW = profile.targetWeight - profile.weight;
    if (Math.abs(trend.kgPerWeek) < 0.02) {
      return {
        reachable: false,
        eta: null as Date | null,
        weeks: null as number | null,
        message: "Tendência muito próxima de zero — defina uma direção primeiro.",
      };
    }
    const sameDir = Math.sign(dW) === Math.sign(trend.kgPerWeek);
    if (!sameDir) {
      return {
        reachable: false,
        eta: null as Date | null,
        weeks: null as number | null,
        message: "Tendência está indo no sentido oposto à meta.",
      };
    }
    const weeks = Math.abs(dW / trend.kgPerWeek);
    const eta = new Date();
    eta.setDate(eta.getDate() + Math.round(weeks * 7));
    return { reachable: true, weeks: Math.round(weeks), eta, message: "" };
  }, [profile.targetWeight, profile.weight, trend.kgPerWeek]);

  const comp = composition({
    weight: profile.weight,
    heightCm: profile.height,
    sex: profile.sex,
    bodyFatPct: profile.currentBodyFat,
  });

  return (
    <div className="bg-background pb-28 animate-fade-in">
      <div className="border-b border-border">
        <div className="mx-auto max-w-md px-4 pt-4 pb-3">
          <p className="text-[10px] uppercase tracking-[0.25em] text-primary font-semibold">
            Direção
          </p>
          <h1 className="font-display text-4xl leading-none mt-1 flex items-center gap-2">
            <Compass className="h-7 w-7 text-primary" />
            Trajetória
          </h1>
          <p className="text-xs text-muted-foreground mt-2">
            Você não é só o dia de hoje — onde você está indo.
          </p>
        </div>
      </div>

      <section className="mx-auto max-w-md px-4 py-4 space-y-3">
        <TrajetoriaTimeline />

        <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
            Você está
          </p>
          <p className="font-display text-5xl leading-none mt-1 text-primary">{adherence.avg}%</p>
          <p className="text-xs text-muted-foreground mt-1">aderente (média 30 dias)</p>

          <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
            <Stat icon={ShieldCheck} label="Streak" value={`${adherence.streak} dias`} />
            <Stat
              icon={TrendingUp}
              label="Tendência"
              value={`${trend.kgPerWeek >= 0 ? "+" : ""}${trend.kgPerWeek} kg/sem`}
            />
            <Stat label="Treinos" value={`${trainedDays}/30 dias`} />
            <Stat label="FFMI" value={`${comp.ffmi}`} />
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
          <div className="flex items-center gap-2 text-muted-foreground mb-2">
            <CalendarClock className="h-3.5 w-3.5" />
            <span className="text-[10px] uppercase tracking-widest font-semibold">Previsão</span>
          </div>
          {!profile.targetWeight ? (
            <p className="text-[12px] text-muted-foreground">
              Defina seu peso-alvo em Metas para a app calcular sua data prevista.
            </p>
          ) : forecast?.reachable ? (
            <>
              <p className="text-[11px] text-muted-foreground">Meta</p>
              <p className="font-display text-2xl leading-none mt-0.5">{profile.targetWeight} kg</p>
              <p className="text-[11px] text-muted-foreground mt-2">Previsão</p>
              <p className="font-display text-3xl leading-none mt-0.5 text-primary">
                {forecast.eta!.toLocaleDateString("pt-BR")}
              </p>
              <p className="text-[10px] text-muted-foreground mt-1">
                ~{forecast.weeks} semanas no ritmo atual ({trend.kgPerWeek} kg/sem). Confiança{" "}
                {trend.confidenceLabel} · R²={trend.r2}.
              </p>
            </>
          ) : (
            <p className="text-[12px] text-state-warn">
              {forecast?.message ?? "Sem dados de tendência suficientes ainda."}
            </p>
          )}
        </div>

        <ProjecaoComposicao days={90} />
        <ProjecaoComposicao days={180} />
      </section>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
}: {
  icon?: typeof Compass;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg bg-secondary/50 px-2 py-1.5">
      <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
        {Icon && <Icon className="h-3 w-3" />}
        {label}
      </div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}
