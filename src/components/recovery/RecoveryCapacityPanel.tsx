// RecoveryCapacityPanel — RFC 4 UI
// Sleep Debt · Recovery Capacity · Aerobic Base · Recovery Forecast
import { Moon, Battery, Wind, Clock, Info } from "lucide-react";
import { useDecisionEngine } from "@/lib/useDecisionEngine";

const CONF_COLOR: Record<string, string> = {
  alta: "text-state-good",
  media: "text-state-warn",
  baixa: "text-state-alert",
  ausente: "text-muted-foreground",
};
const SDS_COLOR: Record<string, string> = {
  excelente: "text-emerald-400",
  bom: "text-emerald-300",
  moderado: "text-amber-400",
  comprometido: "text-rose-400",
};
const RCS_COLOR: Record<string, string> = {
  alta: "text-emerald-400",
  adequada: "text-emerald-300",
  limitada: "text-amber-400",
  baixa: "text-rose-400",
};
const ACS_COLOR: Record<string, string> = {
  excelente: "text-emerald-400",
  bom: "text-emerald-300",
  moderado: "text-amber-400",
  baixo: "text-rose-400",
};

export function RecoveryCapacityPanel() {
  const { sleepDebt, recoveryCapacity, aerobicBase, recoveryForecast } = useDecisionEngine();

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card space-y-4">
      <div className="flex items-center gap-2">
        <Battery className="h-4 w-4 text-emerald-400" />
        <h2 className="font-display text-lg leading-none">Capacidade de Recuperação</h2>
      </div>

      {/* Grid 2×2 */}
      <div className="grid grid-cols-2 gap-3">
        {/* Sleep Debt */}
        <div className="rounded-xl bg-secondary/40 p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <Moon className="h-3 w-3 text-sky-400" />
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
              Dívida de Sono
            </p>
          </div>
          <p className={`font-display text-2xl ${SDS_COLOR[sleepDebt.classification]}`}>
            {sleepDebt.score}
            <span className="text-sm text-muted-foreground">/100</span>
          </p>
          <p
            className={`text-[11px] font-semibold mt-0.5 capitalize ${SDS_COLOR[sleepDebt.classification]}`}
          >
            {sleepDebt.classification}
          </p>
          <p className="text-[10px] text-muted-foreground mt-1">
            Dívida: {sleepDebt.debtHours}h · Alvo: {sleepDebt.targetSleepHours}h/noite
          </p>
          {sleepDebt.recoveryPenalty > 0 && (
            <p className="text-[10px] text-state-warn mt-0.5">
              Penalidade: −{sleepDebt.recoveryPenalty} pts recovery
            </p>
          )}
        </div>

        {/* Recovery Capacity */}
        <div className="rounded-xl bg-secondary/40 p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <Battery className="h-3 w-3 text-emerald-400" />
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
              Capacidade RCE
            </p>
          </div>
          <p className={`font-display text-2xl ${RCS_COLOR[recoveryCapacity.classification]}`}>
            {recoveryCapacity.finalScore}
            <span className="text-sm text-muted-foreground">/120</span>
          </p>
          <p
            className={`text-[11px] font-semibold mt-0.5 capitalize ${RCS_COLOR[recoveryCapacity.classification]}`}
          >
            {recoveryCapacity.classification}
          </p>
          <p className="text-[10px] text-muted-foreground mt-1">
            {recoveryCapacity.allowsHighDensityProtocols
              ? "Myo Reps / Cluster permitidos"
              : "Apenas protocolo Standard"}
          </p>
        </div>

        {/* Aerobic Base */}
        <div className="rounded-xl bg-secondary/40 p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <Wind className="h-3 w-3 text-sky-400" />
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
              Base Aeróbica
            </p>
          </div>
          <p className={`font-display text-2xl ${ACS_COLOR[aerobicBase.classification]}`}>
            {aerobicBase.score}
            <span className="text-sm text-muted-foreground">/100</span>
          </p>
          <p
            className={`text-[11px] font-semibold mt-0.5 capitalize ${ACS_COLOR[aerobicBase.classification]}`}
          >
            {aerobicBase.classification}
          </p>
          <p className="text-[10px] text-muted-foreground mt-1">
            Amplificador: ×{aerobicBase.recoveryAmplifier}
          </p>
          {aerobicBase.recommendZone2 && (
            <p className="text-[10px] text-state-info mt-0.5">↑ Adicionar Zona 2</p>
          )}
        </div>

        {/* Recovery Forecast */}
        <div className="rounded-xl bg-secondary/40 p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <Clock className="h-3 w-3 text-amber-400" />
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
              Previsão
            </p>
          </div>
          <p className="font-display text-2xl text-foreground">
            {recoveryForecast.estimatedHours}h
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">para recuperação completa</p>
          <p className="text-[10px] text-muted-foreground mt-1 leading-snug">
            {recoveryForecast.insight}
          </p>
          <div className="flex items-start gap-1 mt-1.5">
            <Info className="h-2.5 w-2.5 text-muted-foreground/60 mt-0.5 shrink-0" />
            <span className="text-[9px] text-muted-foreground/60 leading-snug">
              {recoveryForecast.disclaimer} Confiança propagada:{" "}
              {Math.round(recoveryForecast.confidence * 100)}%.
            </span>
          </div>
        </div>
      </div>

      {/* RCS Components */}
      <div>
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-2">
          Componentes RCE
        </p>
        <div className="space-y-1">
          {Object.entries(recoveryCapacity.components).map(([key, val]) => (
            <div key={key} className="flex items-center gap-2">
              <span className="text-[10px] text-muted-foreground capitalize w-20">{key}</span>
              <div className="flex-1 h-1.5 rounded-full bg-secondary/60">
                <div
                  className="h-1.5 rounded-full bg-primary/70"
                  style={{ width: `${Math.min(100, (val / 30) * 100)}%` }}
                />
              </div>
              <span className="text-[10px] text-muted-foreground w-6 text-right">{val}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="text-[9px] text-muted-foreground/50 leading-relaxed">
        RFC 4 — Sleep Debt Engine · Recovery Capacity Engine · Aerobic Base Engine · Recovery
        Forecast Engine. Refs: Fullagar 2015; Halson 2014; Seiler; Kellmann 2018.
      </p>
    </section>
  );
}
