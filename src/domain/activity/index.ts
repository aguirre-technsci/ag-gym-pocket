// ============================================================
// Atividade do dia — converte respostas simples (treinou? cardio?)
// em estimativas de kcal queimadas e bônus de hidratação.
//
// Substitui pedir METs ou kcal manuais.
// ============================================================

import type { CardioLevel } from "@/lib/today-store-types";

// Bônus de hidratação (ml) sobre a meta base 35 ml/kg.
export const WATER_BONUS = {
  trained: 500,
  cardio: { none: 0, leve: 300, mod: 500, int: 875 } as const,
};

/** Gasto estimado de cardio em kcal (média entre faixas comuns). */
export const CARDIO_KCAL: Record<CardioLevel, number> = {
  none: 0,
  leve: 200,
  mod: 400,
  int: 650,
};

export function waterBonusFor(opts: { trained: boolean; cardio: CardioLevel }): number {
  return (opts.trained ? WATER_BONUS.trained : 0) + WATER_BONUS.cardio[opts.cardio];
}

export function cardioLabel(c: CardioLevel): string {
  return c === "none" ? "sem cardio" : c === "leve" ? "leve" : c === "mod" ? "moderado" : "intenso";
}
