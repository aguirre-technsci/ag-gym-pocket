// ============================================================
// Carga efetiva — exercícios de peso corporal
//
// Biomecanicamente nem todo exercício "sem peso" movimenta 100% da massa
// corporal: numa flexão parte do peso é sustentada pelos pés, numa barra
// fixa/paralelas o corpo todo é suspenso. O fator por exercício aproxima
// essa fração (Lockie 2017; ExRx.net body-weight exercise load tables).
//
// effectiveLoad = bodyWeight × bodyWeightFactor + addedWeight − assistance
//
// O resultado entra no sistema exatamente como qualquer outra `carga` —
// nenhum módulo de domínio (ACWR, e1RM, volume, kcal) precisa saber que o
// exercício é de peso corporal. A conversão acontece uma única vez, na
// captura do dado (LiveSession / EditExerciseModal), não na camada derivada.
// ============================================================

import type { Exercise } from "@/lib/today-store-types";

/** Fração padrão do peso corporal quando o exercício não especifica. */
export const DEFAULT_BODYWEIGHT_FACTOR = 1.0;

/**
 * @param offset Peso extra (positivo) ou assistência (negativo, kg a menos).
 *   Um único campo com sinal em vez de dois inputs separados — mesma
 *   fórmula (`+ addedWeight − assistance`), UI mais simples.
 */
export function effectiveLoad(
  bodyWeight: number,
  ex: Pick<Exercise, "usesBodyWeight" | "bodyWeightFactor"> | undefined,
  offset = 0,
): number {
  if (!ex?.usesBodyWeight) return offset; // exercício normal: carga = o que foi digitado
  const factor = ex.bodyWeightFactor ?? DEFAULT_BODYWEIGHT_FACTOR;
  return Math.max(0, bodyWeight * factor + offset);
}

/** Label do campo de carga na UI — "Peso extra" para bodyweight, "Carga" padrão. */
export function loadFieldLabel(ex: Pick<Exercise, "usesBodyWeight"> | undefined): string {
  return ex?.usesBodyWeight ? "Peso extra" : "Carga";
}

/**
 * Inverso de effectiveLoad — deriva o offset (peso extra/assistência) a partir
 * da carga efetiva já salva. Usado para exibir/editar o campo "Peso extra" sem
 * precisar guardar o offset em campo separado no schema: `carga` continua
 * sendo sempre a carga efetiva real (o que todo o domínio espera), e a UI
 * recalcula o offset on-the-fly a partir do peso corporal atual.
 */
export function offsetFromLoad(
  load: number,
  bodyWeight: number,
  ex: Pick<Exercise, "usesBodyWeight" | "bodyWeightFactor"> | undefined,
): number {
  if (!ex?.usesBodyWeight) return load;
  const factor = ex.bodyWeightFactor ?? DEFAULT_BODYWEIGHT_FACTOR;
  return Math.round((load - bodyWeight * factor) * 10) / 10;
}

/**
 * Texto curto para listas de exercício planejado ("3×10 @ {isto}").
 * Normal: "20kg". Bodyweight sem peso extra: "corporal". Com peso extra/assistência:
 * "+10kg" / "-30kg". Usado nas várias listas do plano (RotinaSemanal,
 * MontarTreinoDia, TreinoHoje, BibliotecaMuscular, TreinoOverview, etc.) —
 * único lugar que decide essa string, em vez de repetir a conta em cada tela.
 */
export function loadListLabel(
  load: number,
  bodyWeight: number,
  ex: Pick<Exercise, "usesBodyWeight" | "bodyWeightFactor"> | undefined,
): string {
  if (!ex?.usesBodyWeight) return `${load}kg`;
  const offset = offsetFromLoad(load, bodyWeight, ex);
  if (offset === 0) return "corporal";
  return `${offset > 0 ? "+" : ""}${offset}kg`;
}

/**
 * Modo padrão de série ao adicionar um exercício ao plano.
 * Exercício de peso corporal com fator 0 (crunch, prancha, Superman —
 * nenhuma fração antropométrica clara, ver bodyweightLoad.ts) → "reps":
 * pedir peso nesses só gera atrito, quase ninguém adiciona carga externa.
 * Exercício normal ou de peso corporal com fator real (elevação de pernas,
 * paralelas) → "reps_carga": o campo de carga tem valor informativo (mostra
 * a carga efetiva calculada) e é plausível adicionar caneleira/halter.
 * Único lugar que decide essa regra — reusado em BibliotecaMuscular,
 * EditExerciseModal e LiveSession (fallback quando o plano não tem `mode`).
 */
export function defaultPlannedMode(
  ex: Pick<Exercise, "usesBodyWeight" | "bodyWeightFactor"> | undefined,
): "reps" | "reps_carga" {
  if (ex?.usesBodyWeight && (ex.bodyWeightFactor ?? DEFAULT_BODYWEIGHT_FACTOR) === 0) {
    return "reps";
  }
  return "reps_carga";
}
