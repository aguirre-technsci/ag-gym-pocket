// ============================================================
// Training Strategy Framework (TSF) — RFC 1
//
// Permite ao usuário selecionar uma filosofia de treino
// enquanto o Orchestrator mantém autoridade sobre segurança,
// recuperação, fadiga e progressão.
//
// Hierarquia obrigatória (nenhuma estratégia sobrescreve):
//   Safety → Recovery → Readiness → Fatigue → Strategy → Preference
//
// Refs:
//   - Schoenfeld 2017/2019 (hipertrofia)
//   - Pareja-Blanco (velocity loss, cluster)
//   - Beardsley (myo reps)
//   - Grgic/Krieger (frequência)
//   - Israetel (MRV/MEV/MAV)
// ============================================================

export type TrainingStrategy = "standard" | "myoreps" | "cluster" | "restpause" | "high_frequency";

export type StrategyModifiers = {
  stimulusMultiplier: number; // fator sobre ERS
  fatigueMultiplier: number; // fator sobre fatigue cost
  densityMultiplier: number; // estímulo por minuto
  recoveryMultiplier: number; // custo de recuperação
};

/** Tabela de modificadores por estratégia (heurísticos iniciais — calibrar com dados). */
export const STRATEGY_MODIFIERS: Record<TrainingStrategy, StrategyModifiers> = {
  standard: {
    stimulusMultiplier: 1.0,
    fatigueMultiplier: 1.0,
    densityMultiplier: 1.0,
    recoveryMultiplier: 1.0,
  },
  myoreps: {
    stimulusMultiplier: 1.1,
    fatigueMultiplier: 1.15,
    densityMultiplier: 1.3,
    recoveryMultiplier: 1.15,
  },
  cluster: {
    stimulusMultiplier: 1.05,
    fatigueMultiplier: 0.95,
    densityMultiplier: 1.1,
    recoveryMultiplier: 1.0,
  },
  restpause: {
    stimulusMultiplier: 1.1,
    fatigueMultiplier: 1.25,
    densityMultiplier: 1.2,
    recoveryMultiplier: 1.2,
  },
  high_frequency: {
    stimulusMultiplier: 1.05,
    fatigueMultiplier: 0.9,
    densityMultiplier: 1.0,
    recoveryMultiplier: 0.9,
  },
};

export const STRATEGY_LABELS: Record<TrainingStrategy, string> = {
  standard: "Padrão",
  myoreps: "Myo Reps",
  cluster: "Cluster Sets",
  restpause: "Rest-Pause",
  high_frequency: "Alta Frequência",
};

export const STRATEGY_DESCRIPTIONS: Record<TrainingStrategy, string> = {
  standard: "RIR 1–3 · Volume MEV–MAV · Mínimo risco · Máxima compatibilidade",
  myoreps:
    "Activation set + mini sets (15s) · Alta densidade · Maximiza repetições efetivas por minuto",
  cluster: "2+2+2+2 com 15–30s entre blocos · Cargas maiores · Menor perda de velocidade",
  restpause: "Falha → 15s → Falha → 15s · Alta eficiência temporal · Custo de recuperação elevado",
  high_frequency:
    "Volume distribuído em mais sessões · Melhor balanço estímulo/fadiga · 2–3× por grupo/semana",
};

export type StrategyEligibilityResult = {
  allowed: boolean;
  strategy: TrainingStrategy;
  confidence: number; // 0–1
  blockedReason?: string;
  fallback: TrainingStrategy;
};

/**
 * Verifica se a estratégia selecionada é elegível dado o contexto fisiológico.
 * O Orchestrator tem autoridade final — nenhuma estratégia sobrescreve segurança.
 */
export function evaluateStrategyEligibility(
  strategy: TrainingStrategy,
  context: {
    readinessScore: number;
    recoveryScore: number;
    systemicFatigueScore: number;
    recoveryCapacityScore: number;
  },
): StrategyEligibilityResult {
  const { readinessScore, recoveryScore, systemicFatigueScore, recoveryCapacityScore } = context;

  // Myo Reps — exige readiness ≥ 60, recovery ≥ 60, fadiga < 70
  if (strategy === "myoreps") {
    if (readinessScore < 60)
      return {
        allowed: false,
        strategy,
        confidence: 0,
        blockedReason: `Readiness ${readinessScore}/100 (mín. 60 para Myo Reps)`,
        fallback: "standard",
      };
    if (recoveryScore < 60)
      return {
        allowed: false,
        strategy,
        confidence: 0,
        blockedReason: `Recovery ${recoveryScore}/100 (mín. 60 para Myo Reps)`,
        fallback: "standard",
      };
    if (systemicFatigueScore > 70)
      return {
        allowed: false,
        strategy,
        confidence: 0,
        blockedReason: `Fadiga sistêmica ${systemicFatigueScore}/100 (máx. 70 para Myo Reps)`,
        fallback: "standard",
      };
  }

  // Rest-Pause — exige readiness ≥ 65, recoveryCapacity ≥ 60
  if (strategy === "restpause") {
    if (readinessScore < 65)
      return {
        allowed: false,
        strategy,
        confidence: 0,
        blockedReason: `Readiness ${readinessScore}/100 (mín. 65 para Rest-Pause)`,
        fallback: "standard",
      };
    if (recoveryCapacityScore < 60)
      return {
        allowed: false,
        strategy,
        confidence: 0,
        blockedReason: `Capacidade de recuperação insuficiente para Rest-Pause`,
        fallback: "cluster",
      };
  }

  // Cluster — sem restrição severa, mas degrada com fadiga alta
  if (strategy === "cluster" && systemicFatigueScore > 80)
    return {
      allowed: false,
      strategy,
      confidence: 0,
      blockedReason: "Fadiga crítica — use Standard até recuperar",
      fallback: "standard",
    };

  // High Frequency — proibido com recovery baixo (distribuir mais vezes piora quem não recupera)
  if (strategy === "high_frequency" && recoveryCapacityScore < 45)
    return {
      allowed: false,
      strategy,
      confidence: 0,
      blockedReason: `Capacidade de recuperação baixa (${recoveryCapacityScore}/100) — alta frequência pode ser contraproducente`,
      fallback: "standard",
    };

  // Confiança baseada no contexto
  const conf = Math.min(1, (readinessScore / 100) * 0.5 + (recoveryCapacityScore / 100) * 0.5);

  return { allowed: true, strategy, confidence: Math.round(conf * 100) / 100, fallback: strategy };
}

/**
 * Aplica os modificadores da estratégia sobre ERS e fatigue cost.
 */
export function applyStrategyModifiers(
  strategy: TrainingStrategy,
  base: { ers: number; fatigueCost: number; densityIndex: number },
): { ers: number; fatigueCost: number; densityIndex: number } {
  const m = STRATEGY_MODIFIERS[strategy];
  return {
    ers: Math.round(base.ers * m.stimulusMultiplier * 100) / 100,
    fatigueCost: Math.round(base.fatigueCost * m.fatigueMultiplier * 100) / 100,
    densityIndex: Math.round(base.densityIndex * m.densityMultiplier * 100) / 100,
  };
}

// ============================================================
// Protocol Engine — RFC 1, parte 2
//
// Camada intermediária entre a Rotina Semanal (plano persistido)
// e a LiveSession (execução). Transforma "o que está planejado"
// em "como será executado hoje", sem nunca escrever de volta no
// plano, na biblioteca muscular ou no perfil.
//
//   Rotina semanal → Construção da sessão → Protocol Engine → LiveSession
//
// A LiveSession não conhece regras de Myo Reps/Cluster/Rest-Pause —
// ela só lê os campos já resolvidos (restSec, restBetweenExercisesSec,
// miniSets, etc.) que o Protocol Engine calculou a partir do
// StrategyBehavior de cada protocolo.
// ============================================================

/** Comportamento de execução de um protocolo — consultado pelo Protocol Engine, nunca pela LiveSession diretamente. */
export type StrategyBehavior = {
  strategy: TrainingStrategy;
  /** Descanso entre séries do mesmo exercício, em segundos. `null` = mantém o valor planejado/recomendado padrão. */
  restSeconds: number | null;
  /** Descanso entre mini-séries (myo reps) ou entre clusters internos de uma série, em segundos. */
  intraSetRestSeconds?: number;
  /** Número de mini-séries após a série de ativação (myo reps). */
  miniSets?: number;
  /** Tamanho de cada bloco dentro de uma série em cluster sets (ex.: 2 reps por cluster). */
  clusterSize?: number;
  /** Exige uma série de ativação até próximo da falha antes das mini-séries (myo reps). */
  activationSet: boolean;
  /** Política de quando considerar a série/exercício encerrado. */
  failurePolicy: "rir_target" | "near_failure" | "to_failure";
  /** Nota curta exibida ao usuário explicando o ajuste de execução do dia. */
  note: string;
};

export const STRATEGY_BEHAVIORS: Record<TrainingStrategy, StrategyBehavior> = {
  standard: {
    strategy: "standard",
    restSeconds: null, // mantém o descanso planejado/recomendado por padrão (sem ajuste)
    activationSet: false,
    failurePolicy: "rir_target",
    note: "Execução padrão — sem ajustes de protocolo.",
  },
  myoreps: {
    strategy: "myoreps",
    restSeconds: 15,
    intraSetRestSeconds: 15,
    miniSets: 5,
    activationSet: true,
    failurePolicy: "near_failure",
    note: "Série de ativação próxima da falha + mini-séries com 15s de descanso.",
  },
  cluster: {
    strategy: "cluster",
    restSeconds: 20,
    intraSetRestSeconds: 20,
    clusterSize: 2,
    activationSet: false,
    failurePolicy: "rir_target",
    note: "Blocos de 2 repetições com 15–30s entre clusters dentro da mesma série.",
  },
  restpause: {
    strategy: "restpause",
    restSeconds: 15,
    intraSetRestSeconds: 15,
    activationSet: false,
    failurePolicy: "to_failure",
    note: "Falha → 15s → Falha → 15s, até esgotar repetições com qualidade.",
  },
  high_frequency: {
    strategy: "high_frequency",
    restSeconds: null,
    activationSet: false,
    failurePolicy: "rir_target",
    note: "Mesma execução por sessão — o ajuste de Alta Frequência é na distribuição semanal, não na série.",
  },
};

/**
 * Exercício planejado já adaptado para execução sob um protocolo.
 * É um tipo somente-em-memória — nunca é persistido em `db.plan`,
 * `muscleGroupLibrary` ou `profile`. Vive entre a montagem da sessão
 * (TreinoOverview/MontarTreinoDia) e a LiveSession.
 */
export type ExecutableExercise<T> = T & {
  /** Protocolo aplicado nesta execução (apenas contextual — vai para SessionEntry.protocol no histórico). */
  protocol: TrainingStrategy;
  /** Comportamento resolvido para este protocolo. */
  behavior: StrategyBehavior;
};

/**
 * Protocol Engine: recebe o treino planejado (rotina semanal já resolvida
 * para hoje) e a estratégia selecionada no perfil, e devolve uma versão
 * executável — apenas com `restSec` ajustado quando o protocolo define um
 * valor próprio. Nunca muta o item de entrada nem escreve em qualquer
 * camada persistida.
 *
 * `items` é genérico (`PlannedExercise[]` em uso real) para manter este
 * módulo de domínio livre de dependência de `today-store-types`.
 */
export function buildExecutableSession<T extends { restSec?: number }>(
  items: T[],
  strategy: TrainingStrategy,
): ExecutableExercise<T>[] {
  const behavior = STRATEGY_BEHAVIORS[strategy];
  return items.map((item) => ({
    ...item,
    // Só sobrescreve o descanso planejado quando o protocolo define um
    // valor próprio (restSeconds !== null). Standard/High Frequency
    // preservam o restSec original do plano, intocado.
    restSec: behavior.restSeconds ?? item.restSec,
    protocol: strategy,
    behavior,
  }));
}
