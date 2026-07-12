// ============================================================
// Readiness Score — ACWR como indicador auxiliar
//
// Versão anterior usava ACWR como determinante principal
// (multiplicador direto sobre recovery). Impellizzeri et al.
// 2021 demonstraram que ACWR tem baixa validade preditiva
// isoladamente — confunde distribuição de carga com risco real.
//
// Nova arquitetura:
//   - Recovery Score (adaptativo) = base (60%)
//   - Tendência de força (e1RM)   = contexto de treino (25%)
//   - ACWR                        = indicador auxiliar (15%)
//     → só gera penalidade se CONVERGIR com recovery baixo
//
// Confiança explícita por componente:
//   - Recovery: baixa se < 3 registros de wellness
//   - Força: baixa se < 3 sessões no período
//   - ACWR: baixa se < 2 semanas de histórico
//
// Refs:
//   - Impellizzeri 2021 (Sports Med): limitações do ACWR
//   - Gabbett 2016 (BJSM): contexto original do ACWR
//   - Kellmann 2018: recovery multidimensional
//   - Helms 2018: monitoramento de força para overreaching
// ============================================================

import type { SessionEntry } from "@/lib/today-store-types";
import type { AdaptiveRecoveryBreakdown } from "./adaptiveRecoveryScore";
import type { SignalConfidence } from "@/domain/orchestrator";
import { calcACWR } from "@/domain/fatigue/acwr";

export type ReadinessLevel = "pronto" | "cauteloso" | "deload";

export type AdaptiveReadinessResult = {
  score: number;
  level: ReadinessLevel;
  reasons: string[];
  insufficient: boolean;
  confidence: SignalConfidence;
  confidenceReason: string;
  /** Contribuições dos três componentes para diagnóstico. */
  components: {
    recovery: number; // 0–100
    strengthTrend: number; // 0–100
    acwr: number; // 0–100
  };
  /** ACWR como contexto — nunca como diagnóstico isolado. */
  acwrContext: {
    ratio: number;
    zone: "baixa" | "otima" | "atencao" | "alto_risco";
    isAlarmAlone: boolean; // sempre false nesta versão
  };
};

// ── Força recente: proxy de overreaching ─────────────────
function strengthTrendScore(sessions: SessionEntry[]): {
  score: number;
  trend: "subindo" | "estavel" | "descendo" | "insuficiente";
  n: number;
} {
  // Volume total por semana (carga × reps × séries) como proxy de capacidade
  const now = Date.now();
  const week = (offset: number) => {
    const start = now - (offset + 1) * 7 * 86_400_000;
    const end = now - offset * 7 * 86_400_000;
    return sessions
      .filter((s) => {
        const t = new Date(s.date).getTime();
        return t >= start && t < end;
      })
      .reduce((acc, s) => acc + s.carga * s.reps * s.series, 0);
  };

  const w0 = week(0); // esta semana
  const w1 = week(1); // semana passada
  const w2 = week(2); // 2 semanas atrás

  const hasData = w0 > 0 || w1 > 0 || w2 > 0;
  if (!hasData) return { score: 50, trend: "insuficiente", n: 0 };

  const n = sessions.filter((s) => {
    const d = (now - new Date(s.date).getTime()) / 86_400_000;
    return d <= 21;
  }).length;

  // Tendência: compara esta semana vs média das 2 anteriores
  const prevAvg = (w1 + w2) / 2;
  if (prevAvg === 0) return { score: 60, trend: "estavel", n };

  const ratio = w0 / prevAvg;

  if (ratio >= 1.05) return { score: 80, trend: "subindo", n };
  if (ratio >= 0.9) return { score: 60, trend: "estavel", n };
  return { score: 35, trend: "descendo", n };
}

// ── Score numérico do ACWR → 0..100 ──────────────────────
function acwrToScore(zone: string): number {
  if (zone === "baixa") return 70; // recuperado mas sub-estimulado
  if (zone === "otima") return 90;
  if (zone === "atencao") return 50;
  return 25; // alto_risco
}

// ── Readiness principal ───────────────────────────────────
export function adaptiveReadinessScore(
  recovery: AdaptiveRecoveryBreakdown,
  sessions: SessionEntry[],
): AdaptiveReadinessResult {
  const reasons: string[] = [];

  if (recovery.insufficient) {
    return {
      score: 0,
      level: "cauteloso",
      reasons: ["Registre bem-estar por ≥ 2 dias para calcular o Readiness."],
      insufficient: true,
      confidence: "ausente",
      confidenceReason: "Dados de wellness insuficientes.",
      components: { recovery: 0, strengthTrend: 50, acwr: 50 },
      acwrContext: { ratio: 1, zone: "otima", isAlarmAlone: false },
    };
  }

  // ── Componente 1: Recovery (60%) ──────────────────────────
  const recoveryScore = recovery.score;

  // ── Componente 2: Tendência de força (25%) ────────────────
  const { score: strScore, trend: strTrend, n: strN } = strengthTrendScore(sessions);

  // ── Componente 3: ACWR auxiliar (15%) ─────────────────────
  const acwrResult = calcACWR(sessions);
  const acwrScore = acwrToScore(acwrResult.zone);

  // Pesos: Recovery é o sinal mais determinante (70%).
  // Força valida a carga acumulada (20%). ACWR é auxiliar (10%).
  let score = Math.round(recoveryScore * 0.7 + strScore * 0.2 + acwrScore * 0.1);

  // Penalidade de sono curto: sono < 6h suprime readiness independente da força.
  // recovery.sleep/35 reconstitui o unit do componente de sono.
  // Se unit < 0.45 (aprox. sono < 6h), aplica penalidade proporcional.
  const sleepUnit = recovery.sleep / 35;
  if (sleepUnit < 0.45) {
    const sleepPenalty = Math.round((0.45 - sleepUnit) * 40);
    score = Math.max(0, score - sleepPenalty);
  }

  // ── Razões qualitativas ───────────────────────────────────
  if (recovery.trendAlert) reasons.push("Tendência de queda em sono ou energia nos últimos dias.");
  if (recovery.sleep < 18) reasons.push("Sono curto ou de baixa qualidade.");
  if (recovery.stressLoad < 15) reasons.push("Estresse / dor muscular elevados.");
  if (recovery.vitality < 8) reasons.push("Energia e humor abaixo do seu baseline.");
  if (recovery.hasWearable && recovery.autonomic < 10)
    reasons.push("RHR/HRV abaixo do baseline pessoal.");
  if (strTrend === "descendo")
    reasons.push("Volume de treino em queda — possível fadiga acumulada.");

  // ACWR só gera aviso se convergir com recovery comprometido
  if (acwrResult.zone === "alto_risco" && recoveryScore < 55) {
    reasons.push(
      `ACWR ${acwrResult.acwr.toFixed(2)} — carga aguda elevada, convergindo com recovery baixo.`,
    );
  } else if (acwrResult.zone === "atencao" && recoveryScore < 45) {
    reasons.push(`ACWR ${acwrResult.acwr.toFixed(2)} — carga elevada (indicador auxiliar).`);
  }

  if (reasons.length === 0) reasons.push("Sinais consistentes de boa recuperação.");

  // ── Level ─────────────────────────────────────────────────
  // Threshold calibrado para a escala atual de Recovery (blend
  // relativo+absoluto): um atleta consistentemente saudável raramente
  // ultrapassa ~67-70, já que o componente relativo nunca soma 100%
  // mesmo na própria média pessoal. 65 reflete "pronto" sem exigir
  // recovery artificialmente perfeito.
  let level: ReadinessLevel;
  if (score >= 65) level = "pronto";
  else if (score >= 45) level = "cauteloso";
  else level = "deload";

  // ── Confiança ─────────────────────────────────────────────
  const hasGoodRecovery = recovery.confidence === "alta" || recovery.confidence === "media";
  const hasGoodStrength = strN >= 3;
  const hasGoodACWR =
    sessions.filter((s) => {
      const d = (Date.now() - new Date(s.date).getTime()) / 86_400_000;
      return d <= 14;
    }).length >= 4;

  const goodSignals = [hasGoodRecovery, hasGoodStrength, hasGoodACWR].filter(Boolean).length;

  let confidence: SignalConfidence;
  let confidenceReason: string;

  if (goodSignals === 3) {
    confidence = "alta";
    confidenceReason = "Recovery, força e carga com dados suficientes.";
  } else if (goodSignals === 2) {
    confidence = "media";
    const missing: string[] = [];
    if (!hasGoodRecovery) missing.push("poucos registros de wellness");
    if (!hasGoodStrength) missing.push("poucas sessões recentes");
    if (!hasGoodACWR) missing.push("histórico de treino < 2 semanas");
    confidenceReason = `Faltando: ${missing.join(", ")}.`;
  } else {
    confidence = "baixa";
    const missing: string[] = [];
    if (!hasGoodRecovery) missing.push("wellness (< 3 registros)");
    if (!hasGoodStrength) missing.push("sessões recentes (< 3)");
    if (!hasGoodACWR) missing.push("histórico de carga (< 2 sem)");
    confidenceReason = `Dados insuficientes: ${missing.join(", ")}.`;
  }

  return {
    score,
    level,
    reasons,
    insufficient: false,
    confidence,
    confidenceReason,
    components: {
      recovery: recoveryScore,
      strengthTrend: strScore,
      acwr: acwrScore,
    },
    acwrContext: {
      ratio: acwrResult.acwr,
      zone: acwrResult.zone,
      isAlarmAlone: false, // nunca alarma isolado
    },
  };
}
