import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  lastNDates,
  useWellness,
  useSessions,
  useWeightLogs,
  findExercise,
} from "@/lib/today-store";
import { recoveryScore, type DailyWellness } from "@/domain/recovery";
import { deloadMulti } from "@/domain/fatigue";
import { ChartTooltip, CHART_GRID_PROPS, CHART_AXIS_PROPS } from "@/components/ui/ChartTooltip";

type Metric = "recovery" | "sono" | "estresse" | "soreness" | "energia" | "rhr" | "deload";
type Period = 7 | 30 | 90;

const METRICS: { key: Metric; label: string }[] = [
  { key: "recovery", label: "Recovery" },
  { key: "sono", label: "Sono" },
  { key: "estresse", label: "Estresse" },
  { key: "soreness", label: "Dor musc." },
  { key: "energia", label: "Energia" },
  { key: "rhr", label: "RHR" },
  { key: "deload", label: "Deload" },
];

const PERIODS: { key: Period; label: string }[] = [
  { key: 7, label: "7d" },
  { key: 30, label: "30d" },
  { key: 90, label: "90d" },
];

const PRIMARY = "oklch(0.68 0.19 35)";
const GREEN = "oklch(0.7 0.18 145)";
const MUTED = "oklch(0.62 0.01 20)";

export function GraficoBemEstar() {
  const [metric, setMetric] = useState<Metric>("recovery");
  const [period, setPeriod] = useState<Period>(30);

  const wellness = useWellness();
  const sessions = useSessions();
  const logs = useWeightLogs();

  return (
    <div className="rounded-3xl border border-border bg-card p-4 shadow-card">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="font-display text-xl">Análise — bem-estar</h3>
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

      <div className="h-56 w-full" data-no-swipe>
        <Chart
          metric={metric}
          period={period}
          wellness={wellness}
          sessions={sessions}
          logs={logs}
        />
      </div>

      <Legend metric={metric} />
    </div>
  );
}

function dateLabel(iso: string) {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

function sliceWellness(wellness: DailyWellness[], dates: string[]) {
  const map = new Map(wellness.map((w) => [w.date, w]));
  return dates.map((d) => ({ date: d, label: dateLabel(d), w: map.get(d) ?? null }));
}

function Chart({
  metric,
  period,
  wellness,
  sessions,
  logs,
}: {
  metric: Metric;
  period: Period;
  wellness: DailyWellness[];
  sessions: ReturnType<typeof useSessions>;
  logs: ReturnType<typeof useWeightLogs>;
}) {
  const dates = lastNDates(period);
  const slice = sliceWellness(wellness, dates);

  // RECOVERY SCORE — janela móvel 7d
  if (metric === "recovery") {
    const data = slice.map((p, i) => {
      const windowStart = Math.max(0, i - 6);
      const win: DailyWellness[] = [];
      for (let j = windowStart; j <= i; j++) if (slice[j].w) win.push(slice[j].w as DailyWellness);
      const r = recoveryScore(win);
      return { label: p.label, score: r.insufficient ? null : r.score };
    });
    return (
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="recArea" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={PRIMARY} stopOpacity={0.5} />
              <stop offset="100%" stopColor={PRIMARY} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid {...CHART_GRID_PROPS} />
          <XAxis dataKey="label" {...CHART_AXIS_PROPS} interval="preserveStartEnd" />
          <YAxis domain={[0, 100]} tick={{ fontSize: 9, fill: MUTED }} />
          <ReferenceLine y={60} stroke="oklch(0.75 0.18 60)" strokeDasharray="3 3" />
          <Tooltip content={<ChartTooltip />} />
          <Area
            type="monotone"
            dataKey="score"
            stroke={PRIMARY}
            fill="url(#recArea)"
            strokeWidth={2}
            connectNulls
          />
        </AreaChart>
      </ResponsiveContainer>
    );
  }

  // SONO (horas)
  if (metric === "sono") {
    const data = slice.map((p) => ({ label: p.label, h: p.w?.sleepHours ?? null }));
    return (
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid {...CHART_GRID_PROPS} />
          <XAxis dataKey="label" {...CHART_AXIS_PROPS} interval="preserveStartEnd" />
          <YAxis domain={[0, 12]} tick={{ fontSize: 9, fill: MUTED }} />
          <ReferenceLine y={7.5} stroke={GREEN} strokeDasharray="3 3" />
          <Tooltip content={<ChartTooltip unit="h" />} />
          <Line
            type="monotone"
            dataKey="h"
            stroke={PRIMARY}
            strokeWidth={2}
            dot={{ r: 2 }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  // SUBJETIVOS 1-5 (estresse, soreness, energia)
  if (metric === "estresse" || metric === "soreness" || metric === "energia") {
    const key = metric === "estresse" ? "stress" : metric === "soreness" ? "soreness" : "energy";
    const color = metric === "energia" ? GREEN : PRIMARY;
    const data = slice.map((p) => ({
      label: p.label,
      v: p.w ? (p.w[key as keyof DailyWellness] as number) : null,
    }));
    return (
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid {...CHART_GRID_PROPS} />
          <XAxis dataKey="label" {...CHART_AXIS_PROPS} interval="preserveStartEnd" />
          <YAxis domain={[1, 5]} tick={{ fontSize: 9, fill: MUTED }} />
          <Tooltip content={<ChartTooltip unit="/5" />} />
          <Line
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={2}
            dot={{ r: 2 }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  // RHR
  if (metric === "rhr") {
    const data = slice.map((p) => ({ label: p.label, v: p.w?.restingHR ?? null }));
    const hasAny = data.some((d) => d.v !== null);
    if (!hasAny) {
      return (
        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
          Registre RHR no bem-estar para ver a curva.
        </div>
      );
    }
    return (
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid {...CHART_GRID_PROPS} />
          <XAxis dataKey="label" {...CHART_AXIS_PROPS} interval="preserveStartEnd" />
          <YAxis tick={{ fontSize: 9, fill: MUTED }} domain={["dataMin - 3", "dataMax + 3"]} />
          <Tooltip content={<ChartTooltip unit=" bpm" />} />
          <Line
            type="monotone"
            dataKey="v"
            stroke={PRIMARY}
            strokeWidth={2}
            dot={{ r: 2 }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  // DELOAD — marcadores acionados em janela móvel 10d (passo 3 dias)
  if (metric === "deload") {
    const step = 3;
    const data: { label: string; count: number }[] = [];
    for (let i = 9; i < dates.length; i += step) {
      const cutoff = new Date(dates[i]).getTime();
      const recentS = sessions.filter((s) => {
        const t = new Date(s.date).getTime();
        return t <= cutoff && t >= cutoff - 24 * 86400000;
      });
      const recentW = wellness.filter((w) => {
        const t = new Date(w.date).getTime();
        return t <= cutoff && t >= cutoff - 24 * 86400000;
      });
      const recentL = logs.filter((l) => {
        const t = new Date(l.date).getTime();
        return t <= cutoff && t >= cutoff - 24 * 86400000;
      });
      const r = deloadMulti(recentS, recentW, recentL, findExercise);
      data.push({ label: dateLabel(dates[i]), count: r.count });
    }
    if (data.length === 0) {
      return (
        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
          Sem dados suficientes para a janela escolhida.
        </div>
      );
    }
    return (
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="delArea" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="oklch(0.7 0.2 25)" stopOpacity={0.6} />
              <stop offset="100%" stopColor="oklch(0.7 0.2 25)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid {...CHART_GRID_PROPS} />
          <XAxis dataKey="label" {...CHART_AXIS_PROPS} interval="preserveStartEnd" />
          <YAxis domain={[0, 5]} tick={{ fontSize: 9, fill: MUTED }} />
          <ReferenceLine y={3} stroke="oklch(0.7 0.2 25)" strokeDasharray="3 3" />
          <Tooltip content={<ChartTooltip unit="/5" />} />
          <Area
            type="stepAfter"
            dataKey="count"
            stroke="oklch(0.7 0.2 25)"
            fill="url(#delArea)"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    );
  }

  return null;
}

function Legend({ metric }: { metric: Metric }) {
  const txt: Record<Metric, string> = {
    recovery: "Recovery Score 0–100 — média móvel 7d. Linha 60 = limiar de cautela.",
    sono: "Horas totais de sono. Linha 7.5h = alvo de referência.",
    estresse: "Estresse percebido 1–5 (1 mínimo, 5 severo).",
    soreness: "Dor muscular 1–5 (1 nenhuma, 5 severa).",
    energia: "Energia/disposição 1–5 (1 esgotado, 5 pico).",
    rhr: "Frequência cardíaca de repouso (bpm). Subir vs baseline = pior recuperação.",
    deload: "Marcadores de deload acionados em janela 10d (0–5). Linha 3 = deload sugerido.",
  };
  return <p className="mt-2 text-[10px] text-muted-foreground leading-snug">{txt[metric]}</p>;
}
