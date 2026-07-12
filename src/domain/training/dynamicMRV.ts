// ============================================================
// MRV dinâmico — ajusta o limite máximo recuperável por contexto.
//
// Base: VOLUME_LANDMARKS (Israetel/Helms). Modificadores:
//   - Fase cutting (déficit calórico):    −15%
//   - Sono médio < 6h nos últimos 7 dias: −10%
//   - Estresse médio alto (>= 4/5):       −10%
//   - Idade > 40:                          −5%
//
// Mínimo absoluto: nunca abaixo do MEV (senão a zona produtiva some).
// Refs: Israetel 2017 (MRV é contexto-dependente), Helms 2018.
// ============================================================

import { VOLUME_LANDMARKS, type VolumeZone } from "./index";
import type { DailyWellness } from "@/domain/recovery";
import type { Profile } from "@/lib/today-store-types";

export type MRVModifiers = {
  cutting: boolean;
  lowSleep: boolean;
  highStress: boolean;
  older: boolean;
  lowEA: boolean;
  criticalEA: boolean;
};

export type DynamicMRVResult = {
  group: string;
  baseMRV: number;
  adjustedMRV: number;
  deltaPct: number;
  modifiers: MRVModifiers;
  reasons: string[];
  /** Se true, progressão de carga deve ser bloqueada independente de RIR/volume. */
  blockProgression: boolean;
};

function avg(ns: number[]): number {
  if (!ns.length) return 0;
  return ns.reduce((a, b) => a + b, 0) / ns.length;
}

export function dynamicMRVFor(
  group: string,
  profile: Profile,
  last7Wellness: DailyWellness[],
  /** EA em kcal/kg LBM/dia — opcional; quando fornecida modifica MRV conforme IOC 2023. */
  energyAvailability?: number,
): DynamicMRVResult {
  const lm = VOLUME_LANDMARKS[group];
  const base = lm?.MRV ?? 20;
  const mev = lm?.MEV ?? 6;

  const sleepAvg = avg(last7Wellness.map((w) => w.sleepHours).filter((n) => n > 0));
  const stressAvg = avg(last7Wellness.map((w) => w.stress).filter((n) => n > 0));

  const ea = energyAvailability ?? Infinity;
  const mods: MRVModifiers = {
    cutting: profile.goal === "cut",
    lowSleep: sleepAvg > 0 && sleepAvg < 6,
    highStress: stressAvg >= 4,
    older: profile.age > 40,
    lowEA: ea >= 20 && ea < 30, // LEA — Loucks 2003 / IOC 2023
    criticalEA: ea < 20, // Risco RED-S — IOC 2023
  };

  let factor = 1;
  const reasons: string[] = [];
  if (mods.cutting) {
    factor -= 0.15;
    reasons.push("cutting −15%");
  }
  if (mods.lowSleep) {
    factor -= 0.1;
    reasons.push("sono <6h −10%");
  }
  if (mods.highStress) {
    factor -= 0.1;
    reasons.push("estresse alto −10%");
  }
  if (mods.older) {
    factor -= 0.05;
    reasons.push("idade >40 −5%");
  }
  if (mods.criticalEA) {
    factor -= 0.25;
    reasons.push(`EA crítica (${ea.toFixed(0)} kcal/kg LBM) −25%`);
  } else if (mods.lowEA) {
    factor -= 0.1;
    reasons.push(`EA baixa (${ea.toFixed(0)} kcal/kg LBM) −10%`);
  }

  const adjusted = Math.max(mev, Math.round(base * factor));
  const deltaPct = Math.round(((adjusted - base) / base) * 1000) / 10;
  const blockProgression = mods.criticalEA || (mods.lowEA && mods.cutting);

  return {
    group,
    baseMRV: base,
    adjustedMRV: adjusted,
    deltaPct,
    modifiers: mods,
    reasons,
    blockProgression,
  };
}

export function dynamicMRVAll(
  profile: Profile,
  last7Wellness: DailyWellness[],
  energyAvailability?: number,
): DynamicMRVResult[] {
  return Object.keys(VOLUME_LANDMARKS).map((g) =>
    dynamicMRVFor(g, profile, last7Wellness, energyAvailability),
  );
}

/** Reclassifica zona considerando MRV dinâmico (não o base). */
export function classifyVolumeDynamic(
  hardSetsWeek: number,
  group: string,
  adjustedMRV: number,
): VolumeZone {
  const lm = VOLUME_LANDMARKS[group];
  const MEV = lm?.MEV ?? 6;
  const MAV = lm?.MAV ?? Math.round(adjustedMRV * 0.7);
  if (hardSetsWeek < MEV) return "abaixo_MEV";
  if (hardSetsWeek < MAV) return "MEV_MAV";
  if (hardSetsWeek < adjustedMRV) return "MAV_MRV";
  return "acima_MRV";
}
