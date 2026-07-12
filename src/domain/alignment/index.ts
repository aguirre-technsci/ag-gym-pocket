// ============================================================
// Alinhamento com o objetivo corporal
//
// Avalia continuamente se o comportamento atual (treino + nutrição
// + recuperação proxy) está alinhado com o objetivo ativo do usuário.
//
// Score 0–100 = média ponderada de 3 sub-scores. Pesos variam por
// objetivo (bulk pesa mais nutrição+treino; cut pesa mais recuperação).
//
// Refs: Helms/Israetel (volume e RIR), Schoenfeld 2017 (volume-hipertrofia),
// Aragon 2017 (superávit/déficit recomendados).
// ============================================================

import type { Goal, MealEntry, SessionEntry } from "@/lib/today-store-types";
// Pure helpers (avoids circular dep with today-store)
type Targets = {
  kcal: number;
  prot: number;
  carb?: number;
  fat?: number;
  min: { kcal: number; prot: number; water: number };
  max: { kcal: number; prot: number };
};

function sumKcalProt(meals: MealEntry[]): { kcal: number; prot: number } {
  return meals.reduce(
    (acc, m) => ({ kcal: acc.kcal + (m.kcal ?? 0), prot: acc.prot + (m.prot ?? 0) }),
    { kcal: 0, prot: 0 },
  );
}

function lastNDates(n: number): string[] {
  const dates: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.now() - i * 86400000);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}
import {
  classifyVolume,
  isHardSet,
  rirFromRpe,
  VOLUME_LANDMARKS,
  type VolumeZone,
} from "@/domain/training";
import type { Profile } from "@/lib/today-store-types";

export type SubScores = {
  nutrition: number; // 0–100
  training: number;
  recovery: number;
};

export type AlignmentAlert = {
  severity: "info" | "warn" | "danger";
  message: string;
};

export type AlignmentResult = {
  score: number; // 0–100
  level: "excelente" | "bom" | "moderado" | "baixo";
  sub: SubScores;
  alerts: AlignmentAlert[];
  recoveryEstimated: boolean;
};

const WEIGHTS: Record<Goal, SubScores> = {
  bulk: { nutrition: 0.4, training: 0.4, recovery: 0.2 },
  manter: { nutrition: 0.33, training: 0.34, recovery: 0.33 },
  cut: { nutrition: 0.4, training: 0.3, recovery: 0.3 },
};

// ---------- Nutrição (últimos 7 dias) ----------

function nutritionScore(
  meals: MealEntry[],
  targets: Targets,
  goal: Goal,
): { score: number; alerts: AlignmentAlert[] } {
  const dates = lastNDates(7);
  const days = dates.map((d) => {
    const s = sumKcalProt(meals.filter((m) => m.date === d));
    return { date: d, kcal: s.kcal, prot: s.prot };
  });
  const tracked = days.filter((d) => d.kcal > 0);
  if (tracked.length === 0) {
    return {
      score: 0,
      alerts: [{ severity: "info", message: "Sem refeições registradas nos últimos 7 dias." }],
    };
  }

  // Score por dia: combina kcal e proteína.
  let total = 0;
  for (const d of tracked) {
    const kZ = scoreInZones(d.kcal, targets.min.kcal, targets.kcal, targets.max.kcal);
    const pZ = scoreInZones(d.prot, targets.min.prot, targets.prot, targets.max.prot);
    total += (kZ + pZ) / 2;
  }
  const base = (total / tracked.length) * 100;

  // Aderência (dias registrados de 7)
  const adherence = tracked.length / 7;
  const score = Math.round(base * (0.6 + 0.4 * adherence));

  const alerts: AlignmentAlert[] = [];
  const avgKcal = tracked.reduce((a, b) => a + b.kcal, 0) / tracked.length;
  const avgProt = tracked.reduce((a, b) => a + b.prot, 0) / tracked.length;

  if (goal === "bulk" && avgKcal < targets.kcal) {
    alerts.push({
      severity: "warn",
      message: `Superávit calórico abaixo do alvo (média ${Math.round(avgKcal)} kcal vs meta ${targets.kcal}).`,
    });
  }
  if (goal === "cut" && avgKcal < targets.min.kcal) {
    alerts.push({
      severity: "danger",
      message: `Déficit muito agressivo — abaixo do piso fisiológico (${targets.min.kcal} kcal).`,
    });
  }
  if (avgProt < targets.min.prot) {
    alerts.push({
      severity: "danger",
      message: `Proteína abaixo do piso (média ${Math.round(avgProt)} g vs piso ${targets.min.prot} g).`,
    });
  }
  if (adherence < 0.5) {
    alerts.push({
      severity: "warn",
      message: `Registro irregular: ${tracked.length} de 7 dias.`,
    });
  }

  return { score: clamp(score, 0, 100), alerts };
}

function scoreInZones(v: number, min: number, target: number, max: number): number {
  if (v <= 0) return 0;
  if (v >= min && v <= max) {
    // ótimo perto da meta, ok dentro da faixa
    const delta = Math.abs(v - target);
    const span = Math.max(target - min, max - target, 1);
    return Math.max(0.7, 1 - 0.3 * (delta / span));
  }
  if (v < min) return Math.max(0, v / min) * 0.5;
  // acima do max
  return 0.5;
}

// ---------- Treino (últimos 14 dias) ----------

function trainingScore(
  sessions: SessionEntry[],
  goal: Goal,
  findGroup: (exerciseId: string) => string | undefined,
): { score: number; alerts: AlignmentAlert[]; groupZones: Map<string, VolumeZone> } {
  const since14 = Date.now() - 14 * 86400_000;
  const since7 = Date.now() - 7 * 86400_000;
  const recent = sessions.filter((s) => new Date(s.date).getTime() >= since14);
  if (recent.length === 0) {
    return {
      score: 0,
      alerts: [{ severity: "warn", message: "Sem treinos registrados nos últimos 14 dias." }],
      groupZones: new Map(),
    };
  }

  // Frequência semanal
  const trainDays7 = new Set(
    sessions.filter((s) => new Date(s.date).getTime() >= since7).map((s) => s.date),
  ).size;
  const freqScore =
    trainDays7 >= 4
      ? 1
      : trainDays7 === 3
        ? 0.9
        : trainDays7 === 2
          ? 0.7
          : trainDays7 === 1
            ? 0.4
            : 0.1;

  // Volume por grupo (últimos 7 dias) → zona
  const hardByGroup = new Map<string, number>();
  for (const s of sessions) {
    if (new Date(s.date).getTime() < since7) continue;
    if (!isHardSet(s)) continue;
    const g = findGroup(s.exerciseId) ?? "Outro";
    hardByGroup.set(g, (hardByGroup.get(g) ?? 0) + s.series);
  }
  const groupZones = new Map<string, VolumeZone>();
  let zoneSum = 0;
  let zoneN = 0;
  for (const g of Object.keys(VOLUME_LANDMARKS)) {
    const z = classifyVolume(hardByGroup.get(g) ?? 0, g);
    groupZones.set(g, z);
    zoneSum += zoneScoreFor(z, goal);
    zoneN++;
  }
  const volumeScore = zoneN > 0 ? zoneSum / zoneN : 0;

  // Intensidade — RIR médio das séries com RPE
  const rpeRecent = recent.filter((s) => s.rpe !== undefined);
  const rirs = rpeRecent.map((s) => rirFromRpe(s.rpe!));
  const avgRir = rirs.length ? rirs.reduce((a, b) => a + b, 0) / rirs.length : null;
  const intensityScore =
    avgRir === null
      ? 0.6 // sem dado — neutro
      : avgRir > 4
        ? 0.5
        : avgRir > 3
          ? 0.7
          : avgRir >= 1
            ? 1.0
            : 0.8; // sempre falha (RIR 0) — alto custo

  const score = Math.round((freqScore * 0.35 + volumeScore * 0.4 + intensityScore * 0.25) * 100);

  const alerts: AlignmentAlert[] = [];
  for (const [g, z] of groupZones) {
    if (z === "abaixo_MEV") {
      if (goal === "bulk")
        alerts.push({ severity: "warn", message: `${g}: volume insuficiente para hipertrofia.` });
    } else if (z === "acima_MRV") {
      alerts.push({
        severity: goal === "cut" ? "danger" : "warn",
        message:
          goal === "cut"
            ? `${g}: volume excessivo para fase de cutting.`
            : `${g}: acima do MRV — risco de fadiga acumulada.`,
      });
    }
  }
  if (avgRir !== null && avgRir > 4) {
    alerts.push({
      severity: "warn",
      message: `Intensidade baixa (RIR médio ${avgRir.toFixed(1)}).`,
    });
  }
  if (avgRir !== null && avgRir < 0.5 && goal === "cut") {
    alerts.push({
      severity: "warn",
      message: "Treino sempre à falha em cutting — fadiga acumulada.",
    });
  }

  return { score: clamp(score, 0, 100), alerts, groupZones };
}

function zoneScoreFor(z: VolumeZone, goal: Goal): number {
  if (goal === "cut") {
    // cut prefere MEV–MAV (manter), penaliza MAV–MRV e acima
    if (z === "MEV_MAV") return 1.0;
    if (z === "MAV_MRV") return 0.7;
    if (z === "abaixo_MEV") return 0.5;
    return 0.2;
  }
  if (goal === "bulk") {
    if (z === "MAV_MRV") return 1.0;
    if (z === "MEV_MAV") return 0.85;
    if (z === "acima_MRV") return 0.6;
    return 0.3;
  }
  // manter
  if (z === "MEV_MAV") return 1.0;
  if (z === "MAV_MRV") return 0.8;
  if (z === "abaixo_MEV") return 0.6;
  return 0.4;
}

// ---------- Recuperação (proxy) ----------
//
// Sem recovery score explícito ainda. Proxy = combinação de:
//  - % de grupos acima do MRV (penaliza)
//  - % de séries levadas à falha (RIR 0) penaliza
//  - dias treinados consecutivos sem descanso (>4 penaliza)
//  - hidratação atingiu o piso?

function recoveryScore(
  sessions: SessionEntry[],
  groupZones: Map<string, VolumeZone>,
  waterToday: number,
  waterMin: number,
): { score: number; alerts: AlignmentAlert[] } {
  const since7 = Date.now() - 7 * 86400_000;
  const recent = sessions.filter((s) => new Date(s.date).getTime() >= since7);

  const overMRV = Array.from(groupZones.values()).filter((z) => z === "acima_MRV").length;
  const overRatio = groupZones.size ? overMRV / groupZones.size : 0;

  const rpeSets = recent.filter((s) => s.rpe !== undefined);
  const failRatio = rpeSets.length
    ? rpeSets.filter((s) => rirFromRpe(s.rpe!) <= 0.5).length / rpeSets.length
    : 0;

  // Sequência de dias treinados nos últimos 7
  const trainedDays = new Set(recent.map((s) => s.date));
  let maxStreak = 0;
  let cur = 0;
  for (const d of lastNDates(7)) {
    if (trainedDays.has(d)) {
      cur++;
      maxStreak = Math.max(maxStreak, cur);
    } else cur = 0;
  }

  const streakPenalty = maxStreak > 5 ? 0.3 : maxStreak > 4 ? 0.15 : 0;
  const hydrationOk = waterToday >= waterMin ? 0 : 0.1;

  let s = 1 - (overRatio * 0.4 + failRatio * 0.3 + streakPenalty + hydrationOk);
  s = clamp(s, 0, 1);
  const score = Math.round(s * 100);

  const alerts: AlignmentAlert[] = [];
  if (overRatio > 0.3) {
    alerts.push({
      severity: "danger",
      message: "Recuperação comprometida: vários grupos acima do MRV.",
    });
  }
  if (failRatio > 0.6) {
    alerts.push({
      severity: "warn",
      message: "Excesso de séries à falha — recuperação reduzida.",
    });
  }
  if (maxStreak > 5) {
    alerts.push({
      severity: "warn",
      message: `${maxStreak} dias consecutivos de treino — considerar descanso.`,
    });
  }

  return { score, alerts };
}

// ---------- Composição final ----------

export type AlignmentInputs = {
  profile: Profile;
  meals: MealEntry[];
  sessions: SessionEntry[];
  waterToday: number;
  /** Alvos nutricionais pré-calculados (calcTargets do store). */
  targets: Targets;
  /** mapeia exerciseId → grupo (do catálogo). */
  findGroup: (exerciseId: string) => string | undefined;
};

export function computeAlignment(input: AlignmentInputs): AlignmentResult {
  const targets = input.targets;
  const goal = input.profile.goal;
  const w = WEIGHTS[goal];

  const nut = nutritionScore(input.meals, targets, goal);
  const tr = trainingScore(input.sessions, goal, input.findGroup);
  const rec = recoveryScore(input.sessions, tr.groupZones, input.waterToday, targets.min.water);

  const sub: SubScores = {
    nutrition: nut.score,
    training: tr.score,
    recovery: rec.score,
  };
  const score = Math.round(
    sub.nutrition * w.nutrition + sub.training * w.training + sub.recovery * w.recovery,
  );
  const level: AlignmentResult["level"] =
    score >= 90 ? "excelente" : score >= 75 ? "bom" : score >= 50 ? "moderado" : "baixo";

  // Detecção de excessos cruzados (spec: cutting + volume alto + cardio alto).
  const alerts = [...nut.alerts, ...tr.alerts, ...rec.alerts];
  if (goal === "cut" && rec.score < 60 && tr.score < 70) {
    alerts.unshift({
      severity: "danger",
      message: "Treino incompatível com a fase atual de cutting — reduzir volume.",
    });
  }
  if (
    goal === "manter" &&
    tr.score < 60 &&
    Array.from(tr.groupZones.values()).some((z) => z === "acima_MRV")
  ) {
    alerts.unshift({
      severity: "warn",
      message: "Treino acima do necessário para manutenção — fadiga sem benefício.",
    });
  }

  return {
    score: clamp(score, 0, 100),
    level,
    sub,
    alerts: dedupe(alerts).slice(0, 5),
    recoveryEstimated: true,
  };
}

function dedupe(arr: AlignmentAlert[]): AlignmentAlert[] {
  const seen = new Set<string>();
  const out: AlignmentAlert[] = [];
  for (const a of arr) {
    const k = `${a.severity}:${a.message}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a);
  }
  return out;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export const LEVEL_LABEL: Record<AlignmentResult["level"], string> = {
  excelente: "Excelente alinhamento",
  bom: "Bom alinhamento",
  moderado: "Alinhamento moderado",
  baixo: "Baixo alinhamento",
};

export const GOAL_LABEL: Record<Goal, string> = {
  bulk: "Bulking",
  manter: "Manutenção",
  cut: "Cutting",
};
