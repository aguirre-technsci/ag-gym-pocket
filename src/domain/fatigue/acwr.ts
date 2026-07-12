// ============================================================
// ACWR — Acute:Chronic Workload Ratio (versão EWMA suavizada)
//
// Modelo original: Gabbett TJ. BJSM 2016.
// Versão EWMA: Hulin BT et al. BJSM 2016 — evita spike artificial
// na janela aguda ao trocar janelas discretas por decaimento exponencial.
//
// Acute  = EWMA com meia-vida 7 dias  (k = ln2/7)
// Chronic = EWMA com meia-vida 28 dias (k = ln2/28)
// ACWR = Acute / Chronic
//
// Zona segura: 0.8 – 1.3 (Gabbett 2016, Hulin 2016)
// Risco elevado: > 1.5 (lesão 2–3× mais provável)
// ============================================================

import type { SessionEntry } from "@/lib/today-store-types";

export type ACWRResult = {
  acwr: number;
  acuteLoad: number;
  chronicLoad: number;
  zone: "baixa" | "otima" | "atencao" | "alto_risco";
  message: string;
  /**
   * Dias de histórico de carga disponível (primeiro treino até hoje).
   * Usado pelo Orchestrator para decidir se o ACWR é confiável.
   * Menos de 21 dias → ACWR estatisticamente instável; não usar como sinal de deload.
   */
  historyDays: number;
  /**
   * true quando historyDays < 21 — a janela crônica está incompleta.
   * O Orchestrator deve ignorar acwrZone quando este flag for true.
   */
  insufficientHistory: boolean;
};

const LN2 = Math.LN2;

/**
 * Calcula ACWR por EWMA sobre histórico de sessões.
 * Load diário = Σ(carga × reps × séries) de todas as sessões do dia.
 * Decaimento exponencial: w(d) = e^(−k × d), onde d = dias atrás.
 */
export function calcACWR(sessions: SessionEntry[], refDate: Date = new Date()): ACWRResult {
  if (sessions.length === 0) {
    return {
      acwr: 1,
      acuteLoad: 0,
      chronicLoad: 0,
      zone: "otima",
      message: "Sem histórico suficiente.",
      historyDays: 0,
      insufficientHistory: true,
    };
  }

  // Agrupa load por dia (string ISO)
  const loadByDate = new Map<string, number>();
  for (const s of sessions) {
    const load = s.carga * s.reps * s.series;
    loadByDate.set(s.date, (loadByDate.get(s.date) ?? 0) + load);
  }

  const refMs = refDate.getTime();
  const kAcute = LN2 / 7;
  const kChronic = LN2 / 28;

  let acuteNum = 0,
    acuteDen = 0;
  let chronicNum = 0,
    chronicDen = 0;

  for (const [dateStr, load] of loadByDate) {
    const daysAgo = (refMs - new Date(dateStr + "T00:00:00").getTime()) / 86_400_000;
    if (daysAgo < 0 || daysAgo > 56) continue; // só últimas 8 semanas
    const wAcute = Math.exp(-kAcute * daysAgo);
    const wChronic = Math.exp(-kChronic * daysAgo);
    acuteNum += load * wAcute;
    acuteDen += wAcute;
    chronicNum += load * wChronic;
    chronicDen += wChronic;
  }

  const acuteLoad = acuteDen > 0 ? acuteNum / acuteDen : 0;
  const chronicLoad = chronicDen > 0 ? chronicNum / chronicDen : 0;
  const acwr = chronicLoad > 0 ? Math.round((acuteLoad / chronicLoad) * 100) / 100 : 1;

  let zone: ACWRResult["zone"];
  let message: string;
  if (acwr < 0.8) {
    zone = "baixa";
    message = `ACWR ${acwr.toFixed(2)} — carga aguda baixa. Recuperação ativa em curso.`;
  } else if (acwr <= 1.3) {
    zone = "otima";
    message = `ACWR ${acwr.toFixed(2)} — zona ótima (0.8–1.3). Carga bem balanceada.`;
  } else if (acwr <= 1.5) {
    zone = "atencao";
    message = `ACWR ${acwr.toFixed(2)} — atenção. Carga aguda elevada vs crônica.`;
  } else {
    zone = "alto_risco";
    message = `ACWR ${acwr.toFixed(2)} — alto risco. Pico de carga excessivo (> 1.5×). Reduza volume.`;
  }

  // Calcula span histórico (primeiro treino → hoje)
  const allDates = Array.from(loadByDate.keys()).sort();
  const historyDays =
    allDates.length > 0
      ? Math.round((refMs - new Date(allDates[0] + "T00:00:00").getTime()) / 86_400_000)
      : 0;
  const insufficientHistory = historyDays < 21;

  return {
    acwr,
    acuteLoad: Math.round(acuteLoad),
    chronicLoad: Math.round(chronicLoad),
    zone,
    message,
    historyDays,
    insufficientHistory,
  };
}
