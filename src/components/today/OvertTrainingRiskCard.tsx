import { AlertTriangle, CheckCircle, ShieldAlert, ShieldX } from "lucide-react";
import { useDecisionEngine } from "@/lib/useDecisionEngine";

const LEVEL_CONFIG = {
  baixo: {
    icon: CheckCircle,
    color: "var(--state-good)",
    bg: "bg-state-good/10",
    border: "border-state-good/30",
    label: "Baixo",
  },
  moderado: {
    icon: AlertTriangle,
    color: "var(--state-warn)",
    bg: "bg-state-warn/10",
    border: "border-state-warn/30",
    label: "Moderado",
  },
  elevado: {
    icon: ShieldAlert,
    color: "var(--state-alert)",
    bg: "bg-state-alert/10",
    border: "border-state-alert/30",
    label: "Elevado",
  },
  critico: {
    icon: ShieldX,
    color: "var(--state-alert)",
    bg: "bg-state-alert/15",
    border: "border-state-alert/40",
    label: "Crítico",
  },
};

export function OvertTrainingRiskCard() {
  const { overtTrainingRisk: r } = useDecisionEngine();

  // Só exibe se houver dados suficientes (confiança mínima)
  if (r.confidence === "baixa" && r.level === "baixo") return null;

  const cfg = LEVEL_CONFIG[r.level];
  const Icon = cfg.icon;

  return (
    <section className={`rounded-2xl border ${cfg.border} ${cfg.bg} p-4 shadow-card`}>
      <header className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4" style={{ color: cfg.color }} />
          <span className="text-[11px] uppercase tracking-widest font-semibold text-muted-foreground">
            Risco de overtraining
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-bold" style={{ color: cfg.color }}>
            {cfg.label}
          </span>
          <span className="text-[10px] text-muted-foreground">{r.score}/100</span>
          {r.confidence !== "alta" && (
            <span className="text-[9px] text-muted-foreground/60">({r.confidence} conf.)</span>
          )}
        </div>
      </header>

      {/* Barra de progresso */}
      <div className="h-1 w-full rounded-full bg-border mb-3 overflow-hidden">
        <div
          className="h-full rounded-full transition-all"
          style={{
            width: `${r.score}%`,
            background: cfg.color,
          }}
        />
      </div>

      {/* Intenção do dia */}
      <p className="text-[12px] leading-relaxed text-foreground/90 mb-2">{r.todayIntent}</p>

      {/* Ajuste recomendado */}
      {r.level !== "baixo" && (
        <p className="text-[11px] text-muted-foreground">→ {r.trainingAdjustment}</p>
      )}

      {/* Sinais detectados */}
      {r.signals.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
            Sinais detectados ({r.signals.length})
          </summary>
          <ul className="mt-2 space-y-1">
            {r.signals.map((s, i) => (
              <li key={i} className="text-[11px] text-muted-foreground flex gap-1.5">
                <span className="mt-0.5 shrink-0">·</span>
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
