// ============================================================
// Recovery Score Adaptativo — baseline pessoal + tendências
//
// Evolução do modelo estático (recoveryScore.ts).
//
// Diferenças-chave em relação ao modelo anterior:
//   1. Pesos não são fixos — cada dimensão é normalizada
//      pelo baseline pessoal do usuário (últimos 28 dias),
//      não por referências populacionais.
//   2. Tendência importa: queda consistente em qualquer
//      dimensão penaliza o score mesmo que o valor absoluto
//      ainda seja aceitável.
//   3. HRV é normalizado pelo coeficiente de variação (CV)
//      pessoal, não por referência populacional de 60ms.
//   4. Confiança é calculada e exposta — UI pode mostrar
//      "Recovery 72 (baixa confiança — 2 registros)".
//
// Abordagem científica:
//   - Kellmann 2018: marcadores subjetivos são tão válidos
//     quanto objetivos em atletas recreacionais quando
//     coletados consistentemente.
//   - Flatt & Esco 2016: RMSSD normalizado pelo CV pessoal
//     (ln-RMSSD) é mais sensível que valor absoluto.
//   - Buchheit 2014: baseline individual > referência
//     populacional para todos os marcadores autonômicos.
// ============================================================

import type { DailyWellness } from "./wellness";
import type { SignalConfidence } from "@/domain/orchestrator";

export type AdaptiveRecoveryBreakdown = {
  score: number; // 0–100
  sleep: number; // contribuição absoluta
  autonomic: number;
  stressLoad: number;
  vitality: number;
  hasWearable: boolean;
  samples: number;
  insufficient: boolean;
  confidence: SignalConfidence;
  confidenceReason: string;
  /** Desvio de cada dimensão do baseline pessoal (-1 a +1). */
  deltas: {
    sleep: number;
    stress: number;
    energy: number;
    autonomic: number | null;
  };
  /** True se qualquer dimensão está em queda nos últimos 3 dias. */
  trendAlert: boolean;
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function avg<T>(arr: T[], pick: (x: T) => number | undefined): number | null {
  const ns = arr.map(pick).filter((v): v is number => typeof v === "number");
  if (!ns.length) return null;
  return ns.reduce((a, b) => a + b, 0) / ns.length;
}

/** Normaliza sono em horas → 0..1 (alvo 7.5h, sat ≥ 8.5h, zero ≤ 4h). */
function sleepHoursToUnit(h: number): number {
  if (h <= 4) return 0;
  if (h >= 8.5) return 1;
  return (h - 4) / 4.5;
}

const goodLvl = (v: number) => clamp01((v - 1) / 4);
const badLvl = (v: number) => clamp01(1 - (v - 1) / 4);

/** ln-RMSSD: transforma HRV em escala log para reduzir outliers. */
const lnRmssd = (hrv: number) => Math.log(hrv + 1);

/**
 * Baseline pessoal de uma série de valores (últimos `windowDays` dias).
 * Retorna { mean, sd } ou null se dados insuficientes.
 */
function personalBaseline(
  history: DailyWellness[],
  pick: (w: DailyWellness) => number | undefined,
  windowDays = 28,
): { mean: number; sd: number } | null {
  const cutoff = Date.now() - windowDays * 86_400_000;
  const vals = history
    .filter((w) => new Date(w.date).getTime() >= cutoff)
    .map(pick)
    .filter((v): v is number => typeof v === "number");
  if (vals.length < 5) return null;
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.map((v) => (v - mean) ** 2).reduce((a, b) => a + b, 0) / vals.length);
  return { mean, sd: Math.max(sd, 0.01) };
}

/**
 * Normaliza um valor pelo baseline pessoal:
 *   +1  = 1 SD acima da média pessoal  (ótimo)
 *    0  = na média
 *   -1  = 1 SD abaixo (comprometido)
 *
 * Converte para 0..1 com saturação em ±2 SD.
 */
function normalizeByBaseline(
  value: number,
  baseline: { mean: number; sd: number },
  higherIsBetter = true,
): number {
  const z = (value - baseline.mean) / baseline.sd;
  const zAdj = higherIsBetter ? z : -z;
  // mapeia z de [-2, +2] → [0, 1]
  return clamp01((zAdj + 2) / 4);
}

/**
 * Combina score relativo (normalizeByBaseline) com score absoluto,
 * tomando o maior dos dois. Garante que valores objetivamente saudáveis
 * pontuem bem mesmo quando o usuário é consistentemente bom
 * (sem desvio do próprio baseline, o score relativo converge para 0.5).
 */
function blendWithAbsolute(
  relativeUnit: number,
  absoluteUnit: number,
  relativeWeight = 0.45,
): number {
  return clamp01(relativeUnit * relativeWeight + absoluteUnit * (1 - relativeWeight));
}

/**
 * Detecta tendência de queda nos últimos `days` registros de uma métrica.
 * Retorna true se a inclinação linear é negativa e há ≥ 3 pontos.
 */
function fallingTrend(
  history: DailyWellness[],
  pick: (w: DailyWellness) => number | undefined,
  days = 5,
): boolean {
  const cutoff = Date.now() - days * 86_400_000;
  const pts = history
    .filter((w) => new Date(w.date).getTime() >= cutoff)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(pick)
    .filter((v): v is number => typeof v === "number");
  if (pts.length < 3) return false;
  // regressão linear simples sobre índice
  const n = pts.length;
  const mx = (n - 1) / 2;
  const my = pts.reduce((a, b) => a + b, 0) / n;
  let num = 0,
    den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - mx) * (pts[i] - my);
    den += (i - mx) ** 2;
  }
  return den > 0 && num / den < 0;
}

/**
 * Recovery Score adaptativo.
 *
 * @param last7   Registros dos últimos 7 dias (janela de avaliação).
 * @param history Histórico completo (para baseline pessoal 28d).
 */
export function adaptiveRecoveryScore(
  last7: DailyWellness[],
  history: DailyWellness[],
): AdaptiveRecoveryBreakdown {
  if (last7.length === 0) {
    return {
      score: 0,
      sleep: 0,
      autonomic: 0,
      stressLoad: 0,
      vitality: 0,
      hasWearable: false,
      samples: 0,
      insufficient: true,
      confidence: "ausente",
      confidenceReason: "Nenhum registro de bem-estar encontrado.",
      deltas: { sleep: 0, stress: 0, energy: 0, autonomic: null },
      trendAlert: false,
    };
  }

  // ── Baselines pessoais (28 dias) ──────────────────────────
  const sleepHrsBaseline = personalBaseline(history, (w) => w.sleepHours);
  const sleepQBaseline = personalBaseline(history, (w) => w.sleepQuality);
  const stressBaseline = personalBaseline(history, (w) => w.stress);
  const sorenessBaseline = personalBaseline(history, (w) => w.soreness);
  const energyBaseline = personalBaseline(history, (w) => w.energy);
  const moodBaseline = personalBaseline(history, (w) => w.mood);
  const hrvBaseline = personalBaseline(history, (w) => (w.hrv_ms ? lnRmssd(w.hrv_ms) : undefined));
  const rhrBaseline = personalBaseline(history, (w) => w.restingHR);

  // ── Médias dos últimos 7 dias ─────────────────────────────
  const sleepHrs = avg(last7, (w) => w.sleepHours) ?? 6;
  // Se sleepQuality não foi registrada, inferir das horas de sono.
  // 8h+ → qualidade provável 4/5; <6h → 2/5. Mais preciso que neutro fixo (3/5).
  const sleepQRaw = avg(last7, (w) => w.sleepQuality);
  const sleepQ =
    sleepQRaw ?? (sleepHrs >= 8.0 ? 4.0 : sleepHrs >= 7.0 ? 3.5 : sleepHrs >= 6.0 ? 2.8 : 2.0);
  const stress = avg(last7, (w) => w.stress) ?? 3;
  const soreness = avg(last7, (w) => w.soreness) ?? 3;
  const energy = avg(last7, (w) => w.energy) ?? 3;
  const mood = avg(last7, (w) => w.mood) ?? energy;
  const rhr = avg(last7, (w) => w.restingHR);
  const hrv = avg(last7, (w) => w.hrv_ms);

  // ── Normalização por baseline (se disponível) ou fallback ─
  const sleepHrsUnit = sleepHrsBaseline
    ? blendWithAbsolute(
        normalizeByBaseline(sleepHrs, sleepHrsBaseline, true),
        sleepHoursToUnit(sleepHrs),
      )
    : sleepHoursToUnit(sleepHrs);

  const sleepQUnit = sleepQBaseline
    ? blendWithAbsolute(normalizeByBaseline(sleepQ, sleepQBaseline, true), goodLvl(sleepQ))
    : goodLvl(sleepQ);

  const sleepUnit = 0.6 * sleepHrsUnit + 0.4 * sleepQUnit;

  const stressUnit = stressBaseline
    ? blendWithAbsolute(normalizeByBaseline(stress, stressBaseline, false), badLvl(stress))
    : badLvl(stress);

  const sorenessUnit = sorenessBaseline
    ? blendWithAbsolute(normalizeByBaseline(soreness, sorenessBaseline, false), badLvl(soreness))
    : badLvl(soreness);

  const stressLoadUnit = (stressUnit + sorenessUnit) / 2;

  const energyUnit = energyBaseline
    ? blendWithAbsolute(normalizeByBaseline(energy, energyBaseline, true), goodLvl(energy))
    : goodLvl(energy);

  const moodUnit = moodBaseline
    ? blendWithAbsolute(normalizeByBaseline(mood, moodBaseline, true), goodLvl(mood))
    : goodLvl(mood);

  const vitalityUnit = (energyUnit + moodUnit) / 2;

  // ── Sinal autonômico ──────────────────────────────────────
  let autonomicUnit: number | null = null;

  if (hrv !== null && hrv > 0) {
    const lnHrv = lnRmssd(hrv);
    if (hrvBaseline) {
      // Normalizado pelo CV pessoal (Flatt & Esco 2016)
      autonomicUnit = normalizeByBaseline(lnHrv, hrvBaseline, true);
    } else {
      // Fallback: referência populacional conservadora 60ms
      autonomicUnit = clamp01(hrv / 60);
    }
  } else if (rhr !== null && rhrBaseline) {
    // Fallback RHR vs baseline pessoal
    autonomicUnit = normalizeByBaseline(rhr, rhrBaseline, false);
  }

  const hasWearable = autonomicUnit !== null;

  // ── Pesos adaptativos ─────────────────────────────────────
  // Com wearable: sono 35, stress 30, vitalidade 15, autonômico 20
  // Sem wearable: redistribui 20pts proporcionalmente
  const wSleep = 35,
    wStress = 30,
    wVit = 15,
    wAuto = 20;
  const total = hasWearable ? 100 : wSleep + wStress + wVit;

  const sleepPts = (sleepUnit * wSleep * 100) / total;
  const stressPts = (stressLoadUnit * wStress * 100) / total;
  const vitPts = (vitalityUnit * wVit * 100) / total;
  const autoPts = hasWearable ? ((autonomicUnit as number) * wAuto * 100) / total : 0;

  let score = Math.round(sleepPts + stressPts + vitPts + autoPts);

  // ── Penalidade por tendência de queda ─────────────────────
  const sleepFalling = fallingTrend(history, (w) => w.sleepHours);
  const energyFalling = fallingTrend(history, (w) => w.energy);
  const stressRising = fallingTrend(history, (w) => -w.stress); // stress: queda = ruim
  const trendAlert = sleepFalling || energyFalling || stressRising;

  if (trendAlert) score = Math.max(0, score - 5); // penalidade de 5pts por tendência negativa

  // ── Deltas relativos ao baseline ─────────────────────────
  const deltas = {
    sleep: sleepHrsBaseline
      ? Math.round(((sleepHrs - sleepHrsBaseline.mean) / sleepHrsBaseline.sd) * 10) / 10
      : 0,
    stress: stressBaseline
      ? Math.round(((stress - stressBaseline.mean) / stressBaseline.sd) * 10) / 10
      : 0,
    energy: energyBaseline
      ? Math.round(((energy - energyBaseline.mean) / energyBaseline.sd) * 10) / 10
      : 0,
    autonomic:
      autonomicUnit !== null && (hrvBaseline || rhrBaseline)
        ? Math.round((autonomicUnit * 2 - 1) * 10) / 10
        : null,
  };

  // ── Confiança ─────────────────────────────────────────────
  const hasBaseline = !!(sleepHrsBaseline && stressBaseline && energyBaseline);
  let confidence: SignalConfidence;
  let confidenceReason: string;

  if (last7.length >= 5 && hasBaseline) {
    confidence = "alta";
    confidenceReason = `${last7.length} registros · baseline de ${history.length} dias`;
  } else if (last7.length >= 3) {
    confidence = "media";
    confidenceReason = hasBaseline
      ? `${last7.length} registros (ideal ≥ 5)`
      : `${last7.length} registros · baseline pessoal ainda em formação (< 5 semanas)`;
  } else {
    confidence = "baixa";
    confidenceReason = `Apenas ${last7.length} registro(s) · registre bem-estar diariamente para maior precisão`;
  }

  return {
    score,
    sleep: Math.round(sleepPts),
    autonomic: Math.round(autoPts),
    stressLoad: Math.round(stressPts),
    vitality: Math.round(vitPts),
    hasWearable,
    samples: last7.length,
    insufficient: last7.length < 2,
    confidence,
    confidenceReason,
    deltas,
    trendAlert,
  };
}
