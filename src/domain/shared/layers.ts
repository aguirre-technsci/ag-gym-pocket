// ============================================================
// AG Pocket — Separação de Camadas de Domínio
//
// Arquitetura de 4 camadas (Clean Architecture + DDD):
//
//   1. Raw Signals    → dados crus do usuário
//   2. Derived Metrics → cálculos e inferências
//   3. Decision Layer  → tomada de decisão
//   4. UX Interpretation → linguagem natural para o usuário
//
// Benefícios:
//   - Reduz acoplamento entre domínio e infraestrutura
//   - Aumenta testabilidade de cada camada isoladamente
//   - Previne "sinais mortos" (calculados sem efeito operacional)
//   - Torna a cadeia causal explícita e auditável
//
// Regras de dependência (Dependency Rule — Clean Architecture):
//   - Camadas internas NUNCA dependem de camadas externas
//   - Raw Signals nunca sabem de Decision Layer
//   - Domain NUNCA importa stores, React ou Zustand
//   - Stores e hooks injetam dependências no domínio (DIP/SOLID)
//
// Refs:
//   - Clean Architecture (Martin 2017)
//   - Domain-Driven Design (Evans 2003)
//   - Functional Core / Imperative Shell (Wlaschin)
// ============================================================

// ── Camada 1: Raw Signals ─────────────────────────────────
//
// Dados crus capturados diretamente do usuário ou de sensores.
// Imutáveis e não interpretados.
// Localização: src/lib/today-store-types.ts
//
// Exemplos:
//   - sleepHours, steps, weight
//   - carga, reps, series (SessionEntry)
//   - HRV, RHR (DailyWellness)

export type RawSignalLayer = {
  readonly _layer: "raw_signals";
};

// ── Camada 2: Derived Metrics ─────────────────────────────
//
// Métricas calculadas a partir de Raw Signals.
// Determinísticas e sem efeitos colaterais.
// Localização: src/domain/*/
//
// Exemplos:
//   - ACWR (src/domain/fatigue/acwr.ts)
//   - readinessScore (src/domain/recovery/readinessScore.ts)
//   - systemicFatigueLongitudinal (src/domain/fatigue/)
//   - e1RM, ERS, SFR (src/domain/training/)
//   - recoveryCapacity, sleepDebt (src/domain/recovery/)
//
// Regras:
//   - Funções puras: same input → same output
//   - Não acessam stores diretamente
//   - Dependências injetadas como parâmetros (ExerciseResolver, etc.)
//   - Retornam sempre confidence junto ao valor

export type DerivedMetricLayer = {
  readonly _layer: "derived_metrics";
  /** Todo sinal derivado DEVE reportar sua confiança. */
  confidence: number | "alta" | "media" | "baixa" | "ausente";
};

// ── Camada 3: Decision Layer ──────────────────────────────
//
// Tomada de decisão baseada em Derived Metrics.
// Integra múltiplos sinais com seus pesos de confiança.
// Localização: src/domain/orchestrator/index.ts
//             src/lib/useDecisionEngine.ts (hook de integração)
//
// Exemplos de saídas:
//   - trainingAction: "progress" | "maintain" | "reduce_volume" | "deload"
//   - OrchestratorOutput.recommendations
//   - overtrainingRisk.progressionBlocked (veto)
//   - overtrainingRisk.confidenceDampener (modifier de confiança)
//
// Regras:
//   - Nenhum sinal decide sozinho (convergência de sinais)
//   - Sinais mortos são removidos ou transformados em modifier/veto
//   - Confiança propaga multiplicativamente (propagateConfidence)
//   - Max 5 recomendações/dia (evita overload cognitivo)

export type DecisionLayer = {
  readonly _layer: "decision";
  /** Confiança final propagada de todos os inputs. */
  overallConfidence: "alta" | "media" | "baixa" | "ausente";
  /** Justificativa auditável da decisão. */
  reasons: string[];
};

// ── Camada 4: UX Interpretation ───────────────────────────
//
// Tradução das decisões para linguagem natural compreensível.
// Localização: src/domain/recovery/coachEngine.ts
//             src/components/today/HeroStatus.tsx
//             src/components/insights/InsightsNarrative.tsx
//
// Exemplos:
//   - "Hoje é melhor reduzir intensidade."
//   - "Boa condição para treinar hoje."
//   - overtTrainingRisk.todayIntent
//   - overtTrainingRisk.trainingAdjustment
//
// Regras:
//   - NÃO contém lógica científica ou thresholds
//   - Apenas transforma output de Decision Layer em texto
//   - Usa emitMode para adaptar linguagem à confiança do sinal:
//       "full"     → assertivo (confiança alta)
//       "caveated" → com ressalva (confiança média)
//       "guidance" → orientativo (dados insuficientes)
//       "silent"   → não exibe (ausente)

export type UXInterpretationLayer = {
  readonly _layer: "ux_interpretation";
  headline: string;
  subline?: string;
  /** Tom da comunicação baseado na confiança do sinal. */
  emitMode: "full" | "caveated" | "guidance" | "silent";
};

// ── Diagrama de fluxo ────────────────────────────────────
//
//   [Usuário registra dados]
//         ↓
//   1. Raw Signals
//      sleepHours, weight, carga, reps, HRV...
//         ↓
//   2. Derived Metrics  (domain/*)
//      ACWR, readiness, fatigue, ERS, TDEE...
//         ↓
//   3. Decision Layer  (orchestrator + useDecisionEngine)
//      progress / maintain / reduce_volume / deload
//      confidence propagation + overtraining veto
//         ↓
//   4. UX Interpretation  (coachEngine + UI components)
//      "Boa condição para treinar hoje."
//      "Reduzir volume 20% — fadiga alta."
