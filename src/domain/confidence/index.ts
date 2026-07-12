// ============================================================
// Sistema de Confiança Universal
//
// Padroniza como cada módulo do domínio reporta incerteza.
// Expõe o mesmo padrão de { score, confidence, reason }
// para todos os sinais, permitindo que a UI mostre:
//
//   "Readiness: 72  ·  Confiança: baixa"
//   "Motivo: apenas 3 dias de histórico · HRV ausente · sono inconsistente"
//
// Inspiração:
//   - e1rmConfidence.ts (já implementado para força)
//   - Faz sentido expandir para Recovery, Readiness, TDEE,
//     Composição Corporal e Projeções (análise do usuário, 2026)
// ============================================================

import type { SignalConfidence } from "@/domain/orchestrator";

export type ConfidenceReport = {
  confidence: SignalConfidence;
  score: number; // 0–100 — só o número
  reasons: string[]; // por que a confiança é essa
  missingData: string[]; // o que falta para subir um nível
};

// ── Recovery ──────────────────────────────────────────────
export type RecoveryConfidenceInput = {
  wellnessSamples7d: number;
  hasHRV: boolean;
  hasRHR: boolean;
  hasSleepHours: boolean;
  baselineDays: number; // dias de histórico para baseline pessoal
  sleepConsistency: number; // desvio padrão do sono em horas (< 1h = consistente)
};

export function recoveryConfidence(i: RecoveryConfidenceInput): ConfidenceReport {
  const reasons: string[] = [];
  const missing: string[] = [];
  let pts = 0;

  if (i.wellnessSamples7d >= 5) {
    pts += 30;
  } else if (i.wellnessSamples7d >= 3) {
    pts += 18;
    reasons.push(`${i.wellnessSamples7d} registros nos últimos 7 dias (ideal ≥ 5)`);
  } else {
    pts += 5;
    reasons.push(`apenas ${i.wellnessSamples7d} registro(s) — registre diariamente`);
    missing.push("registros diários de bem-estar");
  }

  if (i.baselineDays >= 28) {
    pts += 25;
  } else if (i.baselineDays >= 14) {
    pts += 15;
    reasons.push("baseline pessoal ainda em formação (< 4 semanas)");
  } else {
    pts += 0;
    reasons.push("sem baseline pessoal — comparando com referência populacional");
    missing.push("4+ semanas de registros para baseline pessoal");
  }

  if (i.hasHRV) {
    pts += 25;
  } else if (i.hasRHR) {
    pts += 12;
    reasons.push("HRV ausente — usando RHR como proxy autonômico");
    missing.push("HRV (wearable)");
  } else {
    pts += 0;
    reasons.push("sem dados autonômicos (HRV/RHR)");
    missing.push("RHR ou HRV");
  }

  if (i.hasSleepHours) {
    pts += 10;
  } else {
    reasons.push("horas de sono não registradas");
    missing.push("registro de horas de sono");
  }

  if (i.sleepConsistency < 1.0) {
    pts += 10;
  } else {
    reasons.push(`sono inconsistente (σ = ${i.sleepConsistency.toFixed(1)}h)`);
  }

  const confidence: SignalConfidence =
    pts >= 80 ? "alta" : pts >= 50 ? "media" : pts >= 20 ? "baixa" : "ausente";

  return { confidence, score: Math.min(100, pts), reasons, missingData: missing };
}

// ── Readiness ─────────────────────────────────────────────
export type ReadinessConfidenceInput = {
  recoverySamples: number;
  strengthSessions14d: number;
  acwrHistoryDays: number;
  recoveryConfidence: SignalConfidence;
};

export function readinessConfidence(i: ReadinessConfidenceInput): ConfidenceReport {
  const reasons: string[] = [];
  const missing: string[] = [];
  let pts = 0;

  // Recovery (60% do readiness)
  const rW = { alta: 40, media: 25, baixa: 10, ausente: 0 }[i.recoveryConfidence];
  pts += rW;
  if (i.recoveryConfidence !== "alta") {
    reasons.push(`confiança do recovery: ${i.recoveryConfidence}`);
    if (i.recoveryConfidence === "ausente") missing.push("dados de wellness");
  }

  // Força (25% do readiness)
  if (i.strengthSessions14d >= 4) {
    pts += 30;
  } else if (i.strengthSessions14d >= 2) {
    pts += 18;
    reasons.push(`${i.strengthSessions14d} sessões nos últimos 14 dias (ideal ≥ 4)`);
  } else {
    pts += 5;
    reasons.push("poucas sessões recentes para avaliar tendência de força");
    missing.push("sessões de treino (mín. 2 nas últimas 2 sem.)");
  }

  // ACWR (15% do readiness)
  if (i.acwrHistoryDays >= 14) {
    pts += 20;
  } else if (i.acwrHistoryDays >= 7) {
    pts += 10;
    reasons.push("histórico de carga < 2 semanas");
  } else {
    pts += 0;
    reasons.push("histórico de treino insuficiente para ACWR");
    missing.push("2+ semanas de treinos registrados");
  }

  const confidence: SignalConfidence =
    pts >= 80 ? "alta" : pts >= 50 ? "media" : pts >= 20 ? "baixa" : "ausente";

  return { confidence, score: Math.min(100, pts), reasons, missingData: missing };
}

// ── TDEE ─────────────────────────────────────────────────
export type TDEEConfidenceInput = {
  mealDays: number;
  weightLogs: number;
  windowDays: number;
  layer: "teorico" | "observado" | "ajustado";
  metabolicAdaptationKcal: number;
};

export function tdeeConfidence(i: TDEEConfidenceInput): ConfidenceReport {
  const reasons: string[] = [];
  const missing: string[] = [];
  let pts = 0;

  if (i.layer === "ajustado") {
    pts += 50;
  } else if (i.layer === "observado") {
    pts += 30;
    reasons.push("TDEE observado (janela única — sem suavização EWMA)");
  } else {
    pts += 0;
    reasons.push("usando TDEE teórico (BMR × fator atividade)");
    missing.push("10+ dias de refeições registradas");
  }

  if (i.mealDays >= 20) {
    pts += 25;
  } else if (i.mealDays >= 10) {
    pts += 15;
    reasons.push(`${i.mealDays} dias com refeições registradas (ideal ≥ 20)`);
  } else {
    pts += 0;
    reasons.push(`apenas ${i.mealDays} dias com refeições`);
    missing.push(`mais ${20 - i.mealDays} dias de registro de refeições`);
  }

  if (i.weightLogs >= 8) {
    pts += 25;
  } else if (i.weightLogs >= 4) {
    pts += 15;
    reasons.push(`${i.weightLogs} pesagens (ideal ≥ 8)`);
  } else {
    pts += 0;
    reasons.push(`apenas ${i.weightLogs} pesagem(s)`);
    missing.push("pesagem diária por ao menos 2 semanas");
  }

  if (i.metabolicAdaptationKcal > 150) {
    reasons.push(
      `adaptação metabólica estimada de ${i.metabolicAdaptationKcal} kcal/dia — TDEE real pode diferir do teórico`,
    );
  }

  const confidence: SignalConfidence =
    pts >= 80 ? "alta" : pts >= 50 ? "media" : pts >= 20 ? "baixa" : "ausente";

  return { confidence, score: Math.min(100, pts), reasons, missingData: missing };
}

// ── Composição Corporal ───────────────────────────────────
export type CompositionConfidenceInput = {
  weightSamples: number;
  waistSamples: number;
  strengthSamples: number;
  daysSinceLastMeasurement: number;
};

export function compositionConfidence(i: CompositionConfidenceInput): ConfidenceReport {
  const reasons: string[] = [];
  const missing: string[] = [];
  let pts = 0;

  if (i.weightSamples >= 12) {
    pts += 35;
  } else if (i.weightSamples >= 6) {
    pts += 20;
    reasons.push(`${i.weightSamples} pesagens (ideal ≥ 12)`);
  } else {
    pts += 5;
    reasons.push(`apenas ${i.weightSamples} pesagens`);
    missing.push("pesagem diária por ao menos 2 semanas");
  }

  if (i.waistSamples >= 4) {
    pts += 30;
  } else if (i.waistSamples >= 2) {
    pts += 18;
    reasons.push(`${i.waistSamples} medições de cintura (ideal ≥ 4)`);
  } else {
    pts += 0;
    reasons.push("cintura nunca medida");
    missing.push("medições de cintura mensais");
  }

  if (i.strengthSamples >= 6) {
    pts += 25;
  } else if (i.strengthSamples >= 3) {
    pts += 15;
    reasons.push(`${i.strengthSamples} sessões com força registrada (ideal ≥ 6)`);
  } else {
    pts += 0;
    reasons.push("dados de força insuficientes");
    missing.push("ao menos 3 sessões com cargas registradas");
  }

  if (i.daysSinceLastMeasurement <= 30) {
    pts += 10;
  } else {
    reasons.push(`última medição há ${i.daysSinceLastMeasurement} dias`);
    missing.push("medição de circunferências nos últimos 30 dias");
  }

  const confidence: SignalConfidence =
    pts >= 80 ? "alta" : pts >= 50 ? "media" : pts >= 20 ? "baixa" : "ausente";

  return { confidence, score: Math.min(100, pts), reasons, missingData: missing };
}

// ── Projeções ─────────────────────────────────────────────
export type ProjectionConfidenceInput = {
  weightSamples: number;
  tdeeConfidence: SignalConfidence;
  intakeDays: number;
  hasTargetWeight: boolean;
  hasTargetDate: boolean;
};

export function projectionConfidence(i: ProjectionConfidenceInput): ConfidenceReport {
  const reasons: string[] = [];
  const missing: string[] = [];
  let pts = 0;

  if (i.hasTargetWeight && i.hasTargetDate) {
    pts += 20;
  } else {
    if (!i.hasTargetWeight) {
      reasons.push("peso alvo não configurado");
      missing.push("peso alvo (Metas → Sobre mim)");
    }
    if (!i.hasTargetDate) {
      reasons.push("data alvo não configurada");
      missing.push("data alvo");
    }
  }

  const tdeeW = { alta: 30, media: 20, baixa: 10, ausente: 0 }[i.tdeeConfidence];
  pts += tdeeW;
  if (i.tdeeConfidence !== "alta") {
    reasons.push(`TDEE com confiança ${i.tdeeConfidence} — projeção propaga incerteza`);
    missing.push("mais dados de ingestão e peso para TDEE observado");
  }

  if (i.weightSamples >= 8) {
    pts += 30;
  } else if (i.weightSamples >= 4) {
    pts += 18;
    reasons.push(`${i.weightSamples} pesagens (ideal ≥ 8 para tendência confiável)`);
  } else {
    reasons.push(`apenas ${i.weightSamples} pesagens`);
    missing.push("pesagem diária por ao menos 2 semanas");
  }

  if (i.intakeDays >= 14) {
    pts += 20;
  } else if (i.intakeDays >= 7) {
    pts += 12;
    reasons.push(`${i.intakeDays} dias de ingestão registrados`);
  } else {
    reasons.push("poucos dias de ingestão registrados");
    missing.push("registro de refeições por 2+ semanas");
  }

  const confidence: SignalConfidence =
    pts >= 80 ? "alta" : pts >= 50 ? "media" : pts >= 20 ? "baixa" : "ausente";

  return { confidence, score: Math.min(100, pts), reasons, missingData: missing };
}

// ── Helper para UI ────────────────────────────────────────
/** Formata um ConfidenceReport em texto compacto para tooltips. */
export function formatConfidenceTooltip(report: ConfidenceReport): string {
  const lines: string[] = [`Confiança: ${report.confidence} (${report.score}/100)`];
  if (report.reasons.length > 0) {
    lines.push("Motivos:");
    lines.push(...report.reasons.map((r) => `  · ${r}`));
  }
  if (report.missingData.length > 0) {
    lines.push("Para melhorar:");
    lines.push(...report.missingData.map((r) => `  + ${r}`));
  }
  return lines.join("\n");
}
