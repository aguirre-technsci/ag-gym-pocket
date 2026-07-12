// ============================================================
// Gerador Sintético de Dados — AG Pocket Debug Engine
//
// Princípios:
//   1. Seed determinística — mesmo seed → mesmos dados.
//   2. Distribuição normal (não random puro) — humanos variam
//      em torno de uma média, não aleatoriamente.
//   3. Correlação temporal Markoviana — o dia de hoje depende
//      do dia de ontem. Ex: sono ruim → mais fadiga amanhã.
//   4. Missing data layer — 10-30% de campos ausentes
//      dependendo do cenário (simula esquecimento humano).
//   5. Sem dependência do banco de produção.
//
// Refs:
//   - Foster 1998 (monotonia e variabilidade de carga)
//   - Halson 2014 (recovery markers)
//   - Normal distribution: Box-Muller transform
// ============================================================

import type { DailyWellness } from "@/domain/recovery";
import type {
  SessionEntry,
  WeightLog,
  MealEntry,
  CardioSession,
  DailyActivity,
  CheckItem,
  WellnessLevel,
  MeasurementEntry,
  BodyFatRegionEntry,
} from "@/lib/today-store-types";
import { DEFAULT_CHECKS, calcTargets, type Profile } from "@/lib/today-store";
import type { Sex, Activity, Goal, WeeklySchedule } from "@/lib/today-store-types";
import type { DebugScenario } from "./debugDb";

// ── Seeded RNG (xorshift32) ───────────────────────────────
// Determinístico: mesmo seed → mesma sequência.

// Versão do gerador — incrementar sempre que a lógica de geração mudar,
// para rastrear qual algoritmo produziu um dataset.
export const GENERATOR_VERSION = "v3.0.2";

// Versão dos perfis de cenário — incrementar quando PROFILES mudar.
export const SCENARIO_VERSION = 4;

// Hash determinístico do dataset para rastreabilidade.
// Usa djb2 (rápido, sem Web Crypto, sem async).
export function hashDataset(dataset: SyntheticDataset): string {
  const str = JSON.stringify({
    w: dataset.wellness.length,
    s: dataset.sessions.length,
    m: dataset.meals.length,
    wl: dataset.weightLogs.length,
    // identidade sintética — garante que "pessoas" diferentes (mesmo
    // dataset.length) produzam hashes diferentes.
    identity: `${dataset.profile.sex}:${dataset.profile.age}:${dataset.profile.height}:${dataset.profile.weight}:${dataset.profile.goal}`,
    // amostra de valores para detectar mudanças de distribuição
    firstWeight: dataset.weightLogs[0]?.weight ?? 0,
    lastWeight: dataset.weightLogs[dataset.weightLogs.length - 1]?.weight ?? 0,
    firstSleep: dataset.wellness[0]?.sleepHours ?? 0,
  });
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h) ^ str.charCodeAt(i);
    h >>>= 0;
  }
  return h.toString(16).padStart(8, "0");
}

// ── mulberry32 — RNG determinístico de período máximo (2³²−1) ────────────
// Substituiu XorShift32 (período mais curto, distribuição menos uniforme).
// Mesma semente → mesmo dataset em qualquer plataforma / sessão.
// Referência: https://gist.github.com/tommyettinger/46a874533244883189143505d203312c
function createRng(seed: number) {
  let s = seed >>> 0 || 1;
  return {
    next(): number {
      s = (s + 0x6d2b79f5) >>> 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 15), z | 1);
      z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
      return ((z ^ (z >>> 14)) >>> 0) / 0x100000000;
    },
  };
}

type Rng = ReturnType<typeof createRng>;

// ── Box-Muller (normal distribution) ─────────────────────

function normalRandom(rng: Rng, mean: number, sd: number, min?: number, max?: number): number {
  const u1 = Math.max(1e-10, rng.next());
  const u2 = rng.next();
  const n = mean + sd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  if (min !== undefined && max !== undefined) return Math.min(max, Math.max(min, n));
  return n;
}

function clampLevel(v: number): WellnessLevel {
  return Math.min(5, Math.max(1, Math.round(v))) as WellnessLevel;
}

// ── Behavior Profiles ─────────────────────────────────────
//
// IMPORTANTE — Identidade sintética (v3.0.0+):
// Estes perfis descrevem APENAS variabilidade/aderência
// comportamental (o "como" — sono, estresse, consistência,
// missing data...). As âncoras físicas absolutas (peso, altura,
// idade, sexo, %BF, objetivo, schedule semanal) NÃO vêm mais do
// Profile real do usuário — vêm de um perfil sintético gerado
// por generateSyntheticProfile(scenario, seed), uma "pessoa"
// diferente a cada seed. Isso evita que o motor de debug dependa
// dos dados reais do Ag (privacidade + cenários mais variados),
// e ainda garante consistência interna: o dataset sintético e o
// motor de decisão usam os MESMOS números, só que vindos da
// identidade sintética via calcTargets(syntheticProfile), não do
// perfil real.

export type BehaviorProfile = {
  // Sono
  sleepMean: number;
  sleepSd: number;
  // Bem-estar subjetivo (sliders 1-5): base média
  stressBase: number;
  sorenessBase: number;
  energyBase: number;
  // Treino
  trainingConsistency: number; // 0-1 probabilidade de treinar num dia útil
  setsPerSession: number; // séries por exercício (média)
  exercisesPerSession: number;
  // Nutrição — fração da meta REAL do app (calcTargets(profile))
  // tipicamente atingida. 1.0 = bate a meta em cheio.
  kcalAdherenceRatio: number;
  proteinAdherenceRatio: number;
  // Adesão ao registro (missing data)
  wellnessMissChance: number; // 0-1
  mealsMissChance: number;
  weightMissChance: number;
  // Peso corporal — ruído diário (kg) em torno do peso real
  // do perfil (profile.weight). Sem drift artificial.
  weightSd: number;
  /** Drift diário de peso (kg/dia), aplicado por cima do ruído.
   *  0 = estagnado. Permite simular cenários onde o peso NÃO
   *  acompanha o balanço calórico aparente (ex.: superávit
   *  reportado + perda de peso — contradição proposital). */
  weightDriftKgPerDay: number;
  // Cardio
  cardioSessionsPerWeek: number;
  // Hidratação — fração da meta REAL do app (calcTargets(profile).water)
  waterAdherence: number;
  waterMissChance: number; // 0-1 chance de não registrar água no dia
  /** Desvio padrão da água como fração da meta (default 0.15 se omitido).
   *  Cenários de alta consistência (ex.: elite_consistency) usam um valor
   *  bem menor para que a variância diária não jogue o valor abaixo da
   *  meta mesmo com waterAdherence > 1 — sem isso, uma média 5% acima da
   *  meta com sd=15% ainda cai abaixo dela em ~1/3 dos dias. */
  waterSdRatio?: number;
  // Checklist diário (creatina, mobilidade etc.)
  checksAdherence: number; // 0-1 probabilidade de marcar um hábito como feito
  /** Multiplicador de checksAdherence só para o check de mobilidade
   *  (default 0.8 se omitido — mobilidade historicamente é o hábito
   *  mais "esquecível"). Cenários de streak perfeito (elite_consistency)
   *  usam 1.0 para não quebrar a sequência só nesse hábito. */
  mobilityAdherenceRatio?: number;
  // Markov memory (0-1): quanto o dia anterior influencia
  markovMemory: number;
};

export const PROFILES: Record<Exclude<DebugScenario, "disabled">, BehaviorProfile> = {
  // ── Controle de laboratório: ambiente ideal, sem variabilidade.
  // Streak de todas as categorias deve bater o máximo de dias.
  static_lab: {
    sleepMean: 7.5,
    sleepSd: 0.1,
    stressBase: 1.5,
    sorenessBase: 2.0,
    energyBase: 4.0,
    trainingConsistency: 1.0,
    setsPerSession: 4,
    exercisesPerSession: 5,
    kcalAdherenceRatio: 1.0,
    proteinAdherenceRatio: 1.0,
    wellnessMissChance: 0,
    mealsMissChance: 0,
    weightMissChance: 0,
    weightSd: 0.05,
    weightDriftKgPerDay: 0,
    cardioSessionsPerWeek: 2,
    waterAdherence: 1.0,
    waterMissChance: 0,
    checksAdherence: 1.0,
    markovMemory: 0, // totalmente determinístico
  },
  // ── Pessoa média com variação humana normal.
  // Streaks curtos a médios esperados (3–15 dias).
  synthetic_random: {
    sleepMean: 7.2,
    sleepSd: 1.1,
    stressBase: 2.5,
    sorenessBase: 2.5,
    energyBase: 3.2,
    trainingConsistency: 0.75,
    setsPerSession: 3.5,
    exercisesPerSession: 4,
    kcalAdherenceRatio: 0.95,
    proteinAdherenceRatio: 1.05,
    wellnessMissChance: 0.18,
    mealsMissChance: 0.2,
    weightMissChance: 0.35,
    weightSd: 0.3,
    weightDriftKgPerDay: 0,
    cardioSessionsPerWeek: 1.5,
    waterAdherence: 0.85,
    waterMissChance: 0.2,
    checksAdherence: 0.7,
    markovMemory: 0.5,
  },
  // ── Baixa aderência: esquece de registrar, treina pouco, bebe pouco.
  // Streaks de 0–3 dias esperados em todas as categorias.
  poor_adherence: {
    sleepMean: 6.5,
    sleepSd: 1.8,
    stressBase: 3.5,
    sorenessBase: 3.0,
    energyBase: 2.5,
    trainingConsistency: 0.45,
    setsPerSession: 3,
    exercisesPerSession: 3,
    kcalAdherenceRatio: 0.75,
    proteinAdherenceRatio: 0.65, // come pouco e mal
    wellnessMissChance: 0.4,
    mealsMissChance: 0.5,
    weightMissChance: 0.6,
    weightSd: 0.5,
    weightDriftKgPerDay: 0,
    cardioSessionsPerWeek: 0.5,
    waterAdherence: 0.55,
    waterMissChance: 0.5,
    checksAdherence: 0.3,
    markovMemory: 0.65,
  },
  // ── Treina consistentemente, mas dieta ruim: excesso calórico + proteína baixa.
  // Streak de treino alto (~50d+), streak de proteína baixo.
  diet_fail: {
    sleepMean: 7.8,
    sleepSd: 0.6,
    stressBase: 2.0,
    sorenessBase: 2.5,
    energyBase: 3.5,
    trainingConsistency: 0.9,
    setsPerSession: 4,
    exercisesPerSession: 5,
    kcalAdherenceRatio: 1.35,
    proteinAdherenceRatio: 0.75,
    wellnessMissChance: 0.08,
    mealsMissChance: 0.1,
    weightMissChance: 0.2,
    weightSd: 0.4,
    weightDriftKgPerDay: 0,
    cardioSessionsPerWeek: 0.5,
    waterAdherence: 0.8,
    waterMissChance: 0.12,
    checksAdherence: 0.6,
    markovMemory: 0.3,
  },
  // ── Treina muito, dorme pouco: alta consistência de treino com
  // sono crônico baixo. Estresa recovery/readiness/overtraining.
  // Streaks de treino altos, de sono ruins.
  sleep_deprived: {
    sleepMean: 5.2,
    sleepSd: 0.7,
    stressBase: 3.8,
    sorenessBase: 3.2,
    energyBase: 1.8,
    trainingConsistency: 0.85,
    setsPerSession: 4.5,
    exercisesPerSession: 5,
    kcalAdherenceRatio: 0.85,
    proteinAdherenceRatio: 0.95,
    wellnessMissChance: 0.1,
    mealsMissChance: 0.2,
    weightMissChance: 0.25,
    weightSd: 0.6,
    weightDriftKgPerDay: 0,
    cardioSessionsPerWeek: 0.5,
    waterAdherence: 0.65,
    waterMissChance: 0.25,
    checksAdherence: 0.4,
    markovMemory: 0.7, // forte acúmulo longitudinal de fadiga
  },
  // ── Elite: atleta de alta consistência. Streaks longos esperados
  // em TODAS as categorias (treino, refeições, proteína, água).
  // mealsMissChance e waterMissChance próximos de 0 garantem isso.
  // trainingConsistency: 1.0 elimina o dropout aleatório nos dias úteis.
  // checksAdherence: 1.0 (não 0.97) — "elite" não esquece creatina/mobilidade.
  // waterAdherence: 1.25 + waterSdRatio: 0.05 — média bem acima da meta com
  // baixa variância, para que a água quase nunca caia abaixo da meta pessoal
  // mesmo em dias ruins (uma média só 5% acima com sd=15% cairia abaixo da
  // meta em ~1/3 dos dias, o que não é "elite").
  elite_consistency: {
    sleepMean: 8.0,
    sleepSd: 0.3,
    stressBase: 1.5,
    sorenessBase: 2.0,
    energyBase: 4.5,
    trainingConsistency: 1.0,
    setsPerSession: 5,
    exercisesPerSession: 6,
    kcalAdherenceRatio: 1.05,
    proteinAdherenceRatio: 1.3, // testa teto do algoritmo
    wellnessMissChance: 0.02,
    mealsMissChance: 0.01,
    weightMissChance: 0.04,
    weightSd: 0.12,
    weightDriftKgPerDay: 0,
    cardioSessionsPerWeek: 3,
    waterAdherence: 1.25,
    waterSdRatio: 0.05,
    waterMissChance: 0.01,
    checksAdherence: 1.0,
    mobilityAdherenceRatio: 1.0,
    markovMemory: 0.2,
  },
  // ── Energia disponível baixa: treina bem, mas déficit calórico
  // real + proteína baixa + peso estagnado. EA baixa.
  // O app NÃO deve recomendar aumentar volume.
  low_ea: {
    sleepMean: 7.0,
    sleepSd: 0.8,
    stressBase: 2.5,
    sorenessBase: 3.0,
    energyBase: 2.5,
    trainingConsistency: 0.85,
    setsPerSession: 4,
    exercisesPerSession: 5,
    kcalAdherenceRatio: 0.75,
    proteinAdherenceRatio: 0.65, // déficit + proteína baixa
    wellnessMissChance: 0.1,
    mealsMissChance: 0.1,
    weightMissChance: 0.15,
    weightSd: 0.2,
    weightDriftKgPerDay: 0, // peso estagnado
    cardioSessionsPerWeek: 1,
    waterAdherence: 0.75,
    waterMissChance: 0.15,
    checksAdherence: 0.55,
    markovMemory: 0.4,
  },
  // ── Dados contraditórios (propositalmente):
  //  1. sono "bom" (≈9h) + energia baixa + estresse alto
  //  2. superávit calórico reportado + peso em queda
  //  3. recovery inputs bons + volume altíssimo → overtraining risk
  // O motor deve reagir de forma coerente mesmo com sinais conflitantes.
  contradictory: {
    sleepMean: 9.0,
    sleepSd: 0.3,
    stressBase: 4.5,
    sorenessBase: 1.5,
    energyBase: 1.5,
    trainingConsistency: 0.95,
    setsPerSession: 6,
    exercisesPerSession: 7,
    kcalAdherenceRatio: 1.3,
    proteinAdherenceRatio: 1.0, // superávit reportado
    wellnessMissChance: 0.05,
    mealsMissChance: 0.05,
    weightMissChance: 0.05,
    weightSd: 0.2,
    weightDriftKgPerDay: -0.015, // peso cai apesar do "superávit"
    cardioSessionsPerWeek: 1,
    waterAdherence: 1.0,
    waterMissChance: 0.05,
    checksAdherence: 0.8,
    markovMemory: 0.1, // baixa memória — mantém os valores-base contraditórios
  },
};

// ── Identidade sintética (perfil físico) ──────────────────
//
// Gera uma "pessoa" inteira (peso, altura, idade, sexo, %BF,
// objetivo, nível de atividade, schedule semanal) a partir de
// (scenario, seed) — determinístico e independente do perfil
// real do usuário. Cada seed simula um indivíduo diferente
// dentro de faixas humanas plausíveis; o scenario apenas
// influencia levemente a distribuição (ex.: elite_consistency
// tende a %BF mais baixo e atividade mais alta), sem nunca ler
// o Profile real.

// Hash determinístico simples (djb2) para derivar uma seed
// independente da seed principal a partir de (seed, scenario) —
// evita correlação 1:1 entre a RNG da identidade e a RNG do
// dia-a-dia comportamental.
function deriveSeed(seed: number, salt: string): number {
  let h = seed >>> 0 || 1;
  for (let i = 0; i < salt.length; i++) {
    h = ((h << 5) + h + salt.charCodeAt(i)) >>> 0;
  }
  return h >>> 0 || 1;
}

// Templates de divisão semanal de treino — variam a "rotina" da
// pessoa simulada em vez de sempre copiar o weeklySchedule real
// do Ag. Índice 0 = domingo.
const SCHEDULE_TEMPLATES: WeeklySchedule[] = [
  // Upper/Lower (4x/semana)
  {
    0: { groups: [], cardioMin: 0 },
    1: { groups: ["Peito", "Tríceps", "Ombros"], cardioMin: 0 },
    2: { groups: ["Pernas", "Glúteos"], cardioMin: 0 },
    3: { groups: [], cardioMin: 20 },
    4: { groups: ["Costas", "Bíceps"], cardioMin: 0 },
    5: { groups: ["Pernas", "Panturrilha"], cardioMin: 0 },
    6: { groups: [], cardioMin: 0 },
  },
  // Push/Pull/Legs (6x/semana)
  {
    0: { groups: [], cardioMin: 0 },
    1: { groups: ["Peito", "Ombros", "Tríceps"], cardioMin: 0 },
    2: { groups: ["Costas", "Bíceps"], cardioMin: 0 },
    3: { groups: ["Pernas", "Glúteos", "Panturrilha"], cardioMin: 0 },
    4: { groups: ["Peito", "Ombros", "Tríceps"], cardioMin: 0 },
    5: { groups: ["Costas", "Bíceps"], cardioMin: 0 },
    6: { groups: ["Pernas", "Glúteos"], cardioMin: 0 },
  },
  // Full body (3x/semana) — comum em quem treina pouco/iniciante
  {
    0: { groups: [], cardioMin: 0 },
    1: { groups: ["Peito", "Pernas", "Costas"], cardioMin: 0 },
    2: { groups: [], cardioMin: 20 },
    3: { groups: ["Ombros", "Bíceps", "Tríceps", "Abdômen"], cardioMin: 0 },
    4: { groups: [], cardioMin: 0 },
    5: { groups: ["Pernas", "Glúteos", "Costas"], cardioMin: 0 },
    6: { groups: [], cardioMin: 0 },
  },
  // Bro split (5x/semana)
  {
    0: { groups: [], cardioMin: 0 },
    1: { groups: ["Peito"], cardioMin: 0 },
    2: { groups: ["Costas"], cardioMin: 0 },
    3: { groups: ["Pernas", "Glúteos"], cardioMin: 0 },
    4: { groups: ["Ombros"], cardioMin: 0 },
    5: { groups: ["Bíceps", "Tríceps", "Abdômen"], cardioMin: 0 },
    6: { groups: [], cardioMin: 0 },
  },
];

export function generateSyntheticProfile(
  scenario: Exclude<DebugScenario, "disabled">,
  seed: number,
): Profile {
  const rng = createRng(deriveSeed(seed, `identity:${scenario}`));
  const behavior = PROFILES[scenario];

  const sex: Sex = rng.next() < 0.5 ? "m" : "f";
  const age = Math.round(normalRandom(rng, 30, 9, 18, 65));

  const height =
    sex === "m" ? normalRandom(rng, 178, 8, 160, 198) : normalRandom(rng, 165, 7, 150, 185);

  // %BF varia por sexo + leve influência do cenário (cenários de alta
  // aderência/consistência tendem a %BF mais baixo; poor_adherence/
  // diet_fail tendem a mais alto) — sem nunca ler o Profile real.
  const bfShift =
    scenario === "elite_consistency"
      ? -3
      : scenario === "poor_adherence" || scenario === "diet_fail"
        ? +3
        : 0;
  const currentBodyFat =
    Math.round(
      (sex === "m"
        ? normalRandom(rng, 18 + bfShift, 6, 6, 35)
        : normalRandom(rng, 27 + bfShift, 6, 14, 42)) * 10,
    ) / 10;

  // Peso a partir de altura + %BF via IMC plausível (não ruído puro) —
  // gera corpos fisiologicamente coerentes em vez de peso solto no ar.
  const bmi = normalRandom(rng, sex === "m" ? 24.5 : 22.5, 3, 17, 34);
  const weight = Math.round(bmi * (height / 100) ** 2 * 10) / 10;

  const activityOpts: Activity[] = ["sed", "leve", "mod", "alto", "atleta"];
  // Usa trainingConsistency do behavior profile pra inclinar a escolha
  // de nível de atividade (pessoa "elite" tende a treinar mais).
  const activityIdx = Math.min(
    activityOpts.length - 1,
    Math.max(
      0,
      Math.round(
        behavior.trainingConsistency * (activityOpts.length - 1) + normalRandom(rng, 0, 0.6, -1, 1),
      ),
    ),
  );
  const activity = activityOpts[activityIdx];

  const goalOpts: Goal[] = ["cut", "manter", "bulk"];
  // Cenários com objetivo fisiológico definido recebem goal fixo:
  //   elite_consistency → manter (TDEE neutro = EA adequada com kcalRatio 1.05)
  //   diet_fail → bulk (superávit + proteína baixa é a contradição do cenário)
  //   low_ea → cut (déficit intencional)
  //   contradictory → cut (peso cai apesar do "superávit" reportado)
  // Os demais ficam aleatórios.
  const goal: Goal =
    scenario === "elite_consistency"
      ? "manter"
      : scenario === "diet_fail"
        ? "bulk"
        : scenario === "low_ea"
          ? "cut"
          : scenario === "contradictory"
            ? "cut"
            : goalOpts[Math.floor(rng.next() * goalOpts.length)];

  const targetWeight =
    Math.round((goal === "cut" ? weight * 0.92 : goal === "bulk" ? weight * 1.06 : weight) * 10) /
    10;
  const targetBodyFat =
    Math.round(
      Math.max(6, currentBodyFat + (goal === "cut" ? -4 : goal === "bulk" ? 1 : -1)) * 10,
    ) / 10;

  // elite_consistency → PPL 6x (índice 1): mais dias de treino, coerente com
  // trainingConsistency=1.0 e o cenário de atleta de alta consistência.
  // sleep_deprived → Upper/Lower 4x (índice 0): volume alto sem overdoing splits.
  // contradictory → Bro split 5x (índice 3): volume elevado para estresar MRV.
  // Os demais ficam aleatórios entre os 4 templates.
  const scheduleIdx =
    scenario === "elite_consistency"
      ? 1
      : scenario === "sleep_deprived"
        ? 0
        : scenario === "contradictory"
          ? 3
          : Math.floor(rng.next() * SCHEDULE_TEMPLATES.length);
  const weeklySchedule = SCHEDULE_TEMPLATES[scheduleIdx];

  return {
    weight,
    height: Math.round(height),
    age,
    sex,
    activity,
    goal,
    targetWeight,
    targetBodyFat,
    currentBodyFat,
    weeklySchedule,
    // Perfil sintético é sempre "avançado": o objetivo de um cenário de debug
    // é estressar a maior superfície possível do app (todas as abas/telas
    // gateadas por experienceLevel), não simular o onboarding de um usuário
    // real iniciante. Sem isso, o fallback "iniciante" de useExperienceLevel()
    // (pensado pra usuário real migrando sem o campo) escondia Volume,
    // Protocolos, Insights fisiológicos, RED-S etc. nos cenários sintéticos.
    experienceLevel: "avancado",
  };
}

// ── Exercise pool para treinos sintéticos ─────────────────

// IDs reais do catálogo (EXERCISES em today-store.ts) — essencial para que
// findExercise() resolva o grupo corretamente no app real. IDs inventados
// (ex: "e1-0") sempre caem no fallback "Outro" no Decision Engine.
const EXERCISE_POOL = [
  { id: "e1", group: "Peito" }, // Supino reto
  { id: "e2", group: "Peito" }, // Supino inclinado
  { id: "e3", group: "Peito" }, // Crucifixo
  { id: "e24", group: "Peito" }, // Supino declinado
  { id: "e4", group: "Pernas" }, // Agachamento livre
  { id: "e5", group: "Pernas" }, // Leg press
  { id: "e16", group: "Pernas" }, // Stiff
  { id: "e17", group: "Pernas" }, // Avanço
  { id: "e6", group: "Costas" }, // Levantamento terra
  { id: "e7", group: "Costas" }, // Barra fixa
  { id: "e8", group: "Costas" }, // Remada curvada
  { id: "e36", group: "Costas" }, // Remada baixa com barra V
  { id: "e9", group: "Ombros" }, // Desenvolvimento
  { id: "e10", group: "Ombros" }, // Elevação lateral
  { id: "e31", group: "Ombros" }, // Elevação frontal
  { id: "e11", group: "Bíceps" }, // Rosca direta
  { id: "e18", group: "Bíceps" }, // Rosca martelo
  { id: "e12", group: "Tríceps" }, // Tríceps pulley
  { id: "e19", group: "Tríceps" }, // Tríceps testa
  { id: "e27", group: "Tríceps" }, // Extensão de tríceps
  { id: "e13", group: "Abdômen" }, // Crunch abdominal
  { id: "e14", group: "Abdômen" }, // Elevação de pernas
  { id: "e15", group: "Abdômen" }, // Prancha
  { id: "e20", group: "Panturrilha" }, // Panturrilha no Smith
  { id: "e20", group: "Trapézio" }, // Encolhimento de ombros
  { id: "e21", group: "Glúteos" }, // Hip thrust
  { id: "e22", group: "Glúteos" }, // Agachamento sumô
  { id: "e23", group: "Glúteos" }, // Cadeira abdutora
  { id: "e42", group: "Antebraço" }, // Rosca de punho
];

// Mapeia grupos do weeklySchedule (que usa "Glúteo" singular, etc.)
// para os grupos reais do catálogo (EXERCISES.group).
const SCHEDULE_GROUP_ALIAS: Record<string, string> = {
  Glúteo: "Glúteos",
};

// ── Gerador principal ─────────────────────────────────────

export type SyntheticDataset = {
  /** Identidade sintética (peso, altura, idade, sexo, %BF, objetivo,
   *  schedule) gerada por generateSyntheticProfile(scenario, seed) —
   *  NÃO é o perfil real do usuário. Usada pelo debugStore para
   *  sobrescrever state.profile em memória enquanto o debug está
   *  ativo, e restaurada ao desativar/limpar o debug. */
  profile: Profile;
  wellness: DailyWellness[];
  sessions: SessionEntry[];
  weightLogs: WeightLog[];
  meals: MealEntry[];
  cardioSessions: CardioSession[];
  dailyActivities: DailyActivity[];
  water: Record<string, number>;
  checks: CheckItem[];
  measurements: MeasurementEntry[];
  bodyFatRegions: BodyFatRegionEntry[];
};

/**
 * Gera N dias de dados sintéticos a partir de um seed determinístico.
 *
 * @param scenario - perfil de comportamento
 * @param days     - quantidade de dias a gerar (30 ou 90)
 * @param seed     - semente para reprodutibilidade
 *
 * A identidade física (peso, altura, idade, sexo, %BF, objetivo,
 * schedule) é gerada internamente por generateSyntheticProfile —
 * uma pessoa sintética diferente a cada (scenario, seed), nunca o
 * Profile real do usuário. As metas de kcal/proteína/água do dataset
 * são ancoradas em calcTargets(identity), para que o dataset
 * sintético e o motor de decisão usem os mesmos números entre si.
 */
export function generateSyntheticData(
  scenario: Exclude<DebugScenario, "disabled">,
  days: number,
  seed: number,
): SyntheticDataset {
  const profile = PROFILES[scenario];
  const identity = generateSyntheticProfile(scenario, seed);
  const rng = createRng(seed);
  const targets = calcTargets(identity);

  // Âncoras físicas da pessoa SINTÉTICA — vêm da identidade gerada
  // por seed, nunca do perfil real do usuário.
  const kcalMean = Math.round(targets.kcal * profile.kcalAdherenceRatio);
  const protMean = Math.round(targets.prot * profile.proteinAdherenceRatio);
  const waterTargetMl = targets.water;

  const wellness: DailyWellness[] = [];
  const sessions: SessionEntry[] = [];
  const weightLogs: WeightLog[] = [];
  const meals: MealEntry[] = [];
  const cardioSessions: CardioSession[] = [];
  const dailyActivities: DailyActivity[] = [];
  const water: Record<string, number> = {};
  const checks: CheckItem[] = [];

  // Markov state — valor "ontem" para cada sinal
  let prevSleep = profile.sleepMean;
  let prevStress = profile.stressBase;
  let prevSoreness = profile.sorenessBase;
  let prevEnergy = profile.energyBase;
  let prevWeight = identity.weight;

  const now = new Date();
  const α = profile.markovMemory;

  for (let d = days - 1; d >= 0; d--) {
    const date = new Date(now);
    date.setDate(date.getDate() - d);
    const dateStr = date.toISOString().slice(0, 10);
    const dow = date.getDay(); // 0=dom, 6=sab

    // ── Distribuição normal com memória Markoviana ────────
    const rawSleep = normalRandom(rng, profile.sleepMean, profile.sleepSd, 3.5, 11);
    const rawStress = normalRandom(rng, profile.stressBase, 0.8, 1, 5);
    const rawSoreness = normalRandom(rng, profile.sorenessBase, 0.9, 1, 5);
    const rawEnergy = normalRandom(rng, profile.energyBase, 0.8, 1, 5);

    // Estado de hoje = α × ontem + (1-α) × sample aleatório
    const sleep = α * prevSleep + (1 - α) * rawSleep;
    const stress = α * prevStress + (1 - α) * rawStress;
    const soreness = α * prevSoreness + (1 - α) * rawSoreness;
    const energy = α * prevEnergy + (1 - α) * rawEnergy;

    // Efeito fisiológico: sono ruim → mais fadiga amanhã
    prevSleep = sleep;
    prevStress = stress + (sleep < 6 ? 0.4 : sleep > 8 ? -0.2 : 0);
    prevSoreness = soreness;
    prevEnergy = energy - (stress > 3.5 ? 0.3 : 0);
    prevWeight +=
      normalRandom(rng, 0, profile.weightSd * 0.3, -0.5, 0.5) + profile.weightDriftKgPerDay;

    // ── Wellness ──────────────────────────────────────────
    if (rng.next() > profile.wellnessMissChance) {
      const hasHRV = scenario === "elite_consistency" && rng.next() > 0.3;
      const hasRHR = rng.next() > 0.6;
      wellness.push({
        date: dateStr,
        sleepHours: Math.round(sleep * 10) / 10,
        sleepQuality: clampLevel(sleep >= 8 ? 4.5 : sleep >= 6.5 ? 3.5 : 2),
        stress: clampLevel(stress),
        soreness: clampLevel(soreness),
        energy: clampLevel(energy),
        mood: clampLevel(energy - stress * 0.3 + 2.5),
        motivation: clampLevel(energy - soreness * 0.2 + 2),
        appetite: clampLevel(3 + (energy - 3) * 0.4),
        restingHR: hasRHR
          ? Math.round(60 + (stress - 2) * 3 + normalRandom(rng, 0, 2, -5, 5))
          : undefined,
        hrv_ms: hasHRV
          ? Math.round(45 + (5 - stress) * 5 + normalRandom(rng, 0, 5, -10, 15))
          : undefined,
      });
    }

    // ── Treinos — baseado no weeklySchedule da identidade sintética ─
    // Se o schedule define grupos para o dia da semana, é candidato
    // a treino. dow=0 (domingo) pode ser dia de treino se o schedule
    // assim definir (ex.: elite_consistency treina seg–sáb).
    const scheduleGroupsRaw: string[] =
      identity?.weeklySchedule?.[dow as keyof typeof identity.weeklySchedule]?.groups ?? [];
    const isTrainingDay = scheduleGroupsRaw.length > 0;
    const trains = isTrainingDay && rng.next() < profile.trainingConsistency;

    if (trains) {
      // Reutiliza scheduleGroupsRaw já computado acima.
      const scheduleGroups = scheduleGroupsRaw.map((g) => SCHEDULE_GROUP_ALIAS[g] ?? g);

      // Monta o pool do dia cobrindo TODOS os grupos do schedule, usando
      // exercícios REAIS e distintos do catálogo (findExercise precisa
      // resolver o ID, ou o Decision Engine cai no fallback "Outro").
      let exPool: typeof EXERCISE_POOL;
      if (scheduleGroups.length > 0) {
        const targetTotal = Math.max(
          scheduleGroups.length,
          Math.round(normalRandom(rng, profile.exercisesPerSession, 1, 2, 10)),
        );
        const perGroup = Math.max(1, Math.round(targetTotal / scheduleGroups.length));
        exPool = [];
        for (const group of scheduleGroups) {
          const candidates = EXERCISE_POOL.filter((e) => e.group === group);
          if (candidates.length === 0) continue;
          // Pega até perGroup exercícios DISTINTOS reais desse grupo
          // (repete do início se o catálogo local tiver menos opções).
          for (let rep = 0; rep < perGroup; rep++) {
            exPool.push(candidates[rep % candidates.length]);
          }
        }
      } else {
        // Dia sem schedule (ou descanso forçado a treinar) — pool aleatório
        const nEx = Math.max(
          2,
          Math.round(normalRandom(rng, profile.exercisesPerSession, 1, 2, 8)),
        );
        exPool = [...EXERCISE_POOL].sort(() => rng.next() - 0.5).slice(0, nEx);
      }
      let sRPE = 0;
      let sessionKcal = 0;
      for (const ex of exPool) {
        const nSets = Math.max(1, Math.round(normalRandom(rng, profile.setsPerSession, 0.8, 1, 7)));
        const rir = Math.max(
          0,
          Math.round(normalRandom(rng, 2 + (soreness - 2.5) * 0.4, 0.8, 0, 5)),
        );
        const reps = Math.round(normalRandom(rng, 10, 2, 4, 20));
        // Progressão de carga: parte de 60kg e sobe ~0.15kg/dia com ruído controlado.
        // Atletas mais consistentes (alta trainingConsistency) têm progressão mais estável.
        const daysPassed = days - d;
        const progressBase = 60 + daysPassed * 0.15 * profile.trainingConsistency;
        const noiseSd = profile.trainingConsistency >= 0.9 ? 4 : 14;
        const carga = Math.max(10, Math.round(normalRandom(rng, progressBase, noiseSd, 10, 200)));
        const rpe = Math.max(5, Math.min(10, 10 - rir));
        sRPE += rpe;
        sessionKcal += carga * reps * nSets * 0.001 * 0.5;
        sessions.push({
          id: `dbg-${dateStr}-${ex.id}`,
          date: dateStr,
          exerciseId: ex.id,
          carga,
          reps,
          series: nSets,
          rir,
          rpe,
          kcalBurned: Math.round(sessionKcal),
        });
      }
      dailyActivities.push({
        date: dateStr,
        trained: true,
        cardio: "none",
        sRPE: Math.round((sRPE / Math.max(1, exPool.length)) * 45),
        steps: Math.round(normalRandom(rng, 8000, 2000, 2000, 20000)),
      } as DailyActivity);
    } else {
      dailyActivities.push({
        date: dateStr,
        trained: false,
        cardio: "none",
        steps: Math.round(normalRandom(rng, 5000, 2000, 500, 15000)),
      } as DailyActivity);
    }

    // ── Cardio ────────────────────────────────────────────
    const doCardio = !trains && rng.next() < profile.cardioSessionsPerWeek / 7;
    if (doCardio) {
      const mins = Math.round(normalRandom(rng, 30, 10, 15, 60));
      cardioSessions.push({
        id: `dbg-cardio-${dateStr}`,
        date: dateStr,
        zone: (rng.next() < 0.6 ? "z2" : "z3") as CardioSession["zone"],
        goal: "endurance" as CardioSession["goal"],
        durationMin: mins,
        kcalBurned: Math.round(mins * 6),
        avgHR: Math.round(normalRandom(rng, 135, 10, 110, 170)),
        notes: undefined,
      } as CardioSession);
    }

    // ── Peso ──────────────────────────────────────────────
    if (rng.next() > profile.weightMissChance) {
      weightLogs.push({
        id: `dbg-w-${dateStr}`,
        date: dateStr,
        weight: Math.round(prevWeight * 10) / 10,
      });
    }

    // ── Refeições (café, almoço, jantar) ─────────────────
    // Gera 3 entradas por dia para que mealsByDate >= 3 no
    // buildDailyFlags — reflete registro realista e garante
    // que o streak de refeições seja computado corretamente.
    // O total diário (kcal/prot) é distribuído entre as 3
    // refeições com pesos fixos (25% / 40% / 35%).
    if (rng.next() > profile.mealsMissChance) {
      const kcalTotal = Math.round(normalRandom(rng, kcalMean, kcalMean * 0.15, 800, 5000));
      const protTotal = Math.round(normalRandom(rng, protMean, protMean * 0.2, 30, 350));
      const gordTotal = Math.round(normalRandom(rng, 60, 12, 20, 120));

      const mealDefs: Array<{ slot: MealEntry["meal"]; kw: number; pw: number; gw: number }> = [
        { slot: "cafe", kw: 0.25, pw: 0.25, gw: 0.25 },
        { slot: "almoco", kw: 0.4, pw: 0.4, gw: 0.4 },
        { slot: "jantar", kw: 0.35, pw: 0.35, gw: 0.35 },
      ];

      for (const def of mealDefs) {
        const kcal = Math.round(kcalTotal * def.kw);
        const prot = Math.round(protTotal * def.pw);
        const gord = Math.round(gordTotal * def.gw);
        const carb = Math.max(0, Math.round((kcal - prot * 4 - gord * 9) / 4));
        meals.push({
          id: `dbg-m-${dateStr}-${def.slot}`,
          date: dateStr,
          meal: def.slot,
          foodId: "dbg-generic",
          grams: Math.round(300 * def.kw),
          kcal,
          prot,
          carb,
          gord,
        });
      }
    }

    // ── Água ──────────────────────────────────────────────
    // Meta = calcTargets(identity).water — identidade sintética,
    // garante consistência com o relatório/engine para essa "pessoa".
    let waterMl = 0;
    if (rng.next() > profile.waterMissChance) {
      const waterSdRatio = profile.waterSdRatio ?? 0.15;
      waterMl = Math.max(
        0,
        Math.round(
          normalRandom(
            rng,
            waterTargetMl * profile.waterAdherence,
            waterTargetMl * waterSdRatio,
            0,
            waterTargetMl * 1.4,
          ) / 50,
        ) * 50,
      );
      water[dateStr] = waterMl;
    }

    // ── Checklist diário ──────────────────────────────────
    // Ordem replica DEFAULT_CHECKS: [água, creatina, sono, mobilidade].
    // O label "Beber 3L de água" é só o texto do hábito — o alvo real
    // de hidratação é individual (waterTargetMl = calcTargets(identity).water,
    // baseado em peso/altura/sexo/atividade dessa pessoa sintética).
    // Usar 3000ml fixo aqui fazia o check nunca bater para identidades
    // com meta pessoal abaixo de 3L (a maioria, sobretudo mulheres/corpos
    // mais leves), mesmo com waterAdherence >= 1.0.
    const doneFlags = [
      waterMl >= waterTargetMl, // Beber 3L de água (meta pessoal, não 3000 fixo)
      rng.next() < profile.checksAdherence, // Tomar creatina (5 g)
      sleep >= 7, // Dormir 7h+
      rng.next() < profile.checksAdherence * (profile.mobilityAdherenceRatio ?? 0.8), // 10min de mobilidade
    ];
    DEFAULT_CHECKS.forEach((label, i) => {
      checks.push({
        id: `dbg-c-${dateStr}-${i}`,
        label,
        done: doneFlags[i] ?? false,
        date: dateStr,
      });
    });
  }

  // ── Medidas corporais (mensais) ───────────────────────────────────
  // Gera ~3 snapshots ao longo dos 90 dias (início, meio, fim).
  // Valores baseados no peso/altura/sexo da identidade SINTÉTICA
  // (não mais do behavior profile — esses campos não existem nele).
  const measurements: MeasurementEntry[] = [];
  const bodyFatRegions: BodyFatRegionEntry[] = [];

  const snapDays = days <= 30 ? [days - 1] : [days - 1, Math.round(days / 2), 0];
  const baseWeight = identity.weight;
  const baseBf = identity.currentBodyFat ?? 17;

  for (const daysBack of snapDays) {
    const snapDate = new Date(now);
    snapDate.setDate(snapDate.getDate() - daysBack);
    const dateStr = snapDate.toISOString().split("T")[0];

    // Peso nesse ponto — interpola a partir do histórico de peso
    const snapWeight = weightLogs.find((w) => w.date === dateStr)?.weight ?? baseWeight;
    const bmi = snapWeight / (identity.height / 100) ** 2;

    // Estimativas antropométricas a partir do peso e IMC (homens, fórmulas empíricas)
    const isMale = identity.sex === "m";
    const cintura = Math.round((isMale ? 37 + (bmi - 22) * 1.8 : 68 + (bmi - 22) * 1.5) * 10) / 10;
    const quadril = Math.round((cintura + (isMale ? 5 : 12)) * 10) / 10;
    const peito = Math.round((cintura + (isMale ? 12 : 4)) * 10) / 10;
    const biceps =
      Math.round((isMale ? 33 + (snapWeight - 60) * 0.3 : 28 + (snapWeight - 55) * 0.2) * 10) / 10;
    const coxa =
      Math.round((isMale ? 52 + (snapWeight - 60) * 0.4 : 56 + (snapWeight - 55) * 0.4) * 10) / 10;
    const panturrilha =
      Math.round((isMale ? 36 + (snapWeight - 60) * 0.2 : 34 + (snapWeight - 55) * 0.2) * 10) / 10;

    const keys: [string, number][] = [
      ["cintura", cintura],
      ["quadril", quadril],
      ["peito", peito],
      ["biceps_d", biceps],
      ["coxa_d", coxa],
      ["panturrilha_d", panturrilha],
    ];
    for (const [key, cm] of keys) {
      measurements.push({
        id: `dbg-m-${dateStr}-${key}`,
        date: dateStr,
        key: key as MeasurementEntry["key"],
        cm,
      });
    }

    // %BF por região (estimativa simples)
    const bfAdj = baseBf + (daysBack === 0 ? 0 : daysBack === snapDays[1] ? 0.3 : 0.6);
    for (const region of [
      "abdominal",
      "suprailiaco",
      "triceps",
    ] as BodyFatRegionEntry["region"][]) {
      bodyFatRegions.push({
        id: `dbg-bf-${dateStr}-${region}`,
        date: dateStr,
        region,
        value: Math.round(bfAdj * 10) / 10,
        isMm: false,
      });
    }
  }

  return {
    profile: identity,
    wellness,
    sessions,
    weightLogs,
    meals,
    cardioSessions,
    dailyActivities,
    water,
    checks,
    measurements,
    bodyFatRegions,
  };
}
