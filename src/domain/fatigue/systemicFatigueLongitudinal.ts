// ============================================================
// Fadiga Sistêmica Longitudinal — modelo de acúmulo adaptativo
//
// O corpo não responde ao estado episódico de hoje.
// Ele responde ao ACÚMULO longitudinal de estressores.
//
// Modelo de 5 componentes ponderados:
//   35% — tendência 7 dias (carga aguda)
//   25% — tendência 28 dias (carga crônica)
//   20% — queda de performance (e1RM)
//   15% — recuperação insuficiente persistente
//    5% — monotonia de treino (Foster 1998)
//
// Saída:
//   systemicFatigueScore: 0–100
//   fatigueState: "low" | "moderate" | "high" | "critical"
//   consequences: ação obrigatória para o decision engine
//
// Refs:
//   - Foster 1998 (monotonia de treino)
//   - Kellmann 2018 (acúmulo de estressores)
//   - Meeusen 2013 (overreaching/overtraining — consensus statement)
//   - Impellizzeri 2021 (carga interna vs externa)
// ============================================================

import type { SessionEntry } from "@/lib/today-store-types";
import type { DailyWellness } from "@/domain/recovery/wellness";

export type FatigueState = "low" | "moderate" | "high" | "critical";

export type SystemicFatigueConsequence =
  | "none"
  | "block_aggressive_progression"
  | "reduce_volume_10"
  | "reduce_volume_20"
  | "deload_recommended"
  | "deload_mandatory";

export type SystemicFatigueResult = {
  score: number; // 0–100 (100 = fadiga crítica)
  state: FatigueState;
  consequence: SystemicFatigueConsequence;
  /** Componentes individuais (0–100 cada). */
  components: {
    acuteLoad7d: number;
    chronicLoad28d: number;
    performanceDrop: number;
    persistentLowRecovery: number;
    trainingMonotony: number;
  };
  reasons: string[];
  /**
   * true quando há menos de 3 semanas de dados de treino.
   * Neste caso o score deve ser tratado como estimativa grosseira.
   * O Orchestrator não deve usar "critical" ou "high" para deload
   * automático quando este flag estiver ativo.
   */
  insufficientHistory: boolean;
  /** Semanas de dados disponíveis para o cálculo. */
  availableWeeks: number;
};

// ── Helpers ───────────────────────────────────────────────
function weekLoad(sessions: SessionEntry[], offsetWeeks: number): number {
  const now = Date.now();
  const start = now - (offsetWeeks + 1) * 7 * 86_400_000;
  const end = now - offsetWeeks * 7 * 86_400_000;
  return sessions
    .filter((s) => {
      const t = new Date(s.date).getTime();
      return t >= start && t < end;
    })
    .reduce((acc, s) => acc + s.carga * s.reps * s.series, 0);
}

function clamp(v: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, v));
}

/** e1RM médio de um período (Epley). */
function periodE1RM(sessions: SessionEntry[], fromDaysAgo: number, toDaysAgo: number): number {
  const now = Date.now();
  const pts = sessions
    .filter((s) => {
      const d = (now - new Date(s.date).getTime()) / 86_400_000;
      return d >= toDaysAgo && d < fromDaysAgo && s.carga > 0 && s.reps > 0;
    })
    .map((s) => s.carga * (1 + s.reps / 30));
  return pts.length ? pts.reduce((a, b) => a + b, 0) / pts.length : 0;
}

/**
 * Fadiga Sistêmica Longitudinal.
 *
 * @param sessions  Histórico completo de sessões
 * @param wellness  Histórico completo de wellness (para recovery persistente)
 */
export function systemicFatigueLongitudinal(
  sessions: SessionEntry[],
  wellness: DailyWellness[],
): SystemicFatigueResult {
  const reasons: string[] = [];

  // ── Componente 1: Carga aguda 7 dias (35%) ────────────────
  // Compara carga desta semana vs média das 3 anteriores
  const w0 = weekLoad(sessions, 0);
  const w1 = weekLoad(sessions, 1);
  const w2 = weekLoad(sessions, 2);
  const w3 = weekLoad(sessions, 3);
  const chronicBase = (w1 + w2 + w3) / 3;

  let acuteLoad7d = 50; // neutro se sem histórico
  if (chronicBase > 0) {
    const acwrProxy = w0 / chronicBase;
    // Score de fadiga aguda: 0 em ACWR ≤ 1.0, 100 em ACWR ≥ 1.8
    acuteLoad7d = clamp(((acwrProxy - 1.0) / 0.8) * 100);
    if (acwrProxy > 1.5)
      reasons.push(`Carga aguda ${((acwrProxy - 1) * 100).toFixed(0)}% acima da crônica`);
  } else if (w0 > 0) {
    acuteLoad7d = 30; // há carga mas sem baseline — fadiga baixa estimada
  } else {
    acuteLoad7d = 0; // sem treino = sem carga
  }

  // ── Componente 2: Tendência crônica 28 dias (25%) ─────────
  // Detecta se a carga está em tendência crescente nos últimos 4 blocos semanais
  const loads = [w3, w2, w1, w0];
  const hasSessions = loads.some((l) => l > 0);
  let chronicLoad28d = 0;

  if (hasSessions) {
    // Regressão linear sobre as 4 semanas
    const n = 4;
    const mx = 1.5;
    const my = loads.reduce((a, b) => a + b, 0) / n;
    let num = 0,
      den = 0;
    loads.forEach((y, i) => {
      num += (i - mx) * (y - my);
      den += (i - mx) ** 2;
    });
    const slope = den > 0 ? num / den : 0;

    // Slope positivo = carga crescente = mais fadiga acumulada
    // Normaliza: 0 em slope ≤ 0, 100 em slope ≥ my (dobrou em 4 sem)
    const normalizedSlope = my > 0 ? slope / my : 0;
    chronicLoad28d = clamp(normalizedSlope * 100);
    if (normalizedSlope > 0.5) reasons.push("Carga crescente nas últimas 4 semanas");
  }

  // ── Componente 3: Queda de performance (20%) ──────────────
  const e1rmRecent = periodE1RM(sessions, 7, 0);
  const e1rmPrev = periodE1RM(sessions, 21, 7);

  let performanceDrop = 0;
  if (e1rmRecent > 0 && e1rmPrev > 0) {
    const dropPct = (e1rmPrev - e1rmRecent) / e1rmPrev;
    // Score: 0 em queda ≤ 0%, 100 em queda ≥ 8%
    performanceDrop = clamp((dropPct / 0.08) * 100);
    if (dropPct > 0.03) reasons.push(`e1RM médio caiu ${(dropPct * 100).toFixed(1)}% em 7 dias`);
  }

  // ── Componente 4: Recuperação insuficiente persistente (15%)
  const now = Date.now();
  const well28 = wellness
    .filter((w) => now - new Date(w.date).getTime() <= 28 * 86_400_000)
    .sort((a, b) => a.date.localeCompare(b.date));

  let persistentLowRecovery = 0;
  if (well28.length >= 4) {
    // Conta dias consecutivos recentes com energy ≤ 2 ou stress ≥ 4
    let badDays = 0;
    for (let i = well28.length - 1; i >= 0; i--) {
      const w = well28[i];
      if ((w.energy !== undefined && w.energy <= 2) || (w.stress !== undefined && w.stress >= 4)) {
        badDays++;
      } else break; // quebra sequência
    }
    // Score: 0 em 0 dias, 100 em ≥ 10 dias consecutivos
    persistentLowRecovery = clamp((badDays / 10) * 100);
    if (badDays >= 3) reasons.push(`${badDays} dias consecutivos com recuperação baixa`);
  }

  // ── Componente 5: Monotonia de treino (5%) ────────────────
  // Foster 1998: monotonia = carga_média / σ. Alta monotonia (baixo σ) → overreaching
  let trainingMonotony = 0;
  const dailyLoads = Array.from({ length: 28 }, (_, i) => {
    const start = now - (i + 1) * 86_400_000;
    const end = now - i * 86_400_000;
    return sessions
      .filter((s) => {
        const t = new Date(s.date).getTime();
        return t >= start && t < end;
      })
      .reduce((acc, s) => acc + s.carga * s.reps * s.series, 0);
  });
  const hasAnyLoad = dailyLoads.some((l) => l > 0);
  if (hasAnyLoad) {
    const mean = dailyLoads.reduce((a, b) => a + b, 0) / 28;
    const sd = Math.sqrt(dailyLoads.map((l) => (l - mean) ** 2).reduce((a, b) => a + b, 0) / 28);
    const monotony = sd > 0 ? mean / sd : 0; // alto = monótono
    // Normaliza: 0 em monotony ≤ 1, 100 em monotony ≥ 4
    trainingMonotony = clamp(((monotony - 1) / 3) * 100);
    if (monotony > 3) reasons.push("Monotonia de treino elevada (pouca variação de carga)");
  }

  // ── Score final ponderado ─────────────────────────────────
  const score = Math.round(
    acuteLoad7d * 0.35 +
      chronicLoad28d * 0.25 +
      performanceDrop * 0.2 +
      persistentLowRecovery * 0.15 +
      trainingMonotony * 0.05,
  );

  // ── Estado e consequência ─────────────────────────────────
  let state: FatigueState;
  let consequence: SystemicFatigueConsequence;

  if (score >= 80) {
    state = "critical";
    consequence = "deload_mandatory";
    reasons.push("Fadiga sistêmica crítica — deload obrigatório");
  } else if (score >= 60) {
    state = "high";
    consequence = score >= 70 ? "reduce_volume_20" : "reduce_volume_10";
    reasons.push("Fadiga alta — redução de volume recomendada");
  } else if (score >= 35) {
    state = "moderate";
    consequence = "block_aggressive_progression";
  } else {
    state = "low";
    consequence = "none";
  }

  if (reasons.length === 0) reasons.push("Carga e recuperação dentro do esperado");

  // ── Maturidade histórica ──────────────────────────────────
  // Conta semanas com ao menos 1 sessão nos últimos 28 dias
  const availableWeeks = [0, 1, 2, 3].filter((w) => weekLoad(sessions, w) > 0).length;
  const insufficientHistory = availableWeeks < 3;

  return {
    score,
    state,
    consequence,
    components: {
      acuteLoad7d: Math.round(acuteLoad7d),
      chronicLoad28d: Math.round(chronicLoad28d),
      performanceDrop: Math.round(performanceDrop),
      persistentLowRecovery: Math.round(persistentLowRecovery),
      trainingMonotony: Math.round(trainingMonotony),
    },
    reasons,
    insufficientHistory,
    availableWeeks,
  };
}
