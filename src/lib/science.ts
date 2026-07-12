// Motor científico — fórmulas validadas.
// Refs:
// - Hall KD et al. Lancet 2011 (Quantification of the effect of energy
//   imbalance on bodyweight). NIH Body Weight Planner.
// - Helms ER, Israetel M — Renaissance Periodization / The Muscle and Strength
//   Pyramid (limites de ganho magro natural, MEV/MAV/MRV).
// - Boer P. Estimated lean body mass (1984).
//
// Tudo aqui é puro (sem React, sem storage) e testável.

import type { Profile, WeightLog } from "./today-store";
import { calcTargets, KCAL_PER_KG } from "./today-store";
import { weightTrend } from "@/domain/statistics";
import { forbesFatShare, dynamicEnergyDensity } from "@/domain/physiology";

// ============== 1. Modelo Hall simplificado ==============
//
// Diferente da regra "7700 kcal = 1 kg", o Hall considera:
// - Adaptação metabólica: TDEE cai conforme o peso cai (10-15% após ~4 sem).
// - Energia por kg de tecido perdido varia (gordura ~9000, magro ~1800).
//
// Versão reduzida — integração diária com Euler.

export type HallProjectionPoint = {
  day: number;
  weight: number;
  tdee: number;
};

export function projectWeightHall(opts: {
  startWeight: number;
  height: number;
  age: number;
  sex: "m" | "f";
  activityFactor: number;
  intakeKcal: number; // ingestão diária média
  days: number;
  bodyFatPct?: number; // 0-100 opcional; sem isso assume 20% (h) / 28% (m)
}): HallProjectionPoint[] {
  const bfStart = opts.bodyFatPct ?? (opts.sex === "m" ? 20 : 28);
  let weight = opts.startWeight;
  // Estimativa simples de massa magra
  let lbm = weight * (1 - bfStart / 100);
  let fat = weight - lbm;

  const out: HallProjectionPoint[] = [];
  for (let day = 0; day <= opts.days; day++) {
    const bmr =
      opts.sex === "m"
        ? 10 * weight + 6.25 * opts.height - 5 * opts.age + 5
        : 10 * weight + 6.25 * opts.height - 5 * opts.age - 161;
    // Adaptação metabólica: até -15% quando déficit cumulativo passa de ~50 dias.
    const adapt = Math.min(
      0.15,
      Math.max(0, ((opts.startWeight - weight) / opts.startWeight) * 1.5),
    );
    const tdee = bmr * opts.activityFactor * (1 - adapt);
    out.push({
      day,
      weight: Math.round(weight * 10) / 10,
      tdee: Math.round(tdee),
    });

    const balance = opts.intakeKcal - tdee; // kcal/dia
    // Forbes (1987): fração de gordura no Δpeso varia com %BF atual.
    const bfNow = (fat / Math.max(0.1, weight)) * 100;
    const fatShare = forbesFatShare({
      weight,
      bodyFatPct: bfNow,
      direction: balance < 0 ? "deficit" : "surplus",
    });
    const leanShare = 1 - fatShare;
    // Energias (kcal/kg):
    const E_FAT = 9000;
    const E_LEAN = 1800;
    const dFat = (balance * fatShare) / E_FAT;
    const dLean = (balance * leanShare) / E_LEAN;
    fat = Math.max(0, fat + dFat);
    lbm = Math.max(0, lbm + dLean);
    weight = fat + lbm;
  }
  return out;
}

// ============== 3. Lean body mass (Boer) ==============

export function lbmBoer(weight: number, height: number, sex: "m" | "f"): number {
  return sex === "m"
    ? 0.407 * weight + 0.267 * height - 19.2
    : 0.252 * weight + 0.473 * height - 48.3;
}

// ============== 4. Auto-ajuste semanal ==============
//
// Compara tendência real (slope dos últimos 14d de peso) com tendência meta.
// Retorna ajuste sugerido em kcal/dia.

export type WeeklyAdjust = {
  trendKgPerWeek: number; // real
  targetKgPerWeek: number; // necessário pra meta
  suggestedKcalDelta: number; // somar/cortar por dia
  withinSafeLimit: boolean;
  reason: string;
};

export function computeWeeklyAdjust(
  profile: Profile,
  logs: WeightLog[],
  targetDateIso?: string,
): WeeklyAdjust | null {
  if (!profile.targetWeight) return null;
  const trendDetail = weightTrend(logs, 21);
  const trend = trendDetail.kgPerWeek;
  const totalNeeded = profile.targetWeight - profile.weight;

  let weeksHorizon = 12;
  if (targetDateIso) {
    const days = Math.max(7, (new Date(targetDateIso).getTime() - Date.now()) / 86400000);
    weeksHorizon = days / 7;
  }
  const targetKgWeek = totalNeeded / weeksHorizon;

  // Limite fisiológico:
  const maxLoss = -profile.weight * 0.01;
  const maxGain = profile.weight * 0.005;
  const within = targetKgWeek >= maxLoss && targetKgWeek <= maxGain;
  const safeTarget = Math.max(maxLoss, Math.min(maxGain, targetKgWeek));

  // Δkcal/dia = (target − trend) × densidade dinâmica (Forbes) / 7.
  const bf = profile.currentBodyFat ?? (profile.sex === "m" ? 20 : 28);
  const direction = safeTarget < 0 ? "deficit" : "surplus";
  const density = dynamicEnergyDensity(
    forbesFatShare({ weight: profile.weight, bodyFatPct: bf, direction }),
  );
  const delta = Math.round(((safeTarget - trend) * density) / 7);
  // Fallback p/ ambientes que ainda referenciam KCAL_PER_KG (mantém import vivo).
  void KCAL_PER_KG;

  return {
    trendKgPerWeek: Math.round(trend * 100) / 100,
    targetKgPerWeek: Math.round(safeTarget * 100) / 100,
    suggestedKcalDelta: delta,
    withinSafeLimit: within,
    reason: within
      ? "Dentro do limite saudável (±1%/sem)"
      : "Meta agressiva — ajustada ao máximo seguro",
  };
}

// ============== 5. Aderência + Streak ==============

export type DailyAdherence = {
  date: string;
  kcalOk: boolean;
  protOk: boolean;
  waterOk: boolean;
  score: number; // 0-100
};

export function dailyAdherence(opts: {
  date: string;
  kcal: number;
  prot: number;
  waterMl: number;
  targets: ReturnType<typeof calcTargets>;
}): DailyAdherence {
  // OK se dentro de ±10% do alvo
  const kcalOk = opts.kcal >= opts.targets.kcal * 0.9 && opts.kcal <= opts.targets.kcal * 1.1;
  const protOk = opts.prot >= opts.targets.prot * 0.9;
  const waterOk = opts.waterMl >= opts.targets.water * 0.9;
  const score = Math.round(((kcalOk ? 1 : 0) + (protOk ? 1 : 0) + (waterOk ? 1 : 0)) * (100 / 3));
  return { date: opts.date, kcalOk, protOk, waterOk, score };
}

export function computeStreak(scores: { date: string; score: number }[]): number {
  // Dias consecutivos (a partir de hoje, retrocedendo) com score >= 70
  const byDate = new Map(scores.map((s) => [s.date, s.score]));
  let streak = 0;
  const d = new Date();
  for (let i = 0; i < 365; i++) {
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const s = byDate.get(iso) ?? 0;
    if (s >= 70) streak++;
    else if (i > 0) break; // permite hoje ainda em construção
    d.setDate(d.getDate() - 1);
  }
  return streak;
}
