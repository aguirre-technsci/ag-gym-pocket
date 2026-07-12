// ============================================================
// Treino — RPE/RIR, hard sets, e1RM, volume.
//
// Refs:
// - Helms 2018 (RPE scale 6-10 ↔ RIR 4-0)
// - Epley 1985 (e1RM = peso · (1 + reps/30))
// - Schoenfeld 2017 (hypertrophy ↔ sets próximos à falha, RIR ≤ 3)
// - Israetel/Helms (MEV/MAV/MRV — sets/sem por grupo)
// ============================================================

import type { SessionEntry } from "@/lib/today-store-types";

export * from "./strengthIndex";
export * from "./dynamicMRV";
export * from "./bodyweightLoad";

// ---------- RPE / RIR ----------

export function rirFromRpe(rpe: number): number {
  // RPE 10 = 0 RIR; cada -1 RPE ≈ +1 RIR (Helms).
  return Math.max(0, Math.round((10 - rpe) * 10) / 10);
}

export function rpeFromRir(rir: number): number {
  return Math.max(6, Math.min(10, 10 - rir));
}

// ---------- e1RM — multi-modelo com RIR ----------

/**
 * Epley 1985: e1RM = peso × (1 + reps_efetivas / 30)
 * Mais preciso em faixas de 6–12 reps.
 */
export function e1RMEpley(weight: number, repsEfetivas: number): number {
  if (repsEfetivas <= 0) return 0;
  if (repsEfetivas === 1) return weight;
  return weight * (1 + repsEfetivas / 30);
}

/**
 * Brzycki 1993: e1RM = peso × 36 / (37 − reps_efetivas)
 * Mais preciso em faixas de 10–20 reps (Brzycki 1993, NSCA).
 */
export function e1RMBrzycki(weight: number, repsEfetivas: number): number {
  if (repsEfetivas <= 0) return 0;
  if (repsEfetivas >= 37) return weight * 1.5; // cap de segurança
  if (repsEfetivas === 1) return weight;
  return (weight * 36) / (37 - repsEfetivas);
}

/**
 * Lombardi 1989: e1RM = peso × reps^0.10
 * Melhor para séries de resistência (15–30 reps).
 */
export function e1RMLombardi(weight: number, repsEfetivas: number): number {
  if (repsEfetivas <= 0) return 0;
  if (repsEfetivas === 1) return weight;
  return weight * Math.pow(repsEfetivas, 0.1);
}

/**
 * Seleciona automaticamente o modelo mais adequado para a faixa de reps:
 *  • 1–5 reps  → Epley (mais preciso em força máxima)
 *  • 6–12 reps → máximo entre Epley e Brzycki
 *  • 13+ reps  → Lombardi (séries de resistência)
 */
export function bestE1RM(weight: number, repsEfetivas: number): number {
  if (repsEfetivas <= 1) return weight;
  let value: number;
  if (repsEfetivas <= 5) {
    value = e1RMEpley(weight, repsEfetivas);
  } else if (repsEfetivas <= 12) {
    value = Math.max(e1RMEpley(weight, repsEfetivas), e1RMBrzycki(weight, repsEfetivas));
  } else {
    value = e1RMLombardi(weight, repsEfetivas);
  }
  return Math.round(value * 10) / 10;
}

/**
 * e1RM principal — aceita RIR para ajustar reps efetivas.
 * reps_efetivas = reps + RIR (Helms 2018).
 *
 * Se RIR não for fornecido, assume RIR=0 (série levada à falha).
 * Usa seleção automática de modelo por faixa de reps.
 */
export function e1RM(weight: number, reps: number, rir = 0): number {
  if (reps <= 0) return 0;
  const repsEfetivas = reps + rir;
  return bestE1RM(weight, repsEfetivas);
}

export type E1RMComparison = {
  epley: number;
  brzycki: number;
  lombardi: number;
  recommended: number;
  model: "epley" | "brzycki" | "lombardi";
};

/** Compara todos os modelos — útil para debug e transparência. */
export function compare1RMModels(weight: number, reps: number, rir = 0): E1RMComparison {
  const r = reps + rir;
  const epley = Math.round(e1RMEpley(weight, r) * 10) / 10;
  const brzycki = Math.round(e1RMBrzycki(weight, r) * 10) / 10;
  const lombardi = Math.round(e1RMLombardi(weight, r) * 10) / 10;
  let model: E1RMComparison["model"];
  let recommended: number;
  if (r <= 5) {
    model = "epley";
    recommended = epley;
  } else if (r <= 12) {
    model = r <= 8 ? "epley" : "brzycki";
    recommended = Math.max(epley, brzycki);
  } else {
    model = "lombardi";
    recommended = lombardi;
  }
  return { epley, brzycki, lombardi, recommended, model };
}

// ---------- Hard sets ----------

/**
 * "Hard set" = série levada a RIR ≤ 3 (≈ RPE ≥ 7).
 * Séries de aquecimento (warmup) e reconhecimento (feeler) são excluídas
 * automaticamente — não contribuem para volume efetivo nem deload decision.
 * Sem RPE registrado, assume-se hard (postura conservadora).
 */
export function isHardSet(s: { rir?: number; rpe?: number; serieType?: string }): boolean {
  // warmup e feeler nunca são hard sets — excluídos de volume e e1RM
  if (s.serieType === "warmup" || s.serieType === "feeler") return false;
  if (typeof s.rir === "number") return s.rir <= 3;
  if (typeof s.rpe === "number") return s.rpe >= 7;
  return true;
}

export function hardSetsCount(sessions: { rpe?: number; series: number }[]): number {
  return sessions.filter(isHardSet).reduce((acc, s) => acc + (s.series || 0), 0);
}

// ---------- Volume ----------

export type VolumeMetrics = {
  totalLoad: number; // Σ carga·reps·series
  hardSets: number; // séries em RIR ≤ 3
  totalSets: number;
  avgRpe: number;
};

export function volumeMetrics(sessions: SessionEntry[]): VolumeMetrics {
  let totalLoad = 0;
  let hardSets = 0;
  let totalSets = 0;
  let sumRpe = 0;
  let nRpe = 0;
  for (const s of sessions) {
    totalLoad += s.carga * s.reps * s.series;
    totalSets += s.series;
    if (isHardSet(s)) hardSets += s.series;
    if (s.rpe !== undefined) {
      sumRpe += s.rpe;
      nRpe++;
    }
  }
  return {
    totalLoad: Math.round(totalLoad),
    hardSets,
    totalSets,
    avgRpe: nRpe > 0 ? Math.round((sumRpe / nRpe) * 10) / 10 : 0,
  };
}

// ---------- Volume landmarks (Israetel) ----------

export const VOLUME_LANDMARKS: Record<string, { MEV: number; MAV: number; MRV: number }> = {
  Peito: { MEV: 8, MAV: 14, MRV: 22 },
  Costas: { MEV: 10, MAV: 16, MRV: 25 },
  Pernas: { MEV: 8, MAV: 14, MRV: 20 },
  Glúteos: { MEV: 6, MAV: 12, MRV: 20 },
  Ombros: { MEV: 8, MAV: 14, MRV: 22 },
  Bíceps: { MEV: 8, MAV: 14, MRV: 26 },
  Tríceps: { MEV: 6, MAV: 12, MRV: 22 },
  Abdômen: { MEV: 4, MAV: 10, MRV: 18 },
  Panturrilha: { MEV: 8, MAV: 14, MRV: 20 },
  Trapézio: { MEV: 4, MAV: 10, MRV: 16 },
  Antebraço: { MEV: 4, MAV: 10, MRV: 18 },
};

export type VolumeZone = "abaixo_MEV" | "MEV_MAV" | "MAV_MRV" | "acima_MRV";

export function classifyVolume(
  hardSetsWeek: number,
  group: string,
  adjustedMRV?: number,
): VolumeZone {
  const lm = VOLUME_LANDMARKS[group];
  if (!lm) return "MEV_MAV";
  const mrv = adjustedMRV ?? lm.MRV;
  if (hardSetsWeek < lm.MEV) return "abaixo_MEV";
  if (hardSetsWeek < lm.MAV) return "MEV_MAV";
  if (hardSetsWeek < mrv) return "MAV_MRV";
  return "acima_MRV";
}
export * from "./e1rmConfidence";
export * from "./effectiveReps";
export * from "./volumeDistribution";
