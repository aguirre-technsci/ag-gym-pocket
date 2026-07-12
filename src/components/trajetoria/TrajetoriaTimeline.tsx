// ============================================================
// TrajetoriaTimeline — linha do tempo visual Início → Hoje → Meta.
//
// Transforma a página /trajetoria em narrativa temporal:
// onde você começou, onde está, e a previsão para a meta.
// ============================================================

import { useProfile, useWeightLogs } from "@/lib/today-store";
import { weightTrend } from "@/domain/statistics";

export function TrajetoriaTimeline() {
  const profile = useProfile();
  const logs = useWeightLogs();
  const trend = weightTrend(logs, 21);

  const sorted = [...logs].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const startWeight = sorted[0]?.weight ?? profile.weight;
  const startDate = sorted[0]?.date;
  const current = profile.weight;
  const target = profile.targetWeight;

  // % progresso entre início e meta
  let progress = 0;
  if (target && Math.abs(target - startWeight) > 0.1) {
    progress = Math.min(100, Math.max(0, ((current - startWeight) / (target - startWeight)) * 100));
  }

  // ETA
  let etaText: string | null = null;
  if (target && Math.abs(trend.kgPerWeek) >= 0.02) {
    const dW = target - current;
    const sameDir = Math.sign(dW) === Math.sign(trend.kgPerWeek);
    if (sameDir) {
      const weeks = Math.abs(dW / trend.kgPerWeek);
      const eta = new Date();
      eta.setDate(eta.getDate() + Math.round(weeks * 7));
      etaText = eta.toLocaleDateString("pt-BR", { month: "short", year: "numeric" });
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-card shadow-card p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] uppercase tracking-[0.25em] font-semibold text-muted-foreground/70">
          Linha do tempo
        </span>
        <span className="text-[10px] text-muted-foreground">
          {Math.round(progress)}% percorrido
        </span>
      </div>

      {/* Barra de progresso com marcos */}
      <div className="relative h-2 rounded-full bg-secondary/60 overflow-hidden mb-1">
        <div
          className="absolute inset-y-0 left-0 bg-[var(--state-good)] transition-all"
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="relative h-3">
        <span
          className="absolute -translate-x-1/2 h-3 w-0.5 bg-primary/60"
          style={{ left: `${Math.min(100, Math.max(0, progress))}%` }}
          aria-label="Hoje"
        />
      </div>

      <div className="grid grid-cols-3 gap-2 mt-2 text-[11px]">
        <Step
          label="Início"
          value={`${startWeight} kg`}
          sub={
            startDate
              ? new Date(startDate).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" })
              : "—"
          }
          align="left"
        />
        <Step
          label="Hoje"
          value={`${current} kg`}
          sub={`${trend.kgPerWeek >= 0 ? "+" : ""}${trend.kgPerWeek} kg/sem`}
          align="center"
          highlight
        />
        <Step
          label="Meta"
          value={target ? `${target} kg` : "—"}
          sub={etaText ?? (target ? "ritmo insuficiente" : "definir em Metas")}
          align="right"
        />
      </div>
    </section>
  );
}

function Step({
  label,
  value,
  sub,
  align,
  highlight,
}: {
  label: string;
  value: string;
  sub: string;
  align: "left" | "center" | "right";
  highlight?: boolean;
}) {
  const al = align === "left" ? "text-left" : align === "right" ? "text-right" : "text-center";
  return (
    <div className={al}>
      <div className="text-[9px] uppercase tracking-wider text-muted-foreground/70">{label}</div>
      <div
        className={`font-display text-base leading-none mt-0.5 ${highlight ? "text-primary" : ""}`}
      >
        {value}
      </div>
      <div className="text-[10px] text-muted-foreground mt-0.5">{sub}</div>
    </div>
  );
}
