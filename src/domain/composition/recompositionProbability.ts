// ============================================================
// Recomposition Probability Engine (RPE)
// + Adaptive Body Composition Intelligence (ABCI)
// RFC 5
//
// Abandona o paradigma "peso = progresso" e adota:
// "probabilidade de recomposição = progresso"
//
// Modelo de 5 sinais ponderados + Bayesian Adjustment Layer.
//
// Refs:
//   - Aragon, Schoenfeld, Trexler, Helms, Krieger
//   - Morton RW, Phillips SM (síntese proteica)
//   - Hall KD, Forbes GB (modelagem de composição)
//   - Barakat 2020 (recomposição em contexto real)
// ============================================================

export type RecompositionState =
  | "fat_loss_dominant"
  | "muscle_gain_dominant"
  | "recomposition"
  | "suboptimal"
  | "maintenance"
  | "insufficient_data";

// ── Signal Normalization ──────────────────────────────────

/** Normaliza valores para −100 → +100. */
function normalize(value: number, min: number, max: number, higherIsBetter = true): number {
  const pct = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const signed = (pct - 0.5) * 200;
  return higherIsBetter ? Math.round(signed) : Math.round(-signed);
}

// ── Recomposition Probability Score ──────────────────────

export type RPSResult = {
  score: number; // 0–100
  posteriorScore: number; // pós Bayesian adjustment
  classification: "muito_improvavel" | "baixa" | "moderada" | "alta" | "muito_alta";
  state: RecompositionState;
  signals: {
    waist: number;
    strength: number;
    weight: number;
    limbs: number;
    recovery: number;
  };
  velocityEngine: {
    fatLossVelocity: number; // % peso corporal/semana
    fatLossClass: "lenta" | "ideal" | "excesso";
    muscleGainVelocity: number;
    muscleGainClass: "baixa" | "normal" | "elevada";
  };
  confidence: number;
  confidenceReasons: string[];
  insight: string;
};

export function calcRecompositionProbability(opts: {
  // Peso
  weightKgPerWeek: number; // slope (negativo = perdendo)
  bodyWeightKg: number;

  // Cintura (principal marcador — 40%)
  waistCmPerWeek: number; // slope (negativo = reduzindo = bom)
  waistSamples: number;

  // Força (30%)
  e1rmDeltaPct: number; // % mudança no e1RM
  strengthSamples: number;

  // Membros — braço, coxa (10%)
  limbCmPerWeek: number; // slope positivo = crescimento = bom

  // Recuperação (10%)
  recoveryScore: number; // 0–100

  // Contexto para Bayesian prior
  trainingExperienceYears: number;
  bodyFatPct: number;
  sex: "m" | "f";

  // Confiança
  measurementFrequency: number; // medições/mês (0–4+)
  weightSamples: number;
}): RPSResult {
  const {
    weightKgPerWeek,
    bodyWeightKg,
    waistCmPerWeek,
    waistSamples,
    e1rmDeltaPct,
    strengthSamples,
    limbCmPerWeek,
    recoveryScore,
    trainingExperienceYears,
    bodyFatPct,
    sex,
    measurementFrequency,
    weightSamples,
  } = opts;

  // ── Sinais normalizados (−100 → +100) ─────────────────────
  // Waist: redução de 0.5cm/sem = +100, aumento de 0.5cm/sem = −100
  const waistSignal = normalize(-waistCmPerWeek, -0.5, 0.5);

  // Strength: +5%/4sem = +100, −5% = −100
  const strengthSignal = normalize(e1rmDeltaPct, -5, 5);

  // Weight: contexto depende do goal — em manutenção, estabilidade é neutra
  // Positivo se perdendo gordura (déficit), negativo se ganhando rápido
  const weightSignal = normalize(-weightKgPerWeek, -0.75, 0.25);

  // Limbs: +0.3cm/4sem = +100
  const limbSignal = normalize(limbCmPerWeek * 4, -0.2, 0.3);

  // Recovery: 100 = +100, 0 = −100
  const recoverySignal = normalize(recoveryScore, 0, 100);

  // ── RPS Model ────────────────────────────────────────────
  const rpsRaw =
    waistSignal * 0.4 +
    strengthSignal * 0.3 +
    weightSignal * 0.1 +
    limbSignal * 0.1 +
    recoverySignal * 0.1;

  // Normaliza para 0–100
  const rpsNorm = Math.round((rpsRaw + 100) / 2);

  // ── Bayesian Prior ────────────────────────────────────────
  // Iniciante/alto BF = mais provável recomposição; avançado/baixo BF = menos
  let prior = 0.5;
  if (trainingExperienceYears < 1) prior += 0.2;
  else if (trainingExperienceYears < 3) prior += 0.1;
  else if (trainingExperienceYears > 5) prior -= 0.15;
  if (bodyFatPct > 25) prior += 0.1;
  else if (bodyFatPct < 12 && sex === "m") prior -= 0.1;
  prior = Math.max(0.15, Math.min(0.85, prior));

  // Posterior = Evidence × Prior (simplificado: produto normalizado)
  const posterior = Math.round(rpsNorm * prior);

  const cls: RPSResult["classification"] =
    posterior >= 81
      ? "muito_alta"
      : posterior >= 61
        ? "alta"
        : posterior >= 41
          ? "moderada"
          : posterior >= 21
            ? "baixa"
            : "muito_improvavel";

  // ── ABCI: Estado fisiológico ──────────────────────────────
  const waistDown = waistCmPerWeek < -0.05;
  const waistUp = waistCmPerWeek > 0.1;
  const strengthUp = e1rmDeltaPct > 1;
  const strengthDown = e1rmDeltaPct < -1;
  const weightDown = weightKgPerWeek < -0.1;
  const weightUp = weightKgPerWeek > 0.15;
  const weightStable = Math.abs(weightKgPerWeek) <= 0.15;

  let state: RecompositionState;
  if (waistSamples < 2 && weightSamples < 4) {
    state = "insufficient_data";
  } else if (waistDown && strengthUp && weightStable) {
    state = "recomposition";
  } else if (waistDown && strengthUp && weightDown) {
    state = "fat_loss_dominant";
  } else if (weightUp && strengthUp && !waistUp) {
    state = "muscle_gain_dominant";
  } else if (waistUp && strengthDown) {
    state = "suboptimal";
  } else {
    state = "maintenance";
  }

  // ── Velocity Engine ───────────────────────────────────────
  const fatLossVelocityPct =
    bodyWeightKg > 0 ? (Math.abs(Math.min(0, weightKgPerWeek)) / bodyWeightKg) * 100 : 0;
  const fatLossClass: RPSResult["velocityEngine"]["fatLossClass"] =
    fatLossVelocityPct < 0.25 ? "lenta" : fatLossVelocityPct > 1.0 ? "excesso" : "ideal";

  const muscleGainVelocity = Math.max(0, limbCmPerWeek * 4); // cm/mês em membros
  const muscleGainClass: RPSResult["velocityEngine"]["muscleGainClass"] =
    muscleGainVelocity < 0.1 ? "baixa" : muscleGainVelocity > 0.5 ? "elevada" : "normal";

  // ── Confiança ─────────────────────────────────────────────
  const confidenceReasons: string[] = [];
  let confScore = 0;
  if (waistSamples >= 4) {
    confScore += 35;
  } else {
    confScore += waistSamples * 8;
    confidenceReasons.push(`${waistSamples} medições de cintura (ideal ≥ 4)`);
  }
  if (weightSamples >= 8) {
    confScore += 25;
  } else {
    confScore += Math.round((weightSamples / 8) * 25);
    confidenceReasons.push(`${weightSamples} pesagens`);
  }
  if (strengthSamples >= 6) {
    confScore += 25;
  } else {
    confScore += Math.round((strengthSamples / 6) * 25);
    confidenceReasons.push(`${strengthSamples} sessões com força`);
  }
  if (measurementFrequency >= 2) {
    confScore += 15;
  } else {
    confidenceReasons.push(`${measurementFrequency} medição(ões)/mês`);
  }
  const confidence = Math.min(1, confScore / 100);

  // ── Insight ───────────────────────────────────────────────
  const insight =
    state === "recomposition"
      ? "Alta probabilidade de recomposição positiva. Cintura caindo com força crescendo e peso estável."
      : state === "fat_loss_dominant"
        ? "Sinal de perda de gordura com preservação muscular. Cutting efetivo."
        : state === "muscle_gain_dominant"
          ? "Ganho muscular predominante. Força e peso progredindo."
          : state === "suboptimal"
            ? "Sinais desfavoráveis — cintura subindo e força caindo. Revise protocolo."
            : state === "insufficient_data"
              ? "Dados insuficientes. Registre cintura e peso regularmente."
              : "Composição corporal relativamente estável.";

  return {
    score: rpsNorm,
    posteriorScore: posterior,
    classification: cls,
    state,
    signals: {
      waist: Math.round(waistSignal),
      strength: Math.round(strengthSignal),
      weight: Math.round(weightSignal),
      limbs: Math.round(limbSignal),
      recovery: Math.round(recoverySignal),
    },
    velocityEngine: {
      fatLossVelocity: Math.round(fatLossVelocityPct * 100) / 100,
      fatLossClass,
      muscleGainVelocity: Math.round(muscleGainVelocity * 100) / 100,
      muscleGainClass,
    },
    confidence: Math.round(confidence * 100) / 100,
    confidenceReasons,
    insight,
  };
}
