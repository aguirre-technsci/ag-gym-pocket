import { TrendingUp, TrendingDown, Minus, Activity } from "lucide-react";
import { useSessions, findExercise, useWellness } from "@/lib/today-store";
import { strengthIndexByGroup } from "@/domain/training/strengthIndex";

export function StrengthIndex() {
  const sessions = useSessions();
  const wellness = useWellness();
  // Média de sono dos últimos 7 dias para aplicar fator de força
  const sleepAvgHours =
    wellness.length > 0
      ? wellness.slice(-7).reduce((a, w) => a + (w.sleepHours ?? 7.5), 0) /
        Math.min(7, wellness.length)
      : undefined;
  const entries = strengthIndexByGroup(sessions, findExercise, { sleepAvgHours });

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2 text-muted-foreground">
        <Activity className="h-3.5 w-3.5 text-primary" />
        <span className="text-[10px] uppercase tracking-widest font-semibold">
          Strength Index — últimos 21d vs 30d anteriores
        </span>
      </header>

      {entries.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Registre treinos com RIR para começar a medir progressão real.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {entries.map((e) => {
            const Icon =
              e.trend === "subindo" ? TrendingUp : e.trend === "descendo" ? TrendingDown : Minus;
            const tone =
              e.trend === "subindo"
                ? "text-state-good"
                : e.trend === "descendo"
                  ? "text-state-alert"
                  : "text-muted-foreground";
            const sign = e.deltaPct > 0 ? "+" : "";
            return (
              <li
                key={e.group}
                className="flex items-center justify-between rounded-lg bg-secondary/40 px-3 py-2 text-xs"
              >
                <span className="font-semibold">{e.group}</span>
                <span className="text-muted-foreground text-[10px]">
                  e1RM {e.current || "—"} kg
                </span>
                <span className={`flex items-center gap-1 font-semibold ${tone}`}>
                  <Icon className="h-3 w-3" />
                  {e.trend === "inicial" ? "—" : `${sign}${e.deltaPct}%`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-[10px] text-muted-foreground leading-relaxed">
        e1RM ajustado por RIR (reps efetivas = reps + RIR). Top-3 exercícios por grupo via
        Epley/Brzycki.
      </p>
    </section>
  );
}
