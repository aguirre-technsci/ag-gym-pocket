// ============================================================
// Inferência de Composição Corporal — convergência de sinais
//
// Integra todos os dados disponíveis em uma interpretação
// unificada, seguindo a tabela de convergência:
//
//   Peso  │ Cintura │ Força │ Interpretação
//   ──────┼─────────┼───────┼──────────────────────────
//   ↑     │ ↓       │ ↑     │ Recomposição (favorável)
//   ↑     │ ↑       │ ↑     │ Bulk / hipertrofia
//   ↓     │ ↓       │ ↔/↑   │ Cutting efetivo
//   ↓     │ ↑       │ ↓     │ Possível perda muscular
//   ↑     │ ↑       │ ↔     │ Ganho de gordura
//   ↔     │ ↓       │ ↑     │ Recomposição silenciosa
//
// Este módulo NÃO substitui phaseClassifier.ts — ele adiciona
// uma camada de convergência multi-sinal que a UI pode usar
// para gerar o insight mais importante de composição corporal.
//
// Refs:
//   - Barakat 2020 (JSCR): recomposição é possível
//   - Helms 2018: marcadores combinados de overreaching
//   - Hall 2011: modelagem dinâmica da composição
// ============================================================

import type { SignalConfidence } from "@/domain/orchestrator";

export type WeightDirection = "subindo" | "estavel" | "descendo";
export type StrengthDirection = "subindo" | "estavel" | "descendo" | "inicial";
export type WaistDirection = "subindo" | "estavel" | "descendo" | "desconhecido";

export type CompositionSignals = {
  weightDirection: WeightDirection;
  weightKgPerWeek: number;
  waistDirection: WaistDirection;
  waistCmChange?: number; // cm nos últimos 30d (positivo = aumentou)
  strengthDirection: StrengthDirection;
  strengthDeltaPct: number;
  weightSamples: number;
  waistSamples: number; // 0 se nunca mediu
  strengthSamples: number;
};

export type CompositionInterpretation =
  | "recomposicao"
  | "recomposicao_silenciosa" // peso estável, cintura ↓, força ↑
  | "hipertrofia"
  | "bulk_com_gordura"
  | "cutting_efetivo"
  | "cutting_agressivo" // peso ↓ mas força também ↓
  | "perda_muscular"
  | "manutencao"
  | "indefinido";

export type CompositionInferenceResult = {
  interpretation: CompositionInterpretation;
  label: string;
  description: string;
  confidence: SignalConfidence;
  confidenceReason: string;
  /** Sinais que convergiram para esta conclusão. */
  convergingSignals: string[];
  /** Sinais que contradizem ou são ausentes. */
  missingOrConflicting: string[];
  /** Recomendação de ação baseada na interpretação. */
  actionHint: string;
};

const LABELS: Record<CompositionInterpretation, string> = {
  recomposicao: "Recomposição corporal",
  recomposicao_silenciosa: "Recomposição silenciosa",
  hipertrofia: "Hipertrofia efetiva",
  bulk_com_gordura: "Ganho com gordura",
  cutting_efetivo: "Cutting efetivo",
  cutting_agressivo: "Cutting agressivo",
  perda_muscular: "Alerta: perda muscular",
  manutencao: "Manutenção",
  indefinido: "Dados insuficientes",
};

export function inferComposition(s: CompositionSignals): CompositionInferenceResult {
  const converging: string[] = [];
  const missing: string[] = [];

  // ── Disponibilidade de sinais ─────────────────────────────
  const hasWaist = s.waistDirection !== "desconhecido" && s.waistSamples >= 2;
  const hasStrength = s.strengthDirection !== "inicial" && s.strengthSamples >= 2;
  const hasWeight = s.weightSamples >= 4;

  if (!hasWeight) missing.push(`peso (${s.weightSamples} pesagens, mín. 4)`);
  if (!hasWaist) missing.push("circunferência de cintura");
  if (!hasStrength) missing.push("progressão de força (sessões insuficientes)");

  // ── Sem dados suficientes ─────────────────────────────────
  if (!hasWeight && !hasStrength) {
    return {
      interpretation: "indefinido",
      label: LABELS.indefinido,
      description: "Dados insuficientes para inferência de composição corporal.",
      confidence: "ausente",
      confidenceReason: "Nenhum dado de peso ou força disponível.",
      convergingSignals: [],
      missingOrConflicting: missing,
      actionHint: "Registre peso diariamente e faça ao menos 3 sessões de treino.",
    };
  }

  // ── Inferência por padrão ─────────────────────────────────
  const wUp = s.weightDirection === "subindo";
  const wDn = s.weightDirection === "descendo";
  const wSt = s.weightDirection === "estavel";

  const cDn = s.waistDirection === "descendo";
  const cUp = s.waistDirection === "subindo";

  const fUp = s.strengthDirection === "subindo";
  const fDn = s.strengthDirection === "descendo";

  let interpretation: CompositionInterpretation = "indefinido";
  let description = "";
  let actionHint = "";

  // ── Padrões de convergência ───────────────────────────────

  if (wUp && hasWaist && cDn && fUp) {
    // Peso ↑, cintura ↓, força ↑ → recomposição clássica
    interpretation = "recomposicao";
    description = `Peso subindo (+${s.weightKgPerWeek.toFixed(2)} kg/sem) enquanto cintura diminui e força cresce (+${s.strengthDeltaPct.toFixed(1)}%). Sinal forte de recomposição — ganho muscular com perda de gordura simultâneos.`;
    actionHint = "Mantenha o protocolo — está funcionando. Priorize sono e proteína.";
    converging.push("peso ↑", "cintura ↓", "força ↑");
  } else if (wSt && (!hasWaist || cDn) && fUp) {
    // Peso estável, cintura ↓ (ou desconhecida), força ↑ → recomposição silenciosa
    interpretation = hasWaist ? "recomposicao_silenciosa" : "recomposicao";
    description = `Peso estável com força crescendo (+${s.strengthDeltaPct.toFixed(1)}%)${cDn ? " e cintura diminuindo" : ""}. Clássico de recomposição — músculo ganhado, gordura perdida, peso líquido neutro.`;
    actionHint = "Continue o protocolo atual. A balança não captura tudo.";
    converging.push("peso estável", "força ↑");
    if (cDn) converging.push("cintura ↓");
    if (!hasWaist) missing.push("cintura (confirmaria recomposição)");
  } else if (wUp && fUp && (!hasWaist || !cUp)) {
    // Peso ↑, força ↑ → hipertrofia (ou bulk com alguma gordura)
    if (hasWaist && cUp) {
      interpretation = "bulk_com_gordura";
      description = `Peso subindo (+${s.weightKgPerWeek.toFixed(2)} kg/sem) com força crescendo, mas cintura também aumenta — parte do ganho é gordura.`;
      actionHint =
        "Reduza o superávit calórico ou aumente o cardio para limitar o ganho de gordura.";
      converging.push("peso ↑", "força ↑", "cintura ↑");
    } else {
      interpretation = "hipertrofia";
      description = `Peso subindo (+${s.weightKgPerWeek.toFixed(2)} kg/sem) com força crescendo (+${s.strengthDeltaPct.toFixed(1)}%). Padrão favorável de hipertrofia.`;
      actionHint = "Mantenha o superávit controlado. Meça a cintura para confirmar composição.";
      converging.push("peso ↑", "força ↑");
      if (!hasWaist) missing.push("cintura (confirmaria composição do ganho)");
    }
  } else if (wDn && (!hasWaist || cDn) && !fDn) {
    // Peso ↓, cintura ↓ (ou N/D), força mantida/subindo → cutting efetivo
    interpretation = "cutting_efetivo";
    description = `Peso caindo (${s.weightKgPerWeek.toFixed(2)} kg/sem)${cDn ? " com cintura diminuindo" : ""} e força preservada. Cutting efetivo com manutenção muscular.`;
    actionHint = "Continue o déficit atual. Proteína adequada é essencial para preservar massa.";
    converging.push("peso ↓", "força mantida/↑");
    if (cDn) converging.push("cintura ↓");
  } else if (wDn && fDn) {
    if (hasWaist && cUp) {
      // Perda muscular confirmada
      interpretation = "perda_muscular";
      description = `Peso caindo (${s.weightKgPerWeek.toFixed(2)} kg/sem), força diminuindo (${s.strengthDeltaPct.toFixed(1)}%) e cintura aumentando — sinal de perda muscular com gordura preservada.`;
      actionHint = "Aumente a proteína e reduza o déficit. Considere priorizar treino de força.";
      converging.push("peso ↓", "força ↓", "cintura ↑");
    } else {
      interpretation = "cutting_agressivo";
      description = `Peso caindo (${s.weightKgPerWeek.toFixed(2)} kg/sem) com força em queda (${s.strengthDeltaPct.toFixed(1)}%). Déficit muito agressivo ou volume insuficiente.`;
      actionHint = "Reduza o déficit calórico e aumente a ingestão de proteína.";
      converging.push("peso ↓", "força ↓");
    }
  } else if (wUp && !fUp && (!hasWaist || cUp)) {
    // Peso ↑, força estável → ganho de gordura
    interpretation = "bulk_com_gordura";
    description = `Peso subindo (+${s.weightKgPerWeek.toFixed(2)} kg/sem) sem progressão de força${cUp ? " e cintura aumentando" : ""} — superávit provavelmente em gordura.`;
    actionHint = "Reduza o superávit ou revise o treino para garantir estímulo progressivo.";
    converging.push("peso ↑");
    if (!fUp) converging.push("força estagnada");
    if (cUp) converging.push("cintura ↑");
  } else {
    interpretation = "manutencao";
    description =
      "Peso, cintura e força relativamente estáveis. Fase de manutenção ou dados ainda insuficientes para detectar tendência.";
    actionHint = "Continue registrando para aumentar a precisão da análise.";
  }

  // ── Confiança ─────────────────────────────────────────────
  const signalCount = [hasWeight, hasWaist, hasStrength].filter(Boolean).length;

  let confidence: SignalConfidence;
  let confidenceReason: string;

  if (signalCount === 3 && s.weightSamples >= 8 && s.strengthSamples >= 5) {
    confidence = "alta";
    confidenceReason = `${s.weightSamples} pesagens · ${s.waistSamples} medições de cintura · ${s.strengthSamples} sessões`;
  } else if (signalCount >= 2) {
    confidence = "media";
    confidenceReason =
      missing.length > 0
        ? `Faltando: ${missing.join(", ")}`
        : `${s.weightSamples} pesagens · ${s.strengthSamples} sessões`;
  } else {
    confidence = "baixa";
    confidenceReason = `Apenas ${signalCount} sinal(is) disponível(is). ${missing.join(", ")}.`;
  }

  return {
    interpretation,
    label: LABELS[interpretation],
    description,
    confidence,
    confidenceReason,
    convergingSignals: converging,
    missingOrConflicting: missing,
    actionHint,
  };
}
