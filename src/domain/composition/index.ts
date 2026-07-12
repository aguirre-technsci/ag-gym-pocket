// ============================================================
// Composição corporal — LBM, Fat Mass e FFMI.
//
// Refs:
// - Kouri EM et al. Clin J Sport Med 1995 — FFMI normalizado para 1.80 m.
// - Forbes 1987 — LBM via %BF.
// ============================================================

export type Composition = {
  weight: number;
  bodyFatPct: number;
  lbm: number;
  fat: number;
  ffmi: number;
};

/** %BF default conservador quando não há medida. */
export function assumedBF(sex: "m" | "f"): number {
  return sex === "m" ? 18 : 26;
}

export function composition(opts: {
  weight: number;
  heightCm: number;
  sex: "m" | "f";
  bodyFatPct?: number;
}): Composition {
  const bf = opts.bodyFatPct ?? assumedBF(opts.sex);
  const lbm = opts.weight * (1 - bf / 100);
  const fat = Math.max(0, opts.weight - lbm);
  const hM = opts.heightCm / 100;
  // FFMI normalizado (Kouri): FFMI = LBM/h² + 6.1 * (1.80 - h)
  const ffmiBase = hM > 0 ? lbm / (hM * hM) : 0;
  const ffmi = ffmiBase + 6.1 * (1.8 - hM);
  return {
    weight: round1(opts.weight),
    bodyFatPct: round1(bf),
    lbm: round1(lbm),
    fat: round1(fat),
    ffmi: round1(ffmi),
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Classificação FFMI (Kouri 1995, homens; aproximada para mulheres -3). */
export function classifyFFMI(ffmi: number, sex: "m" | "f"): string {
  const adj = sex === "m" ? 0 : -3;
  const v = ffmi - adj;
  if (v < 18) return "abaixo da média";
  if (v < 20) return "médio";
  if (v < 22) return "acima da média";
  if (v < 23.5) return "muito bom";
  if (v < 25) return "excelente";
  return "limite natural";
}
export * from "./phaseClassifier";
export * from "./navyMethod";
export * from "./compositionInference";
export * from "./recompositionProbability";
