import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  avgDailyKcal,
  calcTargets,
  exercises,
  kcalByDay,
  lastNDates,
  MICRO_DEFS,
  maxLoadOverTime,
  sumMacros,
  sumMicros,
  useMeals,
  useProfile,
  useSessions,
  useWeightLogs,
  volumeByGroup,
} from "@/lib/today-store";
import { lbmBoer, projectWeightHall } from "@/lib/science";
import { ewmaFromLogs, volatilityScore } from "@/domain/statistics";

type Metric = "peso" | "bf" | "kcal" | "prot" | "volume" | "carga" | "micros" | "composicao";
type Period = 7 | 30 | 90 | 365;

const METRICS: { key: Metric; label: string }[] = [
  { key: "peso", label: "Peso" },
  { key: "bf", label: "%BF" },
  { key: "kcal", label: "Kcal" },
  { key: "prot", label: "Proteína" },
  { key: "volume", label: "Volume" },
  { key: "carga", label: "Cargas" },
  { key: "micros", label: "Micros" },
  { key: "composicao", label: "Composição" },
];

const PERIODS: { key: Period; label: string }[] = [
  { key: 7, label: "7d" },
  { key: 30, label: "30d" },
  { key: 90, label: "90d" },
  { key: 365, label: "1a" },
];

export function GraficoAdaptativo() {
  const [metric, setMetric] = useState<Metric>("peso");
  const [period, setPeriod] = useState<Period>(30);
  const [exerciseId, setExerciseId] = useState<string>(exercises[0].id);

  const meals = useMeals();
  const sessions = useSessions();
  const logs = useWeightLogs();
  const profile = useProfile();
  const targets = calcTargets(profile);

  return (
    <div className="rounded-3xl border border-border bg-card p-4 shadow-card">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="font-display text-xl">Análise</h3>
        <div className="flex gap-1 rounded-full bg-secondary p-0.5">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              onClick={() => setPeriod(p.key)}
              className={`px-2 py-0.5 text-[10px] font-semibold rounded-full transition ${
                period === p.key ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="-mx-1 flex gap-1 overflow-x-auto pb-2 scrollbar-none mb-2">
        {METRICS.map((m) => (
          <button
            key={m.key}
            onClick={() => setMetric(m.key)}
            className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider transition ${
              metric === m.key
                ? "border-primary bg-primary/15 text-primary shadow-ember"
                : "border-border bg-secondary/50 text-muted-foreground"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {metric === "carga" && (
        <select
          value={exerciseId}
          onChange={(e) => setExerciseId(e.target.value)}
          className="mb-2 w-full rounded-lg bg-secondary px-2 py-1 text-xs"
        >
          {exercises.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
      )}

      <div className="h-56 w-full" data-no-swipe>
        <Chart
          metric={metric}
          period={period}
          exerciseId={exerciseId}
          meals={meals}
          sessions={sessions}
          logs={logs}
          profile={profile}
          targets={targets}
        />
      </div>
    </div>
  );
}

function Chart({
  metric,
  period,
  exerciseId,
  meals,
  sessions,
  logs,
  profile,
  targets,
}: {
  metric: Metric;
  period: Period;
  exerciseId: string;
  meals: ReturnType<typeof useMeals>;
  sessions: ReturnType<typeof useSessions>;
  logs: ReturnType<typeof useWeightLogs>;
  profile: ReturnType<typeof useProfile>;
  targets: ReturnType<typeof calcTargets>;
}) {
  const PRIMARY = "oklch(0.68 0.19 35)";
  const SECONDARY = "oklch(0.7 0.18 145)";
  const MUTED = "oklch(0.62 0.01 20)";

  // PESO ----------
  if (metric === "peso") {
    const dates = lastNDates(period);
    const logsByDate = new Map(logs.map((l) => [l.date, l.weight]));
    // EWMA + banda de confiança (1σ) sobre série bruta.
    const ewma = ewmaFromLogs(logs, period, 0.1);
    const sigma = volatilityScore(ewma);
    const ewmaByDate = new Map(ewma.map((p) => [p.date ?? "", p.ewma]));
    const avgKcal = avgDailyKcal(meals, 14) || targets.kcal;
    const activityFactor = targets.tdee / Math.max(1, targets.bmr);
    const proj = projectWeightHall({
      startWeight: profile.weight,
      height: profile.height,
      age: profile.age,
      sex: profile.sex,
      activityFactor,
      intakeKcal: avgKcal,
      days: period,
      bodyFatPct: profile.currentBodyFat,
    });
    const projByOffset = new Map(proj.map((p) => [p.day, p.weight]));
    const data = dates.map((d, i) => {
      const offsetFromToday = i - (dates.length - 1);
      const real = logsByDate.get(d);
      const projected = offsetFromToday >= 0 ? projByOffset.get(offsetFromToday) : undefined;
      const smooth = ewmaByDate.get(d);
      return {
        date: d.slice(5),
        real,
        suavizado: smooth,
        banda: smooth !== undefined ? [smooth - sigma, smooth + sigma] : undefined,
        projetado: projected,
        meta: profile.targetWeight,
      };
    });

    return (
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="oklch(0.28 0.005 20)" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="date" tick={{ fill: MUTED, fontSize: 10 }} />
          <YAxis domain={["auto", "auto"]} tick={{ fill: MUTED, fontSize: 10 }} />
          <Tooltip
            contentStyle={{
              background: "oklch(0.18 0.004 20)",
              border: "1px solid oklch(0.26 0.005 20)",
              borderRadius: 8,
              fontSize: 11,
            }}
          />
          {profile.targetWeight && (
            <ReferenceLine y={profile.targetWeight} stroke={SECONDARY} strokeDasharray="4 4" />
          )}
          <Line
            type="monotone"
            dataKey="real"
            stroke={PRIMARY}
            strokeWidth={2.5}
            dot={{ r: 3, fill: PRIMARY }}
            connectNulls
          />
          <Line
            type="monotone"
            dataKey="suavizado"
            stroke={SECONDARY}
            strokeWidth={2}
            dot={false}
            connectNulls
          />
          <Line
            type="monotone"
            dataKey="projetado"
            stroke={MUTED}
            strokeWidth={2}
            strokeDasharray="4 4"
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  // %BF ----------
  // Mesmo padrão da aba Peso (real + EWMA suavizado + meta), sobre
  // WeightLog.bodyFat — já salvo a cada pesagem em BioimpedanciaQuickAdd /
  // RegistroPeso, reaproveitado aqui em vez de criar série nova.
  if (metric === "bf") {
    const dates = lastNDates(period);
    const logsByDate = new Map(
      logs.filter((l) => l.bodyFat !== undefined).map((l) => [l.date, l.bodyFat]),
    );
    const bfLogs = logs
      .filter((l) => l.bodyFat !== undefined)
      .map((l) => ({ ...l, weight: l.bodyFat as number }));
    const ewma = ewmaFromLogs(bfLogs, period, 0.1);
    const ewmaByDate = new Map(ewma.map((p) => [p.date ?? "", p.ewma]));
    const data = dates.map((d) => ({
      date: d.slice(5),
      real: logsByDate.get(d),
      suavizado: ewmaByDate.get(d),
    }));

    if (bfLogs.length === 0) {
      return (
        <div className="flex h-full items-center justify-center text-xs text-muted-foreground text-center px-4">
          Sem registros de %BF ainda. Registre pela bioimpedância em "Corpo" pra ver o gráfico.
        </div>
      );
    }

    return (
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="oklch(0.28 0.005 20)" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="date" tick={{ fill: MUTED, fontSize: 10 }} />
          <YAxis domain={["auto", "auto"]} tick={{ fill: MUTED, fontSize: 10 }} />
          <Tooltip
            contentStyle={{
              background: "oklch(0.18 0.004 20)",
              border: "1px solid oklch(0.26 0.005 20)",
              borderRadius: 8,
              fontSize: 11,
            }}
          />
          {profile.targetBodyFat && (
            <ReferenceLine y={profile.targetBodyFat} stroke={SECONDARY} strokeDasharray="4 4" />
          )}
          <Line
            type="monotone"
            dataKey="real"
            stroke={PRIMARY}
            strokeWidth={2.5}
            dot={{ r: 3, fill: PRIMARY }}
            connectNulls
          />
          <Line
            type="monotone"
            dataKey="suavizado"
            stroke={SECONDARY}
            strokeWidth={2}
            dot={false}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  // KCAL / PROT ----------
  if (metric === "kcal" || metric === "prot") {
    const dates = lastNDates(period);
    const data = kcalByDay(meals, dates).map((d) => ({
      date: d.date.slice(5),
      v: Math.round(metric === "kcal" ? d.kcal : d.prot),
    }));
    const target = metric === "kcal" ? targets.kcal : targets.prot;
    return (
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="oklch(0.28 0.005 20)" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="date" tick={{ fill: MUTED, fontSize: 10 }} />
          <YAxis tick={{ fill: MUTED, fontSize: 10 }} />
          <Tooltip
            contentStyle={{
              background: "oklch(0.18 0.004 20)",
              border: "1px solid oklch(0.26 0.005 20)",
              borderRadius: 8,
              fontSize: 11,
            }}
          />
          <ReferenceLine y={target} stroke={SECONDARY} strokeDasharray="4 4" />
          <Bar dataKey="v" radius={[6, 6, 0, 0]}>
            {data.map((d, i) => (
              <Cell key={i} fill={d.v >= target * 0.9 && d.v <= target * 1.1 ? PRIMARY : MUTED} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }

  // VOLUME ----------
  if (metric === "volume") {
    const data = volumeByGroup(sessions, period).sort((a, b) => b.volume - a.volume);
    return (
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
          <CartesianGrid stroke="oklch(0.28 0.005 20)" strokeDasharray="2 4" vertical={false} />
          <XAxis type="number" tick={{ fill: MUTED, fontSize: 10 }} />
          <YAxis dataKey="group" type="category" tick={{ fill: MUTED, fontSize: 10 }} width={70} />
          <Tooltip
            contentStyle={{
              background: "oklch(0.18 0.004 20)",
              border: "1px solid oklch(0.26 0.005 20)",
              borderRadius: 8,
              fontSize: 11,
            }}
          />
          <Bar dataKey="volume" fill={PRIMARY} radius={[0, 6, 6, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  // CARGA ----------
  if (metric === "carga") {
    const data = maxLoadOverTime(sessions, exerciseId).map((d) => ({
      date: d.date.slice(5),
      carga: d.carga,
    }));
    return (
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="oklch(0.28 0.005 20)" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="date" tick={{ fill: MUTED, fontSize: 10 }} />
          <YAxis tick={{ fill: MUTED, fontSize: 10 }} />
          <Tooltip
            contentStyle={{
              background: "oklch(0.18 0.004 20)",
              border: "1px solid oklch(0.26 0.005 20)",
              borderRadius: 8,
              fontSize: 11,
            }}
          />
          <Line type="monotone" dataKey="carga" stroke={PRIMARY} strokeWidth={2.5} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  // MICROS ----------
  if (metric === "micros") {
    const today = new Date().toISOString().slice(0, 10);
    const todaysMeals = meals.filter((m) => m.date === today);
    const totals = sumMicros(todaysMeals);
    const data = MICRO_DEFS.map((d) => {
      const rda = profile.sex === "m" ? d.rda_m : d.rda_f;
      const v = totals[d.key] ?? 0;
      return {
        label: d.label,
        pct: rda > 0 ? Math.min(150, Math.round((v / rda) * 100)) : 0,
      };
    });
    return (
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="oklch(0.28 0.005 20)" strokeDasharray="2 4" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: MUTED, fontSize: 9 }}
            interval={0}
            angle={-35}
            textAnchor="end"
            height={50}
          />
          <YAxis tick={{ fill: MUTED, fontSize: 10 }} />
          <Tooltip
            formatter={(v: number) => `${v}% RDA`}
            contentStyle={{
              background: "oklch(0.18 0.004 20)",
              border: "1px solid oklch(0.26 0.005 20)",
              borderRadius: 8,
              fontSize: 11,
            }}
          />
          <ReferenceLine y={100} stroke={SECONDARY} strokeDasharray="4 4" />
          <Bar dataKey="pct" radius={[4, 4, 0, 0]}>
            {data.map((d, i) => (
              <Cell key={i} fill={d.pct >= 100 ? SECONDARY : d.pct >= 60 ? PRIMARY : MUTED} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }

  // COMPOSIÇÃO ----------
  // Massa magra estimada (Boer) ao longo da projeção Hall.
  const avgKcal = avgDailyKcal(meals, 14) || targets.kcal;
  const activityFactor = targets.tdee / Math.max(1, targets.bmr);
  const proj = projectWeightHall({
    startWeight: profile.weight,
    height: profile.height,
    age: profile.age,
    sex: profile.sex,
    activityFactor,
    intakeKcal: avgKcal,
    days: period,
    bodyFatPct: profile.currentBodyFat,
  });
  const data = proj
    .filter((_, i) => i % Math.max(1, Math.floor(proj.length / 30)) === 0)
    .map((p) => ({
      day: `+${p.day}d`,
      lbm: Math.round(lbmBoer(p.weight, profile.height, profile.sex) * 10) / 10,
      peso: p.weight,
    }));
  return (
    <ResponsiveContainer>
      <AreaChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid stroke="oklch(0.28 0.005 20)" strokeDasharray="2 4" vertical={false} />
        <XAxis dataKey="day" tick={{ fill: MUTED, fontSize: 10 }} />
        <YAxis domain={["auto", "auto"]} tick={{ fill: MUTED, fontSize: 10 }} />
        <Tooltip
          contentStyle={{
            background: "oklch(0.18 0.004 20)",
            border: "1px solid oklch(0.26 0.005 20)",
            borderRadius: 8,
            fontSize: 11,
          }}
        />
        <Area type="monotone" dataKey="peso" stroke={MUTED} fill="oklch(0.22 0.005 20)" />
        <Area type="monotone" dataKey="lbm" stroke={SECONDARY} fill="oklch(0.7 0.18 145 / 0.2)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}
