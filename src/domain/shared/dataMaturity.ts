// ============================================================
// DataMaturity — Contrato de Suficiência de Dados
//
// Define os requisitos mínimos para cada tipo de análise e
// fornece a lógica de gate que impede inferências prematuras.
//
// Princípio: prefira ausência de insight a insight fraco.
// O sistema deve reconhecer seus limites antes de emitir
// qualquer linguagem analítica.
//
// Uso:
//   meetsRequirement(counts, "sleep_alert")  → boolean
//   calcMaturityLevel(counts)                → MaturityLevel
// ============================================================

// ── Nível de maturidade global ─────────────────────────────

export type MaturityLevel =
  | "sem_dados" // nenhum dado registrado
  | "insuficiente" // dados existem mas abaixo do mínimo funcional
  | "minimo" // análises simples — sem tendências nem padrões
  | "moderado" // análises com caveats explícitos
  | "maduro"; // análises completas com histórico longitudinal

// ── Contagens brutas ────────────────────────────────────────

export type DataCounts = {
  /** Registros de sono nos últimos 7 dias. */
  sleepSamples: number;
  /** Registros de bem-estar nos últimos 14 dias. */
  wellnessSamples: number;
  /** Registros de bem-estar nos últimos 7 dias. */
  wellnessSamples7d: number;
  /** Dias distintos com ao menos 1 sessão de treino (total histórico). */
  trainingDays: number;
  /** Semanas com ao menos 1 sessão registrada. */
  trainingWeeks: number;
  /** Total de pesagens registradas. */
  weightLogs: number;
  /** Dias entre a primeira e a última pesagem. */
  weightLogDaySpan: number;
  /** Dias distintos com ao menos 1 refeição registrada. */
  mealDays: number;
};

// ── Requisitos por análise ──────────────────────────────────

export const DATA_REQUIREMENTS = {
  // Sono
  sleep_alert: {
    sleepSamples: 3,
    description: "3 dias de registro de sono para identificar padrão",
  },
  sleep_trend: {
    sleepSamples: 7,
    description: "7 dias de sono para identificar tendência",
  },

  // Recuperação
  recovery_basic: {
    wellnessSamples7d: 2,
    description: "2 registros de bem-estar nos últimos 7 dias",
  },
  recovery_baseline: {
    wellnessSamples: 14,
    description: "14 dias de bem-estar para baseline pessoal",
  },

  // Fadiga / ACWR
  acwr_valid: {
    trainingDays: 21,
    description: "21 dias de treinos registrados para ACWR confiável",
  },
  deload_suggestion: {
    trainingWeeks: 4,
    description: "4 semanas de treino para avaliar necessidade de deload",
  },

  // Volume / MRV
  mrv_alert: {
    trainingWeeks: 3,
    description: "3 semanas de treinos no grupo muscular para alertar sobre MRV",
  },

  // Composição corporal
  phase_basic: {
    weightLogs: 8,
    weightLogDaySpan: 14,
    description: "8 pesagens em ao menos 14 dias para classificar fase corporal",
  },
  phase_confident: {
    weightLogs: 14,
    weightLogDaySpan: 28,
    description: "14 pesagens em ao menos 28 dias para alta confiança na fase",
  },

  // EA / RED-S
  ea_alert: {
    mealDays: 5,
    description: "5 dias de refeições registradas para avaliar disponibilidade energética",
  },
  ea_minimum: {
    mealDays: 3,
    description: "3 dias de refeições (mínimo absoluto para EA)",
  },

  // TDEE
  tdee_observed: {
    mealDays: 10,
    weightLogs: 8,
    description: "10 dias de refeições + 8 pesagens para TDEE observado",
  },

  // Projeções
  projection_basic: {
    weightLogs: 6,
    mealDays: 7,
    description: "6 pesagens + 7 dias de ingestão para projeção básica",
  },
  projection_confident: {
    weightLogs: 14,
    mealDays: 14,
    description: "14 pesagens + 14 dias de ingestão para projeção confiável",
  },

  // Força
  strength_trend: {
    trainingDays: 6,
    description: "6 dias com sessões registradas para avaliar tendência de força",
  },

  // Cardio
  cardio_basic: {
    trainingWeeks: 2,
    description: "2 semanas de histórico para análise de cardio",
  },
} as const;

export type DataRequirementKey = keyof typeof DATA_REQUIREMENTS;

// ── Verificação de requisito ────────────────────────────────

/**
 * Verifica se as contagens satisfazem um requisito específico.
 * Retorna false se qualquer critério não for atendido.
 */
export function meetsRequirement(counts: DataCounts, req: DataRequirementKey): boolean {
  const r = DATA_REQUIREMENTS[req] as unknown as Record<string, number>;
  if ("sleepSamples" in r && counts.sleepSamples < r.sleepSamples) return false;
  if ("wellnessSamples7d" in r && counts.wellnessSamples7d < r.wellnessSamples7d) return false;
  if ("wellnessSamples" in r && counts.wellnessSamples < r.wellnessSamples) return false;
  if ("trainingDays" in r && counts.trainingDays < r.trainingDays) return false;
  if ("trainingWeeks" in r && counts.trainingWeeks < r.trainingWeeks) return false;
  if ("weightLogs" in r && counts.weightLogs < r.weightLogs) return false;
  if ("weightLogDaySpan" in r && counts.weightLogDaySpan < r.weightLogDaySpan) return false;
  if ("mealDays" in r && counts.mealDays < r.mealDays) return false;
  return true;
}

// ── Nível de maturidade global ──────────────────────────────

/**
 * Calcula o nível de maturidade global dos dados.
 * Usado pelo Orchestrator para decidir o modo de operação.
 */
export function calcMaturityLevel(counts: DataCounts): MaturityLevel {
  const hasAny =
    counts.wellnessSamples > 0 ||
    counts.trainingDays > 0 ||
    counts.weightLogs > 0 ||
    counts.mealDays > 0;

  if (!hasAny) return "sem_dados";

  // Mínimo funcional: pelo menos algum dado em cada categoria principal
  const basicMet =
    counts.wellnessSamples7d >= 2 &&
    counts.trainingDays >= 3 &&
    counts.weightLogs >= 3 &&
    counts.mealDays >= 3;

  if (!basicMet) return "insuficiente";

  // Mínimo para análises simples (sem tendências)
  const minimoMet =
    counts.wellnessSamples7d >= 4 &&
    counts.trainingDays >= 7 &&
    counts.weightLogs >= 6 &&
    counts.mealDays >= 5;

  if (!minimoMet) return "minimo";

  // Moderado: começa a ter padrões longitudinais
  const moderadoMet =
    counts.wellnessSamples >= 10 &&
    counts.trainingDays >= 14 &&
    counts.weightLogs >= 10 &&
    counts.mealDays >= 10;

  if (!moderadoMet) return "moderado";

  // Maduro: exige cobertura mínima proporcional ao histórico disponível.
  // Se o span de peso > 30 dias, exige pelo menos 40% de cobertura
  // em refeições e pesagens — evita "maduro" com dados esparsos.
  if (counts.weightLogDaySpan > 30) {
    const weightCoverage = counts.weightLogs / counts.weightLogDaySpan;
    const mealCoverage = counts.mealDays / counts.weightLogDaySpan;
    if (weightCoverage < 0.55 || mealCoverage < 0.45) return "moderado";
  }

  return "maduro";
}

// ── Mensagens de orientação ─────────────────────────────────

/**
 * Gera mensagem de dados insuficientes padronizada.
 * Uso: exibir no lugar de análises quando dados faltam.
 */
export function insufficientDataMessage(opts: {
  module: string;
  requirement: DataRequirementKey;
  daysHave?: number;
}): string {
  const req = DATA_REQUIREMENTS[opts.requirement];
  const base = `${opts.module} precisa de ${req.description} para gerar análises confiáveis.`;
  const suffix =
    opts.daysHave !== undefined
      ? ` Continue registrando diariamente — você tem ${opts.daysHave} dado(s) até agora.`
      : " Continue registrando diariamente.";
  return base + suffix;
}

/**
 * Lista o que falta para avançar do nível atual ao próximo.
 */
export function nextStepsForMaturity(level: MaturityLevel, counts: DataCounts): string[] {
  const steps: string[] = [];

  if (level === "sem_dados" || level === "insuficiente") {
    if (counts.wellnessSamples7d < 2)
      steps.push("registre bem-estar diariamente (energia, sono, estresse)");
    if (counts.trainingDays < 3) steps.push("registre ao menos 3 sessões de treino");
    if (counts.weightLogs < 3) steps.push("registre seu peso por ao menos 3 dias");
    if (counts.mealDays < 3) steps.push("registre refeições por ao menos 3 dias");
  } else if (level === "minimo") {
    if (counts.wellnessSamples7d < 4)
      steps.push(`mais ${4 - counts.wellnessSamples7d} dia(s) de bem-estar`);
    if (counts.weightLogs < 6) steps.push(`mais ${6 - counts.weightLogs} pesagem(ns)`);
    if (counts.mealDays < 5) steps.push(`mais ${5 - counts.mealDays} dia(s) de refeições`);
  } else if (level === "moderado") {
    if (counts.wellnessSamples < 10)
      steps.push(`mais ${10 - counts.wellnessSamples} dia(s) de bem-estar (últimas 2 sem.)`);
    if (counts.weightLogs < 10) steps.push(`mais ${10 - counts.weightLogs} pesagem(ns)`);
    if (counts.mealDays < 10) steps.push(`mais ${10 - counts.mealDays} dia(s) de refeições`);
  }

  return steps;
}
