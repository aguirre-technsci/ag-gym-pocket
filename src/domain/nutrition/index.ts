// ============================================================
// Nutrição — qualidade de comida, distribuição de proteína, saciedade.
//
// Refs:
// - Monteiro CA et al. — classificação NOVA (1: in natura, 2:
//   ingredientes culinários, 3: processados, 4: ultraprocessados).
// - ANVISA RDC 429/2020 — rotulagem frontal (alto em sódio, açúcar
//   adicionado, gordura saturada).
// - Holt SHA 1995 — Satiety Index (saciedade por kcal).
// - Areta JL 2013, Schoenfeld 2018 — proteína em 4 refeições ≥0.4 g/kg
//   maximiza MPS.
// ============================================================

import type { Food, MealEntry } from "@/lib/today-store-types";

// ---------- NOVA ----------

export type NovaGroup = 1 | 2 | 3 | 4;

/**
 * Heurística leve baseada no nome — placeholder até cadastrarmos
 * o grupo nos alimentos. Conservador: chama de 1 quando óbvio.
 */
export function novaGroup(food: Pick<Food, "name">): NovaGroup {
  const n = food.name.toLowerCase();
  if (/(whey|barra|biscoito|refrigerante|salgadinho|nugget|salsicha|cereal matinal)/.test(n))
    return 4;
  if (/(pão (?!integral)|queijo processado|presunto|iogurte de fruta)/.test(n)) return 3;
  if (/(azeite|sal|açúcar|mel|manteiga)/.test(n)) return 2;
  return 1;
}

// ---------- ANVISA — rotulagem frontal ----------

export type AnvisaWarning = "sodio_alto" | "acucar_adicionado_alto" | "gord_sat_alta";

/** Limiares ANVISA RDC 429/2020 (por 100 g de sólidos). */
export function anvisaWarnings(food: {
  per100g?: { sodio_mg?: number; acucar_g?: number; gord_sat_g?: number };
}): AnvisaWarning[] {
  const p = food.per100g ?? {};
  const out: AnvisaWarning[] = [];
  if ((p.sodio_mg ?? 0) >= 600) out.push("sodio_alto");
  if ((p.acucar_g ?? 0) >= 15) out.push("acucar_adicionado_alto");
  if ((p.gord_sat_g ?? 0) >= 6) out.push("gord_sat_alta");
  return out;
}

// ---------- Saciedade ----------

/**
 * Score 0-100 — quanto maior, mais saciedade por kcal.
 * Fórmula simplificada: bônus por proteína e fibra, penalidade por
 * densidade energética alta.
 */
export function satietyScore(food: Food): number {
  const kcal = Math.max(1, food.kcal);
  const protPerKcal = food.prot / kcal; // g/kcal
  const fiber = food.micros?.fibra_g ?? 0;
  const fiberPerKcal = fiber / kcal;
  const density = kcal / 100; // kcal/g
  // Pesos calibrados grosseiramente para 0–100 em alimentos comuns.
  const raw = protPerKcal * 800 + fiberPerKcal * 600 - Math.max(0, density - 2) * 12 + 30;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

// ---------- Distribuição de proteína ----------

export type ProteinDistribution = {
  perMeal: { meal: string; prot: number; reachedThreshold: boolean }[];
  /** nº de refeições que atingiram ≥ 0.4 g/kg PT */
  goodMeals: number;
  /** 0–100 — quanto melhor a distribuição (mais refeições no alvo) */
  score: number;
};

/**
 * Avalia se as refeições do dia atingiram o limiar de ~0.4 g/kg PT
 * (Schoenfeld 2018) — distribuir maximiza MPS vs concentrar tudo.
 */
export function proteinDistributionScore(opts: {
  meals: (MealEntry & { protG: number })[];
  weightKg: number;
}): ProteinDistribution {
  const threshold = 0.4 * opts.weightKg;
  const grouped = new Map<string, number>();
  opts.meals.forEach((m) => {
    grouped.set(m.meal, (grouped.get(m.meal) ?? 0) + m.protG);
  });
  const perMeal = Array.from(grouped.entries()).map(([meal, prot]) => ({
    meal,
    prot: Math.round(prot),
    reachedThreshold: prot >= threshold,
  }));
  const goodMeals = perMeal.filter((p) => p.reachedThreshold).length;
  // Alvo "ótimo" = 4 refeições no limiar.
  const score = Math.min(100, Math.round((goodMeals / 4) * 100));
  return { perMeal, goodMeals, score };
}
