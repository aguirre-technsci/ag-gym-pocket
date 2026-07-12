// ============================================================
// TDEE Adaptativo — 3 camadas de confiança crescente
//
// Camada 1 — Teórico (sempre disponível):
//   BMR (Mifflin-St Jeor) × fator de atividade
//   Erro típico: ±15–20%
//
// Camada 2 — Observado (disponível com ≥ 2 semanas de dados):
//   Deriva do balanço energético real:
//   TDEE_obs = Ingestão_média − (ΔPeso_kg × 7700 kcal/kg) / dias
//   Erro típico: ±8–12% quando dados consistentes
//
// Camada 3 — Ajustado (disponível com ≥ 4 semanas):
//   EWMA do TDEE observado, filtrando retenção hídrica aguda
//   Erro típico: ±5–8%
//
// Referências:
//   - Thomas 2014 (Am J Clin Nutr): 7700 kcal/kg como estimativa
//     do deficit necessário para perder 1 kg de massa mista.
//   - Hall 2011 (Lancet): partição energética dinâmica.
//   - Weir 1949 revisado: precisão do cálculo de TDEE via balanço.
//   - Lam & Ravussin 2016: adaptação metabólica com perda de peso.
// ============================================================

import type { WeightLog, MealEntry } from "@/lib/today-store-types";
import type { SignalConfidence } from "@/domain/orchestrator";

// kcal por kg de massa corporal mista (aproximação padrão)
const KCAL_PER_KG = 7700;

export type AdaptiveTDEEResult = {
  /** Camada ativa — a mais confiável disponível. */
  tdee: number;
  layer: "teorico" | "observado" | "ajustado";
  confidence: SignalConfidence;
  confidenceReason: string;

  /** Todas as camadas calculadas (para transparência na UI). */
  layers: {
    teorico: number;
    observado: number | null;
    ajustado: number | null;
  };

  /** Adaptação metabólica estimada (kcal/dia abaixo do teórico). */
  metabolicAdaptation: number;

  /** Ingestão média usada no cálculo (kcal/dia). */
  avgIntakeKcal: number;

  /** Dias de dados usados. */
  dataDays: number;
};

/**
 * Calcula TDEE em 3 camadas progressivas.
 *
 * @param tdeeTeórico   BMR × fator_atividade (já calculado pelo perfil)
 * @param weightLogs    Histórico de peso
 * @param meals         Histórico de refeições
 * @param windowDays    Janela de observação (padrão 28d)
 */
export function calcAdaptiveTDEE(
  tdeeTeórico: number,
  weightLogs: WeightLog[],
  meals: MealEntry[],
  windowDays = 28,
): AdaptiveTDEEResult {
  const cutoff = Date.now() - windowDays * 86_400_000;

  // ── Dados da janela ───────────────────────────────────────
  const recentLogs = weightLogs
    .filter((l) => new Date(l.date).getTime() >= cutoff)
    .sort((a, b) => a.date.localeCompare(b.date));

  const recentMeals = meals.filter((m) => new Date(m.date).getTime() >= cutoff);

  // Dias únicos com registro de refeições
  const mealDays = new Set(recentMeals.map((m) => m.date)).size;
  const avgIntakeKcal =
    mealDays > 0 ? recentMeals.reduce((acc, m) => acc + (m.kcal ?? 0), 0) / mealDays : 0;

  // ── Camada 1: Teórico ─────────────────────────────────────
  const teorico = tdeeTeórico;

  // ── Camada 2: Observado ───────────────────────────────────
  let observado: number | null = null;

  if (recentLogs.length >= 2 && mealDays >= 10) {
    const deltaKg = recentLogs[recentLogs.length - 1].weight - recentLogs[0].weight;
    const days = Math.max(
      1,
      (new Date(recentLogs[recentLogs.length - 1].date).getTime() -
        new Date(recentLogs[0].date).getTime()) /
        86_400_000,
    );

    // TDEE_obs = Ingestão − (ΔPeso × 7700) / dias
    // ΔPeso positivo = ganho → gastou menos que ingeriu
    const weightKcalPerDay = (deltaKg * KCAL_PER_KG) / days;
    observado = Math.round(avgIntakeKcal - weightKcalPerDay);

    // Sanity check: TDEE observado implausível → descartar
    if (observado < 800 || observado > 6000) observado = null;
  }

  // ── Camada 3: Ajustado (EWMA sobre janelas semanais) ─────
  let ajustado: number | null = null;

  if (recentLogs.length >= 4 && mealDays >= 20) {
    // Divide em sub-janelas semanais e aplica EWMA
    const weeklyTDEEs: number[] = [];
    const totalDays = windowDays;
    const numWeeks = Math.floor(totalDays / 7);

    for (let w = 0; w < numWeeks; w++) {
      const wStart = cutoff + w * 7 * 86_400_000;
      const wEnd = wStart + 7 * 86_400_000;

      const wLogs = weightLogs
        .filter((l) => {
          const t = new Date(l.date).getTime();
          return t >= wStart && t <= wEnd;
        })
        .sort((a, b) => a.date.localeCompare(b.date));

      const wMeals = meals.filter((m) => {
        const t = new Date(m.date).getTime();
        return t >= wStart && t <= wEnd;
      });

      const wDays = new Set(wMeals.map((m) => m.date)).size;
      const wAvgKcal = wDays > 0 ? wMeals.reduce((acc, m) => acc + (m.kcal ?? 0), 0) / wDays : 0;

      if (wLogs.length >= 2 && wDays >= 4) {
        const wDelta = wLogs[wLogs.length - 1].weight - wLogs[0].weight;
        const wDaySpan = Math.max(
          1,
          (new Date(wLogs[wLogs.length - 1].date).getTime() - new Date(wLogs[0].date).getTime()) /
            86_400_000,
        );
        const wTDEE = Math.round(wAvgKcal - (wDelta * KCAL_PER_KG) / wDaySpan);
        if (wTDEE > 800 && wTDEE < 6000) weeklyTDEEs.push(wTDEE);
      }
    }

    if (weeklyTDEEs.length >= 3) {
      // EWMA dando mais peso às semanas recentes
      const alpha = 0.3;
      let ewma = weeklyTDEEs[0];
      for (let i = 1; i < weeklyTDEEs.length; i++) {
        ewma = alpha * weeklyTDEEs[i] + (1 - alpha) * ewma;
      }
      ajustado = Math.round(ewma);
    }
  }

  // ── Adaptação metabólica ──────────────────────────────────
  const activeTDEE = ajustado ?? observado ?? teorico;
  const metabolicAdaptation = Math.max(0, teorico - activeTDEE);

  // ── Camada ativa e confiança ──────────────────────────────
  let layer: AdaptiveTDEEResult["layer"];
  let confidence: SignalConfidence;
  let confidenceReason: string;

  if (ajustado !== null) {
    layer = "ajustado";
    confidence = "alta";
    confidenceReason = `${mealDays} dias de refeições + ${recentLogs.length} pesagens · EWMA 4 semanas`;
  } else if (observado !== null) {
    layer = "observado";
    confidence = "media";
    confidenceReason = `${mealDays} dias de refeições + ${recentLogs.length} pesagens · janela única`;
  } else {
    layer = "teorico";
    confidence = "baixa";
    const why: string[] = [];
    if (mealDays < 10) why.push(`apenas ${mealDays} dias com refeições registradas (mín. 10)`);
    if (recentLogs.length < 2) why.push(`apenas ${recentLogs.length} pesagem(s) (mín. 2)`);
    confidenceReason =
      why.length > 0 ? why.join(" · ") : "dados insuficientes para modelo observado";
  }

  return {
    tdee: activeTDEE,
    layer,
    confidence,
    confidenceReason,
    layers: { teorico, observado, ajustado },
    metabolicAdaptation,
    avgIntakeKcal: Math.round(avgIntakeKcal),
    dataDays: mealDays,
  };
}
