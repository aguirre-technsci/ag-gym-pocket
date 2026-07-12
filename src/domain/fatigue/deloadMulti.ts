// ============================================================
// Deload multi-marcador — dispara quando ≥3 de 5 sinais pioram
// de forma sustentada (>= ~10 dias). Substitui heurística mono-
// variável de volume.
//
// Marcadores:
//  1. e1RM médio (top exercícios) caiu > 5% vs janela anterior
//  2. RIR médio subindo (mesma carga/reps → mais reservas = perda
//     de qualidade) OU reps caindo na mesma carga
//  3. Recovery Score médio < 60 nos últimos 7 dias
//  4. Peso corporal caindo + força caindo simultaneamente
//  5. Estresse + soreness médios altos (>= 3.5/5)
//
// ARQUITETURA:
//   NÃO importa stores, React ou Zustand.
//   ExerciseResolver é injetado como parâmetro (DIP/SOLID).
//
// Refs: Helms 2018 (autorregulação), Vacchi-Suzzi 2019 (multi-
// marker overreaching detection).
// ============================================================

import type { SessionEntry, WeightLog } from "@/lib/today-store-types";
import type { DailyWellness } from "@/domain/recovery";
import type { ExerciseResolver } from "@/domain/fatigue/index";
import { recoveryScore } from "@/domain/recovery";
import { adjustedE1RM } from "@/domain/training/strengthIndex";

export type DeloadMarker = {
  id: "e1rm" | "rir" | "recovery" | "weight_force" | "subjective";
  label: string;
  triggered: boolean;
  detail: string;
};

export type DeloadMultiResult = {
  triggered: boolean;
  count: number;
  markers: DeloadMarker[];
  recommendation: "treinar_normal" | "monitorar" | "deload_sugerido" | "deload_forte";
  summary: string;
};

const DAY = 86400000;
function avg(ns: number[]): number {
  return ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : 0;
}

function meanE1RM(sessions: SessionEntry[]): number {
  if (!sessions.length) return 0;
  // top 5 e1RMs (por exercício, melhor série) → média
  const best = new Map<string, number>();
  for (const s of sessions) {
    const e = adjustedE1RM(s);
    const prev = best.get(s.exerciseId) ?? 0;
    if (e > prev) best.set(s.exerciseId, e);
  }
  const top = [...best.values()].sort((a, b) => b - a).slice(0, 5);
  return avg(top);
}

function meanRIR(sessions: SessionEntry[]): number {
  const rirs = sessions.map((s) => s.rir ?? 0);
  return avg(rirs);
}

/**
 * @param resolveExercise - injetado pelo caller (store ou test stub).
 *   Usado para filtrar sessões com exercício válido.
 */
export function deloadMulti(
  sessions: SessionEntry[],
  wellness: DailyWellness[],
  weights: WeightLog[],
  resolveExercise: ExerciseResolver,
  opts: { recentDays?: number; baselineDays?: number } = {},
): DeloadMultiResult {
  const recentDays = opts.recentDays ?? 10;
  const baselineDays = opts.baselineDays ?? 14;
  const now = Date.now();
  const tRecent = now - recentDays * DAY;
  const tBaseline = now - (recentDays + baselineDays) * DAY;

  const recentSess = sessions.filter((s) => {
    const t = new Date(s.date).getTime();
    if (t < tRecent) return false;
    const ex = resolveExercise(s.exerciseId);
    return !!ex;
  });
  const baseSess = sessions.filter((s) => {
    const t = new Date(s.date).getTime();
    if (t < tBaseline || t >= tRecent) return false;
    const ex = resolveExercise(s.exerciseId);
    return !!ex;
  });

  // 1. e1RM
  const eRecent = meanE1RM(recentSess);
  const eBase = meanE1RM(baseSess);
  const e1rmDropPct = eBase > 0 ? ((eRecent - eBase) / eBase) * 100 : 0;
  const m1: DeloadMarker = {
    id: "e1rm",
    label: "Força (e1RM)",
    triggered: eBase > 0 && e1rmDropPct < -5,
    detail:
      eBase > 0
        ? `${e1rmDropPct > 0 ? "+" : ""}${e1rmDropPct.toFixed(1)}% vs 2 sem atrás`
        : "sem baseline",
  };

  // 2. RIR (subindo = pior performance na mesma intenção)
  const rirRecent = meanRIR(recentSess);
  const rirBase = meanRIR(baseSess);
  const rirDelta = rirRecent - rirBase;
  const m2: DeloadMarker = {
    id: "rir",
    label: "RIR médio",
    triggered: baseSess.length > 0 && rirDelta >= 0.7,
    detail:
      baseSess.length > 0
        ? `${rirRecent.toFixed(1)} vs ${rirBase.toFixed(1)} (Δ ${rirDelta >= 0 ? "+" : ""}${rirDelta.toFixed(1)})`
        : "sem baseline",
  };

  // 3. Recovery Score
  const last7Wellness = wellness.filter((w) => new Date(w.date).getTime() >= now - 7 * DAY);
  const rec = recoveryScore(last7Wellness);
  const m3: DeloadMarker = {
    id: "recovery",
    label: "Recovery Score",
    triggered: !rec.insufficient && rec.score < 60,
    detail: rec.insufficient ? "poucos registros" : `${rec.score}/100`,
  };

  // 4. Peso + força caindo juntos
  const wRecent = weights.filter((w) => new Date(w.date).getTime() >= tRecent);
  const wBase = weights.filter((w) => {
    const t = new Date(w.date).getTime();
    return t >= tBaseline && t < tRecent;
  });
  const wAvgRecent = avg(wRecent.map((w) => w.weight));
  const wAvgBase = avg(wBase.map((w) => w.weight));
  const weightDrop = wAvgBase > 0 && wAvgRecent < wAvgBase - 0.5;
  const m4: DeloadMarker = {
    id: "weight_force",
    label: "Peso + força",
    triggered: weightDrop && e1rmDropPct < -2,
    detail:
      wAvgBase > 0
        ? `${(wAvgRecent - wAvgBase).toFixed(1)} kg, força ${e1rmDropPct.toFixed(1)}%`
        : "sem baseline",
  };

  // 5. Subjetivo (estresse + soreness)
  const stressAvg = avg(last7Wellness.map((w) => w.stress).filter((n) => n > 0));
  const soreAvg = avg(last7Wellness.map((w) => w.soreness).filter((n) => n > 0));
  const m5: DeloadMarker = {
    id: "subjective",
    label: "Estresse + dor muscular",
    triggered: stressAvg >= 3.5 && soreAvg >= 3.5,
    detail:
      last7Wellness.length > 0
        ? `estresse ${stressAvg.toFixed(1)}/5 · dor ${soreAvg.toFixed(1)}/5`
        : "sem wellness",
  };

  const markers = [m1, m2, m3, m4, m5];
  const count = markers.filter((m) => m.triggered).length;

  let rec_: DeloadMultiResult["recommendation"];
  let summary: string;
  if (count >= 4) {
    rec_ = "deload_forte";
    summary = "Sinais convergentes de overreaching — descarga de 1 semana indicada.";
  } else if (count >= 3) {
    rec_ = "deload_sugerido";
    summary = "Múltiplos marcadores piorando — considere semana de deload.";
  } else if (count >= 2) {
    rec_ = "monitorar";
    summary = "Alguns marcadores piorando — monitore nos próximos dias.";
  } else {
    rec_ = "treinar_normal";
    summary = "Marcadores estáveis — manter treino.";
  }

  return { triggered: count >= 3, count, markers, recommendation: rec_, summary };
}
