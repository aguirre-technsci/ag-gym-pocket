// ============================================================
// Navy Method — estimativa de %BF por circunferências.
//
// Hodgdon JA, Beckett MB (1984). Prediction of body fat
// percentage from simple anthropometric measurements.
// USNSRL-Report n.84-11.
//
// Também: WHR, WHtR e RFM (Woolcott & Bergman 2018).
// Detecção de Recomposição Corporal: Barakat 2020.
// ============================================================

export type NavyBFResult = {
  bodyFatPct: number;
  lbmKg: number;
  fatKg: number;
  method: "navy";
};

/**
 * Navy Method — requer pescoço, cintura (e quadril para mulheres), altura.
 * Todos em cm. Retorna %BF.
 */
export function navyBodyFat(opts: {
  sex: "m" | "f";
  heightCm: number;
  waistCm: number; // cintura (umbigo)
  neckCm: number; // pescoço (abaixo da laringe)
  hipCm?: number; // quadril — obrigatório para mulheres
  weightKg: number;
}): NavyBFResult {
  const { sex, heightCm, waistCm, neckCm, weightKg } = opts;
  let bf: number;
  if (sex === "m") {
    // %BF = 86.01 × log10(cintura − pescoço) − 70.04 × log10(altura) + 36.76
    bf = 86.01 * Math.log10(waistCm - neckCm) - 70.04 * Math.log10(heightCm) + 36.76;
  } else {
    const hip = opts.hipCm ?? waistCm * 1.1; // fallback se não informado
    bf = 163.205 * Math.log10(waistCm + hip - neckCm) - 97.684 * Math.log10(heightCm) - 78.387;
  }
  bf = Math.max(3, Math.min(55, Math.round(bf * 10) / 10));
  const fatKg = Math.round((bf / 100) * weightKg * 10) / 10;
  const lbmKg = Math.round((weightKg - fatKg) * 10) / 10;
  return { bodyFatPct: bf, lbmKg, fatKg, method: "navy" };
}

// ---------- WHR / WHtR ----------

export type ShapeRiskLevel = "baixo" | "moderado" | "elevado" | "muito_elevado";

export type WHRResult = {
  whr: number;
  risk: ShapeRiskLevel;
  message: string;
};

/** WHR = cintura / quadril. Limites WHO 2008. */
export function calcWHR(waistCm: number, hipCm: number, sex: "m" | "f"): WHRResult {
  const whr = Math.round((waistCm / hipCm) * 1000) / 1000;
  let risk: ShapeRiskLevel;
  if (sex === "m") {
    risk = whr < 0.85 ? "baixo" : whr < 0.9 ? "moderado" : whr < 1.0 ? "elevado" : "muito_elevado";
  } else {
    risk = whr < 0.75 ? "baixo" : whr < 0.8 ? "moderado" : whr < 0.85 ? "elevado" : "muito_elevado";
  }
  const messages: Record<ShapeRiskLevel, string> = {
    baixo: "Relação cintura/quadril saudável.",
    moderado: "Risco moderado — distribuição de gordura abdominal em atenção.",
    elevado: "Risco elevado de doenças metabólicas (WHO 2008).",
    muito_elevado: "Risco muito elevado. Consulte um profissional de saúde.",
  };
  return { whr, risk, message: messages[risk] };
}

export type WHtRResult = {
  whtr: number;
  risk: ShapeRiskLevel;
  message: string;
};

/**
 * WHtR = cintura / altura.
 * Browning LM et al. Obes Rev 2010 (meta-análise n > 300k):
 * > 0.5 = risco elevado independente de sexo ou etnia.
 */
export function calcWHtR(waistCm: number, heightCm: number): WHtRResult {
  const whtr = Math.round((waistCm / heightCm) * 1000) / 1000;
  let risk: ShapeRiskLevel;
  if (whtr < 0.4) risk = "baixo";
  else if (whtr < 0.5) risk = "moderado";
  else if (whtr < 0.6) risk = "elevado";
  else risk = "muito_elevado";
  const messages: Record<ShapeRiskLevel, string> = {
    baixo: "WHtR abaixo de 0.4 — muito magro.",
    moderado: "WHtR saudável (0.4–0.5).",
    elevado: "WHtR > 0.5 — risco cardiometabólico elevado (Browning 2010).",
    muito_elevado: "WHtR > 0.6 — risco muito elevado. Ação necessária.",
  };
  return { whtr, risk, message: messages[risk] };
}

/**
 * Relative Fat Mass (Woolcott & Bergman 2018, Sci Rep).
 * Mais simples que Navy; requer apenas cintura e altura.
 */
export function calcRFM(waistCm: number, heightCm: number, sex: "m" | "f"): number {
  const base = sex === "m" ? 64 : 76;
  const rfm = base - 20 * (heightCm / waistCm);
  return Math.max(3, Math.min(60, Math.round(rfm * 10) / 10));
}

// ---------- Detecção de Recomposição ----------

export type RecompositionSignal = {
  detected: boolean;
  confidence: "alta" | "média" | "baixa";
  weightDeltaKgWeek: number;
  waistDeltaCmWeek: number;
  armDeltaCmWeek: number;
  message: string;
};

/**
 * Detecta recomposição corporal: peso estável + cintura diminuindo +
 * braço crescendo — Barakat CI et al. JSCR 2020.
 *
 * Requer séries temporais de pelo menos 4 semanas.
 */
export function detectRecomposition(opts: {
  /** kg/semana — slope EWMA do peso */
  weightKgPerWeek: number;
  /** cm/semana — slope da cintura (negativo = reduzindo) */
  waistCmPerWeek: number;
  /** cm/semana — slope do bíceps (positivo = crescendo) */
  armCmPerWeek: number;
  /** número de pontos de medida disponíveis */
  measurementPoints: number;
}): RecompositionSignal {
  const { weightKgPerWeek, waistCmPerWeek, armCmPerWeek, measurementPoints } = opts;
  const weightStable = Math.abs(weightKgPerWeek) < 0.15;
  const waistDown = waistCmPerWeek < -0.05;
  const armUp = armCmPerWeek > 0.03;

  const detected = weightStable && (waistDown || armUp);
  let confidence: RecompositionSignal["confidence"] = "baixa";
  if (measurementPoints >= 8 && waistDown && armUp) confidence = "alta";
  else if (measurementPoints >= 4 && (waistDown || armUp)) confidence = "média";

  let message = "Dados insuficientes para detectar recomposição.";
  if (detected && confidence === "alta") {
    message =
      "Recomposição corporal detectada com alta confiança — peso estável, cintura reduzindo e músculo crescendo simultaneamente.";
  } else if (detected) {
    message =
      "Possível recomposição corporal — peso estável com melhora de medidas. Continue monitorando.";
  } else if (weightStable && !waistDown && !armUp) {
    message = "Peso estável mas sem mudança significativa de medidas — manutenção.";
  }

  return {
    detected,
    confidence,
    weightDeltaKgWeek: Math.round(weightKgPerWeek * 100) / 100,
    waistDeltaCmWeek: Math.round(waistCmPerWeek * 100) / 100,
    armDeltaCmWeek: Math.round(armCmPerWeek * 100) / 100,
    message,
  };
}
