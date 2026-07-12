// ============================================================
// e1RM com score de confiança
//
// A literatura 2020–2026 (Helms, Stronger by Science, RTS, RP)
// mostra que o maior fator de erro não é a fórmula (Epley vs
// Brzycki), mas sim:
//   - RIR mal estimado
//   - Exercício (multi-articular vs isolado)
//   - Fadiga no momento
//   - Experiência do usuário
//
// Por isso mantemos Epley+RIR como padrão e ADICIONAMOS um
// score de confiança que penaliza situações de menor precisão.
//
// Refs:
//   - Helms 2018 (RPE/RIR in resistance training)
//   - Zourdos 2016 (RPE scale validation, JSCR)
//   - Jidovtseff 2011 (e1RM prediction accuracy by rep range)
//   - Lombardi 1989, Brzycki 1993, Epley 1985
// ============================================================

export type E1RMResult = {
  /** e1RM estimado em kg. */
  e1rm: number;
  /** Confiança 0–1 (ex: 0.92 = alta, 0.55 = moderada). */
  confidence: number;
  /** Descrição verbal da confiança. */
  confidenceLabel: "alta" | "moderada" | "baixa";
  /** Modelo usado (informativo). */
  model: "epley" | "brzycki" | "lombardi";
  /** Reps efetivas usadas no cálculo (reps + RIR). */
  repsEfetivas: number;
};

/**
 * e1RM com score de confiança.
 *
 * Fatores que reduzem confiança:
 *  - Muitas reps (>12): fórmulas ficam menos precisas (Jidovtseff 2011)
 *  - RIR alto (>3): o esforço real fica longe da falha, amplifica erro
 *  - RIR não registrado: assumimos RIR=0 (pior caso)
 *  - Exercício isolado: variação intra-sessão maior que em compostos
 */
export function e1RMWithConfidence(opts: {
  weight: number;
  reps: number;
  /** RIR registrado. Se undefined, assume 0 mas penaliza confiança. */
  rir?: number;
  /** Se true, aplica penalidade de exercício isolado. */
  isIsolated?: boolean;
}): E1RMResult {
  const { weight, reps, isIsolated = false } = opts;
  const rirKnown = opts.rir !== undefined;
  const rir = opts.rir ?? 0;
  const repsEfetivas = reps + rir;

  // Seleciona modelo por faixa de reps efetivas
  let e1rm: number;
  let model: E1RMResult["model"];
  if (repsEfetivas <= 1) {
    return { e1rm: weight, confidence: 1, confidenceLabel: "alta", model: "epley", repsEfetivas };
  } else if (repsEfetivas <= 5) {
    e1rm = weight * (1 + repsEfetivas / 30);
    model = "epley";
  } else if (repsEfetivas <= 12) {
    const epley = weight * (1 + repsEfetivas / 30);
    const brzycki = (weight * 36) / (37 - repsEfetivas);
    e1rm = Math.max(epley, brzycki);
    model = repsEfetivas <= 8 ? "epley" : "brzycki";
  } else {
    e1rm = weight * Math.pow(repsEfetivas, 0.1);
    model = "lombardi";
  }
  e1rm = Math.round(e1rm * 10) / 10;

  // Score de confiança — base 1.0, penalidades subtrativas
  let conf = 1.0;

  // Penalidade por faixa de reps (Jidovtseff 2011: acurácia cai para >10 reps)
  if (repsEfetivas > 20) conf -= 0.3;
  else if (repsEfetivas > 15) conf -= 0.2;
  else if (repsEfetivas > 12) conf -= 0.12;
  else if (repsEfetivas > 8) conf -= 0.05;

  // Penalidade por RIR alto (esforço longe da falha amplifica o erro)
  if (rir > 4) conf -= 0.2;
  else if (rir > 3) conf -= 0.12;
  else if (rir > 2) conf -= 0.05;

  // Penalidade por RIR não registrado
  if (!rirKnown) conf -= 0.15;

  // Penalidade para exercícios isolados (maior variabilidade intra-sessão)
  if (isIsolated) conf -= 0.08;

  conf = Math.max(0.1, Math.min(1.0, Math.round(conf * 100) / 100));

  const confidenceLabel: E1RMResult["confidenceLabel"] =
    conf >= 0.8 ? "alta" : conf >= 0.6 ? "moderada" : "baixa";

  return { e1rm, confidence: conf, confidenceLabel, model, repsEfetivas };
}
