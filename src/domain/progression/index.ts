// ============================================================
// Progressão Inteligente — Double Progression + RIR + Maturidade
//
// Filosofia: progressão SUSTENTÁVEL, não máxima.
// Aumento de carga só ocorre quando:
//   - topo da faixa de repetições foi atingido,
//   - RIR médio ≤ 2 (≈ RPE ≥ 8),
//   - volume semanal do grupo não está acima do MRV,
//   - há histórico recente suficiente.
//
// Refs:
//   - Helms 2018 (RPE/RIR)
//   - Schoenfeld 2017 (proximidade à falha)
//   - Israetel/Helms (MEV/MAV/MRV)
//   - Rhea et al. 2003 (dose-resposta por nível treinabilidade)
// ============================================================

import type { Goal, SessionEntry } from "@/lib/today-store-types";
import { classifyVolume, isHardSet, rirFromRpe, type VolumeZone } from "@/domain/training";

// ---------- Maturidade de treinamento ----------

export type Maturity = "iniciante" | "intermediario" | "avancado";

/**
 * Combina meses de treino consistente com frequência semanal.
 * Iniciante: < ~6 meses ou baixa frequência (< 60 sessões registradas).
 * Intermediário: 6–24 meses (60–200 sessões).
 * Avançado: 2+ anos consistentes (> 200 sessões com frequência ≥ 2/sem).
 */
export function trainingMaturity(sessions: SessionEntry[]): {
  level: Maturity;
  confident: boolean;
  sessionCount: number;
  weeksActive: number;
} {
  const dates = Array.from(new Set(sessions.map((s) => s.date))).sort();
  const sessionCount = dates.length;
  if (sessionCount === 0) {
    return { level: "iniciante", confident: false, sessionCount: 0, weeksActive: 0 };
  }
  const first = new Date(dates[0]).getTime();
  const last = new Date(dates[dates.length - 1]).getTime();
  const weeksActive = Math.max(1, Math.round((last - first) / (7 * 86400_000)));
  const freq = sessionCount / weeksActive;

  let level: Maturity;
  if (sessionCount < 60) level = "iniciante";
  else if (sessionCount < 200) level = "intermediario";
  else level = freq >= 2 ? "avancado" : "intermediario";

  // Confiança da classificação: dados suficientes p/ não ser ruído.
  const confident = sessionCount >= 10;
  return { level, confident, sessionCount, weeksActive };
}

// ---------- Faixa-alvo de repetições ----------

export type RepRange = { low: number; high: number };

/** Deriva faixa-alvo a partir do alvo planejado (±2 reps por padrão). */
export function repRangeFor(plannedReps: number): RepRange {
  const low = Math.max(1, plannedReps - 2);
  const high = plannedReps + 2;
  return { low, high };
}

// ---------- Motor de decisão ----------

export type ProgressionAction =
  "add_carga" | "add_rep" | "manter" | "reduzir_volume" | "deload" | "sem_dados";

export type ProgressionSuggestion = {
  action: ProgressionAction;
  message: string;
  /** Carga sugerida para a próxima sessão (kg). */
  nextLoad?: number;
  /** Reps sugeridas para a próxima sessão. */
  nextReps?: number;
  /** Delta de carga (kg, pode ser negativo no deload). */
  deltaKg?: number;
  /** Delta de reps (geralmente +1). */
  deltaReps?: number;
  /** 0–100 — confiança da recomendação. */
  confidence: number;
  /** Bullets curtos que explicam a decisão. */
  reasons: string[];
};

export type ProgressionInputs = {
  /** Histórico completo deste exerciseId, ordenado por data crescente. */
  history: SessionEntry[];
  /** Reps planejadas (centro da faixa). */
  plannedReps: number;
  /** Maturidade do usuário. */
  maturity: Maturity;
  /** Fase nutricional atual. */
  goal: Goal;
  /** Zona de volume do grupo muscular alvo, na semana corrente. */
  volumeZone: VolumeZone;
  /** Hoje (ms). Default: Date.now(). Permite testes determinísticos. */
  now?: number;
};

const MATURITY_KG_PCT: Record<Maturity, number> = {
  iniciante: 0.05, // 5%
  intermediario: 0.025, // 2.5%
  avancado: 0.015, // 1.5%
};

const GOAL_FACTOR: Record<Goal, number> = {
  bulk: 1.0,
  manter: 0.7,
  cut: 0.4, // cutting prioriza manutenção de força
};

const SMALLEST_INCREMENT = 1.25; // par de anilhas mais leve realista

function roundIncrement(kg: number): number {
  if (kg <= 0) return 0;
  return Math.max(SMALLEST_INCREMENT, Math.round(kg / SMALLEST_INCREMENT) * SMALLEST_INCREMENT);
}

function avgRirOfRecentHardSets(
  sessions: SessionEntry[],
  fromMs: number,
): { avg: number | null; rpeCoverage: number } {
  const recent = sessions.filter((s) => new Date(s.date).getTime() >= fromMs);
  if (recent.length === 0) return { avg: null, rpeCoverage: 0 };
  const withRpe = recent.filter((s) => s.rpe !== undefined);
  const rpeCoverage = withRpe.length / recent.length;
  if (withRpe.length === 0) return { avg: null, rpeCoverage: 0 };
  const rirs = withRpe.filter(isHardSet).map((s) => rirFromRpe(s.rpe!));
  const pool = rirs.length ? rirs : withRpe.map((s) => rirFromRpe(s.rpe!));
  const avg = pool.reduce((a, b) => a + b, 0) / pool.length;
  return { avg: Math.round(avg * 10) / 10, rpeCoverage };
}

export function suggestProgression(input: ProgressionInputs): ProgressionSuggestion {
  const now = input.now ?? Date.now();
  const last = input.history[input.history.length - 1];
  if (!last) {
    return {
      action: "sem_dados",
      message: "Sem histórico. Registre uma sessão para receber uma sugestão.",
      confidence: 0,
      reasons: [],
    };
  }

  const range = repRangeFor(input.plannedReps);
  const lastMs = new Date(last.date).getTime();
  const daysSinceLast = Math.floor((now - lastMs) / 86400_000);
  const fromMs = now - 30 * 86400_000;
  const exHistory30d = input.history.filter((s) => new Date(s.date).getTime() >= fromMs);
  const { avg: avgRir, rpeCoverage } = avgRirOfRecentHardSets(input.history, now - 14 * 86400_000);

  const reasons: string[] = [];
  const kgPct = MATURITY_KG_PCT[input.maturity] * GOAL_FACTOR[input.goal];

  // -- Volume acima do MRV → reduzir, independente de tudo o mais.
  if (input.volumeZone === "acima_MRV") {
    return {
      action: "reduzir_volume",
      message: "Reduzir volume. Grupo acima do MRV — risco de fadiga acumulada.",
      nextLoad: last.carga,
      nextReps: last.reps,
      confidence: clamp(70 + (rpeCoverage > 0.5 ? 10 : 0), 0, 100),
      reasons: ["Volume semanal acima do MRV", `Última sessão há ${daysSinceLast}d`],
    };
  }

  // -- Sem RIR registrado o suficiente → mantém e pede dados.
  if (avgRir === null) {
    return {
      action: "manter",
      message: "Manter carga. Registre RPE/RIR para liberar progressão automática.",
      nextLoad: last.carga,
      nextReps: Math.min(range.high, last.reps + 1),
      confidence: 25,
      reasons: ["Sem RPE registrado nas últimas 2 semanas"],
    };
  }

  // -- Topo da faixa atingido com RIR baixo → AUMENTAR carga.
  if (last.reps >= range.high && avgRir <= 2) {
    const deltaKg = roundIncrement(last.carga * kgPct);
    reasons.push(
      `Topo da faixa (${range.high} reps) atingido`,
      `RIR médio ${avgRir} ≤ 2`,
      `Maturidade: ${labelMaturity(input.maturity)} (+${(kgPct * 100).toFixed(1)}%)`,
    );
    if (input.goal === "cut") reasons.push("Cutting — incremento conservador");
    return {
      action: "add_carga",
      message: `Aumentar para ${last.carga + deltaKg} kg, voltar a ${range.low} reps.`,
      nextLoad: last.carga + deltaKg,
      nextReps: range.low,
      deltaKg,
      confidence: confidenceFor({
        exHistory30d: exHistory30d.length,
        rpeCoverage,
        volumeZone: input.volumeZone,
        maturityConfident: true,
        daysSinceLast,
      }),
      reasons,
    };
  }

  // -- Ainda há espaço na faixa de reps + RIR baixo → ADICIONAR REP.
  if (last.reps < range.high && avgRir <= 2) {
    const nextReps = Math.min(range.high, last.reps + 1);
    reasons.push(
      `Última: ${last.reps} reps (alvo ${range.low}–${range.high})`,
      `RIR médio ${avgRir} ≤ 2`,
    );
    return {
      action: "add_rep",
      message: `Adicionar 1 rep: alvo ${nextReps} × ${last.carga} kg.`,
      nextLoad: last.carga,
      nextReps,
      deltaReps: 1,
      confidence: confidenceFor({
        exHistory30d: exHistory30d.length,
        rpeCoverage,
        volumeZone: input.volumeZone,
        maturityConfident: true,
        daysSinceLast,
      }),
      reasons,
    };
  }

  // -- RIR alto → carga abaixo do estímulo; sobe rep mesmo assim.
  if (avgRir > 3) {
    const nextReps = Math.min(range.high, last.reps + 2);
    reasons.push(
      `RIR médio ${avgRir} > 3 — pouco estímulo`,
      "Aumentar reps antes de aumentar carga",
    );
    return {
      action: "add_rep",
      message: `Carga leve. Subir para ${nextReps} reps no mesmo peso.`,
      nextLoad: last.carga,
      nextReps,
      deltaReps: nextReps - last.reps,
      confidence: confidenceFor({
        exHistory30d: exHistory30d.length,
        rpeCoverage,
        volumeZone: input.volumeZone,
        maturityConfident: true,
        daysSinceLast,
      }),
      reasons,
    };
  }

  // -- Caso padrão: manter.
  reasons.push(`Última: ${last.reps} × ${last.carga} kg`, `RIR médio ${avgRir}`);
  return {
    action: "manter",
    message: "Manter carga e repetições. Estímulo adequado.",
    nextLoad: last.carga,
    nextReps: last.reps,
    confidence: confidenceFor({
      exHistory30d: exHistory30d.length,
      rpeCoverage,
      volumeZone: input.volumeZone,
      maturityConfident: true,
      daysSinceLast,
    }),
    reasons,
  };
}

// ---------- Confiança 0–100 ----------

function confidenceFor(p: {
  exHistory30d: number;
  rpeCoverage: number;
  volumeZone: VolumeZone;
  maturityConfident: boolean;
  daysSinceLast: number;
}): number {
  let score = 0;
  if (p.exHistory30d >= 3) score += 30;
  else if (p.exHistory30d >= 1) score += 15;
  score += Math.round(p.rpeCoverage * 25);
  if (p.volumeZone === "MEV_MAV" || p.volumeZone === "MAV_MRV") score += 20;
  if (p.volumeZone === "acima_MRV") score -= 30;
  if (p.maturityConfident) score += 15;
  if (p.daysSinceLast <= 10) score += 10;
  return clamp(score, 0, 100);
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function labelMaturity(m: Maturity): string {
  if (m === "iniciante") return "iniciante";
  if (m === "intermediario") return "intermediário";
  return "avançado";
}

export const ACTION_LABELS: Record<ProgressionAction, string> = {
  add_carga: "Aumentar carga",
  add_rep: "Adicionar repetição",
  manter: "Manter carga",
  reduzir_volume: "Reduzir volume",
  deload: "Deload",
  sem_dados: "Sem dados",
};
