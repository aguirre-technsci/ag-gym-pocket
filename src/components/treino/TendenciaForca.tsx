import { useMemo, useState } from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { findExercise, useSessions, useWellness } from "@/lib/today-store";
import { adjustedE1RM } from "@/domain/training/strengthIndex";

const PERIODS = [30, 60, 90] as const;
type Period = (typeof PERIODS)[number];

export function TendenciaForca() {
  const sessions = useSessions();
  const wellness = useWellness();
  const [period, setPeriod] = useState<Period>(90);

  const rows = useMemo(() => {
    const now = Date.now();
    const since = now - period * 86400_000;
    const windowStart = now - period * 2 * 86400_000;

    type Bucket = { recent: number[]; prior: number[]; name: string };
    const map = new Map<string, Bucket>();
    for (const s of sessions) {
      const t = new Date(s.date).getTime();
      if (t < windowStart) continue;
      const ex = findExercise(s.exerciseId);
      if (!ex) continue;
      const b = map.get(s.exerciseId) ?? { recent: [], prior: [], name: ex.name };
      const oneRm = adjustedE1RM(s); // usa RIR + modelo automático
      if (t >= since) b.recent.push(oneRm);
      else b.prior.push(oneRm);
      map.set(s.exerciseId, b);
    }
    const out: Array<{ id: string; name: string; pct: number; baseline: number; current: number }> =
      [];
    for (const [id, b] of map) {
      if (b.recent.length === 0 || b.prior.length === 0) continue;
      const baseline = Math.max(...b.prior);
      const current = Math.max(...b.recent);
      if (baseline <= 0) continue;
      const pct = Math.round(((current - baseline) / baseline) * 1000) / 10;
      out.push({ id, name: b.name, pct, baseline, current });
    }
    return out.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  }, [sessions, period]);

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-primary" />
          <h2 className="font-display text-lg leading-none">Tendência de força</h2>
        </div>
        <div className="flex gap-1">
          {PERIODS.map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`text-[10px] uppercase tracking-wider px-2 py-1 rounded-md border ${
                period === p
                  ? "border-primary text-primary bg-primary/10"
                  : "border-border text-muted-foreground"
              }`}
            >
              {p}d
            </button>
          ))}
        </div>
      </header>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Sem histórico suficiente para o período selecionado.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((r) => {
            const Icon = r.pct > 0.5 ? TrendingUp : r.pct < -0.5 ? TrendingDown : Minus;
            const tone =
              r.pct > 0.5
                ? "text-state-good"
                : r.pct < -0.5
                  ? "text-state-alert"
                  : "text-muted-foreground";
            return (
              <li
                key={r.id}
                className="flex items-center justify-between rounded-xl border border-border bg-secondary/30 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{r.name}</p>
                  <p className="text-[10px] text-muted-foreground tabular-nums">
                    e1RM {r.baseline}→{r.current} kg
                  </p>
                </div>
                <div className={`flex items-center gap-1 ${tone}`}>
                  <Icon className="h-3.5 w-3.5" />
                  <span className="font-display text-lg leading-none tabular-nums">
                    {r.pct > 0 ? "+" : ""}
                    {r.pct.toFixed(1)}
                    <span className="text-[10px] ml-0.5">%</span>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-[10px] text-muted-foreground/80 leading-relaxed">
        Compara o melhor e1RM (Epley) do período vs o período anterior.
      </p>
    </section>
  );
}
