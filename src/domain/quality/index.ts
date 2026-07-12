// ============================================================
// Quality Score — qualidade global da dieta do dia (0-100).
//
// Componentes (cada um 0-100, ponderados):
// - proteína (atingiu meta)         peso 20
// - água (atingiu meta)             peso 10
// - fibra (atingiu RDA)             peso 15
// - frutas (≥2 porções)             peso 15
// - vegetais (≥3 porções)           peso 15
// - ultraprocessados (penalidade)   peso 25
// ============================================================

import type { Food, MealEntry } from "@/lib/today-store-types";
import { novaGroup } from "@/domain/nutrition";

const FRUTA_RE =
  /(banana|maç[aã]|fruta|laranja|pera|abacaxi|mel[aã]o|melancia|uva|mam[aã]o|kiwi|morango|manga|tangerina|p[eê]ssego|ameixa|abacate)/i;
const VEG_RE =
  /(alface|br[oó]colis|cenoura|abobrinha|couve|espinafre|tomate|pepino|salada|rúcula|rucula|beterraba|chuchu|berinjela|piment[aã]o|aspargo|verdura|legume)/i;

export type QualityBreakdown = {
  score: number;
  protein: number;
  water: number;
  fiber: number;
  fruits: number;
  veggies: number;
  ultraprocessed: number;
  components: { label: string; value: number; weight: number }[];
};

export function dietQualityScore(opts: {
  mealsToday: (MealEntry & { food: Food })[];
  protConsumed: number;
  protTarget: number;
  waterMl: number;
  waterTarget: number;
  fiberG: number;
  fiberRDA: number;
}): QualityBreakdown {
  const protein = clamp01(opts.protConsumed / Math.max(1, opts.protTarget)) * 100;
  const water = clamp01(opts.waterMl / Math.max(1, opts.waterTarget)) * 100;
  const fiber = clamp01(opts.fiberG / Math.max(1, opts.fiberRDA)) * 100;

  // contagem de porções por refeição (cada food unique conta como uma porção).
  const foods = opts.mealsToday.map((m) => m.food);
  const fruitsCount = foods.filter((f) => FRUTA_RE.test(f.name)).length;
  const veggiesCount = foods.filter((f) => VEG_RE.test(f.name)).length;
  const fruits = clamp01(fruitsCount / 2) * 100;
  const veggies = clamp01(veggiesCount / 3) * 100;

  const totalKcal = opts.mealsToday.reduce((a, m) => {
    const k = m.grams / 100;
    return a + m.food.kcal * k;
  }, 0);
  const ultraKcal = opts.mealsToday
    .filter((m) => novaGroup(m.food) === 4)
    .reduce((a, m) => a + m.food.kcal * (m.grams / 100), 0);
  const ultraPct = totalKcal > 0 ? ultraKcal / totalKcal : 0;
  // ≤10% → 100; ≥40% → 0; linear no meio.
  const ultraprocessed = clamp01((0.4 - ultraPct) / 0.3) * 100;

  const components = [
    { label: "Proteína", value: protein, weight: 20 },
    { label: "Água", value: water, weight: 10 },
    { label: "Fibra", value: fiber, weight: 15 },
    { label: "Frutas", value: fruits, weight: 15 },
    { label: "Vegetais", value: veggies, weight: 15 },
    { label: "Ultraprocess.", value: ultraprocessed, weight: 25 },
  ];
  const totalWeight = components.reduce((a, c) => a + c.weight, 0);
  const score = Math.round(components.reduce((a, c) => a + c.value * c.weight, 0) / totalWeight);
  return {
    score,
    protein: Math.round(protein),
    water: Math.round(water),
    fiber: Math.round(fiber),
    fruits: Math.round(fruits),
    veggies: Math.round(veggies),
    ultraprocessed: Math.round(ultraprocessed),
    components: components.map((c) => ({ ...c, value: Math.round(c.value) })),
  };
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
