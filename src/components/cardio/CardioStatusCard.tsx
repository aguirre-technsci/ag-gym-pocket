// ============================================================
// CardioStatusCard — painel de cardio na tela de corpo/hoje
//
// Exibe:
//   - Cardio Capacity Score com label
//   - Cardiovascular Balance Score
//   - Recomendação contextual (zona/objetivo/duração)
//   - Histórico recente de sessões (últimas 5)
//   - Botão de registro rápido
// ============================================================

import { useState } from "react";
import { Wind, Heart, TrendingUp, Plus, Zap, ShieldCheck } from "lucide-react";
import { useDecisionEngine } from "@/lib/useDecisionEngine";
import { useCardioSessions } from "@/lib/today-store";
import { ZONE_LABELS, GOAL_LABELS, modalityGifCode } from "@/domain/cardio";
import { CardioQuickAdd } from "./CardioQuickAdd";

const CAPACITY_COLORS = {
  baixo: "text-rose-400",
  moderado: "text-amber-400",
  bom: "text-emerald-400",
  excelente: "text-emerald-300",
};

const BALANCE_COLORS = {
  desequilibrado: "text-state-alert",
  baixo: "text-state-warn",
  moderado: "text-state-info",
  equilibrado: "text-state-good",
};

const ZONE_PILL_COLORS: Record<string, string> = {
  z1: "bg-sky-500/15 text-sky-200 border-sky-500/30",
  z2: "bg-emerald-500/15 text-emerald-200 border-emerald-500/30",
  z3: "bg-amber-500/15 text-amber-200 border-amber-500/30",
  z4: "bg-orange-500/15 text-orange-200 border-orange-500/30",
  z5: "bg-rose-500/15 text-rose-200 border-rose-500/30",
};

export function CardioStatusCard() {
  const [addOpen, setAddOpen] = useState(false);
  const { cardioCapacity, cardioBalance, cardioRecovery, decision } = useDecisionEngine();
  const cardioSessions = useCardioSessions();

  const recent = cardioSessions
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  const rec = cardioRecovery.recommendation;

  return (
    <>
      <section className="rounded-2xl border border-border bg-card p-4 shadow-card space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wind className="h-4 w-4 text-sky-400" />
            <h2 className="font-display text-lg leading-none">Cardio</h2>
          </div>
          <button
            onClick={() => setAddOpen(true)}
            className="flex items-center gap-1 rounded-xl bg-sky-500/10 border border-sky-500/30 px-3 py-1.5 text-[11px] font-semibold text-sky-200 active:scale-95 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            Registrar
          </button>
        </div>

        {/* Scores */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-secondary/40 p-3">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-1">
              Capacidade CV
            </p>
            <p className={`font-display text-2xl ${CAPACITY_COLORS[cardioCapacity.label]}`}>
              {cardioCapacity.score}
              <span className="text-sm text-muted-foreground">/100</span>
            </p>
            <p
              className={`text-[11px] font-semibold mt-0.5 capitalize ${CAPACITY_COLORS[cardioCapacity.label]}`}
            >
              {cardioCapacity.label}
            </p>
            <p className="text-[10px] text-muted-foreground mt-1">
              {cardioCapacity.weeklyMinutes} min/sem · {cardioCapacity.zone2Minutes} min Z2
            </p>
          </div>

          <div className="rounded-xl bg-secondary/40 p-3">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-1">
              Balanço CV
            </p>
            <p className={`font-display text-2xl ${BALANCE_COLORS[cardioBalance.label]}`}>
              {cardioBalance.score}
              <span className="text-sm text-muted-foreground">/100</span>
            </p>
            <p
              className={`text-[11px] font-semibold mt-0.5 capitalize ${BALANCE_COLORS[cardioBalance.label]}`}
            >
              {cardioBalance.label}
            </p>
            <p className="text-[10px] text-muted-foreground mt-1 leading-snug">
              {cardioBalance.interpretation.slice(0, 50)}…
            </p>
          </div>
        </div>

        {/* Impacto na recuperação */}
        {cardioRecovery.regenerativeSessionsCount > 0 && (
          <div className="flex items-center gap-2 rounded-xl bg-state-good/10 border border-state-good/20 px-3 py-2">
            <ShieldCheck className="h-4 w-4 text-state-good shrink-0" />
            <p className="text-[11px] text-state-good">
              {cardioRecovery.regenerativeSessionsCount} sessão(ões) regenerativa(s) esta semana ·
              Impacto líquido: {cardioRecovery.netImpact > 0 ? "+" : ""}
              {cardioRecovery.netImpact}
            </p>
          </div>
        )}

        {/* HIIT bloqueado */}
        {rec.blocked && (
          <div className="flex items-center gap-2 rounded-xl bg-state-alert/10 border border-state-alert/20 px-3 py-2">
            <Zap className="h-4 w-4 text-state-alert shrink-0" />
            <p className="text-[11px] text-state-alert">
              HIIT contraindicado — fadiga ou readiness baixo
            </p>
          </div>
        )}

        {/* Recomendação contextual */}
        {rec.zone && (
          <div className="rounded-xl border border-border bg-secondary/20 p-3">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-1.5">
              Recomendação hoje
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${ZONE_PILL_COLORS[rec.zone]}`}
              >
                {ZONE_LABELS[rec.zone]}
              </span>
              <span className="text-[11px] text-muted-foreground">{rec.durationMin} min</span>
              {rec.goal && (
                <span className="text-[11px] text-muted-foreground">· {GOAL_LABELS[rec.goal]}</span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1.5 leading-snug">{rec.reason}</p>
          </div>
        )}

        {/* Histórico recente */}
        {recent.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-2">
              Recentes
            </p>
            <div className="space-y-1.5">
              {recent.map((s) => {
                const gif = modalityGifCode(s.modality ?? "");
                return (
                  <div key={s.id} className="flex items-center gap-2">
                    {gif && (
                      <img
                        src={`/exercises/${gif}.gif`}
                        alt={s.modality}
                        className="h-7 w-7 rounded object-cover shrink-0"
                      />
                    )}
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${ZONE_PILL_COLORS[s.zone]}`}
                    >
                      {s.zone.toUpperCase()}
                    </span>
                    <span className="text-[11px] text-foreground">{s.modality ?? "—"}</span>
                    <span className="text-[11px] text-muted-foreground">{s.durationMin} min</span>
                    {s.avgHR && (
                      <span className="text-[10px] text-muted-foreground flex items-center gap-0.5 ml-auto">
                        <Heart className="h-2.5 w-2.5 text-rose-400" />
                        {s.avgHR}
                      </span>
                    )}
                    <span className="text-[10px] text-muted-foreground/60 ml-auto">
                      {s.date.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Estado vazio */}
        {recent.length === 0 && (
          <p className="text-[11px] text-muted-foreground text-center py-2">
            Nenhuma sessão registrada. Z2 é a base recomendada — 20–40 min, 3×/semana.
          </p>
        )}

        {/* Fonte de dados */}
        <p className="text-[9px] text-muted-foreground/50 leading-relaxed">
          Cardio tratado como regulador fisiológico sistêmico (HRV, pressão, recuperação), não
          apenas gasto calórico. Refs: ACSM 2022; Plews/Buchheit; Blair et al.
        </p>
      </section>

      {addOpen && <CardioQuickAdd onClose={() => setAddOpen(false)} />}
    </>
  );
}
