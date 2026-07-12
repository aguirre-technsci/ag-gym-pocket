// RecompositionProbabilityPanel — RFC 5 UI
import { TrendingUp, TrendingDown, Minus, Target, Info } from "lucide-react";
import { useDecisionEngine } from "@/lib/useDecisionEngine";

const STATE_CONFIG = {
  recomposition: { label: "Recomposição", color: "text-emerald-400", icon: TrendingUp },
  recomposition_silenciosa: {
    label: "Recomp. silenciosa",
    color: "text-emerald-300",
    icon: TrendingUp,
  },
  fat_loss_dominant: { label: "Perda de gordura", color: "text-sky-400", icon: TrendingDown },
  muscle_gain_dominant: { label: "Ganho muscular", color: "text-amber-400", icon: TrendingUp },
  suboptimal: { label: "Desfavorável", color: "text-rose-400", icon: TrendingDown },
  maintenance: { label: "Manutenção", color: "text-muted-foreground", icon: Minus },
  insufficient_data: { label: "Dados insuficientes", color: "text-muted-foreground", icon: Info },
};

const CLASS_COLOR: Record<string, string> = {
  muito_alta: "text-emerald-300",
  alta: "text-emerald-400",
  moderada: "text-amber-400",
  baixa: "text-orange-400",
  muito_improvavel: "text-rose-400",
};

const FAT_LOSS_COLOR: Record<string, string> = {
  lenta: "text-state-info",
  ideal: "text-state-good",
  excesso: "text-state-alert",
};

export function RecompositionProbabilityPanel() {
  const { recompositionProb } = useDecisionEngine();
  if (!recompositionProb) return null;

  const cfg = STATE_CONFIG[recompositionProb.state] ?? STATE_CONFIG.insufficient_data;
  const Icon = cfg.icon;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card space-y-4">
      <div className="flex items-center gap-2">
        <Target className="h-4 w-4 text-primary" />
        <h2 className="font-display text-lg leading-none">Composição Corporal</h2>
        <span
          className={`ml-auto text-[10px] uppercase tracking-wider font-semibold ${CLASS_COLOR[recompositionProb.classification]}`}
        >
          {recompositionProb.classification.replace("_", " ")}
        </span>
      </div>

      {/* Score principal */}
      <div className="flex items-end gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold mb-0.5">
            Probabilidade de Recomposição
          </p>
          <p className={`font-display text-4xl ${CLASS_COLOR[recompositionProb.classification]}`}>
            {recompositionProb.posteriorScore != null ? (
              <>
                {recompositionProb.posteriorScore}
                <span className="text-base text-muted-foreground">%</span>
              </>
            ) : (
              <span className="text-2xl text-muted-foreground">—</span>
            )}
          </p>
        </div>
        <div className={`flex items-center gap-1.5 mb-1 ${cfg.color}`}>
          <Icon className="h-5 w-5" />
          <span className="text-[12px] font-semibold">{cfg.label}</span>
        </div>
      </div>

      {/* Insight */}
      <p className="text-[11px] text-foreground leading-relaxed bg-secondary/30 rounded-xl px-3 py-2">
        {recompositionProb.insight}
      </p>

      {/* Sinais */}
      <div>
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-2">
          Sinais de convergência
        </p>
        <div className="space-y-1.5">
          {Object.entries(recompositionProb.signals).map(([key, val]) => {
            const v = val ?? 0; // cintura pode ser null quando sem medições
            const pct = Math.round(((v + 100) / 200) * 100);
            const color =
              v > 20 ? "bg-state-good/70" : v < -20 ? "bg-state-alert/70" : "bg-state-warn/70";
            const weights: Record<string, string> = {
              waist: "40%",
              strength: "30%",
              weight: "10%",
              limbs: "10%",
              recovery: "10%",
            };
            return (
              <div key={key} className="flex items-center gap-2">
                <span className="text-[10px] text-muted-foreground capitalize shrink-0 whitespace-nowrap">
                  {key === "waist"
                    ? "Cintura"
                    : key === "strength"
                      ? "Força"
                      : key === "weight"
                        ? "Peso"
                        : key === "limbs"
                          ? "Membros"
                          : "Recovery"}
                  <span className="text-muted-foreground/50 ml-1">({weights[key]})</span>
                </span>
                <div className="flex-1 h-1.5 rounded-full bg-secondary/60 relative min-w-0">
                  <div className="absolute left-1/2 top-0 h-full w-px bg-border" />
                  {val != null ? (
                    <div
                      className={`h-1.5 rounded-full ${color} absolute`}
                      style={{
                        left: v >= 0 ? "50%" : `${pct}%`,
                        width: `${Math.abs(v) / 2}%`,
                      }}
                    />
                  ) : (
                    <div className="absolute inset-0 flex items-center">
                      <span className="text-[9px] text-muted-foreground/40 pl-1">sem dados</span>
                    </div>
                  )}
                </div>
                <span
                  className={`text-[10px] w-8 shrink-0 text-right ${val == null ? "text-muted-foreground/40" : v > 0 ? "text-state-good" : v < 0 ? "text-state-alert" : "text-muted-foreground"}`}
                >
                  {val == null ? "—" : `${v > 0 ? "+" : ""}${v}`}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Velocity */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-secondary/30 px-3 py-2">
          <p className="text-[10px] text-muted-foreground">Velocidade perda gordura</p>
          <p
            className={`text-[12px] font-semibold mt-0.5 ${FAT_LOSS_COLOR[recompositionProb.velocityEngine.fatLossClass]}`}
          >
            {recompositionProb.velocityEngine.fatLossVelocity}%/sem ·{" "}
            {recompositionProb.velocityEngine.fatLossClass}
          </p>
        </div>
        <div className="rounded-xl bg-secondary/30 px-3 py-2">
          <p className="text-[10px] text-muted-foreground">Velocidade ganho muscular</p>
          <p className="text-[12px] font-semibold mt-0.5 text-foreground">
            {recompositionProb.velocityEngine.muscleGainVelocity} cm/mês ·{" "}
            {recompositionProb.velocityEngine.muscleGainClass}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <Info className="h-3 w-3 text-muted-foreground/60" />
        <p className="text-[9px] text-muted-foreground/50">
          Confiança: {Math.round(recompositionProb.confidence * 100)}% · RFC 5 — Recomposition
          Probability Engine (Bayesian) · Refs: Aragon; Schoenfeld; Helms; Hall.
        </p>
      </div>
    </section>
  );
}
