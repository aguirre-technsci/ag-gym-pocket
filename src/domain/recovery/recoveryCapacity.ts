// ============================================================
// Sleep Debt Engine (SDE) + Recovery Capacity Engine (RCE)
// + Aerobic Base Engine (ABE) + Recovery Forecast Engine (RFE)
// RFC 4
//
// Adaptation Potential = Training Stimulus × Recovery Capacity
//
// Refs:
//   - Fullagar 2015 (sleep & athletic performance)
//   - Halson 2014 (monitoring training load)
//   - Dattilo 2011 (sleep & muscle recovery)
//   - Knowles 2018 (sleep debt & performance)
//   - Seiler (zone 2 & aerobic base)
//   - Kellmann 2018 (recovery monitoring)
// ============================================================

import type { DailyWellness } from "@/domain/recovery/wellness";
import type { SessionEntry } from "@/lib/today-store-types";
import type { CardioSession } from "@/lib/today-store-types";

// ── Sleep Debt Engine ─────────────────────────────────────

export type SDSClass = "excelente" | "bom" | "moderado" | "comprometido";

export type SleepDebtResult = {
  debtHours: number; // horas de déficit acumuladas (7d)
  score: number; // SDS 0–100
  classification: SDSClass;
  recoveryPenalty: number; // penalidade a aplicar sobre recovery
  targetSleepHours: number; // sono-alvo individual
  avgActualSleep: number;
  confidence: number;
};

/**
 * Calcula a dívida acumulada de sono em janela de 7 dias.
 * SleepDebt = Σ(TargetSleep − ActualSleep), janela móvel 7d.
 * SDS = 100 − (SleepDebt × 5), limites 0–100.
 */
export function calcSleepDebt(
  wellness: DailyWellness[],
  trainingLoadHigh: boolean,
  ageYears = 30,
): SleepDebtResult {
  const now = Date.now();
  const w7 = wellness
    .filter((w) => now - new Date(w.date).getTime() <= 7 * 86_400_000 && w.sleepHours > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  // Sono-alvo individual: base 8h, +0.5 se carga alta, −0.25 por cada década acima de 30
  const ageFactor = Math.max(0, (ageYears - 30) / 10) * 0.25;
  const targetSleepHours = 8 + (trainingLoadHigh ? 0.5 : 0) - ageFactor;

  if (w7.length === 0) {
    return {
      debtHours: 0,
      score: 70,
      classification: "moderado",
      recoveryPenalty: 0,
      targetSleepHours,
      avgActualSleep: 0,
      confidence: 0,
    };
  }

  const totalDebt = w7.reduce((acc, w) => acc + Math.max(0, targetSleepHours - w.sleepHours), 0);
  const avgActual = w7.reduce((a, w) => a + w.sleepHours, 0) / w7.length;

  const score = Math.max(0, Math.min(100, Math.round(100 - totalDebt * 5)));
  const cls: SDSClass =
    score > 85 ? "excelente" : score >= 70 ? "bom" : score >= 50 ? "moderado" : "comprometido";

  const recoveryPenalty = Math.round(totalDebt * 1.2 * 10) / 10;

  return {
    debtHours: Math.round(totalDebt * 10) / 10,
    score,
    classification: cls,
    recoveryPenalty,
    targetSleepHours: Math.round(targetSleepHours * 10) / 10,
    avgActualSleep: Math.round(avgActual * 10) / 10,
    confidence: w7.length >= 5 ? 0.92 : w7.length >= 3 ? 0.78 : 0.55,
  };
}

// ── Recovery Capacity Engine ──────────────────────────────

export type RCSClass = "alta" | "adequada" | "limitada" | "baixa";

export type RecoveryCapacityResult = {
  score: number; // RCS 0–100
  classification: RCSClass;
  /** Capacidade final após amplificação aeróbica. */
  finalScore: number;
  allowsHighDensityProtocols: boolean;
  components: {
    sleep: number;
    readiness: number;
    nutrition: number;
    stress: number;
    fatigue: number;
  };
  confidence: number;
};

/**
 * RCS = (Sleep×0.30) + (Readiness×0.25) + (Nutrition×0.20) + (Stress×0.15) + (Fatigue_inv×0.10)
 * Aplicado RecoveryAmplifier do ABE para FinalScore.
 */
export function calcRecoveryCapacity(opts: {
  sleepScore: number; // 0–100 (do SleepDebt ou wellness)
  readinessScore: number; // 0–100
  nutritionScore: number; // 0–100 (proteína + kcal aderência)
  stressScore: number; // 0–100 (invertido: alto stress = score baixo)
  fatigueScore: number; // 0–100 (invertido: alta fadiga = score baixo)
  aerobicCapacityScore: number; // ACS 0–100 (do ABE)
}): RecoveryCapacityResult {
  const {
    sleepScore,
    readinessScore,
    nutritionScore,
    stressScore,
    fatigueScore,
    aerobicCapacityScore,
  } = opts;

  // Inversão de stress e fadiga: score alto = ruim → invertemos
  const stressInv = Math.max(0, 100 - stressScore);
  const fatigueInv = Math.max(0, 100 - fatigueScore);

  const rcs = Math.round(
    sleepScore * 0.3 +
      readinessScore * 0.25 +
      nutritionScore * 0.2 +
      stressInv * 0.15 +
      fatigueInv * 0.1,
  );

  const cls: RCSClass =
    rcs > 80 ? "alta" : rcs >= 60 ? "adequada" : rcs >= 40 ? "limitada" : "baixa";

  // Recovery Amplifier: 1 + ((ACS − 50) / 100)
  const amplifier = 1 + (aerobicCapacityScore - 50) / 100;
  const final = Math.min(120, Math.round(rcs * amplifier));

  return {
    score: rcs,
    classification: cls,
    finalScore: final,
    allowsHighDensityProtocols: rcs > 80,
    components: {
      sleep: Math.round(sleepScore * 0.3),
      readiness: Math.round(readinessScore * 0.25),
      nutrition: Math.round(nutritionScore * 0.2),
      stress: Math.round(stressInv * 0.15),
      fatigue: Math.round(fatigueInv * 0.1),
    },
    confidence: 0.8,
  };
}

// ── Aerobic Base Engine ───────────────────────────────────

export type ACSClass = "excelente" | "bom" | "moderado" | "baixo";

export type AerobicBaseResult = {
  score: number; // ACS 0–100
  classification: ACSClass;
  recoveryAmplifier: number; // 1 + ((ACS − 50) / 100)
  components: {
    vo2Estimate: number;
    zone2Score: number;
    cardioMinScore: number;
    rhrScore: number;
  };
  confidence: number;
  recommendZone2: boolean;
};

/**
 * ACS = (VO2×0.40) + (Zone2×0.30) + (CardioMin×0.20) + (RHR×0.10)
 *
 * VO2 estimado via RHR (Cooper/Uth formula): VO2max ≈ 15 × (HRmax/HRrest)
 * Normalizado para 0–100.
 */
export function calcAerobicBase(opts: {
  rhr?: number; // FC repouso (bpm)
  weeklyCardioMin: number;
  zone2Min: number;
  age?: number;
}): AerobicBaseResult {
  const { rhr, weeklyCardioMin, zone2Min, age = 35 } = opts;

  // VO2 estimado via Uth formula: VO2max ≈ 15 × (HRmax / HRrest)
  // HRmax estimado: 208 − 0.7 × age (Tanaka 2001)
  let vo2Score = 50; // fallback neutro
  if (rhr && rhr > 0) {
    const hrMax = 208 - 0.7 * age;
    const vo2est = 15 * (hrMax / rhr);
    // Normaliza: VO2 35 = 20pts, 50 = 60pts, 65+ = 100pts
    vo2Score = Math.min(100, Math.max(0, Math.round(((vo2est - 35) / 30) * 100)));
  }

  // Zone 2: 90 min/sem = 100pts
  const z2Score = Math.min(100, Math.round((zone2Min / 90) * 100));
  // Cardio total: 150 min/sem = 100pts (ACSM)
  const cardioScore = Math.min(100, Math.round((weeklyCardioMin / 150) * 100));
  // RHR: 50 bpm = 100pts, 80 bpm = 0pts
  const rhrScore = rhr ? Math.min(100, Math.max(0, Math.round(((80 - rhr) / 30) * 100))) : 50;

  const acs = Math.round(vo2Score * 0.4 + z2Score * 0.3 + cardioScore * 0.2 + rhrScore * 0.1);

  const cls: ACSClass =
    acs > 80 ? "excelente" : acs >= 60 ? "bom" : acs >= 40 ? "moderado" : "baixo";

  const amplifier = Math.round((1 + (acs - 50) / 100) * 100) / 100;

  return {
    score: acs,
    classification: cls,
    recoveryAmplifier: amplifier,
    components: {
      vo2Estimate: Math.round(vo2Score * 0.4),
      zone2Score: Math.round(z2Score * 0.3),
      cardioMinScore: Math.round(cardioScore * 0.2),
      rhrScore: Math.round(rhrScore * 0.1),
    },
    confidence: rhr ? 0.75 : 0.6,
    recommendZone2: acs < 40,
  };
}

// ── Recovery Forecast Engine ──────────────────────────────

// ── Confidence propagation helper ────────────────────────

/**
 * Propaga incerteza multiplicativamente entre sinais independentes.
 * final = c1 × c2 × c3 ... (produto de confiançaa individuais)
 *
 * Fundamentação: An Introduction to Error Analysis (Taylor 1997) —
 * para inferências encadeadas, a incerteza se propaga; não se soma.
 * Resultado: evita "precisão performática" em outputs derivados.
 */
export function propagateConfidence(...confidences: number[]): number {
  return Math.round(confidences.reduce((acc, c) => acc * c, 1) * 100) / 100;
}

// ── Recovery Forecast Engine ──────────────────────────────

/**
 * Classificação da fonte de confiança — controla como a UI
 * apresenta o resultado (label + disclaimer).
 *
 * - "high":        baseado em wearable + histórico longo
 * - "moderate":    combinação de sinais parciais
 * - "low":         poucas entradas de wellness
 * - "experimental": modelo heurístico sem validação clínica direta
 */
export type ConfidenceSource = "high" | "moderate" | "low" | "experimental";

export type RecoveryForecastResult = {
  estimatedHours: number;
  readyAt: Date;
  /** Confiança propagada 0–1 (produto das confiançaa dos inputs). */
  confidence: number;
  /** Classifica a origem epistêmica do resultado para a UI. */
  confidenceSource: ConfidenceSource;
  /** Razões que fundamentam ou limitam a estimativa. */
  confidenceReasons: string[];
  insight: string;
  /** Disclaimer a exibir na UI quando confidenceSource ≠ "high". */
  disclaimer: string;
};

/**
 * RecoveryHours = (TrainingLoad × FatigueFactor) × (1 + SleepDebtFactor) ÷ RecoveryAmplifier
 *
 * ⚠ MODELO EXPERIMENTAL — sem validação clínica direta.
 * A confiança final é propagada multiplicativamente a partir dos
 * inputs (fadiga, sono, base aeróbica) para evitar precisão artificial.
 *
 * Refs: Fullagar 2015; Halson 2014; Dattilo 2011.
 */
export function calcRecoveryForecast(opts: {
  trainingLoad: number; // Volume × Intensity (ERS ou sets × RI)
  systemicFatigueScore: number; // 0–100
  sleepDebtHours: number;
  aerobicAmplifier: number; // do ABE
  /** Confiança individual de cada input (0–1). Usada para propagação. */
  inputConfidences?: {
    fatigue?: number; // default 0.70
    sleep?: number; // default 0.75
    aerobic?: number; // default 0.65
  };
}): RecoveryForecastResult {
  const {
    trainingLoad,
    systemicFatigueScore,
    sleepDebtHours,
    aerobicAmplifier,
    inputConfidences = {},
  } = opts;

  const fatigueFactor = 0.5 + (systemicFatigueScore / 100) * 0.5; // 0.5–1.0
  const sleepDebtFactor = sleepDebtHours * 0.08; // cada hora +8%
  const amp = Math.max(0.7, aerobicAmplifier);

  const hours = Math.round((trainingLoad * fatigueFactor * (1 + sleepDebtFactor)) / amp);
  const clamped = Math.max(12, Math.min(96, hours));
  const readyAt = new Date(Date.now() + clamped * 3_600_000);

  // ── Propagação de confiança ────────────────────────────
  const cFatigue = inputConfidences.fatigue ?? 0.7;
  const cSleep = inputConfidences.sleep ?? 0.75;
  const cAerobic = inputConfidences.aerobic ?? 0.65;
  // Fator base 0.60 — modelo heurístico sem validação clínica
  const baseModelConfidence = 0.6;
  const finalConfidence = propagateConfidence(baseModelConfidence, cFatigue, cSleep, cAerobic);

  const confidenceReasons: string[] = [
    "Modelo heurístico baseado em carga, sono e base aeróbica",
    "Sem validação clínica direta (Foster 1998; Kellmann 2018 — adaptado)",
  ];
  if (cFatigue < 0.75) confidenceReasons.push("Histórico de fadiga < 3 semanas");
  if (cSleep < 0.8) confidenceReasons.push("Registros de sono incompletos");
  if (cAerobic < 0.7) confidenceReasons.push("Base aeróbica estimada sem RHR/wearable");

  // ── Classificação da fonte ────────────────────────────
  const confidenceSource: ConfidenceSource =
    finalConfidence >= 0.55 ? "moderate" : finalConfidence >= 0.35 ? "low" : "experimental";

  const disclaimer =
    confidenceSource === "experimental"
      ? "Estimativa experimental — registre sono e bem-estar diariamente para melhorar a precisão."
      : confidenceSource === "low"
        ? "Estimativa com dados parciais. Baseada em carga de treino, sono e recuperação percebida."
        : "Estimativa orientativa. Baseada em carga de treino, sono e base aeróbica.";

  const insight =
    clamped <= 24
      ? `Recuperação estimada em ${clamped}h — boa janela para o próximo treino.`
      : clamped <= 48
        ? `Recuperação estimada em ${clamped}h. Planeje o próximo treino com margem.`
        : `Recuperação estimada em ${clamped}h. Considere deload ou cardio regenerativo até lá.`;

  return {
    estimatedHours: clamped,
    readyAt,
    confidence: finalConfidence,
    confidenceSource,
    confidenceReasons,
    insight,
    disclaimer,
  };
}
