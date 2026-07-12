// ============================================================
// Effective Reps Engine (ERE) + Stimulus Density Engine (SDE)
// RFC 2
// ============================================================

import type { SessionEntry } from "@/lib/today-store-types";

export function motorRecruitment(rir: number): number {
  return 1 / (1 + Math.exp(1.4 * (rir - 2)));
}

export function effectiveRepScore(reps: number, rir: number, load: number, e1rm: number): number {
  if (e1rm <= 0) return 0;
  const ri = Math.min(1, load / e1rm);
  return Math.round(reps * motorRecruitment(rir) * ri * 100) / 100;
}

export function densityMultiplier(restSeconds: number): number {
  if (restSeconds >= 30) return 1.0;
  return Math.min(1.25, 1 + ((30 - restSeconds) / 30) * 0.25);
}

export function effectiveSetScore(ersAdj: number): number {
  return Math.round((ersAdj / 6) * 100) / 100;
}

export type ERSClass = "baixo" | "moderado" | "alto" | "muito_alto";
export function classifyERS(ers: number): ERSClass {
  if (ers < 3) return "baixo";
  if (ers < 6) return "moderado";
  if (ers < 10) return "alto";
  return "muito_alto";
}

export function fatigueCostERS(sets: number, load: number, e1rm: number, rir: number): number {
  if (e1rm <= 0) return 0;
  const ri = Math.min(1, load / e1rm);
  return Math.round(sets * ri * (1 + (5 - Math.max(0, rir)) / 5) * 100) / 100;
}

export type SFRClass = "ineficiente" | "adequado" | "muito_bom" | "excelente";
export function classifySFR(sfr: number): SFRClass {
  if (sfr < 0.8) return "ineficiente";
  if (sfr < 1.2) return "adequado";
  if (sfr < 1.5) return "muito_bom";
  return "excelente";
}

export type SetERSResult = {
  setId: string;
  ers: number;
  ersAdj: number;
  ess: number;
  recruitment: number;
  relativeIntensity: number;
  classification: ERSClass;
};

export type SessionERSResult = {
  sets: SetERSResult[];
  totalERS: number;
  totalFC: number;
  sfr: number;
  sfrClass: SFRClass;
  stimulusDensityIndex: number;
  confidence: number;
  confidenceReasons: string[];
};

export function calcSessionERS(
  sessionSets: SessionEntry[],
  e1rmByEx: Map<string, number>,
  totalMinutes: number,
  restSeconds = 90,
): SessionERSResult {
  const confidenceReasons: string[] = [];
  let dataCompleteness = 1.0;
  const dm = densityMultiplier(restSeconds);
  const sets: SetERSResult[] = [];
  let totalERS = 0;
  let totalFC = 0;

  for (const s of sessionSets) {
    const e1rm = e1rmByEx.get(s.exerciseId) ?? 0;
    if (e1rm === 0) {
      dataCompleteness *= 0.85;
      confidenceReasons.push("e1RM ausente");
    }
    if (s.rir === undefined) {
      dataCompleteness *= 0.8;
      confidenceReasons.push("RIR não informado");
    }
    const rir = s.rir ?? 2;
    const ers = effectiveRepScore(s.reps, rir, s.carga, e1rm || s.carga);
    const ersAdj = Math.round(ers * dm * 100) / 100;
    const ess = effectiveSetScore(ersAdj);
    const ri = e1rm > 0 ? Math.min(1, s.carga / e1rm) : 0.75;
    sets.push({
      setId: s.id,
      ers,
      ersAdj,
      ess,
      recruitment: Math.round(motorRecruitment(rir) * 1000) / 1000,
      relativeIntensity: Math.round(ri * 100) / 100,
      classification: classifyERS(ersAdj),
    });
    totalERS += ersAdj;
    totalFC += fatigueCostERS(1, s.carga, e1rm || s.carga, rir);
  }

  totalERS = Math.round(totalERS * 100) / 100;
  totalFC = Math.round(totalFC * 100) / 100;
  const sfr = totalFC > 0 ? Math.round((totalERS / totalFC) * 100) / 100 : 0;
  const sdi = totalMinutes > 0 ? Math.round((totalERS / totalMinutes) * 100) / 100 : 0;
  const mq = sessionSets.every((s) => s.rir !== undefined) ? 1.0 : 0.75;
  const confidence = Math.round(dataCompleteness * mq * 100) / 100;

  return {
    sets,
    totalERS,
    totalFC,
    sfr,
    sfrClass: classifySFR(sfr),
    stimulusDensityIndex: sdi,
    confidence,
    confidenceReasons: [...new Set(confidenceReasons)],
  };
}

export function calcRecoveryDemand(totalFC: number, strategyMultiplier: number): number {
  return Math.round(totalFC * strategyMultiplier * 100) / 100;
}
