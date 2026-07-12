import { useState, useMemo } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import {
  addWeightLog,
  removeWeightLog,
  saveProfile,
  useProfile,
  useWeightLogs,
  todayStr,
} from "@/lib/today-store";
import { Activity, Plus, Trash2, X, TrendingUp } from "lucide-react";

interface Props {
  onClose: () => void;
}

type ChartView = "peso" | "bf" | "lbm";

export function BioimpedanciaQuickAdd({ onClose }: Props) {
  const profile = useProfile();
  const logs = useWeightLogs();

  const [weight, setWeight] = useState(String(profile.weight));
  const [bf, setBf] = useState(String(profile.currentBodyFat ?? ""));
  const [lbm, setLbm] = useState("");
  const [date, setDate] = useState(todayStr());
  const [showForm, setShowForm] = useState(false);
  const [chartView, setChartView] = useState<ChartView>("peso");

  // Logs com bf ordenados por data
  const sorted = useMemo(() => [...logs].sort((a, b) => a.date.localeCompare(b.date)), [logs]);

  // Dados para gráfico — inclui lbm estimado quando há bf
  const chartData = useMemo(
    () =>
      sorted.map((l) => {
        const fat = l.bodyFat != null ? (l.weight * l.bodyFat) / 100 : undefined;
        const lbmVal = fat != null ? Math.round((l.weight - fat) * 10) / 10 : undefined;
        return {
          date: l.date.slice(5), // MM-DD
          full: l.date,
          peso: l.weight,
          bf: l.bodyFat ?? null,
          lbm: lbmVal ?? null,
        };
      }),
    [sorted],
  );

  // Registros que têm BF (bioimpedância real)
  const bioLogs = sorted.filter((l) => l.bodyFat != null);

  const submit = () => {
    const w = parseFloat(weight);
    if (!w) return;
    const bfNum = bf ? parseFloat(bf) : undefined;

    // Se informou LBM diretamente, calcula o %BF a partir dele
    const lbmNum = lbm ? parseFloat(lbm) : undefined;
    const bfFromLbm = lbmNum && w ? parseFloat(((1 - lbmNum / w) * 100).toFixed(1)) : undefined;

    const finalBf = bfNum ?? bfFromLbm;

    addWeightLog(w, finalBf, date);
    saveProfile({
      ...profile,
      weight: w,
      currentBodyFat: finalBf ?? profile.currentBodyFat,
    });
    setShowForm(false);
    setWeight(String(w));
    setBf("");
    setLbm("");
  };

  const CHART_OPTS: { v: ChartView; label: string; color: string }[] = [
    { v: "peso", label: "Peso", color: "oklch(0.68 0.19 35)" },
    { v: "bf", label: "% Gordura", color: "oklch(0.62 0.20 25)" },
    { v: "lbm", label: "Massa magra", color: "oklch(0.72 0.17 155)" },
  ];

  const activeOpt = CHART_OPTS.find((o) => o.v === chartView)!;

  // Últimas métricas calculadas
  const lastLog = sorted[sorted.length - 1];
  const lastBf = lastLog?.bodyFat ?? profile.currentBodyFat;
  const lastLbm = lastLog
    ? lastBf != null
      ? Math.round((lastLog.weight - (lastLog.weight * lastBf) / 100) * 10) / 10
      : null
    : null;
  const lastFat =
    lastLog && lastBf != null ? Math.round(((lastLog.weight * lastBf) / 100) * 10) / 10 : null;

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10">
            <Activity className="h-4 w-4 text-primary" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
              Composição Corporal
            </p>
            <p className="text-sm font-semibold">Bioimpedância / Medição</p>
          </div>
        </div>
        <button onClick={onClose} className="text-muted-foreground p-1">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Resumo atual */}
      <div className="grid grid-cols-4 gap-1.5">
        {[
          { label: "Peso", value: `${lastLog?.weight ?? profile.weight}`, unit: "kg" },
          { label: "Gordura", value: lastBf != null ? `${lastBf}` : "—", unit: "%" },
          { label: "Massa magra", value: lastLbm != null ? `${lastLbm}` : "—", unit: "kg" },
          { label: "Fat mass", value: lastFat != null ? `${lastFat}` : "—", unit: "kg" },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-border bg-secondary/30 p-2 min-w-0"
          >
            <p className="text-[9px] uppercase tracking-widest text-muted-foreground truncate">
              {item.label}
            </p>
            <p className="font-display text-base leading-none mt-1 truncate">
              {item.value}
              <span className="text-[9px] text-muted-foreground ml-0.5">{item.unit}</span>
            </p>
          </div>
        ))}
      </div>

      {/* Gráfico */}
      {chartData.length > 1 && (
        <div>
          <div className="flex gap-1 mb-2">
            {CHART_OPTS.map((o) => (
              <button
                key={o.v}
                onClick={() => setChartView(o.v)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
                  chartView === o.v
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary/40 text-muted-foreground"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <div className="h-36" data-no-swipe>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                <CartesianGrid
                  stroke="oklch(0.28 0.005 20)"
                  strokeDasharray="2 4"
                  vertical={false}
                />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 9, fill: "oklch(0.62 0 0)" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 9, fill: "oklch(0.62 0 0)" }}
                  tickLine={false}
                  domain={["auto", "auto"]}
                />
                <Tooltip
                  contentStyle={{
                    background: "oklch(0.18 0 0)",
                    border: "1px solid oklch(0.3 0 0)",
                    borderRadius: 8,
                    fontSize: 11,
                  }}
                  labelStyle={{ color: "oklch(0.7 0 0)" }}
                />
                <Line
                  type="monotone"
                  dataKey={activeOpt.v}
                  stroke={activeOpt.color}
                  strokeWidth={2}
                  dot={{ r: 3, fill: activeOpt.color }}
                  connectNulls={false}
                  name={activeOpt.label}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[10px] text-muted-foreground text-center mt-1">
            {sorted.length} registro{sorted.length !== 1 ? "s" : ""} · {bioLogs.length} com %
            gordura
          </p>
        </div>
      )}

      {/* Histórico recente */}
      {sorted.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center gap-1">
            <TrendingUp className="h-3 w-3" /> Histórico recente
          </p>
          {sorted
            .slice(-5)
            .reverse()
            .map((log) => {
              const lbmVal =
                log.bodyFat != null
                  ? Math.round((log.weight - (log.weight * log.bodyFat) / 100) * 10) / 10
                  : null;
              return (
                <div
                  key={log.id}
                  className="flex items-center justify-between rounded-lg bg-secondary/30 px-3 py-1.5"
                >
                  <div>
                    <p className="text-xs font-semibold">{log.date}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {log.weight}kg
                      {log.bodyFat != null ? ` · ${log.bodyFat}% BF · ${lbmVal}kg MM` : ""}
                    </p>
                  </div>
                  <button
                    onClick={() => removeWeightLog(log.id)}
                    className="text-muted-foreground hover:text-destructive p-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
        </div>
      )}

      {/* Formulário */}
      {!showForm ? (
        <button
          onClick={() => setShowForm(true)}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-primary/40 py-2.5 text-xs text-primary active:bg-secondary/30"
        >
          <Plus className="h-3.5 w-3.5" /> Registrar nova medição
        </button>
      ) : (
        <div className="space-y-2.5 rounded-xl border border-primary/30 bg-secondary/20 p-3">
          <p className="text-[10px] uppercase tracking-wide font-semibold text-primary">
            Nova medição
          </p>

          {/* Data */}
          <label className="block text-[9px] uppercase tracking-wider text-muted-foreground">
            Data
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-0.5 w-full rounded-lg bg-background border border-border px-3 py-1.5 text-sm"
            />
          </label>

          <div className="grid grid-cols-3 gap-2">
            <label className="text-[9px] uppercase tracking-wider text-muted-foreground">
              Peso (kg)
              <input
                type="number"
                inputMode="decimal"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="mt-0.5 w-full rounded-lg bg-background border border-border px-2 py-1.5 text-sm"
              />
            </label>
            <label className="text-[9px] uppercase tracking-wider text-muted-foreground">
              % Gordura
              <input
                type="number"
                inputMode="decimal"
                placeholder="ex: 15.2"
                value={bf}
                onChange={(e) => setBf(e.target.value)}
                className="mt-0.5 w-full rounded-lg bg-background border border-border px-2 py-1.5 text-sm"
              />
            </label>
            <label className="text-[9px] uppercase tracking-wider text-muted-foreground">
              Massa magra
              <input
                type="number"
                inputMode="decimal"
                placeholder="kg"
                value={lbm}
                onChange={(e) => setLbm(e.target.value)}
                className="mt-0.5 w-full rounded-lg bg-background border border-border px-2 py-1.5 text-sm"
              />
            </label>
          </div>

          <p className="text-[9px] text-muted-foreground">
            Informe % gordura <strong>ou</strong> massa magra (kg) — o outro é calculado
            automaticamente.
          </p>

          <div className="flex gap-2">
            <button
              onClick={submit}
              className="flex-1 rounded-lg bg-ember px-3 py-2 text-xs font-semibold text-primary-foreground shadow-ember active:scale-95"
            >
              Salvar
            </button>
            <button
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
