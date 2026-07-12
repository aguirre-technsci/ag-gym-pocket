// ============================================================
// Overtraining Risk Score — risco de overreaching/overtraining
//
// Sintetiza sinais fisiológicos e subjetivos em um score 0-100
// com classificação de risco e linguagem adaptativa de treino.
//
// Filosofia: nenhum sinal decide sozinho. A convergência de
// múltiplos sinais fracos é mais confiável que um sinal forte.
//
// Refs:
//   - Kreher & Schwartz 2012 (JOSPT) — overtraining syndrome review
//   - Meeusen et al. 2013 (MSSE) — European College of Sport Science
//     consensus statement on overtraining
//   - Kellmann 2018 — multidimensional recovery monitoring
//   - Halson 2014 — monitoring training load in athletic populations
// ============================================================

import type { DailyWellness } from "../recovery/wellness";
import type { SessionEntry } from "@/lib/today-store-types";

export type OvertTrainingRiskLevel =
  | "baixo" // 0-25
  | "moderado" // 26-50
  | "elevado" // 51-75
  | "critico"; // 76-100

export type OvertTrainingRiskResult = {
  score: number; // 0-100
  level: OvertTrainingRiskLevel;
  signals: string[]; // sinais detectados (explicabilidade)
  missingData: string[]; // o que falta para análise mais confiável
  confidence: "baixa" | "media" | "alta";
  /**
   * Linguagem adaptativa para o HOJE.
   * Ex: "Hoje o objetivo é manutenção de estímulo, não progressão máxima."
   */
  todayIntent: string;
  /**
   * Recomendação curta de ajuste de treino.
   */
  trainingAdjustment: string;

  // ── Consequências sistêmicas ─────────────────────────────
  // O sinal de overtraining agora tem efeito operacional real.
  // Sinais mortos (calculados mas sem efeito) aumentam complexidade
  // sem valor — todo sinal deve ser modifier, veto ou dampener.

  /**
   * Bloqueia progressão de carga quando risco ≥ elevado.
   * Injetado diretamente no trainingAction do orchestrator.
   */
  progressionBlocked: boolean;

  /**
   * Fator multiplicativo aplicado sobre a confiança de outros sinais
   * quando overtraining é elevado/crítico. 0.7 = reduz 30% da confiança.
   * Ex: recovery score 80 × dampener 0.70 = 56 (ponderado pelo risco).
   */
  confidenceDampener: number;

  /**
   * Redução percentual de volume recomendada por este sinal isoladamente.
   * O orchestrator combina com outros modificadores.
   */
  volumeReductionPct: number;
};

// ── Helpers ────────────────────────────────────────────────

function avg(vals: (number | undefined)[]): number | null {
  const v = vals.filter((x): x is number => typeof x === "number");
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

function recentDays(wellness: DailyWellness[], days: number): DailyWellness[] {
  const cutoff = Date.now() - days * 86_400_000;
  return wellness
    .filter((w) => new Date(w.date).getTime() >= cutoff)
    .sort((a, b) => b.date.localeCompare(a.date));
}

// ── Score principal ────────────────────────────────────────

export function calcOvertTrainingRisk(
  wellness: DailyWellness[],
  sessions: SessionEntry[],
  /** e1RM trend: negativo = queda, 0 = estável, positivo = subindo */
  strengthDeltaPct: number,
  /** Recovery score atual (0-100) */
  recoveryScore: number,
): OvertTrainingRiskResult {
  const signals: string[] = [];
  const missing: string[] = [];
  let score = 0;
  let maxScore = 0;

  const w7 = recentDays(wellness, 7);
  const w14 = recentDays(wellness, 14);

  // ── Sinal 1: Motivação persistentemente baixa ─────────
  // Kreher 2012: perda de motivação é um dos primeiros sinais
  // comportamentais de overreaching.
  maxScore += 20;
  const motAvg = avg(w7.map((w) => w.motivation));
  if (motAvg === null) {
    missing.push("motivação (últimos 7 dias)");
  } else if (motAvg <= 2) {
    score += 20;
    signals.push(`motivação muito baixa (média ${motAvg.toFixed(1)}/5 nos últimos 7 dias)`);
  } else if (motAvg <= 3) {
    score += 10;
    signals.push(`motivação abaixo do ideal (média ${motAvg.toFixed(1)}/5)`);
  }

  // ── Sinal 2: Queda de força (e1RM) ───────────────────
  // Meeusen 2013: queda de performance é critério diagnóstico central.
  maxScore += 20;
  if (strengthDeltaPct < -8) {
    score += 20;
    signals.push(
      `queda de performance de ${Math.abs(strengthDeltaPct).toFixed(1)}% no e1RM estimado`,
    );
  } else if (strengthDeltaPct < -3) {
    score += 10;
    signals.push(`leve queda de performance (${Math.abs(strengthDeltaPct).toFixed(1)}% no e1RM)`);
  }

  // ── Sinal 3: Recovery baixo persistente ──────────────
  maxScore += 15;
  if (recoveryScore < 40) {
    score += 15;
    signals.push(`recovery muito baixo (${recoveryScore}/100)`);
  } else if (recoveryScore < 55) {
    score += 8;
    signals.push(`recovery abaixo do ideal (${recoveryScore}/100)`);
  }

  // ── Sinal 4: Sono degradado ───────────────────────────
  // Halson 2014: sono insuficiente é causa e consequência de overtraining.
  maxScore += 15;
  const sleepAvg = avg(w7.map((w) => w.sleepHours));
  const sqAvg = avg(w7.map((w) => w.sleepQuality));
  if (sleepAvg !== null && sleepAvg < 6) {
    score += 10;
    signals.push(`sono médio de ${sleepAvg.toFixed(1)}h (abaixo do recomendado)`);
  }
  if (sqAvg !== null && sqAvg <= 2) {
    score += 5;
    signals.push(`qualidade de sono ruim (média ${sqAvg.toFixed(1)}/5)`);
  }
  if (sleepAvg === null) missing.push("horas de sono recentes");

  // ── Sinal 5: Dor muscular persistente ────────────────
  // DOMS elevado por >5 dias sugere recuperação incompleta.
  maxScore += 15;
  const sorenessAvg = avg(w7.map((w) => w.soreness));
  if (sorenessAvg !== null && sorenessAvg >= 4) {
    score += 15;
    signals.push(`dor muscular persistente (média ${sorenessAvg.toFixed(1)}/5 nos últimos 7 dias)`);
  } else if (sorenessAvg !== null && sorenessAvg >= 3) {
    score += 7;
    signals.push(`dor muscular moderada persistente (${sorenessAvg.toFixed(1)}/5)`);
  }
  if (sorenessAvg === null) missing.push("dor muscular recente");

  // ── Sinal 6: Apetite reduzido ─────────────────────────
  // Mountjoy 2023 (RED-S): apetite suprimido = sinal de déficit energético crônico.
  maxScore += 10;
  const appAvg = avg(w7.map((w) => w.appetite));
  if (appAvg !== null && appAvg <= 2) {
    score += 10;
    signals.push(`apetite reduzido (média ${appAvg.toFixed(1)}/5) — possível déficit energético`);
  } else if (appAvg !== null && appAvg <= 3) {
    score += 5;
    signals.push(`apetite abaixo do normal`);
  }
  if (appAvg === null) missing.push("apetite recente");

  // ── Sinal 7: Estresse elevado ─────────────────────────
  maxScore += 5;
  const stressAvg = avg(w7.map((w) => w.stress));
  if (stressAvg !== null && stressAvg >= 4) {
    score += 5;
    signals.push(`estresse elevado (média ${stressAvg.toFixed(1)}/5)`);
  }

  // ── Sinal 8: Energia cronicamente baixa ───────────────
  // Energia ≤ 2/5 por 7 dias é sinal independente de overreaching
  // mesmo quando sono e carga parecem ok (Meeusen et al. 2013).
  maxScore += 5;
  const energyAvg = avg(w7.map((w) => w.energy));
  if (energyAvg !== null && energyAvg <= 2.0) {
    score += 5;
    signals.push(`energia cronicamente baixa (média ${energyAvg.toFixed(1)}/5)`);
  } else if (energyAvg !== null && energyAvg <= 2.5) {
    score += 2;
    signals.push(`energia abaixo do ideal (média ${energyAvg.toFixed(1)}/5)`);
  }

  // ── Normalização e classificação ──────────────────────
  const normalised = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

  const level: OvertTrainingRiskLevel =
    normalised >= 76
      ? "critico"
      : normalised >= 51
        ? "elevado"
        : normalised >= 26
          ? "moderado"
          : "baixo";

  // ── Confiança baseada em dados disponíveis ────────────
  const dataPoints = [motAvg, sleepAvg, sqAvg, sorenessAvg, appAvg, stressAvg].filter(
    (v) => v !== null,
  ).length;
  const confidence: OvertTrainingRiskResult["confidence"] =
    dataPoints >= 5 && w14.length >= 5
      ? "alta"
      : dataPoints >= 3 && w7.length >= 3
        ? "media"
        : "baixa";

  // ── Linguagem adaptativa ──────────────────────────────
  const todayIntent =
    level === "critico"
      ? "Hoje o foco é recuperação ativa, não progressão. O sistema sugere pausar a sobrecarga."
      : level === "elevado"
        ? "Hoje o objetivo é manutenção de estímulo, não progressão máxima. Reduza volume e intensidade."
        : level === "moderado"
          ? "Hoje treine com cautela. Priorize técnica e sensação em vez de carga máxima."
          : "Sinais dentro do esperado. Você pode progredir normalmente hoje.";

  const trainingAdjustment =
    level === "critico"
      ? "Considere deload completo ou folga ativa (caminhada, mobilidade)"
      : level === "elevado"
        ? "Reduza séries em 30-40% e evite falha muscular. Sem recordes hoje."
        : level === "moderado"
          ? "Mantenha carga mas reduz séries em 1-2 por grupo. Fique longe da falha."
          : "Progrida conforme planejado.";

  // ── Consequências sistêmicas (modifier / veto / dampener) ──
  // Princípio: sinais calculados devem ter efeito operacional real.
  // Sinal morto = complexidade sem valor (auditoria 2026).

  /** Bloqueia progressão quando risco é elevado ou crítico */
  const progressionBlocked = level === "elevado" || level === "critico";

  /**
   * Dampener de confiança — reduz a confiança de inferências
   * dependentes quando overtraining está presente.
   * Meeusen 2013: overreaching compromete a interpretabilidade dos
   * demais sinais fisiológicos.
   */
  const confidenceDampener =
    level === "critico" ? 0.6 : level === "elevado" ? 0.75 : level === "moderado" ? 0.9 : 1.0; // baixo = sem dampening

  /** Redução de volume recomendada por este sinal */
  const volumeReductionPct =
    level === "critico" ? 50 : level === "elevado" ? 35 : level === "moderado" ? 15 : 0;

  return {
    score: normalised,
    level,
    signals,
    missingData: missing,
    confidence,
    todayIntent,
    trainingAdjustment,
    progressionBlocked,
    confidenceDampener,
    volumeReductionPct,
  };
}
