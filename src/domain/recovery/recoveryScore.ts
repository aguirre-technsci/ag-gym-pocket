// ============================================================
// Recovery Score 0-100 — modelo aditivo simples.
//
// Pesos base (com wearable):
//   sono            35 (duração + qualidade)
//   RHR / HRV       20 (delta do baseline pessoal)
//   estresse/dor    30
//   energia/humor   15
//
// Sem RHR → o peso 20 é redistribuído proporcionalmente.
// Referências:
// - Plews 2013 (HRV-guided training)
// - Kellmann 2018 (subjective markers tão preditivos quanto objetivos
//   em atletas amadores)
// ============================================================

import type { DailyWellness } from "./wellness";

export type RecoveryBreakdown = {
  score: number; // 0-100
  sleep: number; // contribuição absoluta
  autonomic: number;
  stressLoad: number;
  vitality: number;
  hasWearable: boolean;
  /** Quantos registros dos últimos 7 dias foram considerados. */
  samples: number;
  /** True se faltam dados — UI mostra "—" em vez de número. */
  insufficient: boolean;
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function avg<T>(arr: T[], pick: (x: T) => number | undefined): number | null {
  const ns = arr.map(pick).filter((v): v is number => typeof v === "number");
  if (!ns.length) return null;
  return ns.reduce((a, b) => a + b, 0) / ns.length;
}

/** Normaliza sono em horas → 0..1 (alvo 7.5h, sat ≥8h, zero <4h). */
function sleepHoursToUnit(h: number): number {
  if (h <= 4) return 0;
  if (h >= 8) return 1;
  return (h - 4) / 4;
}

/** Slider 1-5 onde "1 ruim, 5 bom". */
const goodLvl = (v: number) => clamp01((v - 1) / 4);
/** Slider 1-5 onde "1 bom, 5 ruim" (estresse, soreness). */
const badLvl = (v: number) => clamp01(1 - (v - 1) / 4);

/**
 * Recovery Score considerando últimos 7 dias.
 * `restingHRBaseline` é a média móvel histórica do usuário (sem ele,
 * só o último RHR vs penalty fixa não vale a pena calcular).
 */
export function recoveryScore(
  last7: DailyWellness[],
  restingHRBaseline?: number,
): RecoveryBreakdown {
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
    };
  }

  const sleepHrs = avg(last7, (w) => w.sleepHours) ?? 0;
  const sleepQ = avg(last7, (w) => w.sleepQuality) ?? 3;
  const stress = avg(last7, (w) => w.stress) ?? 3;
  const sore = avg(last7, (w) => w.soreness) ?? 3;
  const energy = avg(last7, (w) => w.energy) ?? 3;
  const mood = avg(last7, (w) => w.mood) ?? energy;
  const rhr = avg(last7, (w) => w.restingHR);

  const sleepUnit = 0.6 * sleepHoursToUnit(sleepHrs) + 0.4 * goodLvl(sleepQ);
  const stressUnit = (badLvl(stress) + badLvl(sore)) / 2;
  const vitalityUnit = (goodLvl(energy) + goodLvl(mood)) / 2;

  let autonomicUnit: number | null = null;
  const hrv = avg(last7, (w) => w.hrv_ms);

  if (hrv !== null && hrv > 0) {
    // HRV baseline dos últimos 28 dias (média simples dos registros disponíveis)
    // Score: HRV hoje vs baseline → normalizado 0..1
    // Altini 2021: HRV/baseline < 0.80 = recuperação comprometida; > 1.10 = excelente
    const hrvBaseline = restingHRBaseline
      ? null // usamos rhr abaixo quando baseline de RHR disponível
      : null;
    void hrvBaseline;
    // Normaliza diretamente pelo percentual: 60ms baseline típico adulto treinado
    // Usuário sem histórico: comparamos HRV com referência populacional (60ms)
    const refHRV = 60; // ms — referência conservadora para adultos ativos
    autonomicUnit = clamp01(hrv / refHRV);
  } else if (rhr !== null && restingHRBaseline && restingHRBaseline > 30) {
    // Fallback: usa RHR delta vs baseline quando HRV não disponível
    // +10bpm vs baseline ~ recuperação ruim (zero); -5bpm ~ ótima (1).
    const delta = rhr - restingHRBaseline;
    autonomicUnit = clamp01(1 - (delta + 5) / 15);
  }

  const hasWearable = autonomicUnit !== null;
  // Redistribui peso autonômico se ausente.
  const wSleep = 35;
  const wStress = 30;
  const wVit = 15;
  const wAuto = 20;
  const total = hasWearable ? 100 : wSleep + wStress + wVit;
  const sleepPts = (sleepUnit * wSleep * 100) / total;
  const stressPts = (stressUnit * wStress * 100) / total;
  const vitPts = (vitalityUnit * wVit * 100) / total;
  const autoPts = hasWearable ? ((autonomicUnit as number) * wAuto * 100) / total : 0;

  const score = Math.round(sleepPts + stressPts + vitPts + autoPts);

  return {
    score,
    sleep: Math.round(sleepPts),
    autonomic: Math.round(autoPts),
    stressLoad: Math.round(stressPts),
    vitality: Math.round(vitPts),
    hasWearable,
    samples: last7.length,
    insufficient: last7.length < 2,
  };
}

/** Média móvel do RHR dos últimos 28 dias — usado como baseline pessoal. */
export function restingHRBaseline(history: DailyWellness[]): number | undefined {
  const cutoff = Date.now() - 28 * 86400000;
  const recent = history.filter(
    (w) => new Date(w.date).getTime() >= cutoff && typeof w.restingHR === "number",
  );
  if (recent.length < 5) return undefined;
  const sum = recent.reduce((a, w) => a + (w.restingHR ?? 0), 0);
  return Math.round(sum / recent.length);
}
