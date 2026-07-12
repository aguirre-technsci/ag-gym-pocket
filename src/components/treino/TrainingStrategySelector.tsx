// TrainingStrategySelector — RFC 1 UI
// Permite ao usuário selecionar protocolo de treino.
// O Orchestrator mantém autoridade sobre segurança e fadiga.
import { useState } from "react";
import { Zap, CheckCircle, XCircle, Info } from "lucide-react";
import { useDecisionEngine } from "@/lib/useDecisionEngine";
import { useProfile, saveProfile } from "@/lib/today-store";
import {
  STRATEGY_LABELS,
  STRATEGY_DESCRIPTIONS,
  type TrainingStrategy,
} from "@/domain/training-strategy";
import { evaluateStrategyEligibility } from "@/domain/training-strategy";

const STRATEGIES: TrainingStrategy[] = [
  "standard",
  "myoreps",
  "cluster",
  "restpause",
  "high_frequency",
];

export function TrainingStrategySelector() {
  const profile = useProfile();
  const { dampedRecoveryScore, dampedReadinessScore, systemicFatigue, recoveryCapacity } =
    useDecisionEngine();
  const current = (profile.trainingStrategy ?? "standard") as TrainingStrategy;
  const [saving, setSaving] = useState(false);

  async function handleSelect(s: TrainingStrategy) {
    setSaving(true);
    await saveProfile({ ...profile, trainingStrategy: s });
    setSaving(false);
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card space-y-3">
      <div className="flex items-center gap-2">
        <Zap className="h-4 w-4 text-primary" />
        <h2 className="font-display text-lg leading-none">Protocolo de Treino</h2>
      </div>
      <p className="text-[11px] text-muted-foreground leading-relaxed">
        O Orchestrator mantém autoridade sobre segurança. Protocolos são bloqueados automaticamente
        quando recuperação ou fadiga são inadequadas.
      </p>

      <div className="space-y-2">
        {STRATEGIES.map((s) => {
          const elig = evaluateStrategyEligibility(s, {
            readinessScore: dampedReadinessScore,
            recoveryScore: dampedRecoveryScore,
            systemicFatigueScore: systemicFatigue.score,
            recoveryCapacityScore: recoveryCapacity.score,
          });
          const isActive = current === s;
          const blocked = !elig.allowed;

          return (
            <button
              key={s}
              onClick={() => !blocked && handleSelect(s)}
              disabled={blocked || saving}
              className={`w-full rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] disabled:cursor-not-allowed ${
                isActive
                  ? "border-primary bg-primary/10"
                  : blocked
                    ? "border-border/40 bg-secondary/10 opacity-50"
                    : "border-border bg-secondary/20 hover:border-border/80"
              }`}
            >
              <div className="flex items-center gap-2">
                {blocked ? (
                  <XCircle className="h-4 w-4 text-state-alert shrink-0" />
                ) : isActive ? (
                  <CheckCircle className="h-4 w-4 text-primary shrink-0" />
                ) : (
                  <div className="h-4 w-4 rounded-full border border-border shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p
                    className={`text-[12px] font-semibold ${isActive ? "text-primary" : "text-foreground"}`}
                  >
                    {STRATEGY_LABELS[s]}
                  </p>
                  <p className="text-[10px] text-muted-foreground leading-snug mt-0.5">
                    {STRATEGY_DESCRIPTIONS[s]}
                  </p>
                  {blocked && elig.blockedReason && (
                    <p className="text-[10px] text-state-alert mt-0.5 leading-snug">
                      ⚠ {elig.blockedReason}
                    </p>
                  )}
                  {!blocked && (
                    <p className="text-[9px] text-muted-foreground/60 mt-0.5">
                      Confiança: {Math.round(elig.confidence * 100)}%
                    </p>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex items-start gap-1.5 rounded-lg bg-secondary/30 px-2.5 py-2">
        <Info className="h-3 w-3 text-muted-foreground mt-0.5 shrink-0" />
        <p className="text-[10px] text-muted-foreground leading-relaxed">
          RFC 1 — Training Strategy Framework. Hierarquia: Segurança → Recovery → Readiness → Fadiga
          → Estratégia → Preferência. Refs: Schoenfeld 2017; Pareja-Blanco; Beardsley.
        </p>
      </div>
    </section>
  );
}
