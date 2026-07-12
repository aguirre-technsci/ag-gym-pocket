// ============================================================
// useDecisionEngine — orquestrador de composição do AG Pocket
//
// Este arquivo NÃO contém lógica de negócio.
// Toda lógica vive em src/domain/. Este hook:
//   1. Lê dados do store (useSyncExternalStore)
//   2. Chama funções puras de domínio em sequência
//   3. Monta o objeto `signals` para o orchestrator
//   4. Retorna o resultado para os componentes de UI
//
// ── Arquitetura de 5 camadas ─────────────────────────────
//
//   Camada 1 — Raw Signals (store → hooks)
//     useWellness, useSessions, useWeightLogs, useMeals…
//
//   Camada 2 — Derived Metrics (domain puro)
//     adaptiveRecoveryScore  → recovery + recoveryConf
//     adaptiveReadinessScore → readiness + readinessConf
//     calcAdaptiveTDEE       → tdee + tdeeConf
//     calcAerobicBase        → aerobicBase (confidence própria)
//     calcSleepDebt          → sleepDebt (confidence própria)
//     calcACWR               → acwr
//     systemicFatigueLong.   → systemicFatigue
//
//   Camada 3 — Confidence Propagation (cadeia explícita)
//     aerobicBase.confidence
//       └→ forecastAerobicConf → recoveryForecast.confidence
//     recoveryConf.confidence
//       └→ readinessConf.confidence
//         └→ orchestrate(signals).overallConfidence
//     sleepDebt.confidence
//       └→ forecastSleepConf → recoveryForecast.confidence
//     systemicFatigue.insufficientHistory
//       └→ forecastFatigueConf → recoveryForecast.confidence
//
//   Camada 4 — Decision (domain/orchestrator)
//     orchestrate(signals) → recommendations, trainingAction,
//                            headline, conflicts, dayType
//
//   Camada 5 — UX Interpretation (componentes)
//     SystemicState · DecisionPanel · SugestaoProgressao
//     HeroStatus · InsightsBody · TendenciasBody
//
// ── Regra de pureza ──────────────────────────────────────
//   domain/ nunca importa React, Zustand, Dexie ou stores.
//   Toda injeção de dependência via parâmetro (Resolver Pattern).
// ============================================================

import { useMemo } from "react";
import {
  useWellness,
  useSessions,
  useWeightLogs,
  useMeals,
  useProfile,
  useDailyActivity,
  calcTargets,
  sumMacros,
  todayStr,
  avgDailyKcal,
  findExercise,
  useMeasurements,
  useCardioSessions,
  useWaterMap,
} from "@/lib/today-store";
import type {
  Profile,
  SessionEntry,
  WeightLog,
  MealEntry,
  DailyActivity,
  MeasurementEntry,
  CardioSession,
} from "@/lib/today-store";
import type { DailyWellness } from "@/domain/recovery";

import { adaptiveRecoveryScore } from "@/domain/recovery/adaptiveRecoveryScore";
import { adaptiveReadinessScore } from "@/domain/recovery/adaptiveReadinessScore";
import { calcACWR } from "@/domain/fatigue/acwr";
import { deloadMulti } from "@/domain/fatigue";
import { systemicFatigueLongitudinal } from "@/domain/fatigue/systemicFatigueLongitudinal";
import { calcOvertTrainingRisk } from "@/domain/fatigue/overtTrainingRisk";
import { evaluateStrategyEligibility } from "@/domain/training-strategy";
import { calcSessionERS } from "@/domain/training/effectiveReps";
import {
  calcSleepDebt,
  calcRecoveryCapacity,
  calcAerobicBase,
  calcRecoveryForecast,
} from "@/domain/recovery/recoveryCapacity";
import { calcRecompositionProbability } from "@/domain/composition/recompositionProbability";
import { e1RMEpley } from "@/domain/training";
import { strengthIndexByGroup, isHardSet, dynamicMRVAll } from "@/domain/training";
import { computeEA, volumeLoadTrainingKcal } from "@/domain/physiology";
import { calcAdaptiveTDEE } from "@/domain/physiology/adaptiveTDEE";
import { CARDIO_KCAL } from "@/domain/activity";
import { classifyPhase } from "@/domain/composition/phaseClassifier";
import { detectRecomposition } from "@/domain/composition/navyMethod";
import { inferComposition } from "@/domain/composition/compositionInference";
import { weightTrend, linearSlope } from "@/domain/statistics";
import { buildDailyFlags, categoryStreaks } from "@/domain/adherence";
import {
  recoveryConfidence,
  readinessConfidence,
  tdeeConfidence,
  compositionConfidence,
} from "@/domain/confidence";
import { orchestrate } from "@/domain/orchestrator";
import type { OrchestratorSignals, SignalConfidence } from "@/domain/orchestrator";
import { calcMaturityLevel, type DataCounts } from "@/domain/shared/dataMaturity";
import {
  cardioCapacityScore,
  cardioBalanceScore,
  recoveryCardioIndex,
  cardioFatigueDelta,
} from "@/domain/cardio";

export type DecisionEngineResult = {
  recovery: ReturnType<typeof adaptiveRecoveryScore>;
  recoveryConf: ReturnType<typeof recoveryConfidence>;
  readiness: ReturnType<typeof adaptiveReadinessScore>;
  readinessConf: ReturnType<typeof readinessConfidence>;
  tdee: ReturnType<typeof calcAdaptiveTDEE>;
  tdeeConf: ReturnType<typeof tdeeConfidence>;
  ea: ReturnType<typeof computeEA>;
  phase: ReturnType<typeof classifyPhase>;
  compositionInference: ReturnType<typeof inferComposition>;
  compositionConf: ReturnType<typeof compositionConfidence>;
  recompSignal: ReturnType<typeof detectRecomposition>;
  recompositionProb: ReturnType<typeof calcRecompositionProbability>;
  waistSlope: number;
  waistSamples: number;
  systemicFatigue: ReturnType<typeof systemicFatigueLongitudinal>;
  sleepDebt: ReturnType<typeof calcSleepDebt>;
  recoveryCapacity: ReturnType<typeof calcRecoveryCapacity>;
  aerobicBase: ReturnType<typeof calcAerobicBase>;
  recoveryForecast: ReturnType<typeof calcRecoveryForecast>;
  strategyEligibility: ReturnType<typeof evaluateStrategyEligibility>;
  sessionERS: ReturnType<typeof calcSessionERS> | null;
  cardioCapacity: ReturnType<typeof cardioCapacityScore>;
  cardioBalance: ReturnType<typeof cardioBalanceScore>;
  cardioRecovery: ReturnType<typeof recoveryCardioIndex>;
  acwr: ReturnType<typeof calcACWR>;
  deload: ReturnType<typeof deloadMulti>;
  weeksSinceDeload: number;
  strengthTrend: "subindo" | "estavel" | "descendo" | "inicial";
  strengthDeltaPct: number;
  overtTrainingRisk: ReturnType<typeof calcOvertTrainingRisk>;
  volumeAboveMRV: string[];
  daysSinceLastSession: number;
  proteinToday: number;
  proteinTarget: number;
  kcalToday: number;
  kcalTarget: number;
  adherenceScore: number;
  streakDays: number;
  /** Nível de maturidade global dos dados do usuário. */
  dataMaturity: import("@/domain/shared/dataMaturity").MaturityLevel;
  /** Contagens brutas para verificação de requisitos. */
  dataCounts: DataCounts;
  decision: ReturnType<typeof orchestrate>;
  /** Scores amortecidos por confiança/overtraining (expostos para UI). */
  dampedRecoveryScore: number;
  dampedReadinessScore: number;
};

/** Entradas puras necessárias para computar o DecisionEngineResult,
 *  sem depender de hooks do React. Usado pelo hook useDecisionEngine
 *  (dados em memória) e pelo gerador de relatórios de debug (dados
 *  sintéticos injetados). */
export type DecisionEngineInputs = {
  profile: Profile;
  wellness: DailyWellness[];
  sessions: SessionEntry[];
  weightLogs: WeightLog[];
  meals: MealEntry[];
  act: DailyActivity;
  measurements: MeasurementEntry[];
  cardioSessions: CardioSession[];
  /** Mapa data→ml de hidratação. Opcional: omitir = sem streak de água. */
  waterMap?: Record<string, number>;
};

/**
 * Núcleo puro do motor de decisão — recebe os dados já carregados
 * (sem hooks) e devolve o mesmo resultado consumido pela UI.
 */
export function computeDecisionEngine(inputs: DecisionEngineInputs): DecisionEngineResult {
  const {
    profile,
    wellness,
    sessions,
    weightLogs,
    meals,
    act,
    measurements,
    cardioSessions,
    waterMap,
  } = inputs;

  const now = Date.now();
  const today = todayStr();
  const targets = calcTargets(profile);

  // ── Janela 7 dias de wellness ────────────────────────
  const last7Wellness = wellness.filter((w) => now - new Date(w.date).getTime() <= 7 * 86_400_000);

  // ── Recovery adaptativo ──────────────────────────────
  const recovery = adaptiveRecoveryScore(last7Wellness, wellness);

  const sleepHrs = last7Wellness.map((w) => w.sleepHours).filter(Boolean);
  const sleepMean = sleepHrs.length ? sleepHrs.reduce((a, b) => a + b, 0) / sleepHrs.length : 0;
  const sleepConsistency =
    sleepHrs.length >= 2
      ? Math.sqrt(
          sleepHrs.map((h) => (h - sleepMean) ** 2).reduce((a, b) => a + b, 0) / sleepHrs.length,
        )
      : 2;

  const rhrBaseline = (() => {
    const rhrVals = wellness.map((w) => w.restingHR).filter((v): v is number => !!v);
    return rhrVals.length >= 5 ? rhrVals.reduce((a, b) => a + b, 0) / rhrVals.length : undefined;
  })();

  const recoveryConf = recoveryConfidence({
    wellnessSamples7d: last7Wellness.length,
    hasHRV: last7Wellness.some((w) => w.hrv_ms != null),
    hasRHR: last7Wellness.some((w) => w.restingHR != null),
    hasSleepHours: last7Wellness.some((w) => w.sleepHours > 0),
    baselineDays: wellness.length,
    sleepConsistency,
  });

  // ── Readiness adaptativo ─────────────────────────────
  const readiness = adaptiveReadinessScore(recovery, sessions);

  const strengthSessions14d = sessions.filter(
    (s) => now - new Date(s.date).getTime() <= 14 * 86_400_000,
  ).length;

  const acwrHistoryDays =
    sessions.length > 0
      ? Math.round(
          (now -
            new Date(
              sessions.slice().sort((a, b) => a.date.localeCompare(b.date))[0].date,
            ).getTime()) /
            86_400_000,
        )
      : 0;

  const readinessConf = readinessConfidence({
    recoverySamples: last7Wellness.length,
    strengthSessions14d,
    acwrHistoryDays,
    recoveryConfidence: recoveryConf.confidence,
  });

  // ── TDEE adaptativo (3 camadas) ──────────────────────
  const tdee = calcAdaptiveTDEE(targets.tdee, weightLogs, meals);

  const tdeeConf = tdeeConfidence({
    mealDays: tdee.dataDays,
    weightLogs: weightLogs.length,
    windowDays: 28,
    layer: tdee.layer,
    metabolicAdaptationKcal: tdee.metabolicAdaptation,
  });

  // ── Energy Availability ──────────────────────────────
  const todayMacros = sumMacros(meals.filter((m) => m.date === today));
  const bf = profile.currentBodyFat ?? (profile.sex === "m" ? 18 : 26);
  const lbm = profile.weight * (1 - bf / 100);
  const cardioKcalToday = CARDIO_KCAL[act.cardio];
  const trainKcalToday = volumeLoadTrainingKcal(sessions.filter((s) => s.date === today));

  const ea = computeEA({
    intakeKcal: todayMacros.kcal || avgDailyKcal(meals, 7),
    exerciseKcal: cardioKcalToday + trainKcalToday,
    lbmKg: lbm,
  });

  // ── ACWR ─────────────────────────────────────────────
  const acwr = calcACWR(sessions);

  // ── Fadiga sistêmica longitudinal ────────────────────
  const systemicFatigue = systemicFatigueLongitudinal(sessions, wellness);

  // ── Cardio — scores fisiológicos ─────────────────────
  // (calculado aqui para que adjustedFatigueScore esteja disponível abaixo)
  const cardioCapacity = cardioCapacityScore(cardioSessions, 28);

  const weeklyHardSets = sessions
    .filter((s) => now - new Date(s.date).getTime() <= 7 * 86_400_000 && isHardSet(s))
    .reduce((a, s) => a + s.series, 0);
  const weeklySteps = act.steps ? act.steps * 7 : 0;

  // Histórico semanal de hard sets para normalização longitudinal
  // do cardioBalanceScore (EWMA + z-score individual, Foster 1998)
  const historicalWeeklySets = Array.from({ length: 8 }, (_, w) => {
    const wStart = now - (w + 1) * 7 * 86_400_000;
    const wEnd = now - w * 7 * 86_400_000;
    return sessions
      .filter((s) => {
        const t = new Date(s.date).getTime();
        return t >= wStart && t < wEnd && isHardSet(s);
      })
      .reduce((a, s) => a + s.series, 0);
  }).reverse(); // mais antigo primeiro

  const cardioBalance = cardioBalanceScore({
    weeklyTrainingSets: weeklyHardSets,
    weeklyCardioMin: cardioCapacity.weeklyMinutes,
    rhr: wellness.find((w) => w.restingHR != null)?.restingHR,
    rhrBaseline,
    weeklySteps,
    historicalWeeklySets,
  });

  const cardioDelta = cardioFatigueDelta(cardioSessions, 7);
  const adjustedFatigueScore = Math.max(0, Math.min(100, systemicFatigue.score + cardioDelta));
  const adjustedFatigueState: typeof systemicFatigue.state =
    adjustedFatigueScore >= 80
      ? "critical"
      : adjustedFatigueScore >= 60
        ? "high"
        : adjustedFatigueScore >= 35
          ? "moderate"
          : "low";

  // ── Sleep Debt Engine (RFC 4) ─────────────────────────
  const sleepDebt = calcSleepDebt(wellness, adjustedFatigueScore > 60, profile.age ?? 30);

  // Nutrition score para Recovery Capacity
  const proteinAdherence =
    targets.prot > 0
      ? Math.min(
          1,
          sumMacros(meals.filter((m) => now - new Date(m.date).getTime() <= 7 * 86_400_000)).prot /
            7 /
            targets.prot,
        )
      : 0.5;
  const nutritionScore = Math.round(proteinAdherence * 100);

  const avgStress =
    last7Wellness.length > 0
      ? last7Wellness.reduce((a, w) => a + (w.stress ?? 3), 0) / last7Wellness.length
      : 3;
  const stressScore = Math.round(((5 - avgStress) / 4) * 100);

  // ── Aerobic Base Engine (RFC 4) ──────────────────────
  const rhrValue = wellness.find((w) => w.restingHR != null)?.restingHR;
  const aerobicBase = calcAerobicBase({
    rhr: rhrValue,
    weeklyCardioMin: cardioCapacity.weeklyMinutes,
    zone2Min: cardioCapacity.zone2Minutes,
    age: profile.age ?? 35,
  });

  // ── Recovery Capacity Engine (RFC 4) ─────────────────
  const recoveryCapacity = calcRecoveryCapacity({
    sleepScore: sleepDebt.score,
    readinessScore: readiness.score,
    nutritionScore,
    stressScore,
    fatigueScore: adjustedFatigueScore,
    aerobicCapacityScore: aerobicBase.score,
  });

  // ── Recovery Forecast Engine (RFC 4) ─────────────────
  const trainingLoad = sessions
    .filter((s) => now - new Date(s.date).getTime() <= 2 * 86_400_000)
    .reduce((acc, s) => acc + s.carga * s.reps * s.series * 0.001, 0);

  // Confiançaa individuais propagadas para o modelo experimental
  const forecastFatigueConf = systemicFatigue.insufficientHistory ? 0.55 : 0.75;
  const forecastSleepConf = sleepDebt.confidence;
  const forecastAerobicConf = aerobicBase.confidence;

  const recoveryForecast = calcRecoveryForecast({
    trainingLoad,
    systemicFatigueScore: adjustedFatigueScore,
    sleepDebtHours: sleepDebt.debtHours,
    aerobicAmplifier: aerobicBase.recoveryAmplifier,
    inputConfidences: {
      fatigue: forecastFatigueConf,
      sleep: forecastSleepConf,
      aerobic: forecastAerobicConf,
    },
  });

  // ── Training Strategy Framework (RFC 1) ──────────────
  const strategyEligibility = evaluateStrategyEligibility(profile.trainingStrategy ?? "standard", {
    readinessScore: readiness.score,
    recoveryScore: recovery.score,
    systemicFatigueScore: adjustedFatigueScore,
    recoveryCapacityScore: recoveryCapacity.score,
  });

  // ── Session ERS — últimas sessões (RFC 2) ─────────────
  const todaySessions = sessions.filter((s) => s.date === today);
  let sessionERS = null;
  if (todaySessions.length > 0) {
    const e1rmByEx = new Map<string, number>();
    const byEx = new Map<string, typeof todaySessions>();
    todaySessions.forEach((s) => {
      const arr = byEx.get(s.exerciseId) ?? [];
      arr.push(s);
      byEx.set(s.exerciseId, arr);
    });
    byEx.forEach((sets, exId) => {
      const best = sets.reduce((a, b) =>
        e1RMEpley(b.carga, b.reps) > e1RMEpley(a.carga, a.reps) ? b : a,
      );
      e1rmByEx.set(exId, e1RMEpley(best.carga, best.reps));
    });
    const totalMin = todaySessions.reduce((a, s) => a + (s.durationSec ?? 60) / 60, 0);
    sessionERS = calcSessionERS(todaySessions, e1rmByEx, Math.max(1, totalMin));
  }

  const cardioRecovery = recoveryCardioIndex(cardioSessions, {
    systemicFatigueState: adjustedFatigueState,
    readinessScore: readiness.score,
    recoveryScore: recovery.score,
    sleepAvgHours: sleepMean,
  });

  // ── Deload multi-marcador ────────────────────────────
  const deload = deloadMulti(sessions, wellness, weightLogs, findExercise);

  // Semanas consecutivas de treino sem deload estrutural
  const weeksSinceDeload = (() => {
    let weeks = 0;
    for (let w = 0; w < 20; w++) {
      const wStart = now - (w + 1) * 7 * 86_400_000;
      const wEnd = now - w * 7 * 86_400_000;
      const hasLoad = sessions.some((s) => {
        const t = new Date(s.date).getTime();
        return t >= wStart && t < wEnd;
      });
      if (!hasLoad) break;
      weeks++;
    }
    return weeks;
  })();

  // ── Força: tendência e delta médio ───────────────────
  const strengthIndex = strengthIndexByGroup(sessions, findExercise, { recentDays: 21 });
  const validStrength = strengthIndex.filter((s) => s.trend !== "inicial");
  const strengthDeltaPct = validStrength.length
    ? Math.round((validStrength.reduce((a, b) => a + b.deltaPct, 0) / validStrength.length) * 10) /
      10
    : 0;
  const strengthTrend: "subindo" | "estavel" | "descendo" | "inicial" =
    validStrength.length === 0
      ? "inicial"
      : strengthDeltaPct > 2
        ? "subindo"
        : strengthDeltaPct < -2
          ? "descendo"
          : "estavel";

  // ── Overtraining Risk ────────────────────────────────
  const overtTrainingRisk = calcOvertTrainingRisk(
    wellness,
    sessions,
    strengthDeltaPct,
    recovery.score,
  );

  // ── Volume acima do MRV ──────────────────────────────
  const mrvAll = dynamicMRVAll(profile, last7Wellness, ea.ea);
  const mrvMap = new Map(mrvAll.map((r) => [r.group, r]));

  const hardSetMap = new Map<string, number>();
  sessions
    .filter((s) => now - new Date(s.date).getTime() <= 7 * 86_400_000 && isHardSet(s))
    .forEach((s) => {
      const ex = findExercise(s.exerciseId);
      const g = ex?.group ?? "Outro";
      hardSetMap.set(g, (hardSetMap.get(g) ?? 0) + s.series);
    });

  const volumeAboveMRV = Array.from(hardSetMap.entries())
    .filter(([g, sets]) => sets > (mrvMap.get(g)?.adjustedMRV ?? 20))
    .map(([g]) => g);

  // ── Dias desde última sessão ─────────────────────────
  const lastSession = sessions.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  const daysSinceLastSession = lastSession
    ? Math.round((now - new Date(lastSession.date).getTime()) / 86_400_000)
    : 99;

  // ── Composição corporal ──────────────────────────────
  const wTrend = weightTrend(weightLogs, 21);

  // Slope de cintura e bíceps via regressão linear (cm/semana).
  // Usa a mesma linearSlope de domain/statistics (mínimos quadrados) que
  // o resto do app — antes havia uma reimplementação local equivalente
  // (mesma fórmula, matematicamente idêntica) mantida só aqui.
  const cmSlopePerWeek = (entries: { cm: number }[]): number => {
    const pts = entries.slice(-6).map((e, i) => ({ x: i, y: e.cm }));
    if (pts.length < 2) return 0;
    return linearSlope(pts).slope * 7; // cm/dia → cm/semana
  };

  const waistEntries = measurements
    .filter((m) => m.key === "cintura")
    .sort((a, b) => a.date.localeCompare(b.date));
  const armEntries = measurements
    .filter((m) => m.key === "biceps_d" || m.key === "biceps_e")
    .sort((a, b) => a.date.localeCompare(b.date));

  const waistSlope = cmSlopePerWeek(waistEntries);
  const armSlope = cmSlopePerWeek(armEntries);
  const waistSamples = waistEntries.length;

  const recompSignal = detectRecomposition({
    weightKgPerWeek: wTrend.kgPerWeek,
    waistCmPerWeek: waistSlope,
    armCmPerWeek: armSlope,
    measurementPoints: Math.min(waistEntries.length, weightLogs.length),
  });

  const phase = classifyPhase(weightLogs, sessions, strengthIndex, recompSignal);

  const weightDir =
    wTrend.kgPerWeek > 0.15 ? "subindo" : wTrend.kgPerWeek < -0.15 ? "descendo" : "estavel";

  const waistDir: "subindo" | "estavel" | "descendo" | "desconhecido" =
    waistSamples < 2
      ? "desconhecido"
      : waistSlope > 0.05
        ? "subindo"
        : waistSlope < -0.05
          ? "descendo"
          : "estavel";

  // Dias desde última medição de cintura
  const daysSinceWaist =
    waistEntries.length > 0
      ? Math.round(
          (now - new Date(waistEntries[waistEntries.length - 1].date).getTime()) / 86_400_000,
        )
      : 999;

  const compositionInference = inferComposition({
    weightDirection: weightDir,
    weightKgPerWeek: wTrend.kgPerWeek,
    waistDirection: waistDir,
    waistCmChange: waistSlope * 4, // ~1 mês
    waistSamples,
    strengthDirection: strengthTrend,
    strengthDeltaPct,
    weightSamples: weightLogs.length,
    strengthSamples: sessions.length,
  });

  const compositionConf = compositionConfidence({
    weightSamples: weightLogs.length,
    waistSamples,
    strengthSamples: sessions.length,
    daysSinceLastMeasurement: daysSinceWaist,
  });

  // ── Recomposition Probability Engine (RFC 5) ─────────
  // (aqui porque depende de wTrend, waistSlope, strengthDeltaPct — todos definidos acima)
  const limbEntries = measurements
    .filter((m) => m.key === "biceps_d" || m.key === "biceps_e" || m.key === "coxa_d")
    .sort((a, b) => a.date.localeCompare(b.date));
  const limbSlope =
    limbEntries.length >= 2
      ? (() => {
          const pts = limbEntries.slice(-4);
          const n = pts.length,
            mx2 = (n - 1) / 2;
          const my2 = pts.reduce((a, b) => a + b.cm, 0) / n;
          let num = 0,
            den = 0;
          pts.forEach((p, i) => {
            num += (i - mx2) * (p.cm - my2);
            den += (i - mx2) ** 2;
          });
          return den > 0 ? (num / den) * 7 : 0;
        })()
      : 0;

  const recompositionProb = calcRecompositionProbability({
    weightKgPerWeek: wTrend.kgPerWeek,
    bodyWeightKg: profile.weight,
    waistCmPerWeek: waistSlope,
    waistSamples,
    e1rmDeltaPct: strengthDeltaPct,
    strengthSamples: sessions.length,
    limbCmPerWeek: limbSlope,
    recoveryScore: recovery.score,
    trainingExperienceYears: Math.max(0.1, sessions.length / 100),
    bodyFatPct: profile.currentBodyFat ?? (profile.sex === "m" ? 18 : 26),
    sex: profile.sex,
    measurementFrequency: waistSamples > 0 ? Math.min(4, waistSamples / 2) : 0,
    weightSamples: weightLogs.length,
  });

  // ── Nutrição ─────────────────────────────────────────
  const proteinToday = todayMacros.prot;
  const kcalToday = todayMacros.kcal;

  // ── Aderência ────────────────────────────────────────
  const protByDate: Record<string, number> = {};
  const mealsByDate: Record<string, number> = {};
  meals.forEach((m) => {
    const s = sumMacros([m]);
    protByDate[m.date] = (protByDate[m.date] ?? 0) + s.prot;
    mealsByDate[m.date] = (mealsByDate[m.date] ?? 0) + 1;
  });

  const trainedDates = new Set(sessions.map((s) => s.date));
  const flags = buildDailyFlags({
    protByDate,
    proteinTarget: targets.prot,
    trainedDates,
    mealsByDate,
    waterByDate: waterMap ?? {},
    waterTarget: profile.weight * 35,
  });
  const streaks = categoryStreaks(flags);
  const streakDays = Math.max(streaks.protein, streaks.training, streaks.meals);

  const meal7Days = new Set(
    meals.filter((m) => now - new Date(m.date).getTime() <= 7 * 86_400_000).map((m) => m.date),
  ).size;
  const adherenceScore = Math.round((meal7Days / 7) * 100);

  // ── Maturidade dos dados ─────────────────────────────
  const trainingDatesAll = new Set(sessions.map((s) => s.date));
  // Semanas com ao menos 1 sessão nos últimos 56 dias
  let trainingWeeks = 0;
  for (let w = 0; w < 8; w++) {
    const wStart = now - (w + 1) * 7 * 86_400_000;
    const wEnd = now - w * 7 * 86_400_000;
    if (
      sessions.some((s) => {
        const t = new Date(s.date).getTime();
        return t >= wStart && t < wEnd;
      })
    )
      trainingWeeks++;
  }

  const sortedWeightLogs = [...weightLogs].sort((a, b) => a.date.localeCompare(b.date));
  const weightLogDaySpan =
    sortedWeightLogs.length >= 2
      ? (new Date(sortedWeightLogs.at(-1)!.date).getTime() -
          new Date(sortedWeightLogs[0].date).getTime()) /
        86_400_000
      : 0;

  const mealDaysSet = new Set(meals.map((m) => m.date));

  const dataCounts: DataCounts = {
    sleepSamples: last7Wellness.filter((w) => (w.sleepHours ?? 0) > 0).length,
    wellnessSamples: wellness.filter((w) => now - new Date(w.date).getTime() <= 14 * 86_400_000)
      .length,
    wellnessSamples7d: last7Wellness.length,
    trainingDays: trainingDatesAll.size,
    trainingWeeks,
    weightLogs: weightLogs.length,
    weightLogDaySpan,
    mealDays: mealDaysSet.size,
  };

  const dataMaturity = calcMaturityLevel(dataCounts);

  // ── Orquestrador — decisão final ─────────────────────
  // Aplica o confidenceDampener do overtraining sobre os sinais
  // dependentes antes de montar os signals. Meeusen 2013: overreaching
  // compromete a interpretabilidade de recovery e readiness.
  const otDampener = overtTrainingRisk.confidenceDampener;
  const dampedRecoveryScore = Math.round(recovery.score * otDampener);
  const dampedReadinessScore = Math.round(readiness.score * otDampener);

  const signals: OrchestratorSignals = {
    // ── Maturidade ───────────────────────────────────────
    dataMaturity,
    dataCounts,
    acwrHistoryDays: acwr.historyDays,
    fatigueAvailableWeeks: systemicFatigue.availableWeeks,

    // ── Campos existentes ────────────────────────────────
    recoveryScore: dampedRecoveryScore,
    recoveryConfidence: recoveryConf.confidence as SignalConfidence,
    readinessScore: dampedReadinessScore,
    readinessLevel: readiness.level,
    sleepAvgHours: sleepMean,
    sleepSamples: last7Wellness.filter((w) => w.sleepHours > 0).length,
    acwr: acwr.acwr,
    acwrZone: acwr.zone,
    acwrInsufficient: acwr.insufficientHistory,
    hrv: last7Wellness.find((w) => w.hrv_ms != null)?.hrv_ms,
    rhr: last7Wellness.find((w) => w.restingHR != null)?.restingHR,
    rhrBaseline,
    volumeAboveMRV,
    strengthTrend,
    daysSinceLastSession,
    weeksSinceDeload,
    eaKcalPerKgLbm: ea.ea,
    proteinTodayG: proteinToday,
    proteinTargetG: targets.prot,
    kcalToday,
    kcalTarget: targets.kcal,
    tdeeConfidence: tdeeConf.confidence as SignalConfidence,
    phase: phase.phase,
    weightTrendKgWeek: wTrend.kgPerWeek,
    weightSamples: weightLogs.length,
    recompositionDetected: recompSignal.detected,
    adherenceScore,
    streakDays,
    systemicFatigueScore: adjustedFatigueScore,
    systemicFatigueState: adjustedFatigueState,
    systemicFatigueInsufficient: systemicFatigue.insufficientHistory,
    cardioCapacityScore: cardioCapacity.score,
    cardioBalanceScore: cardioBalance.score,
    hiitBlocked: cardioRecovery.recommendation.blocked,
    recoveryCapacityScore: recoveryCapacity.score,
    sleepDebtHours: sleepDebt.debtHours,
    aerobicCapacityScore: aerobicBase.score,
    recompositionProbScore: recompositionProb.posteriorScore,
    goal: profile.goal,
    overtTrainingRiskScore: overtTrainingRisk.score,
    wellness7dAvgEnergy:
      last7Wellness.length > 0
        ? last7Wellness.reduce((a, w) => a + (w.energy ?? 3), 0) / last7Wellness.length
        : undefined,
  };

  const decision = orchestrate(signals);

  // ── Veto de progressão por overtraining ──────────────
  // O progressionBlocked é uma consequência sistêmica do sinal de
  // overtraining. Quando ativo, sobrepõe o trainingAction do
  // orchestrator para "maintain" (nunca para deload — o orchestrator
  // já cuida da decisão de deload por outros sinais).
  const finalDecision = (() => {
    if (overtTrainingRisk.progressionBlocked && decision.trainingAction === "progress") {
      return {
        ...decision,
        trainingAction: "maintain" as const,
        trainingActionReasons: [
          `Risco de overtraining ${overtTrainingRisk.level} — progressão vetada`,
          ...decision.trainingActionReasons,
        ],
      };
    }
    return decision;
  })();

  return {
    recovery,
    recoveryConf,
    readiness,
    readinessConf,
    // Scores dampados pelo confidenceDampener do overtraining (Meeusen 2013).
    // São os valores que o orchestrator usa para tomar decisões — a UI deve
    // exibir esses, não os scores brutos, para manter consistência entre o
    // que o usuário vê e o que o sistema decidiu.
    dampedRecoveryScore,
    dampedReadinessScore,
    tdee,
    tdeeConf,
    ea,
    phase,
    compositionInference,
    compositionConf,
    recompositionProb,
    recompSignal,
    waistSlope,
    waistSamples,
    acwr,
    systemicFatigue,
    sleepDebt,
    recoveryCapacity,
    aerobicBase,
    recoveryForecast,
    strategyEligibility,
    sessionERS,
    cardioCapacity,
    cardioBalance,
    cardioRecovery,
    deload,
    weeksSinceDeload,
    strengthTrend,
    strengthDeltaPct,
    overtTrainingRisk,
    volumeAboveMRV,
    daysSinceLastSession,
    proteinToday,
    proteinTarget: targets.prot,
    kcalToday,
    kcalTarget: targets.kcal,
    adherenceScore,
    streakDays,
    dataMaturity,
    dataCounts,
    decision: finalDecision,
  };
}

export function useDecisionEngine(): DecisionEngineResult {
  const profile = useProfile();
  const wellness = useWellness();
  const sessions = useSessions();
  const weightLogs = useWeightLogs();
  const meals = useMeals();
  const act = useDailyActivity();
  const measurements = useMeasurements();
  const cardioSessions = useCardioSessions();
  const waterMap = useWaterMap();

  return useMemo(
    () =>
      computeDecisionEngine({
        profile,
        wellness,
        sessions,
        weightLogs,
        meals,
        act,
        measurements,
        cardioSessions,
        waterMap,
      }),
    [profile, wellness, sessions, weightLogs, meals, act, measurements, cardioSessions, waterMap],
  );
}
