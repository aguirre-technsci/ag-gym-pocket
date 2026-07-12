// ============================================================
// CardioQuickAdd — registro rápido de sessão de cardio
//
// Substitui o seletor estático de 4 níveis (none/leve/mod/int)
// por um formulário estruturado que alimenta o domínio cardio.
//
// Dados coletados:
//   zona (Z1–Z5) · objetivo · duração · FC média (opcional)
//   modalidade (opcional) · RPE (opcional)
// ============================================================

import { useState } from "react";
import { Wind, Heart, Clock, ChevronRight, X, Check } from "lucide-react";
import { addCardioSession } from "@/lib/today-store";
import { ZONE_LABELS, ZONE_DESCRIPTIONS, GOAL_LABELS, CARDIO_MODALITIES } from "@/domain/cardio";
import type { CardioZone, CardioGoal } from "@/lib/today-store-types";
import { todayStr } from "@/lib/today-store";

const ZONES: CardioZone[] = ["z1", "z2", "z3", "z4", "z5"];
const GOALS: CardioGoal[] = [
  "recuperacao",
  "saude_cv",
  "condicionamento",
  "composicao",
  "metabolico",
];

const ZONE_COLORS: Record<CardioZone, string> = {
  z1: "border-sky-500/40 bg-sky-500/10 text-sky-200",
  z2: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
  z3: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  z4: "border-orange-500/40 bg-orange-500/10 text-orange-200",
  z5: "border-rose-500/40 bg-rose-500/10 text-rose-200",
};
const ZONE_ACTIVE: Record<CardioZone, string> = {
  z1: "border-sky-400 bg-sky-400/20 text-sky-100",
  z2: "border-emerald-400 bg-emerald-400/20 text-emerald-100",
  z3: "border-amber-400 bg-amber-400/20 text-amber-100",
  z4: "border-orange-400 bg-orange-400/20 text-orange-100",
  z5: "border-rose-400 bg-rose-400/20 text-rose-100",
};

type Props = { onClose: () => void };

export function CardioQuickAdd({ onClose }: Props) {
  const [zone, setZone] = useState<CardioZone>("z2");
  const [goal, setGoal] = useState<CardioGoal>("saude_cv");
  const [duration, setDuration] = useState(30);
  const [avgHR, setAvgHR] = useState("");
  const [rpe, setRpe] = useState("");
  const [modality, setModality] = useState<(typeof CARDIO_MODALITIES)[number]["name"]>(
    CARDIO_MODALITIES[0].name,
  );
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (duration < 1) return;
    setSaving(true);
    await addCardioSession({
      date: todayStr(),
      zone,
      goal,
      durationMin: duration,
      avgHR: avgHR ? Number(avgHR) : undefined,
      rpe: rpe ? Number(rpe) : undefined,
      modality,
    });
    setSaving(false);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-sm">
      <div className="w-full max-h-[90dvh] overflow-y-auto rounded-t-3xl bg-background border-t border-border p-5 space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wind className="h-5 w-5 text-sky-400" />
            <h2 className="font-display text-xl">Registrar cardio</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-muted-foreground active:bg-secondary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Zona */}
        <div>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-2">
            Zona de intensidade
          </p>
          <div className="space-y-1.5">
            {ZONES.map((z) => (
              <button
                key={z}
                onClick={() => setZone(z)}
                className={`w-full rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                  zone === z ? ZONE_ACTIVE[z] : ZONE_COLORS[z]
                }`}
              >
                <p className="text-[12px] font-semibold">{ZONE_LABELS[z]}</p>
                <p className="text-[10px] opacity-70 mt-0.5">{ZONE_DESCRIPTIONS[z]}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Objetivo */}
        <div>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-2">
            Objetivo
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {GOALS.map((g) => (
              <button
                key={g}
                onClick={() => setGoal(g)}
                className={`rounded-xl border px-3 py-2 text-[11px] font-semibold text-left transition active:scale-[0.98] ${
                  goal === g
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-secondary/30 text-muted-foreground"
                }`}
              >
                {GOAL_LABELS[g]}
              </button>
            ))}
          </div>
        </div>

        {/* Duração */}
        <div>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-2">
            <Clock className="inline h-3 w-3 mr-1" />
            Duração
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setDuration(Math.max(5, duration - 5))}
              className="h-9 w-9 rounded-xl bg-secondary text-foreground font-bold text-lg flex items-center justify-center active:scale-95"
            >
              −
            </button>
            <span className="font-display text-3xl w-16 text-center">{duration}</span>
            <button
              onClick={() => setDuration(Math.min(180, duration + 5))}
              className="h-9 w-9 rounded-xl bg-secondary text-foreground font-bold text-lg flex items-center justify-center active:scale-95"
            >
              +
            </button>
            <span className="text-muted-foreground text-sm">min</span>
          </div>
        </div>

        {/* Modalidade */}
        <div>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-2">
            Modalidade
          </p>
          <div className="flex flex-wrap gap-1.5">
            {CARDIO_MODALITIES.map((m) => (
              <button
                key={m.id}
                onClick={() => setModality(m.name)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-95 ${
                  modality === m.name
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-secondary/30 text-muted-foreground"
                }`}
              >
                <img
                  src={`/exercises/${m.id}.gif`}
                  alt={m.name}
                  className="h-6 w-6 rounded object-cover"
                />
                {m.name}
              </button>
            ))}
          </div>
        </div>

        {/* Opcionais: FC e RPE */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-1.5">
              <Heart className="inline h-3 w-3 mr-1 text-rose-400" />
              FC média (bpm)
            </p>
            <input
              type="number"
              inputMode="numeric"
              placeholder="ex: 135"
              value={avgHR}
              onChange={(e) => setAvgHR(e.target.value)}
              className="w-full rounded-xl border border-border bg-secondary/30 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-1.5">
              Esforço (RPE 1–10)
            </p>
            <input
              type="number"
              inputMode="numeric"
              placeholder="ex: 6"
              min={1}
              max={10}
              value={rpe}
              onChange={(e) => setRpe(e.target.value)}
              className="w-full rounded-xl border border-border bg-secondary/30 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary"
            />
          </div>
        </div>

        {/* Nota fisiológica */}
        <p className="text-[10px] text-muted-foreground leading-relaxed">
          Cardio é tratado como regulador fisiológico sistêmico, não apenas gasto calórico. Z1/Z2
          têm efeito regenerativo — reduzem fadiga e melhoram HRV.
        </p>

        {/* Salvar */}
        <button
          onClick={handleSave}
          disabled={saving || duration < 1}
          className="w-full flex items-center justify-center gap-2 rounded-2xl bg-primary py-3.5 font-semibold text-primary-foreground shadow-ember active:scale-[0.98] transition disabled:opacity-50"
        >
          {saving ? (
            <span className="text-sm">Salvando…</span>
          ) : (
            <>
              <Check className="h-5 w-5" />
              <span>Salvar sessão</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
