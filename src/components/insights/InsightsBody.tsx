import { Brain, Info, AlertTriangle } from "lucide-react";
import {
  avgDailyKcal,
  calcTargets,
  sumMacros,
  useMeals,
  useProfile,
  useSessions,
  useWeightLogs,
  useWellness,
  useCycleLogs,
  todayStr,
  findExercise,
} from "@/lib/today-store";
import { computeWeeklyAdjust } from "@/lib/science";
import { weightTrend } from "@/domain/statistics";
import {
  explainAdjustment,
  explainPlateau,
  explainRecoveryState,
  explainWeightSpike,
  MODEL_LIMITATIONS,
  type Explanation,
} from "@/domain/projections";
import { deloadContextual, systemicFatigue } from "@/domain/fatigue";
import { dynamicMRVAll, strengthIndexByGroup } from "@/domain/training";
import { PHASE_LABEL } from "@/domain/composition";
import { redSAssessment, volumeLoadTrainingKcal, cyclePhaseFromLogs } from "@/domain/physiology";
import { useDecisionEngine } from "@/lib/useDecisionEngine";
import { InsightsNarrative } from "@/components/insights/InsightsNarrative";

export function InsightsBody() {
  const profile = useProfile();
  const logs = useWeightLogs();
  const sessions = useSessions();
  const meals = useMeals();
  const wellness = useWellness();
  const cycleLogs = useCycleLogs();
  const cycleIrregular =
    profile.sex === "f"
      ? cyclePhaseFromLogs(
          cycleLogs.map((c) => c.date),
          todayStr(),
        ).irregular
      : false;
  const targets = calcTargets(profile);
  const trend = weightTrend(logs, 21);
  const adj = computeWeeklyAdjust(profile, logs, profile.targetDate);
  const intake = avgDailyKcal(meals, 7) || targets.kcal;

  const engine = useDecisionEngine();
  const { recompSignal, phase: phaseInfo, deload: deloadMx } = engine;

  const strengthIndex = strengthIndexByGroup(sessions, findExercise);

  const deloads = deloadContextual(sessions, findExercise, 4);
  const fatigueSeries = systemicFatigue(sessions, 6);
  const last7Wellness = wellness.filter(
    (w) => Date.now() - new Date(w.date).getTime() <= 7 * 86_400_000,
  );
  const mrvDyn = dynamicMRVAll(profile, last7Wellness);

  const explanations: (Explanation | null)[] = [
    adj
      ? explainAdjustment({
          profile,
          trendKgWeek: adj.trendKgPerWeek,
          targetKgWeek: adj.targetKgPerWeek,
          kcalDelta: adj.suggestedKcalDelta,
        })
      : null,
    explainWeightSpike(logs),
    explainPlateau(logs),
    explainRecoveryState({ profile, sessions, intakeKcal: intake, resolveExercise: findExercise }),
  ];

  const bf = profile.currentBodyFat ?? (profile.sex === "m" ? 20 : 28);
  const lbm = profile.weight * (1 - bf / 100);
  const last7Sess = sessions.filter((s) => Date.now() - new Date(s.date).getTime() <= 7 * 86400000);
  const exKcalDay = volumeLoadTrainingKcal(last7Sess) / 7;
  const weeklyHours = last7Sess.length * 0.75;

  const trainingDates = new Set(last7Sess.map((s) => s.date));
  const trainingDayCarbs: number[] = [];
  trainingDates.forEach((d) => {
    const carbs = meals
      .filter((m) => m.date === d)
      .reduce((acc, m) => {
        const f = sumMacros([m]);
        return acc + f.carb;
      }, 0);
    if (carbs > 0) trainingDayCarbs.push(carbs);
  });
  const avgCarbsTrainDay = trainingDayCarbs.length
    ? trainingDayCarbs.reduce((a, b) => a + b, 0) / trainingDayCarbs.length
    : 0;
  const carbsGPerKg =
    avgCarbsTrainDay > 0
      ? Math.round((avgCarbsTrainDay / Math.max(1, profile.weight)) * 10) / 10
      : undefined;

  const weeksInLowEA = (() => {
    let count = 0;
    const now = Date.now();
    for (let w = 0; w < 12; w++) {
      const end = now - w * 7 * 86400000;
      const start = end - 7 * 86400000;
      const weekMeals = meals.filter((m) => {
        const t = new Date(m.date).getTime();
        return t >= start && t < end;
      });
      const weekSess = sessions.filter((s) => {
        const t = new Date(s.date).getTime();
        return t >= start && t < end;
      });
      if (weekMeals.length === 0) break;
      const intakeWk = sumMacros(weekMeals).kcal / 7;
      const exKcalWk = volumeLoadTrainingKcal(weekSess) / 7;
      const eaWk = (intakeWk - exKcalWk) / Math.max(1, lbm);
      if (eaWk < 30) count++;
      else break;
    }
    return count > 0 ? count : undefined;
  })();

  const reds = redSAssessment({
    intakeKcal: intake,
    exerciseKcal: exKcalDay,
    lbmKg: lbm,
    weeklyTrainingHours: weeklyHours,
    carbsGPerKg,
    weeksInLowEA,
    cycleIrregular,
  });

  return (
    <div className="space-y-3">
      <InsightsNarrative />

      <Card>
        <CardHeader title="Estado fisiológico" />
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <Stat
            label="Tendência"
            value={`${trend.kgPerWeek >= 0 ? "+" : ""}${trend.kgPerWeek} kg/sem`}
          />
          <Stat label="Confiança" value={trend.confidenceLabel} />
          <Stat label="σ resíduo" value={`${trend.volatility} kg`} />
          <Stat label="R²" value={`${trend.r2}`} />
        </div>
      </Card>

      {explanations.filter(Boolean).map((e, i) => (
        <ExplanationCard key={i} explanation={e!} />
      ))}

      <Card>
        <CardHeader title="Performance por grupo (21d vs 30d antes)" />
        {strengthIndex.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            Registre treinos com RIR pra ver evolução por grupo.
          </p>
        ) : (
          <ul className="space-y-1">
            {strengthIndex.map((s) => {
              const sign = s.deltaPct > 0 ? "+" : "";
              const tone =
                s.trend === "subindo"
                  ? "text-state-good"
                  : s.trend === "descendo"
                    ? "text-destructive"
                    : "text-muted-foreground";
              return (
                <li
                  key={s.group}
                  className="flex items-center justify-between rounded-lg bg-secondary/50 px-2 py-1.5 text-[11px]"
                >
                  <span className="font-semibold">{s.group}</span>
                  <span className="text-muted-foreground">e1RM {s.current || "—"} kg</span>
                  <span className={`font-semibold ${tone}`}>
                    {s.trend === "inicial" ? "—" : `${sign}${s.deltaPct}%`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {recompSignal.detected && (
        <Card>
          <CardHeader title="Recomposição corporal detectada" />
          <div
            className={`rounded-xl border px-3 py-2 mb-2 ${
              recompSignal.confidence === "alta"
                ? "border-state-good/30 bg-state-good/5"
                : "border-state-warn/30 bg-state-warn/5"
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span
                className={`text-xs font-semibold ${
                  recompSignal.confidence === "alta" ? "text-state-good" : "text-state-warn"
                }`}
              >
                Confiança: {recompSignal.confidence}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {recompSignal.message}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Stat
              label="Δ Peso/sem"
              value={`${recompSignal.weightDeltaKgWeek >= 0 ? "+" : ""}${recompSignal.weightDeltaKgWeek} kg`}
            />
            <Stat
              label="Δ Cintura/sem"
              value={`${recompSignal.waistDeltaCmWeek >= 0 ? "+" : ""}${recompSignal.waistDeltaCmWeek} cm`}
            />
            <Stat
              label="Δ Braço/sem"
              value={`${recompSignal.armDeltaCmWeek >= 0 ? "+" : ""}${recompSignal.armDeltaCmWeek} cm`}
            />
          </div>
          <p className="text-[10px] text-muted-foreground mt-2">
            Ref: Barakat 2020 (JSCR) — peso estável + cintura↓ + músculo↑
          </p>
        </Card>
      )}

      <Card>
        <CardHeader title="Fase detectada (peso × força × medidas)" />
        {phaseInfo.phase === "indeterminada" ? (
          <p className="text-[12px] text-muted-foreground leading-relaxed">{phaseInfo.reason}</p>
        ) : (
          <>
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-display text-lg leading-tight">{PHASE_LABEL[phaseInfo.phase]}</h3>
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                confiança {phaseInfo.confidence}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">{phaseInfo.reason}</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Stat
                label="Peso"
                value={`${phaseInfo.weightKgPerWeek >= 0 ? "+" : ""}${phaseInfo.weightKgPerWeek} kg/sem`}
              />
              <Stat
                label="Força (média)"
                value={`${phaseInfo.strengthDeltaPct >= 0 ? "+" : ""}${phaseInfo.strengthDeltaPct}%`}
              />
            </div>
          </>
        )}
      </Card>

      <Card>
        <CardHeader title="RED-S — IOC 2023" />
        <div className="flex items-center justify-between mb-1">
          <span className="text-[12px] font-semibold">EA = {reds.ea} kcal/kg LBM/dia</span>
          <RedsBadge zone={reds.zone} />
        </div>
        <p className="text-[11px] text-muted-foreground">{reds.message}</p>
        {reds.modifiers.length > 0 && (
          <p className="text-[10px] text-state-warn mt-1">
            Modificadores: {reds.modifiers.join(" · ")}
          </p>
        )}
        {reds.baseZone !== reds.zone && (
          <p className="text-[10px] text-muted-foreground/70 mt-1">
            Zona base: {reds.baseZone} → ajustada por modificadores.
          </p>
        )}
      </Card>

      <Card>
        <CardHeader title="Deload — análise multi-marcador" icon={AlertTriangle} />
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[12px] font-semibold">{deloadMx.count}/5 marcadores acionados</span>
          <DeloadBadge rec={deloadMx.recommendation} />
        </div>
        <p className="text-[11px] text-muted-foreground mb-2">{deloadMx.summary}</p>
        <ul className="space-y-1">
          {deloadMx.markers.map((m) => (
            <li
              key={m.id}
              className="flex items-center justify-between rounded-lg bg-secondary/50 px-2 py-1.5 text-[11px]"
            >
              <span
                className={m.triggered ? "font-semibold text-destructive" : "text-muted-foreground"}
              >
                {m.triggered ? "● " : "○ "}
                {m.label}
              </span>
              <span className="text-muted-foreground">{m.detail}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader title="MRV dinâmico (ajustado ao contexto)" />
        <p className="text-[11px] text-muted-foreground mb-2">
          Limite máximo recuperável por grupo, ajustado por fase, sono, estresse e idade.
        </p>
        <ul className="space-y-1">
          {mrvDyn.map((m) => (
            <li
              key={m.group}
              className="flex items-center justify-between rounded-lg bg-secondary/50 px-2 py-1.5 text-[11px]"
            >
              <span className="font-semibold">{m.group}</span>
              <span className="text-muted-foreground">
                {m.adjustedMRV} sets
                {m.deltaPct !== 0 && (
                  <span className={m.deltaPct < 0 ? "text-state-warn ml-1" : "ml-1"}>
                    ({m.deltaPct > 0 ? "+" : ""}
                    {m.deltaPct}%)
                  </span>
                )}
              </span>
              <span className="text-[9px] text-muted-foreground/80 max-w-[40%] text-right">
                {m.reasons.length ? m.reasons.join(" · ") : "base"}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader title="Recuperação por grupo" />
        {deloads.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            Sem dados de treino nas últimas 4 semanas.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {deloads.map((d) => (
              <li
                key={d.group}
                className="flex items-center justify-between rounded-lg bg-secondary/50 px-2 py-1.5 text-[11px]"
              >
                <span className="font-semibold">{d.group}</span>
                <span className="text-muted-foreground">
                  {d.hardSetsWeek} hard sets · {d.zone.replace("_", "–")}
                </span>
                <Badge rec={d.recommendation} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Fadiga sistêmica (6 sem)" />
        <div className="grid grid-cols-6 gap-1">
          {fatigueSeries.map((p) => {
            const max = Math.max(1, ...fatigueSeries.map((x) => x.hardSets));
            const h = (p.hardSets / max) * 64;
            return (
              <div key={p.weekLabel} className="flex flex-col items-center gap-1">
                <div
                  className="w-full rounded-sm bg-primary/70"
                  style={{ height: `${Math.max(2, h)}px` }}
                  title={`${p.hardSets} hard sets · RPE médio ${p.avgRpe}`}
                />
                <span className="text-[9px] text-muted-foreground">{p.weekLabel}</span>
              </div>
            );
          })}
        </div>
      </Card>

      <Card>
        <CardHeader title="Limites do modelo" icon={Info} />
        <ul className="space-y-2 text-[11px]">
          {MODEL_LIMITATIONS.map((l) => (
            <li key={l.topic}>
              <b className="text-foreground">{l.topic}.</b>{" "}
              <span className="text-muted-foreground">{l.detail}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-border bg-card p-4 shadow-card">{children}</div>;
}

function CardHeader({ title, icon: Icon = Brain }: { title: string; icon?: typeof Brain }) {
  return (
    <div className="mb-2 flex items-center gap-2 text-muted-foreground">
      <Icon className="h-3.5 w-3.5" />
      <span className="text-[10px] uppercase tracking-widest font-semibold">{title}</span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-secondary/50 px-2 py-1.5">
      <div className="text-[10px] text-muted-foreground">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}

function ExplanationCard({ explanation }: { explanation: Explanation }) {
  const confColor =
    explanation.confidence === "alta"
      ? "text-state-good"
      : explanation.confidence === "média"
        ? "text-state-warn"
        : "text-muted-foreground";
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-display text-base leading-tight">{explanation.title}</h3>
        {explanation.confidence && (
          <span className={`text-[10px] uppercase tracking-wider font-semibold ${confColor}`}>
            {explanation.confidence}
          </span>
        )}
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">{explanation.body}</p>
      <p className="mt-2 text-[10px] uppercase tracking-wider text-muted-foreground/70">
        Fonte: {explanation.source}
      </p>
    </Card>
  );
}

function Badge({ rec }: { rec: "deload" | "atencao" | "manter" | "subir" }) {
  const map = {
    deload: "bg-state-alert/15 text-state-alert",
    atencao: "bg-state-warn/15 text-state-warn",
    manter: "bg-secondary text-muted-foreground",
    subir: "bg-primary/15 text-primary",
  } as const;
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[9px] uppercase tracking-wider font-semibold ${map[rec]}`}
    >
      {rec}
    </span>
  );
}

function DeloadBadge({
  rec,
}: {
  rec: "treinar_normal" | "monitorar" | "deload_sugerido" | "deload_forte";
}) {
  const map = {
    treinar_normal: { cls: "bg-state-good/15 text-state-good", label: "Treinar normal" },
    monitorar: { cls: "bg-state-warn/15 text-state-warn", label: "Monitorar" },
    deload_sugerido: { cls: "bg-state-alert/15 text-state-alert", label: "Deload sugerido" },
    deload_forte: { cls: "bg-destructive/15 text-destructive", label: "Deload forte" },
  } as const;
  const v = map[rec];
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[9px] uppercase tracking-wider font-semibold ${v.cls}`}
    >
      {v.label}
    </span>
  );
}

function RedsBadge({ zone }: { zone: "adequado" | "atencao" | "risco" | "alto_risco" }) {
  const map = {
    adequado: { cls: "bg-state-good/15 text-state-good", label: "Adequado" },
    atencao: { cls: "bg-state-warn/15 text-state-warn", label: "Atenção" },
    risco: { cls: "bg-state-alert/15 text-state-alert", label: "Risco" },
    alto_risco: { cls: "bg-destructive/15 text-destructive", label: "Alto risco" },
  } as const;
  const v = map[zone];
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[9px] uppercase tracking-wider font-semibold ${v.cls}`}
    >
      {v.label}
    </span>
  );
}
