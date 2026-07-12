// ============================================================
// Fisiologia — fórmulas centradas em composição corporal e energia.
//
// Refs:
// - Forbes GB. Lean body mass-body fat interrelationships in humans.
//   Nutr Rev. 1987. Equação de Forbes para fração de massa magra
//   perdida/ganha em função do %BF de partida.
// - Hall KD et al. Lancet 2011 — energias por kg de tecido.
// - Loucks AB. Energy availability and amenorrhea. 2003.
//   EA < 30 kcal/kg LBM/dia = risco metabólico (RED-S).
// - Mifflin-St Jeor 1990 (BMR), Cunningham 1980 (BMR sobre LBM).
//
// Tudo puro / testável.
// ============================================================

import type { Profile } from "@/lib/today-store-types";

// ---------- Composição corporal ----------

/**
 * Forbes (1987): fração da MUDANÇA de peso que vem de gordura.
 * Quanto MENOR o %BF inicial, mais magro o organismo "defende"
 * a massa magra → menos % gordura perdida em déficit, mais % magro
 * ganho em superávit.
 *
 * Fórmula derivada: dFM/dM ≈ 1 / (1 + 10.4/FM), com FM em kg.
 * Retorna fração 0..1 (proporção de gordura no Δpeso).
 */
export function forbesFatShare(opts: {
  weight: number;
  bodyFatPct: number; // 0-100
  direction: "deficit" | "surplus";
}): number {
  const fm = Math.max(0.5, (opts.bodyFatPct / 100) * opts.weight);
  const dFM_dM = 1 / (1 + 10.4 / fm);
  // Limites razoáveis (literatura):
  // - Déficit: fatShare típica 0.60–0.90
  // - Superávit: ~0.30–0.65 (com treino bem ajustado fica no fundo)
  if (opts.direction === "deficit") {
    return Math.max(0.55, Math.min(0.92, dFM_dM));
  }
  return Math.max(0.3, Math.min(0.65, dFM_dM));
}

/**
 * Densidade energética dinâmica (kcal/kg) do tecido perdido/ganho.
 * Pondera 9000 kcal/kg (gordura) e 1800 kcal/kg (magro) pelo fatShare.
 */
export function dynamicEnergyDensity(fatShare: number): number {
  const E_FAT = 9000;
  const E_LEAN = 1800;
  return fatShare * E_FAT + (1 - fatShare) * E_LEAN;
}

// ---------- BMR ----------

export function bmrMifflin(p: Pick<Profile, "weight" | "height" | "age" | "sex">): number {
  return p.sex === "m"
    ? 10 * p.weight + 6.25 * p.height - 5 * p.age + 5
    : 10 * p.weight + 6.25 * p.height - 5 * p.age - 161;
}

/** Cunningham 1980 — mais preciso quando há LBM medida. */
export function bmrCunningham(lbmKg: number): number {
  return 500 + 22 * lbmKg;
}

// ---------- Energy Availability (RED-S) ----------

/**
 * Estimativa heurística de kcal gastas em treino de força, a partir do
 * volume-carga (carga × reps × séries). O coeficiente 0.04 kcal por unidade
 * de volume-carga é uma aproximação grosseira — não substitui MET real —
 * mas precisa ser **a mesma em todo o app**. Centralizado aqui (em vez de
 * reimplementado em cada componente que precisa de um proxy rápido de gasto
 * de treino) para que uma recalibração futura do coeficiente não exija
 * caçar a mesma fórmula copiada em múltiplos lugares (orchestrator/EA
 * diária, AjusteSemanal, RED-S em InsightsBody).
 *
 * Não confundir com `estimateTrainingKcal` em `lib/today-store.ts` — aquela
 * é o cálculo MET-ajustado (peso, duração, RPE, % de compostos) usado para
 * mostrar kcal queimadas reais ao vivo no LiveSession/TDEEAjustado. Esta
 * função aqui é só um proxy rápido de volume para inputs de EA/RED-S, sem
 * peso corporal nem duração.
 */
export function volumeLoadTrainingKcal(
  sessions: { carga: number; reps: number; series: number }[],
): number {
  return sessions.reduce((acc, s) => acc + s.carga * s.reps * s.series * 0.04, 0);
}

export type EAResult = {
  /** kcal/kg LBM/dia */
  ea: number;
  zone: "ok" | "subotima" | "baixa" | "critica";
  message: string;
};

/**
 * EA = (ingestão − kcal queimadas no treino) / LBM.
 * Faixas (Loucks 2003 / IOC consensus 2018):
 * - >= 45: ótima
 * - 30–45: subótima (adaptações começam)
 * - < 30: LEA — risco hormonal/ósseo (RED-S)
 * - < 20: crítico
 */
export function computeEA(opts: {
  intakeKcal: number;
  exerciseKcal: number;
  lbmKg: number;
}): EAResult {
  const lbm = Math.max(1, opts.lbmKg);
  const ea = (opts.intakeKcal - opts.exerciseKcal) / lbm;
  let zone: EAResult["zone"];
  let message: string;
  if (ea >= 45) {
    zone = "ok";
    message = "Energia disponível adequada para performance e saúde.";
  } else if (ea >= 30) {
    zone = "subotima";
    message = "Subótima: tolerável em fases curtas de cut, evite cronificar.";
  } else if (ea >= 20) {
    zone = "baixa";
    message =
      "Baixa disponibilidade energética (LEA). Risco de queda hormonal, óssea e de recuperação. Considere aumentar ingesta.";
  } else {
    zone = "critica";
    message =
      "EA crítica — sinaliza RED-S. Aumente ingesta ou reduza volume de treino imediatamente.";
  }
  return { ea: Math.round(ea * 10) / 10, zone, message };
}

// ---------- Delta recomendado ----------

export type RecommendedDelta = {
  kcalDelta: number;
  fatShare: number;
  energyDensity: number;
  weeklyKgEstimate: number;
  reason: string;
};

/**
 * Δkcal/dia recomendado para atingir uma taxa-alvo de mudança de peso,
 * usando Forbes + densidade dinâmica em vez da regra fixa de 7700.
 */
export function recommendedDelta(opts: {
  weight: number;
  bodyFatPct: number;
  targetKgPerWeek: number; // negativo = perder
}): RecommendedDelta {
  const direction = opts.targetKgPerWeek < 0 ? "deficit" : "surplus";
  const fatShare = forbesFatShare({
    weight: opts.weight,
    bodyFatPct: opts.bodyFatPct,
    direction,
  });
  const density = dynamicEnergyDensity(fatShare);
  const kcalDelta = Math.round((opts.targetKgPerWeek * density) / 7);
  return {
    kcalDelta,
    fatShare: Math.round(fatShare * 100) / 100,
    energyDensity: Math.round(density),
    weeklyKgEstimate: opts.targetKgPerWeek,
    reason:
      direction === "deficit"
        ? `Forbes: ${(fatShare * 100).toFixed(0)}% gordura no Δ (densidade ${Math.round(density)} kcal/kg).`
        : `Forbes: ${(fatShare * 100).toFixed(0)}% gordura no ganho (densidade ${Math.round(density)} kcal/kg).`,
  };
}

// ---------- Proteína dinâmica ----------

/**
 * Alvo de proteína g/dia, ajustado por LBM, fase e volume semanal de treino.
 * Refs: Helms 2014, Phillips 2016, Morton 2018, Stokes 2018.
 * - Manter: 1.6 g/kg PT
 * - Bulk: 1.8 g/kg PT
 * - Cut: 2.3 g/kg PT (proteção de LBM)
 * Quando há %BF, usa LBM: 2.0–2.6 g/kg LBM.
 * volumeZone: sobe meta em semanas de alto volume (MAV–MRV → +0.1–0.2 g/kg).
 */
export function dynamicProteinTarget(opts: {
  weight: number;
  bodyFatPct?: number;
  goal: "cut" | "manter" | "bulk";
  /**
   * Zona de volume da semana atual — aumenta meta proteica em semanas intensas.
   * Stokes 2018 (Nutrients): demanda proteica sobe proporcionalmente ao volume.
   */
  volumeZone?: "abaixo_MEV" | "MEV_MAV" | "MAV_MRV" | "acima_MRV";
}): number {
  let base: number;
  if (opts.bodyFatPct && opts.bodyFatPct > 0) {
    const lbm = (1 - opts.bodyFatPct / 100) * opts.weight;
    const perLbm = opts.goal === "cut" ? 2.6 : opts.goal === "bulk" ? 2.2 : 2.0;
    base = Math.round(lbm * perLbm);
  } else {
    const perKg = opts.goal === "cut" ? 2.3 : opts.goal === "bulk" ? 1.8 : 1.6;
    base = Math.round(opts.weight * perKg);
  }
  // Ajuste por volume semanal (Stokes 2018, Phillips & Van Loon 2011)
  const volBonus =
    opts.volumeZone === "MAV_MRV"
      ? Math.round(opts.weight * 0.1)
      : opts.volumeZone === "acima_MRV"
        ? Math.round(opts.weight * 0.1) // acima MRV não aumenta mais
        : opts.volumeZone === "MEV_MAV"
          ? 0
          : 0;
  return base + volBonus;
}

export * from "./redS";
export * from "./cyclePhase";
