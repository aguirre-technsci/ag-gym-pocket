// ============================================================
// Strength Index — média ponderada de e1RM por grupo muscular,
// normalizada vs baseline de N dias atrás. Mede progressão real.
//
// Refs:
// - Epley 1985, Brzycki 1993 (fórmulas de 1RM estimado)
// - Helms 2018 (reps efetivas = reps + RIR para descontar proximidade
//   da falha em e1RM)
// ============================================================

import type { SessionEntry } from "@/lib/today-store-types";
import { bestE1RM } from "./index";

/**
 * e1RM ajustado por RIR — usa bestE1RM() com selecao automatica
 * de modelo (Epley/Brzycki/Lombardi) pela faixa de reps efetivas.
 * reps_efetivas = reps + RIR (Helms 2018).
 */
export function adjustedE1RM(s: Pick<SessionEntry, "carga" | "reps" | "rir">): number {
  const repsEfetivas = s.reps + (s.rir ?? 0);
  return bestE1RM(s.carga, repsEfetivas);
}

export type StrengthIndexEntry = {
  group: string;
  current: number; // e1RM médio recente (top exercícios)
  baseline: number; // e1RM médio no janela base
  deltaPct: number; // (current - baseline) / baseline · 100
  trend: "subindo" | "estavel" | "descendo" | "inicial";
  sessionsRecent: number;
};

type TimeWindow = { start: number; end: number };

function sessionsInWindow(s: SessionEntry, w: TimeWindow): boolean {
  const t = new Date(s.date).getTime();
  return t >= w.start && t < w.end;
}

/**
 * Média de e1RM dos top-K exercícios do grupo na janela — usamos o
 * melhor e1RM por exercício pra evitar puxar a média pra cima com
 * volume bruto.
 */
function groupE1RM(
  sessions: SessionEntry[],
  group: string,
  timeWin: TimeWindow,
  resolveExercise: (id: string) => { group?: string } | undefined,
  topK = 3,
): { value: number; sessions: number } {
  const inWin = sessions.filter((s) => {
    if (!sessionsInWindow(s, timeWin)) return false;
    const ex = resolveExercise(s.exerciseId);
    return ex?.group === group;
  });
  if (inWin.length === 0) return { value: 0, sessions: 0 };
  const refDate = new Date(timeWin.end - (timeWin.end - timeWin.start) / 2);
  const exIds = new Set(inWin.map((s) => s.exerciseId));
  const byEx = new Map<string, number>();
  for (const id of exIds) {
    const v = ewmaE1RM(inWin, id, refDate);
    if (v > 0) byEx.set(id, v);
  }
  const top = [...byEx.values()].sort((a, b) => b - a).slice(0, topK);
  if (top.length === 0) return { value: 0, sessions: 0 };
  const avg = top.reduce((a, b) => a + b, 0) / top.length;
  return { value: Math.round(avg * 10) / 10, sessions: inWin.length };
}

/**
 * e1RM suavizado por EWMA (meia-vida 7 dias) — reduz ruido de
 * variacoes diarias de hidratacao, sono e fadiga aguda.
 * Altini 2021: EWMA e mais robusto que media simples para tendencias.
 */
export function ewmaE1RM(
  sessions: SessionEntry[],
  exerciseId: string,
  refDate: Date = new Date(),
): number {
  const kHalfLife7d = Math.LN2 / 7;
  const refMs = refDate.getTime();
  let num = 0,
    den = 0;
  for (const s of sessions) {
    if (s.exerciseId !== exerciseId) continue;
    const daysAgo = (refMs - new Date(s.date).getTime()) / 86400000;
    if (daysAgo < 0 || daysAgo > 42) continue;
    const w = Math.exp(-kHalfLife7d * daysAgo);
    num += adjustedE1RM(s) * w;
    den += w;
  }
  return den > 0 ? Math.round((num / den) * 10) / 10 : 0;
}

/**
 * Strength Index por grupo. Compara janela recente (ultimos `recentDays`)
 * com a baseline (`baselineDays` antes disso).
 * Usa EWMA e1RM por exercicio para reduzir ruido de variacoes diarias.
 *
 * sleepAvg: media de horas de sono recentes — aplica fator de forca
 * baseado em Knowles 2023 e Charest & Grandner 2020:
 *   sono <6h: forca -8% (fator 0.92), 6-7h: -4% (0.96), >=7h: sem ajuste.
 */
export function strengthIndexByGroup(
  sessions: SessionEntry[],
  resolveExercise: (id: string) => { group?: string } | undefined = () => undefined,
  opts: { recentDays?: number; baselineDays?: number; topK?: number; sleepAvgHours?: number } = {},
): StrengthIndexEntry[] {
  const recentDays = opts.recentDays ?? 21;
  // Fator de forca por sono — Knowles 2023, Charest & Grandner 2020.
  const sleepH = opts.sleepAvgHours ?? 8;
  const sleepFactor = sleepH < 6 ? 0.92 : sleepH < 7 ? 0.96 : 1.0;
  const baselineDays = opts.baselineDays ?? 30;
  const topK = opts.topK ?? 3;
  const now = Date.now();
  const recent: TimeWindow = { start: now - recentDays * 86400000, end: now + 86400000 };
  const baseline: TimeWindow = {
    start: now - (recentDays + baselineDays) * 86400000,
    end: now - recentDays * 86400000,
  };
  const groups = new Set<string>();
  sessions.forEach((s) => {
    const ex = resolveExercise(s.exerciseId);
    if (ex?.group) groups.add(ex.group);
  });
  const out: StrengthIndexEntry[] = [];
  groups.forEach((group) => {
    const curRaw = groupE1RM(sessions, group, recent, resolveExercise, topK);
    const cur = { ...curRaw, value: Math.round(curRaw.value * sleepFactor * 10) / 10 };
    const base = groupE1RM(sessions, group, baseline, resolveExercise, topK);
    let deltaPct = 0;
    let trend: StrengthIndexEntry["trend"] = "inicial";
    if (base.value > 0 && cur.value > 0) {
      deltaPct = Math.round(((cur.value - base.value) / base.value) * 1000) / 10;
      trend = deltaPct > 2 ? "subindo" : deltaPct < -2 ? "descendo" : "estavel";
    }
    out.push({
      group,
      current: cur.value,
      baseline: base.value,
      deltaPct,
      trend,
      sessionsRecent: cur.sessions,
    });
  });
  return out.sort((a, b) => b.deltaPct - a.deltaPct);
}
