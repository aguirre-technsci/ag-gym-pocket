// Type-only module to break the cycle between db.ts and today-store.ts.
// today-store.ts re-exports these.

export type MicroKey =
  | "fibra_g"
  | "ferro_mg"
  | "calcio_mg"
  | "magnesio_mg"
  | "zinco_mg"
  | "sodio_mg"
  | "potassio_mg"
  | "vitA_ug"
  | "vitC_mg"
  | "vitD_ug"
  | "vitE_mg"
  | "vitB6_mg"
  | "vitB12_ug"
  | "folato_ug"
  | "omega3_mg";

export type Micros = Partial<Record<MicroKey, number>>;

export type Food = {
  id: string;
  name: string;
  kcal: number;
  prot: number;
  carb: number;
  gord: number;
  micros?: Micros;
  custom?: boolean;
  /** Marca ou modo de preparo — ex: "Whey Gold", "Cozido", "Grelhado" */
  brand?: string;
  /** Tipo especial — receita montável com ingredientes ("shake" = líquido, "prato" = sólido/misto) */
  kind?: "shake" | "prato";
  /** IDs dos ingredientes e quantidades (só para kind="shake"|"prato") */
  ingredients?: { foodId: string; grams: number }[];
};

export type ExerciseCategory = "Musculação" | "Calistenia" | "Cardio" | "Mobilidade" | "Esporte";

export type ExerciseType = "Composto" | "Isolado";

export type ExerciseEquipment =
  | "Barra"
  | "Halteres"
  | "Haltere"
  | "Máquina"
  | "Cabo"
  | "Polia"
  | "Peso corporal"
  | "Kettlebell"
  | "Elástico"
  | "Smith"
  | "Outro";

/** Posição corporal durante a execução do exercício. */
export type ExercisePosition =
  | "Em pé"
  | "Sentado"
  | "Deitado"
  | "Inclinado"
  | "Encostado na polia"
  | "Encostado na parede"
  | "Ajoelhado";

/**
 * Distribuição de volume efetivo por músculo.
 * Peito = 1.0 (direto), Tríceps = 0.5 (indireto), etc.
 */
export type MuscleContribution = Partial<Record<string, number>>;

export type Exercise = {
  id: string;
  name: string;
  /** Grupo muscular principal. */
  group: string;
  /** Grupos musculares secundários (sinergistas). */
  secondaryGroups?: string[];
  /** Categoria geral do exercício. */
  category?: ExerciseCategory;
  /** Composto ou isolado. */
  exerciseType?: ExerciseType;
  /** Equipamento principal necessário. */
  equipment?: ExerciseEquipment;
  /** Exercício unilateral (ex: rosca alternada, avanço). */
  unilateral?: boolean;
  /** Posição corporal de execução (em pé, sentado, deitado, encostado na polia/parede, etc.). */
  position?: ExercisePosition;
  /**
   * Contribuição por músculo (calculada automaticamente se ausente).
   * Peito=1.0, Tríceps=0.5, Ombros=0.3 p/ supino reto.
   */
  muscleContributions?: MuscleContribution;
  /** Exercícios criados pelo usuário (não são os base). */
  custom?: boolean;
  /** Observação livre do usuário — sempre exibida ao abrir/configurar o exercício. */
  note?: string;
  /**
   * IDs de outros exercícios considerados variações deste (mesmo padrão de
   * movimento, ligeiramente diferentes — pegada, apoio, ângulo). Link
   * simétrico: ao vincular A↔B, ambos ganham a referência um do outro.
   * Permite alternar entre variações na hora do treino (LiveSession).
   */
  variationIds?: string[];

  /**
   * Exercício de peso corporal — a carga vem do peso do usuário, não de um
   * número digitado. Quando true, a UI de série troca "Carga" por "Peso extra"
   * (offset opcional) e o sistema calcula a carga efetiva internamente.
   * Ver `domain/training/bodyweightLoad.ts` — effectiveLoad().
   */
  usesBodyWeight?: boolean;
  /**
   * Fração do peso corporal de fato movimentada pela articulação principal
   * (1.0 = corpo todo, ex: barra fixa/paralelas; <1.0 = parte do peso é
   * sustentada por outro apoio, ex: flexão ~0.64 — Lockie 2017, ExRx).
   * Default 1.0 quando ausente.
   */
  bodyWeightFactor?: number;
  /** Permite peso extra adicional (colete, cinto, halter entre os pés). */
  supportsAddedWeight?: boolean;
  /** Permite assistência (elástico, máquina assistida) que reduz a carga efetiva. */
  supportsAssistance?: boolean;
};

/** MET aproximado por grupo muscular para estimativa de kcal. */
export const GROUP_MET: Record<string, number> = {
  Peito: 5.5,
  Costas: 6.0,
  Pernas: 7.0,
  Glúteos: 6.5,
  Ombros: 5.0,
  Bíceps: 4.0,
  Tríceps: 4.0,
  Abdômen: 4.5,
  Panturrilha: 4.0,
  Trapézio: 4.5,
  Antebraço: 3.5,
};

export type MealKey = "cafe" | "lanche_m" | "almoco" | "lanche_t" | "jantar" | "ceia";

export type MealEntry = {
  id: string;
  date: string;
  meal: MealKey;
  foodId: string;
  grams: number;
  /** Calorias da refeição (snapshot calculado a partir de food + grams). */
  kcal?: number;
  /** Proteína em gramas (snapshot). */
  prot?: number;
  /** Carboidrato em gramas (snapshot). */
  carb?: number;
  /** Gordura em gramas (snapshot). */
  gord?: number;
};

/**
 * Tipo de seríie individual.
 *
 * - "normal"   → série de trabalho efetiva (contabilizada em volume, e1RM, hard sets)
 * - "warmup"   → aquecimento (excluída de volume e hard sets)
 * - "feeler"   → série de reconhecimento/feeling (excluída de volume)
 * - "backoff"  → série de recuo ápós trabalho principal (conta volume, não penaliza e1RM)
 * - "drop"     → drop set / descida de carga
 *
 * isHardSet() ignora warmup e feeler automaticamente.
 * volumeByGroup/effectiveMuscleVolume contam normal + backoff + drop.
 * e1RM e maxLoad usam apenas séries normal (maior carga).
 */
export type SerieType = "normal" | "warmup" | "feeler" | "backoff" | "drop";

/** Série individual detalhada dentro de um SessionEntry. */
export type SerieDetailEntry = {
  idx: number; // índice 0-based dentro do exercício
  carga: number;
  reps: number;
  rir: number;
  type: SerieType;
  sec: number; // segundos ativos nessa série
  done: boolean;
  edited?: boolean; // marcado quando editado após conclusão
  failed?: boolean; // falhou antes de completar as reps planejadas
};

export type SessionEntry = {
  id: string;
  date: string;
  exerciseId: string;
  carga: number;
  reps: number;
  series: number;
  /** Reps in Reserve (0–5+). Substitui o flag legado Difícil/Ok/Fácil. */
  rir: number;
  /** RPE derivado de RIR (compat com módulos legados). */
  rpe?: number;
  /** Duração total da sessão desse exercício em segundos (inclui descansos). */
  durationSec?: number;
  /** Kcal estimadas gastas nesse exercício (MET × peso × horas). */
  kcalBurned?: number;
  /**
   * Tipo predominante das séries (ausente = "normal" — retrocompatível).
   * Warmup e feeler não são contabilizados em volume/hard sets.
   */
  serieType?: SerieType;
  /**
   * Séries individuais detalhadas (opcional — novo a partir da v1.1).
   * Carga/reps/series/rir continuam como agregados para retrocompat.
   */
  seriesDetail?: SerieDetailEntry[];
  /**
   * Protocolo de treino usado na execução (Training Strategy Framework).
   * Puramente contextual — nunca é lido por ACWR, fadiga, e1RM, TDEE de
   * treino, tendência de força ou qualquer outra métrica longitudinal.
   * Serve apenas para histórico/filtro ("quantas sessões em Myo Reps").
   * Ausente = sessão pré-TSF ou protocolo não identificado (retrocompat).
   */
  protocol?: "standard" | "myoreps" | "cluster" | "restpause" | "high_frequency";
};

export type CheckItem = { id: string; label: string; done: boolean; date: string };

export type WeightLog = { id: string; date: string; weight: number; bodyFat?: number };

/**
 * Modo de execução planejado da série.
 * - "reps_carga" (default) → cada série tem reps + kg.
 * - "tempo"               → cada série tem uma duração-alvo (min ou s).
 * - "reps"                → só repetições (peso corporal sem carga registrada).
 * - "carga"               → só kg (isometria com peso, farmer carry, etc.).
 *
 * Aditivo: ausente = "reps_carga", retrocompatível com todo histórico.
 */
export type PlannedMode = "reps_carga" | "tempo" | "reps" | "carga";

/** Alvo de uma única série dentro do plano (opcional). */
export type PlannedSerieTarget = {
  reps?: number;
  carga?: number;
  /** Duração-alvo da série em segundos (modo "tempo"). */
  duracaoSec?: number;
};

export type PlannedExercise = {
  id: string;
  exerciseId: string;
  series: number;
  reps: number;
  carga: number;
  /** Descanso alvo entre séries em segundos (padrão 90s). */
  restSec?: number;
  /** Ordem na lista do dia (para reordenação manual). */
  order?: number;
  /** Modo de execução (default "reps_carga"). */
  mode?: PlannedMode;
  /** Unidade de tempo quando mode="tempo". */
  timeUnit?: "min" | "sec";
  /** Plano série-a-série (opcional; se ausente, reps/carga base se repetem). */
  perSeriePlan?: PlannedSerieTarget[];
  /** Observações livres do exercício. */
  notes?: string;
  /** Descanso entre este exercício e o próximo (em segundos). */
  restBetweenExercisesSec?: number;
};

export type WeekdayPlan = Record<number, PlannedExercise[]>;

export type Sex = "m" | "f";
export type Activity = "sed" | "leve" | "mod" | "alto" | "atleta";
export type Goal = "cut" | "manter" | "bulk";

export type ExperienceLevel = "iniciante" | "intermediario" | "avancado";

export type Profile = {
  weight: number;
  height: number;
  age: number;
  sex: Sex;
  activity: Activity;
  goal: Goal;
  targetWeight?: number;
  targetBodyFat?: number;
  currentBodyFat?: number;
  targetDate?: string;
  weeklySchedule?: WeeklySchedule;
  /** Modo manual de alvos diários (ignora cálculo automático quando goal=manter). */
  manualTargetsEnabled?: boolean;
  /** Kcal diária manual (goal=manter + manualTargetsEnabled). */
  manualKcal?: number;
  /** Proteína diária manual em gramas. */
  manualProt?: number;
  /** Água diária manual em ml. */
  manualWater?: number;
  /** Estratégia de treino selecionada (RFC 1 — Training Strategy Framework). */
  trainingStrategy?: "standard" | "myoreps" | "cluster" | "restpause" | "high_frequency";
  /** Nível de experiência — controla quais features ficam visíveis na UI. */
  experienceLevel?: ExperienceLevel;
};

export type WeeklyScheduleDay = {
  /** Grupos musculares treinados nesse dia (ex: "Peito", "Costas"). */
  groups: string[];
  /** Minutos de cardio planejados nesse dia. */
  cardioMin: number;
};

export type WeeklySchedule = Record<number, WeeklyScheduleDay>;

/** Circunferência corporal em cm para um grupo / região. */
export type MeasurementKey =
  | "peito"
  | "ombro"
  | "cintura"
  | "quadril"
  | "biceps_d"
  | "biceps_e"
  | "antebraco_d"
  | "antebraco_e"
  | "coxa_d"
  | "coxa_e"
  | "panturrilha_d"
  | "panturrilha_e"
  | "pescoco";

export type MeasurementEntry = {
  id: string;
  date: string;
  key: MeasurementKey;
  /** Valor em centímetros. */
  cm: number;
};

/**
 * Dia de menstruação marcado manualmente pela usuária (opt-in,
 * só relevante quando `Profile.sex === "f"`). Marcação dia a dia
 * (não inferida) — `cyclePhase.ts` agrupa dias consecutivos em
 * "períodos" para estimar duração de ciclo e fase atual.
 */
export type CycleLog = {
  date: string;
};

// Atividade do dia — substitui pedir METs/kcal manuais.
export type CardioLevel = "none" | "leve" | "mod" | "int";

// ── Cardio expandido ───────────────────────────────────────────────────────────

/**
 * Zona de intensidade cardio baseada em % FC máx / percepção.
 *
 *   Zona 1 — Regenerativo   < 60% FCmáx   Caminhada leve, recuperação ativa
 *   Zona 2 — Base aeróbica  60–70% FCmáx  "Conversa possível", lipólise, mitocôndria
 *   Zona 3 — Tempo          70–80% FCmáx  Limiar aeróbico, lactato estável
 *   Zona 4 — Limiar         80–90% FCmáx  VO2max, intervalo moderado
 *   Zona 5 — HIIT           > 90% FCmáx   Sprint, HIIT curto
 */
export type CardioZone = "z1" | "z2" | "z3" | "z4" | "z5";

/**
 * Objetivo primário da sessão de cardio.
 * Determina como o sistema pondera recuperação vs. fadiga.
 */
export type CardioGoal =
  | "recuperacao" // regenerativo — reduz fadiga
  | "saude_cv" // Zona 2 — saúde cardiovascular, HRV, pressão
  | "condicionamento" // VO2max, intervalo moderado
  | "composicao" // gasto energético principal
  | "metabolico"; // sensibilidade à insulina, glicose

/** Sessão de cardio registrada (estruturada — substitui o nível estático). */
export type CardioSession = {
  id: string;
  date: string; // YYYY-MM-DD
  zone: CardioZone;
  goal: CardioGoal;
  durationMin: number;
  /** Frequência cardíaca média durante a sessão (bpm, opcional). */
  avgHR?: number;
  /** FC máx atingida (bpm, opcional). */
  peakHR?: number;
  /** Passos registrados na sessão (opcional). */
  steps?: number;
  /** Percepção subjetiva de esforço 1–10 (opcional). */
  rpe?: number;
  /** Modalidade: caminhada, corrida, bike, elíptico, natação, remo, outro. */
  modality?: string;
  /** Distância em km (opcional). */
  distanceKm?: number;
  /** Kcal estimadas pelo wearable (opcional — priorizado sobre estimativa). */
  kcalDevice?: number;
  /** Notas livres. */
  note?: string;
};

export type DailyActivity = {
  date: string;
  trained: boolean;
  cardio: CardioLevel;
  creatine?: boolean;
  /** Gramas de creatina consumidas hoje (preferido sobre o boolean legado). */
  creatineG?: number;
  /**
   * Session RPE (Foster 1998): RPE_médio × duração_minutos.
   * Calculado ao finalizar treino. Consumido por fatigue/overtraining.
   */
  sRPE?: number;
  /**
   * Passos do dia — fonte: entrada manual ou Health Connect (futuro).
   * NEAT estimado: steps × 0.04 kcal (Tudor-Locke 2011 — adultos ativos).
   * Média sedentária: ~3.000–5.000; ativo: 8.000–12.000.
   */
  steps?: number;
};

/** Regiões corporais para registro de percentual de gordura localizado. */
export type BodyFatRegionKey =
  | "abdominal"
  | "triceps"
  | "subescapular"
  | "suprailiaco"
  | "coxa_bf"
  | "peitoral"
  | "axilar"
  | "total";

export const BODY_FAT_REGION_DEFS: { key: BodyFatRegionKey; label: string; hint: string }[] = [
  { key: "total", label: "Total (geral)", hint: "% gordura corporal total" },
  { key: "abdominal", label: "Abdominal", hint: "dobra abdominal (umbigo)" },
  { key: "triceps", label: "Tríceps", hint: "dobra posterior do braço" },
  { key: "subescapular", label: "Subescapular", hint: "abaixo da escápula" },
  { key: "suprailiaco", label: "Supra-ilíaco", hint: "acima da crista ilíaca" },
  { key: "coxa_bf", label: "Coxa", hint: "dobra anterior da coxa" },
  { key: "peitoral", label: "Peitoral", hint: "dobra peitoral (homens)" },
  { key: "axilar", label: "Axilar médio", hint: "linha axilar média" },
];

export type BodyFatRegionEntry = {
  id: string;
  date: string;
  region: BodyFatRegionKey;
  /** Percentual de gordura (%) ou espessura da dobra (mm) — label indica o tipo. */
  value: number;
  /** true = valor em mm (dobra cutânea); false/undefined = percentual. */
  isMm?: boolean;
};

/** Nível 1-5 usado por wellness diário sintético/UI legada. */
export type WellnessLevel = 1 | 2 | 3 | 4 | 5;
