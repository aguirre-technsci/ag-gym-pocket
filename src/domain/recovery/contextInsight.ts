// ============================================================
// Contextual Interpretation Engine
//
// Combina sinais já calculados (Recovery, Readiness, fadiga de
// treino, aderência nutricional do dia/semana, sono, hidratação,
// dor subjetiva) e produz uma leitura em linguagem natural com
// 1–3 sugestões priorizadas para HOJE.
//
// Não é "outro score". É a *interpretação* sobre os scores já
// existentes — equivalente ao que apps tipo Whoop/Oura/Athlytic
// chamam de "daily story" / "morning brief".
//
// Inputs vêm prontos do store; este módulo NÃO lê IndexedDB.
// ============================================================

import type { DailyWellness } from "./wellness";
import type { RecoveryBreakdown } from "./recoveryScore";
import type { ReadinessResult } from "./readinessScore";
import type { SessionEntry } from "@/lib/today-store-types";

export type InsightTone = "good" | "neutral" | "warn" | "bad";
export type InsightKind =
  "recovery" | "training" | "nutrition" | "sleep" | "hydration" | "adherence";

export type InsightSignal = {
  kind: InsightKind;
  tone: InsightTone;
  text: string;
};

export type InsightState = "otimo" | "moderado" | "atencao" | "alerta";

export type ContextInsight = {
  state: InsightState;
  headline: string; // 1 frase curta, ex.: "Recuperação moderada"
  summary: string; // 1 frase explicando o porquê
  signals: InsightSignal[]; // 3–5 itens priorizados
  suggestions: string[]; // 1–3 ações para HOJE
  insufficient: boolean; // dados insuficientes
};

export type ContextInput = {
  recovery: RecoveryBreakdown;
  readiness: ReadinessResult;
  /** Sessões dos últimos ~28 dias. */
  sessions: SessionEntry[];
  /** Wellness dos últimos ~7 dias. */
  wellness7: DailyWellness[];
  /** Proteína (g) já consumida HOJE — agregada pelo chamador. */
  protToday: number;
  /** Calorias já consumidas HOJE — agregada pelo chamador. */
  kcalToday: number;
  /** Dias dos últimos 7 com refeições registradas. */
  loggedDays7: number;
  /** Dias dos últimos 7 em que o piso de proteína foi batido. */
  proteinHitDays7: number;
  /** Consumo de água do dia (ml). */
  waterToday: number;
  /** Meta de água do dia (ml, considerando treino/cardio). */
  waterTarget: number;
  /** Pisos / meta de macros do perfil. */
  protTarget: number;
  protMin: number;
  kcalTarget: number;
  kcalMin: number;
  /** Hora local 0–23 — usada para suavizar julgamento de macros antes do fim do dia. */
  hour: number;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function weeklyTonnage(sessions: SessionEntry[], weeksAgo: number): number {
  const end = Date.now() - weeksAgo * 7 * 86400000;
  const start = end - 7 * 86400000;
  return sessions
    .filter((s) => {
      const t = new Date(s.date).getTime();
      return t >= start && t < end;
    })
    .reduce((a, s) => a + s.carga * s.reps * s.series, 0);
}

/**
 * Fator de expectativa do dia (0..1) — quanto do dia "já passou".
 * Antes das 10h ainda é cedo para julgar macros; depois das 20h cobra integral.
 */
function dayProgress(hour: number): number {
  if (hour < 10) return 0.25;
  if (hour < 14) return 0.45;
  if (hour < 18) return 0.7;
  if (hour < 21) return 0.9;
  return 1.0;
}

export function contextInsight(input: ContextInput): ContextInsight {
  const {
    recovery,
    readiness,
    sessions,
    wellness7,
    protToday,
    kcalToday,
    loggedDays7,
    proteinHitDays7,
    waterToday,
    waterTarget,
    protTarget,
    protMin,
    kcalTarget,
    kcalMin,
    hour,
  } = input;

  // Dados insuficientes: caímos no estado neutro até o usuário registrar.
  if (recovery.insufficient || wellness7.length < 2) {
    return {
      state: "moderado",
      headline: "Sem leitura fisiológica ainda",
      summary:
        "Registre seu bem-estar por pelo menos 2 dias para gerar uma interpretação confiável.",
      signals: [],
      suggestions: ["Registre seu bem-estar para gerar uma interpretação confiável."],
      insufficient: true,
    };
  }

  const signals: InsightSignal[] = [];
  const suggestions: string[] = [];

  // -------- 1) Recovery + sono --------
  const last = wellness7[wellness7.length - 1];
  const sleepHrs = last?.sleepHours ?? 0;
  if (sleepHrs > 0 && sleepHrs < 6) {
    signals.push({
      kind: "sleep",
      tone: "bad",
      text: `Sono curto ontem (${sleepHrs.toFixed(1)}h) impactando readiness.`,
    });
    suggestions.push("Dormir 7–8h hoje para reverter o débito.");
  } else if (sleepHrs >= 7.5) {
    signals.push({
      kind: "sleep",
      tone: "good",
      text: `Sono adequado (${sleepHrs.toFixed(1)}h) sustentando recuperação.`,
    });
  }

  if (recovery.stressLoad < 15) {
    signals.push({
      kind: "recovery",
      tone: "warn",
      text: "Dor muscular / estresse percebido elevados.",
    });
    suggestions.push("Reduzir RPE alvo hoje (-1) e priorizar mobilidade.");
  } else if (recovery.vitality < 8) {
    signals.push({
      kind: "recovery",
      tone: "warn",
      text: "Energia e humor abaixo do habitual.",
    });
  } else if (recovery.score >= 75) {
    signals.push({
      kind: "recovery",
      tone: "good",
      text: "Marcadores subjetivos consistentes — bom janela para volume.",
    });
  }

  // -------- 2) Treino: carga semanal vs média --------
  const thisWeek = weeklyTonnage(sessions, 0);
  const ref =
    (weeklyTonnage(sessions, 1) + weeklyTonnage(sessions, 2) + weeklyTonnage(sessions, 3)) / 3;
  const ratio = ref > 0 ? thisWeek / ref : 1;
  if (ratio > 1.3) {
    signals.push({
      kind: "training",
      tone: "warn",
      text: `Volume acumulado +${Math.round((ratio - 1) * 100)}% vs média recente.`,
    });
    suggestions.push("Cap de séries hoje: ficar próximo do MEV do grupo.");
  } else if (ratio < 0.7 && ref > 0) {
    signals.push({
      kind: "training",
      tone: "neutral",
      text: "Volume baixo nesta semana — janela de supercompensação.",
    });
  } else if (ref > 0) {
    signals.push({
      kind: "training",
      tone: "good",
      text: "Carga semanal dentro da faixa de progressão.",
    });
  }

  // -------- 3) Nutrição HOJE (proteína / calorias) --------
  const dp = dayProgress(hour);
  const protExpected = protTarget * dp;
  const kcalExpectedMin = kcalMin * dp;

  if (protToday >= protTarget * 0.95) {
    signals.push({
      kind: "nutrition",
      tone: "good",
      text: `Proteína no alvo (${Math.round(protToday)}/${protTarget} g).`,
    });
  } else if (protToday < protExpected * 0.6 && hour >= 14) {
    signals.push({
      kind: "nutrition",
      tone: "bad",
      text: `Proteína atrasada (${Math.round(protToday)} g) para o horário.`,
    });
    const left = Math.max(0, protTarget - protToday);
    suggestions.push(
      `Distribuir ~${Math.round(left / Math.max(1, 4 - Math.floor(hour / 5)))} g de proteína nas próximas refeições.`,
    );
  } else if (protToday < protMin && hour >= 18) {
    signals.push({
      kind: "nutrition",
      tone: "warn",
      text: `Abaixo do piso (1.6 g/kg) — ${Math.round(protMin - protToday)} g faltando.`,
    });
  }

  if (kcalToday < kcalExpectedMin * 0.6 && hour >= 16) {
    signals.push({
      kind: "nutrition",
      tone: "warn",
      text: `Aporte calórico baixo (${Math.round(kcalToday)} kcal) — risco de EA insuficiente.`,
    });
  } else if (kcalToday > kcalTarget * 1.2) {
    signals.push({
      kind: "nutrition",
      tone: "warn",
      text: `Calorias acima da faixa alta (+${Math.round(kcalToday - kcalTarget)} kcal).`,
    });
  }

  // -------- 4) Hidratação --------
  const waterPct = waterTarget > 0 ? waterToday / waterTarget : 1;
  if (waterPct < dp * 0.5 && hour >= 12) {
    signals.push({
      kind: "hydration",
      tone: "bad",
      text: `Hidratação atrasada (${waterToday}/${waterTarget} ml).`,
    });
    suggestions.push(
      `Beber ${Math.max(0, Math.round(waterTarget * dp - waterToday))} ml até o fim da tarde.`,
    );
  } else if (waterPct >= 1) {
    signals.push({
      kind: "hydration",
      tone: "good",
      text: "Hidratação no alvo do dia.",
    });
  }

  // -------- 5) Aderência semanal (proteína) --------
  if (loggedDays7 >= 4) {
    if (proteinHitDays7 >= 5) {
      signals.push({
        kind: "adherence",
        tone: "good",
        text: `Piso de proteína batido em ${proteinHitDays7}/${loggedDays7} dias.`,
      });
    } else if (proteinHitDays7 <= 2) {
      signals.push({
        kind: "adherence",
        tone: "warn",
        text: `Piso de proteína em apenas ${proteinHitDays7}/${loggedDays7} dias.`,
      });
    }
  }

  // -------- Headline / state --------
  const score = readiness.score;
  let state: InsightState;
  let headline: string;
  if (score >= 80 && recovery.score >= 75) {
    state = "otimo";
    headline = "Recuperação ótima";
  } else if (score >= 65) {
    state = "moderado";
    headline = "Recuperação moderada";
  } else if (score >= 45) {
    state = "atencao";
    headline = "Recuperação parcial — atenção";
  } else {
    state = "alerta";
    headline = "Sinais de fadiga acumulada";
  }

  // Resumo cobrindo o principal driver.
  const bad = signals.find((s) => s.tone === "bad");
  const warn = signals.find((s) => s.tone === "warn");
  const good = signals.find((s) => s.tone === "good");
  const driver = bad ?? warn ?? good;
  const summary = driver ? driver.text : "Sinais fisiológicos dentro da normalidade.";

  // Ordena: bad → warn → neutral → good e limita a 5.
  const order: InsightTone[] = ["bad", "warn", "neutral", "good"];
  signals.sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone));
  const trimmed = signals.slice(0, 5);

  // Sugestão padrão se não houve nenhuma penalidade forte.
  if (suggestions.length === 0) {
    if (state === "otimo") {
      suggestions.push("Janela boa para sessão intensa (RPE 8–9).");
    } else if (state === "moderado") {
      suggestions.push("Manter RPE planejado; cuidar de sono e hidratação.");
    } else {
      suggestions.push("Cardio leve / mobilidade — adiar sessão pesada.");
    }
  }

  return {
    state,
    headline,
    summary,
    signals: trimmed,
    suggestions: suggestions.slice(0, 3),
    insufficient: false,
  };
}

// Garante a referência só para evitar warning em ambientes onde `clamp` não é usado.
void clamp;
