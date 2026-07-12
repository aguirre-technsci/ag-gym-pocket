// ============================================================
// Readiness = Recovery × Fadiga de treino × Performance recente.
//
// Combina Recovery Score (subjetivo+autonômico) com 2 sinais de treino:
//   - fatigueLoad: razão entre carga semanal atual e média 4 semanas
//   - performanceTrend: força subindo (+), platô (0), caindo (−)
// ============================================================

import type { SessionEntry } from "@/lib/today-store-types";
import type { RecoveryBreakdown } from "./recoveryScore";
import { calcACWR } from "@/domain/fatigue/acwr";

export type ReadinessLevel = "pronto" | "cauteloso" | "deload";

export type ReadinessResult = {
  score: number; // 0-100
  level: ReadinessLevel;
  reasons: string[];
  insufficient: boolean;
  acwr: number;
};

export function readinessScore(
  recovery: RecoveryBreakdown,
  sessions: SessionEntry[],
): ReadinessResult {
  const reasons: string[] = [];

  if (recovery.insufficient) {
    return {
      score: 0,
      level: "cauteloso",
      reasons: ["Registre bem-estar por ≥2 dias para um cálculo confiável."],
      insufficient: true,
      acwr: 1,
    };
  }

  // ACWR via EWMA suavizado (Hulin 2016 / Gabbett 2016)
  const acwrResult = calcACWR(sessions);
  const { acwr, zone: acwrZone } = acwrResult;

  // Fator de fadiga baseado no ACWR validado (zona segura: 0.8–1.3)
  let fatigueAdj: number;
  if (acwrZone === "otima") {
    fatigueAdj = 1.0;
  } else if (acwrZone === "baixa") {
    fatigueAdj = 1.02; // leve bônus por recuperação ativa
  } else if (acwrZone === "atencao") {
    fatigueAdj = 0.85;
    reasons.push(`ACWR ${acwr.toFixed(2)} — carga aguda elevada vs crônica.`);
  } else {
    fatigueAdj = 0.65;
    reasons.push(`ACWR ${acwr.toFixed(2)} — pico de carga excessivo. Reduza volume.`);
  }

  const score = Math.round(recovery.score * fatigueAdj);

  // Razões qualitativas do lado recovery.
  if (recovery.sleep < 18) reasons.push("Sono curto ou de baixa qualidade.");
  if (recovery.stressLoad < 15) reasons.push("Estresse / dor muscular elevados.");
  if (recovery.vitality < 8) reasons.push("Energia e humor baixos.");
  if (recovery.hasWearable && recovery.autonomic < 10) reasons.push("RHR/HRV abaixo do baseline.");

  let level: ReadinessLevel;
  if (score >= 70) level = "pronto";
  else if (score >= 45) level = "cauteloso";
  else level = "deload";

  if (reasons.length === 0) reasons.push("Sinais consistentes de boa recuperação.");

  return { score, level, reasons, insufficient: false, acwr };
}
