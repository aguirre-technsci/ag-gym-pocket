// ============================================================
// Volume Distribution Engine (VDE) + Session Saturation Engine (SSE)
// RFC 3
//
// VDE: avalia qualidade da distribuição semanal de volume.
// SSE: detecta ponto de retorno decrescente dentro da sessão.
//
// Refs:
//   - Schoenfeld 2016 (frequência)
//   - Grgic 2018 (frequência e hipertrofia)
//   - Krieger 2010 (sets múltiplos)
//   - Israetel/Helms (curva de retorno decrescente)
//   - Pareja-Blanco (velocity loss como proxy de saturação)
// ============================================================

import type { SessionEntry } from "@/lib/today-store-types";

// ── Volume Distribution Engine ────────────────────────────

export type VDSClass = "muito_concentrado" | "subotimo" | "bom" | "excelente";

export type VolumeDistributionResult = {
  concentrationRatio: number; // MaxSessionVolume / WeeklyVolume
  vds: number; // Volume Distribution Score 0–100
  adjustedVDS: number; // VDS ajustado por recovery
  classification: VDSClass;
  maxSessionSets: number;
  weeklyTotalSets: number;
  confidence: number;
  insight: string;
};

/**
 * Avalia a distribuição semanal do volume por grupo muscular.
 *
 * @param weeklySetsBySession  Array de sessões, cada uma com {date, sets} por grupo
 * @param recoveryScore        Recovery Score atual (0–100) para ajuste
 */
export function calcVolumeDistribution(
  weeklySetsBySession: { date: string; setsByGroup: Map<string, number> }[],
  recoveryScore: number,
): Map<string, VolumeDistributionResult> {
  const results = new Map<string, VolumeDistributionResult>();

  // Coleta todos os grupos musculares
  const allGroups = new Set<string>();
  weeklySetsBySession.forEach((s) => s.setsByGroup.forEach((_, g) => allGroups.add(g)));

  for (const group of allGroups) {
    const sessionSets = weeklySetsBySession.map((s) => s.setsByGroup.get(group) ?? 0);
    const weeklyTotal = sessionSets.reduce((a, b) => a + b, 0);
    const maxSession = Math.max(...sessionSets);

    if (weeklyTotal === 0) continue;

    const cr = maxSession / weeklyTotal; // Concentration Ratio
    const vds = Math.round((1 - cr) * 100); // Volume Distribution Score
    const adj = Math.round(vds * (recoveryScore / 100)); // Ajustado por recovery

    const cls: VDSClass =
      adj >= 70 ? "excelente" : adj >= 50 ? "bom" : adj >= 30 ? "subotimo" : "muito_concentrado";

    const insight =
      cr >= 0.9
        ? `Volume de ${group} concentrado em 1 sessão. Redistribuir em 2× pode reduzir fadiga aguda.`
        : cr >= 0.6
          ? `Volume de ${group} moderadamente concentrado.`
          : `Distribuição de ${group} adequada.`;

    // Confiança: baseada em consistência de treino
    const trainedWeeks = sessionSets.filter((s) => s > 0).length;
    const confidence = Math.min(1, trainedWeeks / Math.max(1, weeklySetsBySession.length));

    results.set(group, {
      concentrationRatio: Math.round(cr * 100) / 100,
      vds,
      adjustedVDS: adj,
      classification: cls,
      maxSessionSets: maxSession,
      weeklyTotalSets: weeklyTotal,
      confidence: Math.round(confidence * 100) / 100,
      insight,
    });
  }

  return results;
}

// ── Session Saturation Engine ─────────────────────────────

export type SaturationState = "baixa" | "adequado" | "alta" | "retorno_decrescente";

export type SessionSaturationResult = {
  saturationIndex: number; // SI 0–100
  state: SaturationState;
  performanceDrop: number; // PD 0–1
  sessionFatigueCost: number; // SFC 0–100
  fatigueEfficiencyRatio: number; // FER = ERS / SFC
  ferClass: "ineficiente" | "adequado" | "excelente";
  mrvAdj: number; // MRV ajustado = MRV × (1 - SI/100)
  insight: string;
  confidence: number;
};

/**
 * Detecta ponto de retorno decrescente durante/após uma sessão.
 *
 * @param firstSetLoad    Carga na primeira série do exercício principal
 * @param lastSetLoad     Carga na última série (ou reps como proxy)
 * @param firstSetReps    Reps na primeira série
 * @param lastSetReps     Reps na última série
 * @param firstSetRIR     RIR na primeira série
 * @param lastSetRIR      RIR na última série (queda = mais perto da falha)
 * @param volumeSets      Total de séries na sessão
 * @param mrvForGroup     MRV atual do grupo principal
 * @param totalERS        ERS total da sessão (do ERE)
 * @param durationMin     Duração da sessão em minutos
 * @param intensity       Intensidade relativa média (0–1)
 */
export function calcSessionSaturation(opts: {
  firstSetReps: number;
  lastSetReps: number;
  firstSetRIR: number;
  lastSetRIR: number;
  volumeSets: number;
  mrvForGroup: number;
  totalERS: number;
  durationMin: number;
  intensity: number;
}): SessionSaturationResult {
  const {
    firstSetReps,
    lastSetReps,
    firstSetRIR,
    lastSetRIR,
    volumeSets,
    mrvForGroup,
    totalERS,
    durationMin,
    intensity,
  } = opts;

  // Performance Drop: PD = (initial - final) / initial
  const pd = firstSetReps > 0 ? Math.max(0, (firstSetReps - lastSetReps) / firstSetReps) : 0;

  // Volume Factor: % do MRV atingido
  const volumeFactor = mrvForGroup > 0 ? Math.min(1, volumeSets / mrvForGroup) : 0.5;

  // RIR Decay: quão mais perto da falha ficou
  const rirDecay = Math.max(0, (firstSetRIR - lastSetRIR) / Math.max(1, firstSetRIR));

  // Saturation Index: SI = (PD×0.5) + (VolumeFactor×0.3) + (RIRDecay×0.2)
  const si = Math.round((pd * 0.5 + volumeFactor * 0.3 + rirDecay * 0.2) * 100);

  const state: SaturationState =
    si >= 70 ? "retorno_decrescente" : si >= 50 ? "alta" : si >= 30 ? "adequado" : "baixa";

  // Session Fatigue Cost: SFC = (ERS×0.4) + (Volume×0.2) + (Intensity×0.3) + (Duration×0.1) — normalizado 0–100
  const sfcRaw = totalERS * 0.4 + volumeSets * 2 * 0.2 + intensity * 100 * 0.3 + durationMin * 0.1;
  const sfc = Math.min(100, Math.round(sfcRaw));

  // Fatigue Efficiency Ratio: FER = ERS / SFC
  const fer = sfc > 0 ? Math.round((totalERS / sfc) * 100) / 100 : 0;
  const ferClass: SessionSaturationResult["ferClass"] =
    fer < 0.8 ? "ineficiente" : fer < 1.2 ? "adequado" : "excelente";

  // MRV ajustado por saturação: MRV_adj = MRV × (1 - SI/100)
  const mrvAdj = Math.round(mrvForGroup * (1 - si / 100));

  const insight =
    si >= 70
      ? "Retorno decrescente detectado. Séries adicionais geram mais fadiga que estímulo."
      : si >= 50
        ? `Saturação moderada. Performance caiu ${Math.round(pd * 100)}% — avalie encerrar.`
        : si >= 30
          ? "Sessão adequada. Ainda há margem para mais séries se necessário."
          : "Baixa saturação. Volume poderia ser aumentado.";

  // Confiança: baseada em completude dos dados
  const hasRIR = firstSetRIR !== undefined && lastSetRIR !== undefined;
  const confidence = hasRIR ? 0.85 : 0.6;

  return {
    saturationIndex: si,
    state,
    performanceDrop: Math.round(pd * 100) / 100,
    sessionFatigueCost: sfc,
    fatigueEfficiencyRatio: fer,
    ferClass,
    mrvAdj,
    insight,
    confidence,
  };
}
