import { useMemo, useState } from "react";
import {
  MEASUREMENT_DEFS,
  type MeasurementEntry,
  type MeasurementKey,
  addMeasurement,
  removeMeasurement,
  useMeasurements,
  useProfile,
  useWeightLogs,
} from "@/lib/today-store";
import {
  Ruler,
  Plus,
  Trash2,
  TrendingUp,
  TrendingDown,
  Minus,
  Activity,
  AlertTriangle,
} from "lucide-react";
import { fmtDate } from "@/lib/utils";
import {
  navyBodyFat,
  calcWHR,
  calcWHtR,
  detectRecomposition,
} from "@/domain/composition/navyMethod";
import { weightTrend, linearSlope } from "@/domain/statistics";

function latestOf(entries: MeasurementEntry[], key: MeasurementKey): number | undefined {
  return entries.filter((e) => e.key === key).sort((a, b) => b.date.localeCompare(a.date))[0]?.cm;
}

/** Slope linear simples (cm/semana) de uma lista de medidas. */
function slopePerWeek(entries: MeasurementEntry[]): number {
  if (entries.length < 2) return 0;
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const t0 = new Date(sorted[0].date).getTime();
  const points = sorted.map((e) => ({ x: (new Date(e.date).getTime() - t0) / 86400000, y: e.cm }));
  return linearSlope(points).slope * 7;
}

export function Circunferencias() {
  const entries = useMeasurements();
  const profile = useProfile();
  const weightLogs = useWeightLogs();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState<MeasurementKey>("cintura");
  const [cm, setCm] = useState("");

  // Agrupa por key e calcula último + delta vs anterior.
  const summary = useMemo(() => {
    const byKey = new Map<MeasurementKey, MeasurementEntry[]>();
    for (const e of entries) {
      const arr = byKey.get(e.key) ?? [];
      arr.push(e);
      byKey.set(e.key, arr);
    }
    return MEASUREMENT_DEFS.map((def) => {
      const list = (byKey.get(def.key) ?? []).slice().sort((a, b) => a.date.localeCompare(b.date));
      const last = list[list.length - 1];
      const prev = list[list.length - 2];
      const delta = last && prev ? last.cm - prev.cm : null;
      return { def, last, delta, count: list.length };
    });
  }, [entries]);

  // Navy Method + WHR + WHtR
  const bodyMetrics = useMemo(() => {
    const cintura = latestOf(entries, "cintura");
    const pescoco = latestOf(entries, "pescoco");
    const quadril = latestOf(entries, "quadril");
    if (!cintura || !pescoco) return null;

    const navy = navyBodyFat({
      sex: profile.sex,
      heightCm: profile.height,
      waistCm: cintura,
      neckCm: pescoco,
      hipCm: quadril,
      weightKg: profile.weight,
    });
    const whr = quadril ? calcWHR(cintura, quadril, profile.sex) : null;
    const whtr = calcWHtR(cintura, profile.height);
    return { navy, whr, whtr };
  }, [entries, profile]);

  // Detecção de recomposição
  const recomp = useMemo(() => {
    const waistEntries = entries.filter((e) => e.key === "cintura");
    const armEntries = entries.filter((e) => e.key === "biceps_d" || e.key === "biceps_e");
    if (waistEntries.length < 2 || weightLogs.length < 4) return null;
    const trend = weightTrend(weightLogs, 28);
    const waistSlope = slopePerWeek(waistEntries);
    const armSlope = slopePerWeek(armEntries);
    return detectRecomposition({
      weightKgPerWeek: trend.kgPerWeek,
      waistCmPerWeek: waistSlope,
      armCmPerWeek: armSlope,
      measurementPoints: Math.min(waistEntries.length, weightLogs.length),
    });
  }, [entries, weightLogs]);

  const submit = () => {
    const value = parseFloat(cm.replace(",", "."));
    if (!Number.isFinite(value) || value <= 0) return;
    addMeasurement(key, value);
    setCm("");
  };

  const riskColor = (risk: string) =>
    risk === "baixo"
      ? "text-state-good"
      : risk === "moderado"
        ? "text-state-warn"
        : "text-state-alert";

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember shadow-ember">
            <Ruler className="h-5 w-5 text-primary-foreground" />
          </span>
          <div>
            <h2 className="font-display text-2xl leading-none">Circunferências</h2>
            <p className="text-[11px] text-muted-foreground mt-1">
              Acompanhe medidas dos grupos musculares em cm.
            </p>
          </div>
        </div>
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-ember text-primary-foreground shadow-ember active:scale-95"
          aria-label="Adicionar medida"
        >
          <Plus className="h-4 w-4" />
        </button>
      </header>

      {open && (
        <div className="mb-3 rounded-xl border border-border bg-secondary/30 p-3 space-y-2">
          <div className="grid grid-cols-[1fr_90px_auto] gap-2">
            <select
              value={key}
              onChange={(e) => setKey(e.target.value as MeasurementKey)}
              className="rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
            >
              {MEASUREMENT_DEFS.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              inputMode="decimal"
              placeholder="cm"
              value={cm}
              onChange={(e) => setCm(e.target.value)}
              className="rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
            />
            <button
              onClick={submit}
              className="rounded-lg bg-ember px-3 py-2 text-sm font-semibold text-primary-foreground shadow-ember"
            >
              Salvar
            </button>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Pescoço + Cintura {profile.sex === "f" ? "+ Quadril " : ""}desbloqueiam estimativa de
            %BF (Método Navy).
          </p>
        </div>
      )}

      {/* Navy Method + WHR + WHtR */}
      {bodyMetrics && (
        <div className="mb-3 rounded-xl border border-primary/20 bg-primary/5 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 mb-1">
            <Activity className="h-3.5 w-3.5 text-primary" />
            <span className="text-[10px] uppercase tracking-widest font-semibold text-primary">
              Composição estimada
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="font-display text-xl leading-none">
                {bodyMetrics.navy.bodyFatPct.toFixed(1)}%
              </p>
              <p className="text-[9px] text-muted-foreground mt-0.5">%Gordura (Navy)</p>
            </div>
            <div>
              <p className="font-display text-xl leading-none">
                {bodyMetrics.navy.lbmKg.toFixed(1)}
              </p>
              <p className="text-[9px] text-muted-foreground mt-0.5">kg Massa Magra</p>
            </div>
            <div>
              <p className="font-display text-xl leading-none">
                {bodyMetrics.navy.fatKg.toFixed(1)}
              </p>
              <p className="text-[9px] text-muted-foreground mt-0.5">kg Gordura</p>
            </div>
          </div>
          {bodyMetrics.whtr && (
            <div className="flex gap-3 pt-1 border-t border-border mt-1">
              <div>
                <p className={`text-xs font-semibold ${riskColor(bodyMetrics.whtr.risk)}`}>
                  WHtR {bodyMetrics.whtr.whtr.toFixed(2)}
                </p>
                <p className="text-[9px] text-muted-foreground">{bodyMetrics.whtr.message}</p>
              </div>
              {bodyMetrics.whr && (
                <div>
                  <p className={`text-xs font-semibold ${riskColor(bodyMetrics.whr.risk)}`}>
                    WHR {bodyMetrics.whr.whr.toFixed(2)}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Recomposição detectada */}
      {recomp?.detected && (
        <div
          className={`mb-3 rounded-xl border px-3 py-2 ${
            recomp.confidence === "alta"
              ? "border-state-good/30 bg-state-good/5"
              : "border-state-warn/30 bg-state-warn/5"
          }`}
        >
          <div className="flex items-center gap-1.5">
            <TrendingUp
              className={`h-3.5 w-3.5 ${recomp.confidence === "alta" ? "text-state-good" : "text-state-warn"}`}
            />
            <span
              className={`text-[10px] uppercase tracking-widest font-semibold ${recomp.confidence === "alta" ? "text-state-good" : "text-state-warn"}`}
            >
              Recomposição corporal
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">{recomp.message}</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {summary.map(({ def, last, delta }) => {
          const Icon =
            delta == null ? Minus : delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Minus;
          const tone =
            delta == null
              ? "text-muted-foreground"
              : delta > 0
                ? "text-state-good"
                : delta < 0
                  ? "text-state-alert"
                  : "text-muted-foreground";
          return (
            <div key={def.key} className="rounded-xl border border-border bg-secondary/30 p-2.5">
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
                {def.label}
              </p>
              <div className="mt-1 flex items-baseline justify-between gap-1">
                <p className="font-display text-xl leading-none text-foreground">
                  {last ? `${last.cm.toFixed(1)}` : "—"}
                  {last && <span className="text-xs text-muted-foreground ml-0.5">cm</span>}
                </p>
                {delta != null && (
                  <span className={`flex items-center gap-0.5 text-[10px] font-semibold ${tone}`}>
                    <Icon className="h-3 w-3" />
                    {delta > 0 ? "+" : ""}
                    {delta.toFixed(1)}
                  </span>
                )}
              </div>
              {last && (
                <p className="mt-1 text-[10px] text-muted-foreground">{fmtDate(last.date)}</p>
              )}
            </div>
          );
        })}
      </div>

      {entries.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[11px] uppercase tracking-widest text-muted-foreground font-semibold">
            Histórico ({entries.length})
          </summary>
          <ul className="mt-2 max-h-64 overflow-y-auto divide-y divide-border rounded-lg border border-border">
            {entries
              .slice()
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((e) => {
                const def = MEASUREMENT_DEFS.find((d) => d.key === e.key);
                return (
                  <li key={e.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <span className="text-muted-foreground">{fmtDate(e.date)}</span>
                    <span className="flex-1 ml-3 text-foreground">{def?.label}</span>
                    <span className="font-semibold text-foreground mr-3">{e.cm.toFixed(1)} cm</span>
                    <button
                      onClick={() => removeMeasurement(e.id)}
                      className="text-muted-foreground hover:text-destructive"
                      aria-label="Remover"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
          </ul>
        </details>
      )}
    </section>
  );
}
