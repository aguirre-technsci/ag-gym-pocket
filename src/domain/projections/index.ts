// ============================================================
// Explicabilidade — converte os outputs científicos em frases
// curtas e auditáveis. Sem novos cálculos: só compõe explicações
// a partir dos módulos statistics/physiology/training/fatigue.
// ============================================================

import type { Profile, SessionEntry, WeightLog } from "@/lib/today-store-types";
import { weightTrend, detectWaterRetention } from "@/domain/statistics";
import {
  computeEA,
  forbesFatShare,
  dynamicEnergyDensity,
  volumeLoadTrainingKcal,
} from "@/domain/physiology";
import { deloadContextual, type ExerciseResolver } from "@/domain/fatigue";

export type Explanation = {
  title: string;
  body: string;
  source: string;
  confidence?: "baixa" | "média" | "alta";
};

// ---------- Ajuste semanal ----------

export function explainAdjustment(opts: {
  profile: Profile;
  trendKgWeek: number;
  targetKgWeek: number;
  kcalDelta: number;
}): Explanation {
  const bf = opts.profile.currentBodyFat ?? (opts.profile.sex === "m" ? 20 : 28);
  const direction = opts.targetKgWeek < 0 ? "deficit" : "surplus";
  const fatShare = forbesFatShare({
    weight: opts.profile.weight,
    bodyFatPct: bf,
    direction,
  });
  const density = dynamicEnergyDensity(fatShare);
  const gap = opts.targetKgWeek - opts.trendKgWeek;
  return {
    title: "Por que esse ajuste de kcal?",
    body:
      `Você está tendendo ${opts.trendKgWeek.toFixed(2)} kg/sem e a meta pede ${opts.targetKgWeek.toFixed(2)} kg/sem — diferença de ${gap.toFixed(2)} kg/sem. ` +
      `Com %BF ≈ ${bf.toFixed(0)}%, Forbes estima ${(fatShare * 100).toFixed(0)}% de gordura no Δpeso, dando densidade de ${Math.round(density)} kcal/kg. ` +
      `Logo: (${gap.toFixed(2)} kg × ${Math.round(density)} kcal/kg) / 7 dias ≈ ${opts.kcalDelta} kcal/dia.`,
    source: "Forbes 1987 + Hall 2011",
  };
}

// ---------- Salto de peso ----------

export function explainWeightSpike(logs: WeightLog[]): Explanation | null {
  const flags = detectWaterRetention(logs, 14);
  const last = flags[flags.length - 1];
  if (!last) return null;
  return {
    title: `Salto de ${last.delta > 0 ? "+" : ""}${last.delta} kg em ${last.date.slice(5)}`,
    body:
      `Esse salto está a ${last.zScore}σ da sua volatilidade típica e aconteceu em <72h. ` +
      `${last.reason} A balança costuma demorar 2-4 dias para refletir mudança real de tecido — espere a EWMA confirmar.`,
    source: "Hutchinson 1995 + Hall 2011",
    confidence: "alta",
  };
}

// ---------- Platô ----------

export function explainPlateau(logs: WeightLog[]): Explanation | null {
  const t = weightTrend(logs, 21);
  if (t.n < 8) return null;
  if (Math.abs(t.kgPerWeek) > 0.1) return null;
  return {
    title: "Estabilizado nas últimas 3 semanas",
    body:
      `Tendência EWMA ≈ ${t.kgPerWeek.toFixed(2)} kg/sem com ${t.n} pesagens (σ=${t.volatility} kg, R²=${t.r2}). ` +
      `Se o objetivo é cut/bulk, é hora de ajustar kcal — adaptação metabólica já comeu o déficit/superávit nominal.`,
    source: "EWMA + Hall 2011 (adaptação metabólica)",
    confidence: t.confidenceLabel,
  };
}

// ---------- Recuperação ----------

export function explainRecoveryState(opts: {
  profile: Profile;
  sessions: SessionEntry[];
  intakeKcal: number;
  resolveExercise?: ExerciseResolver;
}): Explanation {
  const bf = opts.profile.currentBodyFat ?? (opts.profile.sex === "m" ? 20 : 28);
  const lbm = opts.profile.weight * (1 - bf / 100);
  const last7 = opts.sessions.filter((s) => {
    const dt = (Date.now() - new Date(s.date).getTime()) / 86400000;
    return dt <= 7 && dt >= 0;
  });
  const exKcal = volumeLoadTrainingKcal(last7) / 7;
  const ea = computeEA({
    intakeKcal: opts.intakeKcal,
    exerciseKcal: exKcal,
    lbmKg: lbm,
  });
  const deloads = deloadContextual(
    opts.sessions,
    opts.resolveExercise ?? (() => undefined),
    4,
  ).filter((d) => d.recommendation === "deload");
  return {
    title: "Estado de recuperação",
    body:
      `EA = ${ea.ea} kcal/kg LBM/dia (${ea.zone}). ${ea.message} ` +
      (deloads.length > 0
        ? `Grupos sinalizando deload: ${deloads.map((d) => d.group).join(", ")}.`
        : `Nenhum grupo sinaliza deload nas últimas 4 semanas.`),
    source: "Loucks 2003 (EA) + Israetel (MEV/MRV)",
    confidence: ea.zone === "ok" ? "alta" : "média",
  };
}

// ---------- Limites do modelo ----------

export const MODEL_LIMITATIONS: { topic: string; detail: string }[] = [
  {
    topic: "Hall + Forbes",
    detail:
      "Modelo populacional. Diferenças individuais (NEAT, microbiota, genética) podem desviar 10-25% das previsões.",
  },
  {
    topic: "EWMA",
    detail:
      "Suaviza ruído mas atrasa em 5-10 dias. Em mudanças bruscas de rotina, confie mais nos eventos do que na tendência.",
  },
  {
    topic: "Energy Availability",
    detail:
      "Calculada com gasto de treino estimado (0.04 kcal por kg·rep·série). Cardio prolongado ou steps altos não entram — EA real pode ser menor.",
  },
  {
    topic: "MEV/MAV/MRV",
    detail:
      "Médias de Israetel. Indivíduos com mais experiência ou diferente genética podem ter landmarks ±30%.",
  },
];
