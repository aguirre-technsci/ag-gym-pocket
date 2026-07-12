// ============================================================
// Classificador de fase — detecta o que o corpo está fazendo,
// não o que o usuário declarou.
//
// Fases:
//   hipertrofia    → força ↑ + peso estável ou ↑ leve
//   recomposicao   → força ↑ + peso estável
//   ganho_gordura  → peso ↑ + força estagnada
//   perda_muscular → peso ↓ + força ↓
//   cutting_efetivo→ peso ↓ + força mantida/↑
//   manutencao     → tudo estável / dados insuficientes
//
// Refs: Helms 2018, Barakat 2020 (recomposition is possible),
// Hall 2011 (composição depende de força ∧ peso, não só peso).
// ============================================================

import type { WeightLog, SessionEntry } from "@/lib/today-store-types";
import type { StrengthIndexEntry } from "@/domain/training";

export type Phase =
  | "hipertrofia"
  | "recomposicao"
  | "cutting_efetivo"
  | "ganho_gordura"
  | "perda_muscular"
  | "manutencao"
  | "indeterminada"; // dados insuficientes — nenhuma fase pode ser classificada

export type PhaseClassification = {
  phase: Phase;
  confidence: "alta" | "média" | "baixa";
  weightKgPerWeek: number;
  strengthDeltaPct: number;
  reason: string;
};

function weightTrendKgWeek(logs: WeightLog[], days = 21): number {
  const cutoff = Date.now() - days * 86400000;
  const recent = logs
    .filter((l) => new Date(l.date).getTime() >= cutoff)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (recent.length < 4) return 0;
  // regressão linear simples
  const xs = recent.map((l) => new Date(l.date).getTime() / 86400000);
  const ys = recent.map((l) => l.weight);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0,
    den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slopePerDay = den > 0 ? num / den : 0;
  return Math.round(slopePerDay * 7 * 100) / 100;
}

export function classifyPhase(
  logs: WeightLog[],
  _sessions: SessionEntry[],
  strength: StrengthIndexEntry[],
  /** Sinal de recomposição das circunferências (detectRecomposition). */
  recompSignal?: { detected: boolean; confidence: "alta" | "média" | "baixa"; message: string },
): PhaseClassification {
  // ── Gate de dados mínimos ────────────────────────────────
  // Exige ao menos 4 pesagens em janela de 10+ dias.
  // Abaixo disso qualquer classificação seria enganosa.
  const sortedLogs = [...logs].sort((a, b) => a.date.localeCompare(b.date));
  const daySpan =
    sortedLogs.length >= 2
      ? (new Date(sortedLogs.at(-1)!.date).getTime() - new Date(sortedLogs[0].date).getTime()) /
        86_400_000
      : 0;

  if (logs.length < 4 || daySpan < 10) {
    return {
      phase: "indeterminada",
      confidence: "baixa",
      weightKgPerWeek: 0,
      strengthDeltaPct: 0,
      reason:
        `Dados insuficientes para classificar fase corporal. ` +
        `São necessárias ao menos 4 pesagens em 10+ dias ` +
        `(atual: ${logs.length} pesagem(ns) em ${Math.round(daySpan)} dias).`,
    };
  }

  const wkg = weightTrendKgWeek(logs, 21);
  const valid = strength.filter((s) => s.trend !== "inicial");
  const avgDelta = valid.length ? valid.reduce((a, b) => a + b.deltaPct, 0) / valid.length : 0;

  const wThr = 0.15; // kg/sem — limiar de "estável"
  const sThr = 2; // % — limiar de força "estável"

  const weightUp = wkg > wThr;
  const weightDown = wkg < -wThr;
  const strengthUp = avgDelta > sThr;
  const strengthDown = avgDelta < -sThr;

  let phase: Phase = "manutencao";
  let reason = "Peso e força estáveis.";

  // Circunferências têm precedência para recomposição quando peso está estável
  if (recompSignal?.detected && !weightUp && !weightDown) {
    phase = "recomposicao";
    reason = recompSignal.message;
  } else if (strengthUp && weightUp) {
    phase = "hipertrofia";
    reason = `Força +${avgDelta.toFixed(1)}% e peso +${wkg.toFixed(2)} kg/sem.`;
  } else if (strengthUp && !weightUp && !weightDown) {
    phase = "recomposicao";
    reason = `Força +${avgDelta.toFixed(1)}% com peso estável — composição corporal melhorando.`;
  } else if (strengthUp && weightDown) {
    phase = "cutting_efetivo";
    reason = `Força +${avgDelta.toFixed(1)}% mantida com peso ${wkg.toFixed(2)} kg/sem — cutting com preservação de músculo.`;
  } else if (weightUp && !strengthUp) {
    phase = "ganho_gordura";
    reason = `Peso +${wkg.toFixed(2)} kg/sem sem progressão de força — ganho provavelmente é gordura.`;
  } else if (weightDown && strengthDown) {
    phase = "perda_muscular";
    reason = `Peso ${wkg.toFixed(2)} kg/sem e força ${avgDelta.toFixed(1)}% — perda muscular junto com peso.`;
  } else if (weightDown) {
    phase = "cutting_efetivo";
    reason = `Peso ${wkg.toFixed(2)} kg/sem com força estável — cutting saudável.`;
  }

  let confidence: PhaseClassification["confidence"] = "média";
  const enoughWeight = logs.length >= 8;
  const enoughStrength = valid.length >= 2;
  // Circunferências de alta confiança elevam a confiança da fase
  if (enoughWeight && enoughStrength && recompSignal?.confidence === "alta") confidence = "alta";
  else if (enoughWeight && enoughStrength) confidence = "alta";
  // Com dados na faixa mínima (4–7 logs) → confiança baixa, não média
  else if (logs.length < 8) confidence = "baixa";

  return {
    phase,
    confidence,
    weightKgPerWeek: wkg,
    strengthDeltaPct: Math.round(avgDelta * 10) / 10,
    reason,
  };
}

export const PHASE_LABEL: Record<Phase, string> = {
  hipertrofia: "Hipertrofia",
  recomposicao: "Recomposição",
  cutting_efetivo: "Cutting efetivo",
  ganho_gordura: "Ganho de gordura",
  perda_muscular: "Perda muscular",
  manutencao: "Manutenção",
  indeterminada: "Dados insuficientes",
};
