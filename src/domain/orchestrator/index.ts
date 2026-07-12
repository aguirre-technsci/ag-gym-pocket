// ============================================================
// Orchestrator — O "diretor" do AG Pocket
//
// Integra TODOS os sinais do sistema e produz uma decisão
// unificada com confiança explícita por sinal.
//
// Filosofia:
//   - Prefira ausência de insight a insight fraco
//   - Nenhum sinal decide sozinho
//   - Confiança de cada sinal pondera seu peso na decisão final
//   - Conflitos entre sinais são explicitados, não silenciados
//   - Máx 5 recomendações/dia para não sobrecarregar o usuário
//   - Dados insuficientes → orientação de coleta, não análise
//
// Maturidade de dados:
//   sem_dados / insuficiente → modo onboarding (sem análise)
//   minimo                   → análise pontual básica
//   moderado / maduro        → análise longitudinal completa
//
// Refs:
//   - Kellmann 2018 (multidimensional recovery)
//   - IOC 2023 RED-S Consensus (Mountjoy)
//   - Israetel/Helms MEV/MAV/MRV
//   - Hall 2011 (body composition model)
//   - Impellizzeri 2021 (ACWR como indicador, não preditor isolado)
//   - Barakat 2020 (recomposition)
// ============================================================

import {
  meetsRequirement,
  type DataCounts,
  type MaturityLevel,
  type DataRequirementKey,
  nextStepsForMaturity,
} from "@/domain/shared/dataMaturity";

export type SignalConfidence = "alta" | "media" | "baixa" | "ausente";

export type OrchestratorSignals = {
  // ── Maturidade dos dados ──────────────────────────────────
  /**
   * Nível de maturidade global — controla o modo de operação.
   * sem_dados / insuficiente → retorna output de onboarding.
   */
  dataMaturity: MaturityLevel;
  /** Contagens brutas para gate por análise. */
  dataCounts: DataCounts;
  /** Dias de histórico de carga disponível (primeiro treino → hoje). */
  acwrHistoryDays: number;
  /** Semanas com treino disponíveis para análise de fadiga sistêmica. */
  fatigueAvailableWeeks: number;

  // ── Recuperação ──────────────────────────────────────────
  recoveryScore: number;
  recoveryConfidence: SignalConfidence;
  readinessScore: number;
  readinessLevel: "pronto" | "cauteloso" | "deload";
  sleepAvgHours: number;
  sleepSamples: number;
  // ── Fadiga ───────────────────────────────────────────────
  acwr: number;
  acwrZone: "baixa" | "otima" | "atencao" | "alto_risco";
  acwrInsufficient: boolean; // true quando historyDays < 21
  // ── Sinais autonômicos ───────────────────────────────────
  hrv?: number;
  rhr?: number;
  rhrBaseline?: number;
  // ── Treino ───────────────────────────────────────────────
  volumeAboveMRV: string[];
  strengthTrend: "subindo" | "estavel" | "descendo" | "inicial";
  daysSinceLastSession: number;
  weeksSinceDeload: number;
  // ── Nutrição ─────────────────────────────────────────────
  eaKcalPerKgLbm: number;
  proteinTodayG: number;
  proteinTargetG: number;
  kcalToday: number;
  kcalTarget: number;
  tdeeConfidence: SignalConfidence;
  // ── Composição corporal ───────────────────────────────────
  phase: string;
  weightTrendKgWeek: number;
  weightSamples: number;
  recompositionDetected: boolean;
  // ── Aderência ────────────────────────────────────────────
  adherenceScore: number;
  streakDays: number;
  // ── Fadiga sistêmica ─────────────────────────────────────
  systemicFatigueScore: number;
  systemicFatigueState: "low" | "moderate" | "high" | "critical";
  systemicFatigueInsufficient: boolean; // true quando histórico < 3 semanas
  // ── Cardio ───────────────────────────────────────────────
  cardioCapacityScore: number;
  cardioBalanceScore: number;
  hiitBlocked: boolean;
  recoveryCapacityScore: number;
  sleepDebtHours: number;
  aerobicCapacityScore: number;
  recompositionProbScore: number;
  // ── Objetivo ─────────────────────────────────────────────
  goal: "cut" | "manter" | "bulk";
  // ── Overtraining ─────────────────────────────────────────
  /** Score 0-100 do risco de overtraining — usado como sinal de deload. */
  overtTrainingRiskScore: number;
  /** Energia média dos últimos 7 dias (1–5). Veta progressão se ≤ 2. */
  wellness7dAvgEnergy?: number;
};

export type OrchestratorPriority = "critica" | "alta" | "media" | "baixa";

export type OrchestratorRecommendation = {
  id: string;
  priority: OrchestratorPriority;
  category:
    | "recuperacao"
    | "treino"
    | "nutricao"
    | "composicao"
    | "fadiga"
    | "sono"
    | "energia"
    | "onboarding";
  title: string;
  body: string;
  action?: string;
  route?: string;
  evidence: string;
  confidence: SignalConfidence;
  signals: string[];
};

export type OrchestratorConflict = {
  description: string;
  signalA: string;
  signalB: string;
};

export type OrchestratorOutput = {
  recommendations: OrchestratorRecommendation[];
  headline: string;
  dayType: "treino" | "recuperacao" | "deload" | "normal";
  overallConfidence: SignalConfidence;
  conflicts: OrchestratorConflict[];
  stateSummary: string;
  trainingAction: "progress" | "maintain" | "reduce_volume" | "deload";
  trainingActionReasons: string[];
  volumeReductionPct: number;
  /** Nível de maturidade dos dados — exposto para a UI. */
  dataMaturity: MaturityLevel;
};

// ── Utilidades ─────────────────────────────────────────────

const PRIORITY_ORDER: OrchestratorPriority[] = ["critica", "alta", "media", "baixa"];

function confidenceWeight(c: SignalConfidence): number {
  return { alta: 1.0, media: 0.7, baixa: 0.4, ausente: 0 }[c];
}

// ── Gate: verifica requisito e retorna decisão de emissão ──

type EmitMode = "full" | "caveated" | "silent" | "guidance";

function emitMode(
  signalConfidence: SignalConfidence,
  requirement: DataRequirementKey,
  counts: DataCounts,
): EmitMode {
  if (!meetsRequirement(counts, requirement)) return "guidance";
  if (signalConfidence === "ausente") return "silent";
  if (signalConfidence === "baixa") return "caveated";
  return "full";
}

// ── Outputs de estado especial ─────────────────────────────

function buildOnboardingOutput(s: OrchestratorSignals): OrchestratorOutput {
  const steps = nextStepsForMaturity(s.dataMaturity, s.dataCounts);
  return {
    recommendations: [
      {
        id: "onboarding_start",
        priority: "media",
        category: "onboarding",
        title: "Construindo seu perfil fisiológico",
        body:
          "O sistema ainda não tem dados suficientes para gerar análises. " +
          "Comece registrando diariamente: peso, refeições, bem-estar e treinos. " +
          (steps.length > 0 ? `Próximos passos: ${steps.join("; ")}.` : ""),
        action: "Como registrar dados",
        route: "/",
        evidence: "Análises fisiológicas requerem padrões longitudinais mínimos",
        confidence: "ausente",
        signals: [],
      },
    ],
    headline: "Registre dados para começar",
    dayType: "normal",
    overallConfidence: "ausente",
    conflicts: [],
    stateSummary: "Aguardando dados iniciais",
    trainingAction: "maintain",
    trainingActionReasons: ["Dados insuficientes — mantenha o que está fazendo"],
    volumeReductionPct: 0,
    dataMaturity: s.dataMaturity,
  };
}

function buildDataCollectionOutput(s: OrchestratorSignals): OrchestratorOutput {
  const steps = nextStepsForMaturity(s.dataMaturity, s.dataCounts);
  const missing: string[] = [];
  const c = s.dataCounts;
  if (c.weightLogs < 4) missing.push(`mais ${4 - c.weightLogs} pesagem(ns)`);
  if (c.wellnessSamples7d < 3) missing.push("bem-estar diário (energia, sono, estresse)");
  if (c.mealDays < 3) missing.push("refeições do dia");
  if (c.trainingDays < 3) missing.push("sessões de treino");

  return {
    recommendations: [
      {
        id: "data_collection",
        priority: "media",
        category: "onboarding",
        title: "Baseline em formação",
        body:
          "Há dados registrados, mas ainda em quantidade insuficiente para análises confiáveis. " +
          (missing.length > 0 ? `Faltam: ${missing.join(", ")}. ` : "") +
          "Análises fisiológicas precisam de padrões longitudinais — não apenas dados pontuais.",
        action: "Registrar dados",
        route: "/",
        evidence: "Princípio de suficiência amostral em análise longitudinal",
        confidence: "baixa",
        signals: [],
      },
    ],
    headline: "Construindo baseline pessoal",
    dayType: "normal",
    overallConfidence: "baixa",
    conflicts: [],
    stateSummary:
      steps.length > 0
        ? `Para avançar: ${steps.slice(0, 2).join(" · ")}`
        : "Continue registrando diariamente",
    trainingAction: "maintain",
    trainingActionReasons: ["Baseline em formação — sem recomendação específica ainda"],
    volumeReductionPct: 0,
    dataMaturity: s.dataMaturity,
  };
}

// ── Motor principal ────────────────────────────────────────

export function orchestrate(s: OrchestratorSignals): OrchestratorOutput {
  // ── Gate global: maturidade insuficiente → onboarding ────
  if (s.dataMaturity === "sem_dados") {
    return buildOnboardingOutput(s);
  }
  if (s.dataMaturity === "insuficiente") {
    return buildDataCollectionOutput(s);
  }

  const recs: OrchestratorRecommendation[] = [];
  const conflicts: OrchestratorConflict[] = [];

  // Recovery ponderado pela confiança dos dados
  const recoveryW = confidenceWeight(s.recoveryConfidence);
  const effectiveRecovery = s.recoveryScore * recoveryW + 50 * (1 - recoveryW);

  // ── 1. EA / RED-S ─────────────────────────────────────────
  // Gate: requer ao menos 3 dias de refeições. TDEE não deve ser "ausente".
  if (s.eaKcalPerKgLbm < 30 && s.tdeeConfidence !== "ausente") {
    const mode = emitMode(s.tdeeConfidence, "ea_minimum", s.dataCounts);

    if (mode === "guidance") {
      recs.push({
        id: "ea_data_needed",
        priority: "media",
        category: "nutricao",
        title: "Registre mais refeições para análise de energia",
        body:
          `Você tem ${s.dataCounts.mealDays} dia(s) com refeições registradas. ` +
          `São necessários ao menos ${3} dias para que o sistema avalie a ` +
          `disponibilidade energética de forma minimamente confiável.`,
        action: "Registrar refeição",
        route: "/nutricao",
        evidence: "Loucks 2003 — EA requer padrão de ingestão estável para cálculo",
        confidence: "baixa",
        signals: ["ea"],
      });
    } else if (s.eaKcalPerKgLbm < 20) {
      const isCaveated = mode === "caveated";
      recs.push({
        id: "ea_critica",
        priority: "critica",
        category: "nutricao",
        title: "Disponibilidade energética muito baixa",
        body:
          (isCaveated
            ? `Com base em ${s.dataCounts.mealDays} dias de registro, a ingestão relativa à atividade `
            : `Nos últimos ${s.dataCounts.mealDays} dias, a ingestão resulta em `) +
          `aproximadamente ${s.eaKcalPerKgLbm.toFixed(0)} kcal/kg LBM/dia. ` +
          `Valores consistentemente abaixo de 20 kcal/kg LBM são associados na literatura ` +
          `a risco metabólico (RED-S). Considere aumentar a ingestão ou reduzir o déficit.` +
          (isCaveated ? " Este cálculo ainda tem confiança limitada — continue registrando." : ""),
        action: "Ver nutrição",
        route: "/nutricao",
        evidence: "IOC Consensus 2023 (Mountjoy); Loucks 2003",
        confidence: s.tdeeConfidence,
        signals: ["ea", "tdee"],
      });
    } else {
      // ea entre 20–30
      const isCaveated = mode === "caveated";
      recs.push({
        id: "ea_baixa",
        priority: "alta",
        category: "nutricao",
        title: "Disponibilidade energética abaixo do ideal",
        body:
          `${s.eaKcalPerKgLbm.toFixed(0)} kcal/kg LBM/dia — faixa recomendada é ≥ 30–45. ` +
          `Valores subótimos podem reduzir síntese proteica e desempenho. ` +
          `Considere adicionar uma refeição ou reduzir o déficit.` +
          (isCaveated ? ` (${s.dataCounts.mealDays} dias de dados — confiança parcial)` : ""),
        action: "Ver nutrição",
        route: "/nutricao",
        evidence: "Loucks 2003; Fahrenholtz 2018",
        confidence: s.tdeeConfidence,
        signals: ["ea", "kcal"],
      });
    }
  }

  // ── 2. Deload ─────────────────────────────────────────────
  // ACWR só entra se historyDays >= 21 (Impellizzeri 2021).
  // weeksSinceDeload só entra se há histórico real (trainingWeeks >= 8).
  const acwrValid = !s.acwrInsufficient;
  const weeksSinceDeloadValid = s.dataCounts.trainingWeeks >= 8;

  const deloadSignals =
    (acwrValid && s.acwrZone === "alto_risco" ? 1 : 0) +
    (effectiveRecovery < 40 ? 1 : 0) +
    (weeksSinceDeloadValid && s.weeksSinceDeload > 8 ? 1 : 0) +
    (!s.systemicFatigueInsufficient && s.strengthTrend === "descendo" ? 1 : 0) +
    // Overtraining elevado (≥ 60) é sinal independente de deload — Meeusen et al. 2013
    (s.overtTrainingRiskScore >= 60 ? 1 : 0) +
    // Sono cronicamente abaixo de 6h com recovery comprometido
    (s.sleepAvgHours < 6 && effectiveRecovery < 50 ? 1 : 0);

  if (deloadSignals >= 2 && meetsRequirement(s.dataCounts, "deload_suggestion")) {
    const reasons: string[] = [];
    if (acwrValid && s.acwrZone === "alto_risco") reasons.push(`ACWR ${s.acwr.toFixed(2)}`);
    if (effectiveRecovery < 40) reasons.push(`Recovery ${s.recoveryScore}/100`);
    if (weeksSinceDeloadValid && s.weeksSinceDeload > 8)
      reasons.push(`${s.weeksSinceDeload} sem. sem deload`);
    if (!s.systemicFatigueInsufficient && s.strengthTrend === "descendo")
      reasons.push("desempenho em queda");

    recs.push({
      id: "deload_convergente",
      priority: deloadSignals >= 3 ? "critica" : "alta",
      category: "fadiga",
      title: "Redução de carga recomendada",
      body:
        `${deloadSignals} sinais convergentes: ${reasons.join(" · ")}. ` +
        `Considere reduzir o volume em 40–50% por uma semana para restaurar a capacidade de recuperação.`,
      action: "Ver treino",
      route: "/treino",
      evidence: "Kellmann 2018; Israetel/Helms — MEV/MAV/MRV",
      confidence: s.recoveryConfidence,
      signals: ["recovery", "acwr", "strength", "deload_timing"],
    });
  } else if (
    meetsRequirement(s.dataCounts, "recovery_basic") &&
    ((acwrValid && s.acwrZone === "atencao") ||
      (effectiveRecovery < 55 && s.recoveryConfidence !== "ausente"))
  ) {
    recs.push({
      id: "cautela",
      priority: "alta",
      category: "fadiga",
      title: "Treinar com cautela hoje",
      body:
        `Readiness ${s.readinessScore}/100` +
        (acwrValid ? ` · ACWR ${s.acwr.toFixed(2)}` : "") +
        `. Mantenha as séries planejadas mas não force acima do programado.` +
        (!acwrValid ? ` (ACWR não incluído — histórico insuficiente para cálculo confiável)` : ""),
      evidence: "Impellizzeri 2021 — ACWR como indicador auxiliar de carga",
      confidence: s.recoveryConfidence,
      signals: ["readiness", ...(acwrValid ? ["acwr"] : [])],
    });
  }

  // ── 3. Conflito: recovery baixo mas ACWR ótimo ───────────
  if (acwrValid && effectiveRecovery < 45 && s.acwrZone === "otima") {
    conflicts.push({
      description:
        "Recovery subjetivo baixo, mas carga de treino equilibrada. " +
        "O problema pode ser sono, estresse ou nutrição — não o volume de treino.",
      signalA: `Recovery ${s.recoveryScore}/100 (${s.recoveryConfidence} confiança)`,
      signalB: `ACWR ${s.acwr.toFixed(2)} (zona ótima)`,
    });
  }

  // ── 3b. Conflito: sono bom mas energia cronicamente baixa ──
  // Sinal fisiologicamente incoerente — sono objetivamente adequado
  // não deveria coexistir com exaustão subjetiva persistente. Pode
  // indicar problema não capturado pelo sono (estresse, doença, EA).
  if (
    s.sleepAvgHours >= 7.5 &&
    s.wellness7dAvgEnergy !== undefined &&
    s.wellness7dAvgEnergy <= 2.0
  ) {
    conflicts.push({
      description:
        "Sono dentro do recomendado, mas energia subjetiva persistentemente baixa. " +
        "Sinal incoerente — investigue estresse, disponibilidade energética ou fatores de saúde não capturados.",
      signalA: `Sono médio ${s.sleepAvgHours.toFixed(1)}h (adequado)`,
      signalB: `Energia média ${s.wellness7dAvgEnergy.toFixed(1)}/5 (cronicamente baixa)`,
    });
  }

  // ── 4. Sono ───────────────────────────────────────────────
  // Gate: requer ao menos 3 dias de sono registrados.
  if (meetsRequirement(s.dataCounts, "sleep_alert")) {
    if (s.sleepAvgHours < 6) {
      recs.push({
        id: "sono_critico",
        priority: "alta",
        category: "sono",
        title: "Sono abaixo do mínimo recomendado",
        body:
          `Média de ${s.sleepAvgHours.toFixed(1)}h nos últimos ${s.sleepSamples} dias registrados. ` +
          `Sono consistentemente abaixo de 6h está associado a menor qualidade de recuperação ` +
          `e pode afetar síntese proteica e resposta ao treino. ` +
          `Se possível, priorize 7–9h nas próximas noites.`,
        action: "Registrar sono",
        route: "/corpo?tab=Bem-estar",
        evidence: "Knowles 2023; Charest & Grandner 2020",
        confidence: s.sleepSamples >= 5 ? "alta" : s.sleepSamples >= 3 ? "media" : "baixa",
        signals: ["sleep_hours"],
      });
    } else if (s.sleepAvgHours < 7) {
      recs.push({
        id: "sono_subotimo",
        priority: "media",
        category: "sono",
        title: "Sono levemente abaixo do ideal",
        body:
          `Média de ${s.sleepAvgHours.toFixed(1)}h. ` +
          `A faixa recomendada para otimizar recuperação e hipertrofia é 7–9h.`,
        evidence: "Watson 2017",
        confidence: s.sleepSamples >= 5 ? "alta" : "media",
        signals: ["sleep_hours"],
      });
    }
  }

  // ── 5. Volume acima do MRV ────────────────────────────────
  // Gate: requer ao menos 3 semanas de treino registradas.
  if (s.volumeAboveMRV.length > 0) {
    const mode = emitMode(
      s.dataCounts.trainingWeeks >= 3 ? "alta" : "baixa",
      "mrv_alert",
      s.dataCounts,
    );

    if (mode !== "guidance" && mode !== "silent") {
      recs.push({
        id: "mrv_exceeded",
        priority: mode === "caveated" ? "media" : "alta",
        category: "treino",
        title: `Volume elevado: ${s.volumeAboveMRV.join(", ")}`,
        body:
          `Hard sets nesses grupos estão acima do MRV estimado. ` +
          `Volume acima do recuperável tende a gerar fadiga sem estímulo adicional de hipertrofia.` +
          (mode === "caveated"
            ? ` (observação com confiança parcial — histórico de ${s.dataCounts.trainingWeeks} semanas)`
            : ""),
        action: "Ver volume",
        route: "/treino?tab=Volume",
        evidence: "Israetel/Helms — MEV/MAV/MRV",
        confidence: s.dataCounts.trainingWeeks >= 4 ? "media" : "baixa",
        signals: ["volume_mrv"],
      });
    }
  }

  // ── 6. Proteína ───────────────────────────────────────────
  // Dado pontual válido — não exige histórico longo.
  const protPct = s.proteinTargetG > 0 ? s.proteinTodayG / s.proteinTargetG : 1;
  if (protPct < 0.7 && s.proteinTargetG > 0) {
    recs.push({
      id: "protein_low",
      priority: "alta",
      category: "nutricao",
      title: `Proteína: faltam ${Math.round(s.proteinTargetG - s.proteinTodayG)}g hoje`,
      body:
        `${s.proteinTodayG}g de ${s.proteinTargetG}g registrados. ` +
        `Abaixo de 70% do alvo compromete a síntese proteica muscular, ` +
        `especialmente nas horas pós-treino.`,
      action: "Registrar refeição",
      route: "/nutricao",
      evidence: "Morton 2018; Areta 2013",
      confidence: "alta",
      signals: ["protein"],
    });
  }

  // ── 7. Recomposição detectada ─────────────────────────────
  // Gate: requer phase_basic (8 pesagens em 14 dias).
  if (s.recompositionDetected && meetsRequirement(s.dataCounts, "phase_basic")) {
    recs.push({
      id: "recomp_detectada",
      priority: "media",
      category: "composicao",
      title: "Padrão de recomposição corporal",
      body:
        "Peso estável com melhora nas circunferências e/ou progressão de força. " +
        "Este padrão é consistente com recomposição corporal. Mantenha o protocolo.",
      evidence: "Barakat 2020 (JSCR)",
      confidence: s.weightSamples >= 12 ? "alta" : "media",
      signals: ["weight", "measurements", "strength"],
    });
  }

  // ── 8. Conflito: objetivo vs fase detectada ───────────────
  // Gate: requer phase_basic e fase diferente de "indeterminada".
  if (
    s.goal === "cut" &&
    s.phase === "ganho_gordura" &&
    meetsRequirement(s.dataCounts, "phase_basic")
  ) {
    conflicts.push({
      description:
        "Objetivo declarado é cutting, mas o padrão de dados aponta para ganho de gordura. " +
        "Revise a ingestão calórica.",
      signalA: "Objetivo: cut",
      signalB: `Fase detectada: ${s.phase}`,
    });
    recs.push({
      id: "fase_conflito",
      priority: "alta",
      category: "composicao",
      title: "Comportamento em conflito com o objetivo",
      body:
        "Em cutting, mas o peso está subindo sem progressão de força — " +
        "possivelmente superávit não intencional. Revise a ingestão.",
      action: "Ver tendências",
      route: "/tendencias",
      evidence: "Hall 2011",
      confidence: s.weightSamples >= 10 ? "media" : "baixa",
      signals: ["weight_trend", "strength", "goal"],
    });
  }

  // ── 9. FC de repouso autonômica ───────────────────────────
  if (s.rhr && s.rhrBaseline && s.rhr - s.rhrBaseline > 8) {
    recs.push({
      id: "rhr_elevada",
      priority: "media",
      category: "recuperacao",
      title: "FC de repouso acima do baseline pessoal",
      body:
        `${s.rhr} bpm vs. seu baseline de ${s.rhrBaseline} bpm (+${s.rhr - s.rhrBaseline}). ` +
        `Elevação da FC de repouso pode indicar recuperação incompleta. ` +
        `Considere evitar alta intensidade hoje.`,
      evidence: "Plews 2013; Altini 2021",
      confidence: "media",
      signals: ["rhr", "rhr_baseline"],
    });
  }

  // ── 10. Força em declínio ─────────────────────────────────
  // Gate: requer ao menos 6 dias com sessões para ter tendência.
  if (
    s.strengthTrend === "descendo" &&
    meetsRequirement(s.dataCounts, "strength_trend") &&
    !recs.find((r) => r.id === "deload_convergente")
  ) {
    recs.push({
      id: "forca_descendo",
      priority: s.goal === "bulk" ? "alta" : "media",
      category: "treino",
      title: "Desempenho em queda nas últimas semanas",
      body:
        "O e1RM estimado nos exercícios recentes está abaixo da média das semanas anteriores. " +
        "Isso pode refletir fadiga acumulada, déficit energético ou variação normal. " +
        "Observe a tendência nas próximas sessões antes de fazer ajustes.",
      action: "Ver tendências",
      route: "/tendencias",
      evidence: "Helms 2018",
      confidence: "media",
      signals: ["strength_trend"],
    });
  }

  // ── 11. Desequilíbrio cardiovascular ─────────────────────
  // Gate: requer ao menos 2 semanas de histórico.
  if (meetsRequirement(s.dataCounts, "cardio_basic")) {
    if (s.cardioBalanceScore < 40 && s.cardioCapacityScore < 30) {
      recs.push({
        id: "cardio_desequilibrio",
        priority: "media",
        category: "recuperacao",
        title: "Pouco cardio em relação ao volume resistido",
        body:
          "Alto volume de treino resistido com pouco cardio pode aumentar a carga hemodinâmica. " +
          "Adicione 2–3 sessões de Zona 2 semanais (20–40 min) para equilíbrio.",
        action: "Ver cardio",
        route: "/corpo?tab=Cardio",
        evidence: "ACSM 2022; Pescatello / ESC Hypertension Guidelines",
        confidence: "media",
        signals: ["cardio_balance", "cardio_capacity"],
      });
    } else if (s.cardioCapacityScore < 25) {
      recs.push({
        id: "cardio_baixo",
        priority: "baixa",
        category: "recuperacao",
        title: "Atividade aeróbica abaixo de 150 min/semana",
        body:
          "ACSM recomenda ≥ 150 min/sem de atividade aeróbica moderada " +
          "para saúde cardiovascular e autonômica.",
        evidence: "ACSM 2022 Physical Activity Guidelines",
        confidence: "alta",
        signals: ["cardio_capacity"],
      });
    }
  }

  // ── 12. HIIT bloqueado por fadiga ─────────────────────────
  if (s.hiitBlocked && meetsRequirement(s.dataCounts, "recovery_basic")) {
    recs.push({
      id: "hiit_bloqueado",
      priority: "media",
      category: "fadiga",
      title: "HIIT não recomendado no momento",
      body:
        "Fadiga sistêmica ou readiness baixo. " +
        "Zona 1–2 é mais seguro e pode ser regenerativo. " +
        "HIIT aumentaria a carga alostática.",
      evidence: "Fyfe et al. (interferência); Kellmann 2018",
      confidence: "media",
      signals: ["systemic_fatigue", "readiness"],
    });
  }

  // ── 13. Dívida de sono ────────────────────────────────────
  // Gate: requer ao menos 3 dias de sono registrados.
  if (s.sleepDebtHours > 8 && meetsRequirement(s.dataCounts, "sleep_alert")) {
    recs.push({
      id: "sleep_debt_alto",
      priority: "alta",
      category: "sono",
      title: `Déficit de sono acumulado: ${s.sleepDebtHours.toFixed(1)}h`,
      body:
        `Déficit de sono acumulado > 8h nos últimos 7 dias. ` +
        `Sono insuficiente de forma consistente está associado a pior recuperação. ` +
        `Priorize dormir antes de aumentar a carga de treino.`,
      evidence: "Fullagar 2015; Halson 2014; Dattilo 2011",
      confidence: "alta",
      signals: ["sleep_debt"],
    });
  }

  // ── 14. Capacidade de recuperação limitada ────────────────
  if (s.recoveryCapacityScore < 50 && meetsRequirement(s.dataCounts, "recovery_basic")) {
    recs.push({
      id: "recovery_capacity_baixa",
      priority: "alta",
      category: "recuperacao",
      title: "Capacidade de recuperação limitada",
      body:
        `Score de recuperação ${s.recoveryCapacityScore}/100. ` +
        `Protocolos de alta densidade (Myo Reps, Cluster, Rest-Pause) não são recomendados agora. ` +
        `Priorize Standard com volume reduzido.`,
      evidence: "Kellmann 2018 — Recovery Capacity",
      confidence: "media",
      signals: ["recovery_capacity"],
    });
  }

  // ── 15. Recomposição por probabilidade ────────────────────
  // Gate: requer phase_basic.
  if (s.recompositionProbScore >= 61 && meetsRequirement(s.dataCounts, "phase_basic")) {
    recs.push({
      id: "recomp_prob_alta",
      priority: "baixa",
      category: "composicao",
      title: `Probabilidade de recomposição: ${s.recompositionProbScore}%`,
      body:
        "Sinais convergentes de recomposição corporal positiva. " +
        "Mantenha o protocolo, priorize proteína e sono.",
      evidence: "Barakat 2020; Aragon/Schoenfeld/Helms",
      confidence: "media",
      signals: ["recomposition_prob"],
    });
  }

  // ── Ordenação e limite ────────────────────────────────────
  const sorted = recs
    .sort((a, b) => PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority))
    .slice(0, 5);

  // ── Confiança geral do sistema ────────────────────────────
  // ── Confiança geral — considera presença E qualidade dos dados ───
  // dataScore: até 5 pontos por presença de sinais
  // maturityPenalty: penaliza dataMaturity abaixo de "maduro"
  // coveragePenalty: penaliza baixa cobertura de refeições e peso
  const dataScore =
    [
      s.dataCounts.sleepSamples >= 3,
      s.dataCounts.weightLogs >= 4,
      s.recoveryConfidence === "alta", // "media" (sem HRV) não conta como ponto cheio
      s.tdeeConfidence === "alta", // "media"/"baixa" não contam como ponto cheio
      s.streakDays > 0,
    ].filter(Boolean).length +
    // recoveryConf "media" adiciona meio ponto — sem HRV reduz ligeiramente a confiança total
    (s.recoveryConfidence === "media" ? 0.5 : 0) +
    // tdeeConf "media" (TDEE observado, dados parciais) adiciona meio ponto
    (s.tdeeConfidence === "media" ? 0.5 : 0) +
    // tdeeConf "baixa" (TDEE teórico) ainda vale um quarto de ponto — melhor que ausente
    (s.tdeeConfidence === "baixa" ? 0.25 : 0);

  // Cobertura: refeições < 50% ou peso < 50% dos dias → penaliza
  const mealCoverage = s.dataCounts.mealDays / 90; // ~90 dias de histórico
  const weightCoverage = s.dataCounts.weightLogs / 90;
  const lowCoverage = mealCoverage < 0.5 || weightCoverage < 0.5;

  // Maturidade de dados já calculada (maduro / moderado / minimo / insuficiente / sem_dados)
  const maturityPenalty =
    s.dataMaturity === "maduro"
      ? 0
      : s.dataMaturity === "moderado"
        ? 1
        : s.dataMaturity === "minimo"
          ? 2
          : 3;

  const effectiveScore = dataScore - maturityPenalty - (lowCoverage ? 1 : 0);

  // Conflitos entre sinais reduzem a confiança — o sistema reconhece ambiguidade
  const conflictPenalty = conflicts.length >= 2 ? 2 : conflicts.length === 1 ? 1 : 0;

  const overallConfidence: SignalConfidence =
    effectiveScore - conflictPenalty > 4.5
      ? "alta"
      : effectiveScore - conflictPenalty >= 2
        ? "media"
        : "baixa";

  // ── Veto de energia cronicamente baixa ──────────────────
  // Energia ≤ 2/5 por 7 dias indica overreaching ou déficit energético grave.
  // Bloqueia progressão mesmo com sono e ACWR favoráveis.
  const energyVeto =
    s.sleepAvgHours >= 0 && // sempre avaliado
    s.wellness7dAvgEnergy !== undefined &&
    s.wellness7dAvgEnergy <= 2.0;

  const trainingActionReasons: string[] = [];
  let trainingAction: OrchestratorOutput["trainingAction"] = "progress";
  let volumeReductionPct = 0;

  // Deload obrigatório — exige histórico suficiente para ser confiável
  if (
    (!s.systemicFatigueInsufficient && s.systemicFatigueState === "critical") ||
    (deloadSignals >= 3 &&
      effectiveRecovery < 45 &&
      meetsRequirement(s.dataCounts, "deload_suggestion"))
  ) {
    trainingAction = "deload";
    volumeReductionPct =
      !s.systemicFatigueInsufficient && s.systemicFatigueState === "critical" ? 50 : 40;
    if (!s.systemicFatigueInsufficient && s.systemicFatigueState === "critical")
      trainingActionReasons.push("Fadiga sistêmica crítica (score ≥ 80)");
    if (deloadSignals >= 3)
      trainingActionReasons.push(`${deloadSignals} marcadores convergentes de sobrecarga`);

    // Redução de volume — fadiga alta confirmada
  } else if (
    (!s.systemicFatigueInsufficient && s.systemicFatigueState === "high") ||
    (effectiveRecovery < 55 &&
      s.readinessScore < 60 &&
      s.sleepAvgHours < 7 &&
      meetsRequirement(s.dataCounts, "recovery_basic"))
  ) {
    trainingAction = "reduce_volume";
    volumeReductionPct =
      !s.systemicFatigueInsufficient && s.systemicFatigueState === "high" ? 20 : 10;
    if (!s.systemicFatigueInsufficient && s.systemicFatigueState === "high")
      trainingActionReasons.push("Fadiga alta — reduzir volume 20%");
    if (effectiveRecovery < 55)
      trainingActionReasons.push(`Recovery ${s.recoveryScore}/100 abaixo do limiar`);

    // Manter carga — condições moderadas
  } else if (
    (s.readinessScore < 60 && s.overtTrainingRiskScore > 0) ||
    effectiveRecovery < 55 ||
    (!s.systemicFatigueInsufficient && s.systemicFatigueState === "moderate") ||
    (s.strengthTrend === "descendo" && meetsRequirement(s.dataCounts, "strength_trend")) ||
    energyVeto // energia cronicamente baixa bloqueia progressão
  ) {
    trainingAction = "maintain";
    if (s.readinessScore < 60)
      trainingActionReasons.push(`Readiness ${s.readinessScore}/100 — progressão bloqueada`);
    if (!s.systemicFatigueInsufficient && s.systemicFatigueState === "moderate")
      trainingActionReasons.push("Fadiga moderada — sem progressão agressiva");
    if (s.strengthTrend === "descendo" && meetsRequirement(s.dataCounts, "strength_trend"))
      trainingActionReasons.push("Desempenho em queda — investigue antes de progredir");
    if (energyVeto)
      trainingActionReasons.push(
        `Energia cronicamente baixa (${s.wellness7dAvgEnergy?.toFixed(1)}/5) — progressão não recomendada`,
      );

    // Bloquear progressão por EA crítica (verificado)
  } else if (
    s.eaKcalPerKgLbm < 20 &&
    meetsRequirement(s.dataCounts, "ea_minimum") &&
    s.tdeeConfidence !== "ausente"
  ) {
    trainingAction = "maintain";
    trainingActionReasons.push(
      `Disponibilidade energética baixa (${s.eaKcalPerKgLbm.toFixed(0)} kcal/kg LBM) — progressão bloqueada`,
    );

    // Tudo OK — progredir
  } else {
    trainingAction = "progress";
    trainingActionReasons.push("Sinais favoráveis à progressão");
  }

  // ── Headline e dayType ────────────────────────────────────
  let headline: string;
  let dayType: OrchestratorOutput["dayType"];

  if (sorted[0]?.id === "deload_convergente" && sorted[0].priority === "critica") {
    headline = "Semana de recuperação — reduza o volume";
    dayType = "deload";
  } else if (
    s.readinessLevel === "pronto" &&
    (!acwrValid || s.acwrZone === "otima") &&
    effectiveRecovery >= 60
  ) {
    headline = "Boa condição para treinar hoje";
    dayType = "treino";
  } else if (s.readinessLevel === "cauteloso" || effectiveRecovery < 55) {
    headline = "Treino moderado — monitore a intensidade";
    dayType = "recuperacao";
  } else {
    headline = "Condição equilibrada — siga o plano";
    dayType = "normal";
  }

  // ── Resumo do estado ──────────────────────────────────────
  const stateSummary = [
    `Recovery ${s.recoveryScore}/100`,
    `Readiness ${s.readinessScore}/100`,
    s.phase !== "indeterminada"
      ? s.recompositionDetected
        ? "Recomposição ativa"
        : `Fase: ${s.phase}`
      : "Fase: dados insuficientes",
    s.tdeeConfidence !== "ausente" ? `EA ${s.eaKcalPerKgLbm.toFixed(0)} kcal/kg` : "EA: sem dados",
  ].join(" · ");

  return {
    recommendations: sorted,
    headline,
    dayType,
    overallConfidence,
    conflicts,
    stateSummary,
    trainingAction,
    trainingActionReasons,
    volumeReductionPct,
    dataMaturity: s.dataMaturity,
  };
}
