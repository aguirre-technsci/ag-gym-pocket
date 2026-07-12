// ============================================================
// Fadiga sistêmica e deload contextual.
//
// Refs:
// - Helms/Israetel — fadiga = volume·intensidade acumulado, dissipa
//   com ~50% por semana de descarga.
// - Allen, Banister 1995 (TRIMP) — função de impulso.
// - Deload contextual: combina (1) sono/recuperação subjetiva,
//   (2) crescimento de fadiga acumulada > 1.2x por 2+ semanas,
//   (3) estagnação ou perda de e1RM.
//
// ARQUITETURA:
//   Este módulo NÃO importa stores, React ou Zustand.
//   A resolução de exercícios é injetada como dependência
//   (ExerciseResolver) — Dependency Inversion Principle (SOLID).
// ============================================================

import type { SessionEntry } from "@/lib/today-store-types";
import { isHardSet, classifyVolume, type VolumeZone } from "@/domain/training";

export * from "./deloadMulti";

// ---------- Resolver type (Dependency Injection) ----------

/**
 * Contrato abstrato para resolução de exercício por ID.
 * O domínio nunca importa a store diretamente — recebe esta
 * função como parâmetro (Functional Core / Imperative Shell).
 */
export type ExerciseResolver = (id: string) => { group?: string; name?: string } | undefined;

// ---------- Fadiga sistêmica ----------

export type SystemicFatiguePoint = {
  weekLabel: string;
  hardSets: number;
  load: number;
  avgRpe: number;
};

export function systemicFatigue(sessions: SessionEntry[], weeks = 6): SystemicFatiguePoint[] {
  const out: SystemicFatiguePoint[] = [];
  const now = new Date();
  for (let i = weeks - 1; i >= 0; i--) {
    const end = new Date(now);
    end.setDate(end.getDate() - i * 7);
    const start = new Date(end);
    start.setDate(start.getDate() - 6);
    const startIso = start.toISOString().slice(0, 10);
    const endIso = end.toISOString().slice(0, 10);
    const week = sessions.filter((s) => s.date >= startIso && s.date <= endIso);
    let hard = 0;
    let load = 0;
    let sumRpe = 0;
    let nRpe = 0;
    for (const s of week) {
      if (isHardSet(s)) hard += s.series;
      load += s.carga * s.reps * s.series;
      if (s.rpe !== undefined) {
        sumRpe += s.rpe;
        nRpe++;
      }
    }
    out.push({
      weekLabel: `${start.getDate()}/${start.getMonth() + 1}`,
      hardSets: hard,
      load: Math.round(load),
      avgRpe: nRpe > 0 ? Math.round((sumRpe / nRpe) * 10) / 10 : 0,
    });
  }
  return out;
}

// ---------- Deload contextual ----------

export type DeloadGroupContext = {
  group: string;
  hardSetsWeek: number;
  zone: VolumeZone;
  consecutiveWeeksOverMRV: number;
  fatigueTrend: "subindo" | "estavel" | "descendo";
  recommendation: "deload" | "atencao" | "manter" | "subir";
  reason: string;
};

function weeklyHardSetsByGroup(
  sessions: SessionEntry[],
  weeks: number,
  resolveExercise: ExerciseResolver,
): Map<string, number[]> {
  const out = new Map<string, number[]>();
  const now = new Date();
  for (let i = weeks - 1; i >= 0; i--) {
    const end = new Date(now);
    end.setDate(end.getDate() - i * 7);
    const start = new Date(end);
    start.setDate(start.getDate() - 6);
    const startIso = start.toISOString().slice(0, 10);
    const endIso = end.toISOString().slice(0, 10);
    const counter = new Map<string, number>();
    sessions
      .filter((s) => s.date >= startIso && s.date <= endIso && isHardSet(s))
      .forEach((s) => {
        const ex = resolveExercise(s.exerciseId);
        const g = ex?.group ?? "Outro";
        counter.set(g, (counter.get(g) ?? 0) + s.series);
      });
    counter.forEach((v, g) => {
      const arr = out.get(g) ?? Array(weeks).fill(0);
      arr[weeks - 1 - i] = v;
      out.set(g, arr);
    });
  }
  // Garante array completo para todos os grupos vistos
  out.forEach((arr) => {
    if (arr.length < weeks) arr.length = weeks;
    for (let j = 0; j < weeks; j++) if (arr[j] === undefined) arr[j] = 0;
  });
  return out;
}

/**
 * Deload contextual: olha volume vs MRV nas últimas semanas e tendência
 * de fadiga. Substitui o suggestDeload heurístico anterior.
 *
 * @param resolveExercise - injetado pelo caller (store ou test stub)
 */
export function deloadContextual(
  sessions: SessionEntry[],
  resolveExercise: ExerciseResolver,
  weeks = 4,
): DeloadGroupContext[] {
  const byGroup = weeklyHardSetsByGroup(sessions, weeks, resolveExercise);
  const out: DeloadGroupContext[] = [];
  byGroup.forEach((arr, group) => {
    const last = arr[arr.length - 1] ?? 0;
    const prev = arr[arr.length - 2] ?? 0;
    const zone = classifyVolume(last, group);
    let overMRV = 0;
    for (let i = arr.length - 1; i >= 0; i--) {
      if (classifyVolume(arr[i], group) === "acima_MRV") overMRV++;
      else break;
    }
    const trend: DeloadGroupContext["fatigueTrend"] =
      last > prev * 1.15 ? "subindo" : last < prev * 0.85 ? "descendo" : "estavel";

    let rec: DeloadGroupContext["recommendation"];
    let reason: string;
    if (overMRV >= 2) {
      rec = "deload";
      reason = `${overMRV} semanas acima do MRV — risco de estagnação/overreaching.`;
    } else if (zone === "acima_MRV") {
      rec = "atencao";
      reason = "Acima do MRV nesta semana — monitore recuperação.";
    } else if (zone === "abaixo_MEV") {
      rec = "subir";
      reason = "Abaixo do MEV — pouco estímulo para crescimento.";
    } else {
      rec = "manter";
      reason = `Dentro da zona produtiva (${zone.replace("_", "–")}).`;
    }

    out.push({
      group,
      hardSetsWeek: last,
      zone,
      consecutiveWeeksOverMRV: overMRV,
      fatigueTrend: trend,
      recommendation: rec,
      reason,
    });
  });
  return out.sort((a, b) =>
    a.recommendation === "deload" ? -1 : b.recommendation === "deload" ? 1 : 0,
  );
}
export * from "./acwr";

export * from "./overtTrainingRisk";
