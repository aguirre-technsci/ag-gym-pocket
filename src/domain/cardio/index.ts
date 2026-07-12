// ============================================================
// Domínio Cardio — modelo fisiológico sistêmico
//
// O cardio NÃO é tratado apenas como gasto calórico.
// É tratado como regulador fisiológico sistêmico com 5 papéis:
//
//   1. Saúde cardiovascular (pressão, VO2, capilarização)
//   2. Recuperação autonômica (HRV, RHR, balanço simpático)
//   3. Performance (tolerância ao volume, recuperação intra-série)
//   4. Composição (gasto energético)
//   5. Metabolismo (sensibilidade à insulina)
//
// Fundamentação:
//   - Blair et al. / Ross et al. (cardio e saúde CV)
//   - Plews, Buchheit (HRV e recuperação autonômica)
//   - Fyfe, Murach & Bagley (interferência musculação/cardio)
//   - Pescatello / ACSM / ESC (hipertensão e exercício)
//   - Tudor-Locke 2011 (NEAT e passos)
// ============================================================

import type { CardioSession, CardioZone, CardioGoal } from "@/lib/today-store-types";

// ── Constantes fisiológicas ───────────────────────────────

/** Gasto calórico por minuto por zona (kcal/min — adulto 75kg média). */
export const ZONE_KCAL_PER_MIN: Record<CardioZone, number> = {
  z1: 3.5, // Zona 1 — caminhada leve, ~2.5–4.5 kcal/min
  z2: 5.5, // Zona 2 — base aeróbica, ~4.5–6.5 kcal/min
  z3: 8.0, // Zona 3 — tempo, ~7–9 kcal/min
  z4: 10.5, // Zona 4 — limiar, ~9–12 kcal/min
  z5: 13.0, // Zona 5 — HIIT, ~11–15 kcal/min
};

/**
 * Impacto de fadiga por zona (0 = sem impacto, 1 = impacto máximo).
 * Zona 1–2: efeito regenerativo (negativo = reduz fadiga).
 * Zona 3–5: aumenta carga alostática.
 */
export const ZONE_FATIGUE_FACTOR: Record<CardioZone, number> = {
  z1: -0.1, // regenerativo
  z2: -0.05, // levemente regenerativo
  z3: 0.2, // começa a acumular
  z4: 0.45, // carga significativa
  z5: 0.8, // carga alta — HIIT
};

/** Duração mínima para benefício cardiovascular (min). */
export const MIN_CV_BENEFIT_MIN: Record<CardioZone, number> = {
  z1: 30,
  z2: 20,
  z3: 15,
  z4: 10,
  z5: 8,
};

/** Rótulos das zonas para UI. */
export const ZONE_LABELS: Record<CardioZone, string> = {
  z1: "Z1 Regenerativo",
  z2: "Z2 Base aeróbica",
  z3: "Z3 Tempo",
  z4: "Z4 Limiar",
  z5: "Z5 HIIT",
};

export const ZONE_DESCRIPTIONS: Record<CardioZone, string> = {
  z1: "Caminhada leve · recuperação ativa · < 60% FCmáx",
  z2: "Conversa possível · lipólise · mitocôndria · 60–70% FCmáx",
  z3: "Limiar aeróbico · lactato estável · 70–80% FCmáx",
  z4: "Limiar anaeróbico · VO2max · 80–90% FCmáx",
  z5: "Sprint · HIIT · > 90% FCmáx",
};

export const GOAL_LABELS: Record<CardioGoal, string> = {
  recuperacao: "Recuperação",
  saude_cv: "Saúde cardiovascular",
  condicionamento: "Condicionamento",
  composicao: "Composição corporal",
  metabolico: "Metabolismo",
};

// ── Estimativa de kcal por sessão ─────────────────────────

/**
 * Estima gasto calórico de uma sessão.
 * Usa kcal do dispositivo se disponível (mais preciso);
 * senão calcula por zona × duração, ajustado pelo peso.
 */
export function estimateCardioKcal(
  session: Pick<CardioSession, "zone" | "durationMin" | "kcalDevice">,
  weightKg = 75,
): number {
  if (session.kcalDevice && session.kcalDevice > 0) return session.kcalDevice;
  const base = ZONE_KCAL_PER_MIN[session.zone] * session.durationMin;
  // Escala linear pelo peso relativo a 75kg
  return Math.round(base * (weightKg / 75));
}

// ── Cardio Capacity Score ─────────────────────────────────

export type CardioCapacityResult = {
  score: number; // 0–100
  label: "baixo" | "moderado" | "bom" | "excelente";
  weeklyMinutes: number;
  zone2Minutes: number; // minutos em zona 2 (base aeróbica)
  sessionsPerWeek: number;
  consistency: number; // % semanas com cardio nos últimos 28d
  hasWearableData: boolean;
  reasons: string[];
  missingFor: string[]; // o que falta para subir um nível
};

/**
 * Avalia a capacidade cardiorrespiratória baseada no histórico de sessões.
 * Referências: ACSM 2022 — 150–300 min/sem moderado ou 75–150 VIGOROSO.
 */
export function cardioCapacityScore(
  sessions: CardioSession[],
  windowDays = 28,
): CardioCapacityResult {
  const now = Date.now();
  const cutoff = now - windowDays * 86_400_000;
  const recent = sessions.filter((s) => new Date(s.date).getTime() >= cutoff);

  const weeklyMin = (recent.reduce((a, s) => a + s.durationMin, 0) / windowDays) * 7;
  const z2Min =
    (recent.filter((s) => s.zone === "z2").reduce((a, s) => a + s.durationMin, 0) / windowDays) * 7;
  const sessPerWk = (recent.length / windowDays) * 7;

  // Consistência: % semanas dos últimos 28d com ao menos 1 sessão
  const weeks = [0, 1, 2, 3].map((w) => {
    const ws = now - (w + 1) * 7 * 86_400_000;
    const we = now - w * 7 * 86_400_000;
    return recent.some((s) => {
      const t = new Date(s.date).getTime();
      return t >= ws && t < we;
    });
  });
  const consistency = Math.round((weeks.filter(Boolean).length / 4) * 100);

  const hasWearable = recent.some((s) => s.avgHR || s.peakHR);

  // Score baseado em ACSM guidelines
  let pts = 0;
  if (weeklyMin >= 150) pts += 35;
  else if (weeklyMin >= 75) pts += 20;
  else if (weeklyMin > 0) pts += 8;
  if (z2Min >= 90) pts += 25;
  else if (z2Min >= 40) pts += 15;
  else if (z2Min > 0) pts += 5;
  if (sessPerWk >= 3) pts += 20;
  else if (sessPerWk >= 2) pts += 12;
  else if (sessPerWk >= 1) pts += 5;
  if (consistency >= 75) pts += 15;
  else if (consistency >= 50) pts += 8;
  if (hasWearable) pts += 5;

  const score = Math.min(100, pts);
  const label: CardioCapacityResult["label"] =
    score >= 75 ? "excelente" : score >= 50 ? "bom" : score >= 25 ? "moderado" : "baixo";

  const reasons: string[] = [];
  const missingFor: string[] = [];
  if (weeklyMin < 150) {
    reasons.push(`${Math.round(weeklyMin)} min/sem (meta: 150 min/sem)`);
    missingFor.push(`+${Math.round(150 - weeklyMin)} min/sem`);
  }
  if (z2Min < 90) {
    reasons.push(`Zona 2: ${Math.round(z2Min)} min/sem (ideal ≥ 90)`);
    missingFor.push(`${Math.round(90 - Math.max(0, z2Min))} min/sem em Z2`);
  }
  if (consistency < 75) {
    reasons.push(`Consistência: ${consistency}% (ideal ≥ 75%)`);
  }
  if (reasons.length === 0) reasons.push("Condicionamento cardiovascular adequado");

  return {
    score,
    label,
    weeklyMinutes: Math.round(weeklyMin),
    zone2Minutes: Math.round(z2Min),
    sessionsPerWeek: Math.round(sessPerWk * 10) / 10,
    consistency,
    hasWearableData: hasWearable,
    reasons,
    missingFor,
  };
}

// ── Cardiovascular Balance Score ──────────────────────────

export type CardioBalanceResult = {
  score: number; // 0 = desequilíbrio alto, 100 = equilibrado
  label: "desequilibrado" | "baixo" | "moderado" | "equilibrado";
  trainingLoadHigh: boolean;
  cardioLow: boolean;
  rhrElevated: boolean;
  interpretation: string;
  action: string;
  /**
   * true quando o threshold de "carga alta" foi normalizado
   * longitudinalmente (EWMA individual). false = sem histórico,
   * threshold fixo usado como fallback.
   */
  normalizedByHistory: boolean;
  /**
   * Threshold de hard sets/semana calculado para este usuário.
   * Baseado no EWMA + 1 desvio-padrão do histórico individual.
   */
  adaptiveThreshold: number;
};

/**
 * Desequilíbrio cardiovascular com normalização longitudinal individual.
 *
 * Problema do threshold fixo (>20 séries):
 *   - 20 séries podem ser leves para um atleta avançado ou excessivas
 *     para um iniciante — tornando o threshold biologicamente inválido.
 *
 * Solução: EWMA individual + z-score (Foster 1998; Carl Foster — Training
 * Monotony). O threshold adaptativo é calculado a partir do histórico do
 * próprio usuário, não de um valor populacional fixo.
 *
 * Se não há histórico longitudinal suficiente (< 3 semanas de dados),
 * o fallback conservador de 20 séries é mantido com flag normalizedByHistory=false.
 *
 * Ref: princípio fisiológico da adaptação cardiovascular ao treinamento
 * resistido (maior massa, maior demanda hemodinâmica sem adaptação
 * cardiorrespiratória proporcional).
 */
export function cardioBalanceScore(opts: {
  weeklyTrainingSets: number; // hard sets nesta semana
  weeklyCardioMin: number;
  rhr?: number;
  rhrBaseline?: number;
  weeklySteps: number;
  /** Histórico semanal de hard sets das últimas N semanas (mais antigo → mais recente). */
  historicalWeeklySets?: number[];
}): CardioBalanceResult {
  const {
    weeklyTrainingSets,
    weeklyCardioMin,
    weeklySteps,
    rhr,
    rhrBaseline,
    historicalWeeklySets = [],
  } = opts;

  // ── Threshold adaptativo (EWMA + σ individual) ────────
  // Requer ao menos 3 semanas para baseline confiável.
  let adaptiveThreshold = 20; // fallback populacional
  let normalizedByHistory = false;

  if (historicalWeeklySets.length >= 3) {
    // EWMA com α = 0.3 (mais sensível a mudanças recentes)
    const alpha = 0.3;
    let ewma = historicalWeeklySets[0];
    for (let i = 1; i < historicalWeeklySets.length; i++) {
      ewma = alpha * historicalWeeklySets[i] + (1 - alpha) * ewma;
    }
    // Desvio padrão amostral
    const mean = historicalWeeklySets.reduce((a, b) => a + b, 0) / historicalWeeklySets.length;
    const variance =
      historicalWeeklySets.reduce((a, v) => a + (v - mean) ** 2, 0) /
      (historicalWeeklySets.length - 1);
    const sd = Math.sqrt(variance);

    // Threshold = EWMA + 1σ (carga acima do padrão individual = "alta")
    adaptiveThreshold = Math.max(10, Math.round(ewma + sd));
    normalizedByHistory = true;
  }

  const trainingLoadHigh = weeklyTrainingSets > adaptiveThreshold;
  const cardioLow = weeklyCardioMin < 60;
  const rhrElevated = rhr && rhrBaseline ? rhr > rhrBaseline + 5 : false;
  const lowSteps = weeklySteps < 35_000; // < 5000/dia média

  let score = 100;
  if (trainingLoadHigh) score -= 20;
  if (cardioLow) score -= 30;
  if (rhrElevated) score -= 20;
  if (lowSteps) score -= 10;
  score = Math.max(0, score);

  const desequilibrado = trainingLoadHigh && cardioLow;
  const label: CardioBalanceResult["label"] =
    score >= 75
      ? "equilibrado"
      : score >= 50
        ? "moderado"
        : score >= 25
          ? "baixo"
          : "desequilibrado";

  const interpretation = desequilibrado
    ? "Alto volume resistido com baixo condicionamento aeróbico. Pode aumentar carga hemodinâmica relativa."
    : rhrElevated
      ? "FC repouso acima do baseline. Cardio leve pode ajudar na recuperação autonômica."
      : "Balanço cardiovascular adequado.";

  const action = desequilibrado
    ? "Adicionar 2–3 sessões de Zona 2 semanais (20–40 min cada)"
    : cardioLow
      ? "Incluir caminhada ou Z1/Z2 leve 2×/semana"
      : "Manter consistência atual";

  return {
    score,
    label,
    trainingLoadHigh,
    cardioLow,
    rhrElevated: !!rhrElevated,
    interpretation,
    action,
    normalizedByHistory,
    adaptiveThreshold,
  };
}

// ── Recovery Cardio Index ─────────────────────────────────

export type RecoveryCardioResult = {
  /** Impacto líquido do cardio recente na recuperação (-100 = piorou, +100 = melhorou). */
  netImpact: number;
  /** Carga de fadiga autonômica acumulada pelo cardio nos últimos 7d. */
  autonomicLoad: number;
  /** Sessões Z1/Z2 regenerativas nos últimos 7d. */
  regenerativeSessionsCount: number;
  /** Sessões Z4/Z5 de alta intensidade nos últimos 7d. */
  highIntensityCount: number;
  /** Recomendação de cardio baseada no contexto de fadiga. */
  recommendation: CardioRecommendation;
};

export type CardioRecommendation = {
  zone: CardioZone | null;
  goal: CardioGoal | null;
  durationMin: number;
  reason: string;
  blocked: boolean; // true = HIIT bloqueado por fadiga/readiness baixo
};

/**
 * Avalia impacto líquido do cardio na recuperação e gera recomendação contextual.
 * Z1/Z2 têm efeito regenerativo. Z4/Z5 aumentam carga autonômica.
 */
export function recoveryCardioIndex(
  sessions: CardioSession[],
  context: {
    systemicFatigueState: "low" | "moderate" | "high" | "critical";
    readinessScore: number;
    recoveryScore: number;
    sleepAvgHours: number;
  },
): RecoveryCardioResult {
  const now = Date.now();
  const last7 = sessions.filter((s) => now - new Date(s.date).getTime() <= 7 * 86_400_000);

  const regenerative = last7.filter((s) => s.zone === "z1" || s.zone === "z2");
  const highIntensity = last7.filter((s) => s.zone === "z4" || s.zone === "z5");

  // Carga autonômica: soma do impacto de fadiga ponderado pela duração
  const autonomicLoad = Math.round(
    last7.reduce((acc, s) => {
      return acc + ZONE_FATIGUE_FACTOR[s.zone] * s.durationMin;
    }, 0),
  );

  // Impacto líquido normalizado para -100..+100
  const netImpact = Math.max(-100, Math.min(100, -autonomicLoad * 2));

  // Recomendação contextual
  let recommendation: CardioRecommendation;

  const fatigueCritical = context.systemicFatigueState === "critical";
  const fatigueHigh = context.systemicFatigueState === "high";
  const readinessLow = context.readinessScore < 55;
  const recoveryLow = context.recoveryScore < 50;
  const sleepBad = context.sleepAvgHours < 6.5;

  if (fatigueCritical || (readinessLow && recoveryLow)) {
    recommendation = {
      zone: "z1",
      goal: "recuperacao",
      durationMin: 20,
      reason: "Fadiga crítica — apenas caminhada leve para manter fluxo sanguíneo",
      blocked: false,
    };
  } else if (fatigueHigh || (readinessLow && sleepBad)) {
    recommendation = {
      zone: "z1",
      goal: "recuperacao",
      durationMin: 30,
      reason: "Fadiga alta — cardio regenerativo Z1 para reduzir carga alostática",
      blocked: false,
    };
  } else if (context.systemicFatigueState === "moderate") {
    recommendation = {
      zone: "z2",
      goal: "saude_cv",
      durationMin: 30,
      reason: "Fadiga moderada — Zona 2 melhora recuperação autonômica sem acrescentar fadiga",
      blocked: false,
    };
  } else {
    // Estado favorável — recomendar Z2 como base
    recommendation = {
      zone: "z2",
      goal: "saude_cv",
      durationMin: 40,
      reason: "Boa recuperação — Zona 2 ideal para condicionamento e saúde cardiovascular",
      blocked: false,
    };
  }

  // Bloquear HIIT explicitamente se fadiga alta ou readiness baixo
  // (usado pela UI para ocultar/alertar Z4/Z5)
  const hiitBlocked = fatigueHigh || fatigueCritical || readinessLow || sleepBad;

  return {
    netImpact,
    autonomicLoad,
    regenerativeSessionsCount: regenerative.length,
    highIntensityCount: highIntensity.length,
    recommendation: {
      ...recommendation,
      blocked: hiitBlocked,
    },
  };
}

// ── Integração com fatigue sistêmica ─────────────────────

/**
 * Ajuste de carga de fadiga sistêmica considerando o cardio recente.
 * Z1/Z2 REDUZEM o score de fadiga. Z4/Z5 AUMENTAM.
 * Retorna o delta a aplicar sobre o systemicFatigueScore.
 */
export function cardioFatigueDelta(sessions: CardioSession[], windowDays = 7): number {
  const now = Date.now();
  const cutoff = now - windowDays * 86_400_000;
  return sessions
    .filter((s) => new Date(s.date).getTime() >= cutoff)
    .reduce((acc, s) => acc + ZONE_FATIGUE_FACTOR[s.zone] * s.durationMin * 0.5, 0);
}

// ── Modalidades de cardio (academia) ─────────────────────

export const CARDIO_MODALITIES = [
  { id: "c1", name: "Esteira" },
  { id: "c2", name: "Polichinelos" },
  { id: "c3", name: "Bicicleta" },
  { id: "c4", name: "Corda" },
] as const;

export type CardioModalityId = (typeof CARDIO_MODALITIES)[number]["id"];

/** Resolve gifCode pelo nome da modalidade. Retorna undefined para "Outro". */
export function modalityGifCode(name: string): string | undefined {
  return CARDIO_MODALITIES.find((m) => m.name === name)?.id;
}
