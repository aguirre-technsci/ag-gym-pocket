// ============================================================
// Fase do Ciclo Menstrual — estimativa a partir de dias marcados
// manualmente pela usuária (marcação dia a dia, sem inferência
// de fluxo). Opt-in, só relevante quando Profile.sex === "f".
//
// NÃO é diagnóstico médico nem rastreador de fertilidade.
// Existe para alimentar 3 pontos do app, todos com evidência
// científica desigual — por isso cada saída carrega confiança:
//
//   1. RED-S (`redS.ts`): ciclo atrasado/irregular é um sinal
//      clínico real de baixa disponibilidade energética (FHA).
//      Ref: Mountjoy et al. 2023 (IOC Consensus RED-S).
//
//   2. Dica informativa de kcal na fase lútea — efeito pequeno
//      e inconsistente (30–120 kcal/dia), nunca deve substituir
//      o cálculo oficial de meta (`calcTargets`). Refs: Cabre
//      et al. 2024 (Metabolites); Benton et al. 2020 (meta-análise,
//      ES=0.33); revisão Frontiers 2026 (mesma direção, ainda
//      dentro da margem de erro de medição).
//
//   3. Insight textual sobre percepção de esforço — o achado mais
//      consistente na literatura é subjetivo, não objetivo: força
//      máxima muda pouco entre fases (Colenso-Semple 2023; Niering
//      2024), mas DOMS/perda de força percebida é maior na fase
//      folicular inicial e atletas relatam pior desempenho percebido
//      na menstruação e na TPM (Romero-Parra 2021; review Carmichael
//      et al. 2021 in PMC7916245). Por isso aqui só geramos *contexto*,
//      nunca uma prescrição automática de carga/volume de treino.
//
// Metodologia de estimativa de fase/duração — por que calibrar por
// usuária em vez de assumir um ciclo-padrão de 28 dias com ovulação
// fixa no dia 14:
//
//   - Shea & Vitzthum 2020 (Drug Discov Today Dis Model 32:41–49):
//     revisão que reforça o quanto duração de ciclo, momento da
//     ovulação e perfil hormonal variam entre ciclos, entre mulheres
//     e entre populações — e critica a prática comum de assumir um
//     "ciclo-livro-texto" fixo na pesquisa. Justifica por que
//     `estimatedCycleLength`/`confidence` aqui são calculados a
//     partir do histórico da própria usuária (mínimo 1 ciclo
//     observado) em vez de um valor populacional fixo, e por que a
//     confiança some sem dado nenhum em vez de assumir "regular".
//
//   - Bull et al. 2019 (npj Digit Med 2:83, N=612.613 ciclos):
//     amostra grande confirma que a variação de duração do ciclo é
//     concentrada na fase folicular (16,9 dias, IC95% 10–30) — a
//     fase lútea é muito mais estável (12,4 dias, IC95% 7–17; ciclos
//     bem mais longos que a média têm fase folicular ~11 dias mais
//     longa, mas fase lútea só ~0,6 dia mais longa). Por isso a
//     ovulação é estimada contando pra trás a partir do próximo
//     período esperado (`estimatedCycleLength - LUTEAL_PHASE_LENGTH_DAYS`),
//     não como metade do ciclo total — metade do ciclo sistematicamente
//     erra pra quem foge de 28 dias (ciclo de 35 dias tende a ovular
//     ~dia 21, não ~dia 17–18).
//
//   - Munro, Critchley & Fraser 2018 (FIGO — Int J Gynaecol Obstet
//     143:393–408): referência clínica pra "ciclo normal" (24–38
//     dias) e pro limiar de variação ciclo-a-ciclo considerado normal
//     (~8 dias pra faixa etária 26–41, um pouco mais nas pontas).
//     `IRREGULARITY_MARGIN_DAYS` usa esse valor em vez de um número
//     arbitrário.
//
// Tudo puro / testável — sem I/O, sem Dexie, sem React.
// ============================================================

export type CyclePhase = "menstrual" | "follicular" | "ovulatory" | "luteal" | "late_luteal";

export type CyclePhaseConfidence = "alta" | "media" | "baixa" | "ausente";

export type CyclePhaseResult = {
  phase: CyclePhase | "indisponivel";
  /** Dia do ciclo atual, 1 = primeiro dia do período mais recente. */
  cycleDay: number | null;
  /** Duração média observada (dias) ou 28 (default populacional) sem histórico. */
  estimatedCycleLength: number;
  /** Quantos ciclos completos já foram observados nos dados marcados. */
  cyclesObserved: number;
  /** Data estimada do próximo período (YYYY-MM-DD), se houver baseline. */
  nextPeriodEstimate: string | null;
  confidence: CyclePhaseConfidence;
  /** true quando o ciclo atual já passou do esperado + margem de variação normal. */
  irregular: boolean;
  /** Dias além do esperado (0 se não atrasado). */
  daysOverdue: number;
  /**
   * Dica informativa de kcal extra (RMR) na fase lútea — 0 fora dela
   * ou sem confiança mínima. NÃO é meta oficial, só contexto de UI.
   */
  lutealKcalHint: number;
};

const DEFAULT_CYCLE_LENGTH = 28;
const DEFAULT_PERIOD_LENGTH = 5;
// Duração da fase lútea usada pra estimar o dia da ovulação contando pra
// trás a partir do próximo período esperado (ver metodologia no cabeçalho).
// 13 dias — meio-termo entre a convenção clássica de 14 e a média empírica
// de 12,4 dias observada por Bull et al. 2019 (N=612.613 ciclos).
const LUTEAL_PHASE_LENGTH_DAYS = 13;
// Variação normal de ciclo a ciclo é ampla (Shea & Vitzthum 2020) — usamos
// o limiar clínico da FIGO (Munro et al. 2018, ~8 dias pra faixa etária
// 26–41) antes de sinalizar "irregular", pra não gerar falso alarme.
const IRREGULARITY_MARGIN_DAYS = 8;
const LUTEAL_KCAL_HINT = 75; // ponto médio da faixa 30–120 kcal/dia

const MS_DAY = 86_400_000;

function diffDays(a: string, b: string): number {
  return Math.round((new Date(a).getTime() - new Date(b).getTime()) / MS_DAY);
}

function addDays(date: string, days: number): string {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Agrupa dias marcados (possivelmente não-consecutivos por esquecimento de 1 dia) em períodos. Retorna a data de início de cada período, ordenada. */
function groupIntoPeriods(sortedDates: string[]): string[] {
  if (sortedDates.length === 0) return [];
  const starts: string[] = [sortedDates[0]];
  for (let i = 1; i < sortedDates.length; i++) {
    const gap = diffDays(sortedDates[i], sortedDates[i - 1]);
    if (gap > 2) starts.push(sortedDates[i]); // gap > 2 dias = novo período
  }
  return starts;
}

export function cyclePhaseFromLogs(markedDates: string[], today: string): CyclePhaseResult {
  const indisponivel: CyclePhaseResult = {
    phase: "indisponivel",
    cycleDay: null,
    estimatedCycleLength: DEFAULT_CYCLE_LENGTH,
    cyclesObserved: 0,
    nextPeriodEstimate: null,
    confidence: "ausente",
    irregular: false,
    daysOverdue: 0,
    lutealKcalHint: 0,
  };
  if (markedDates.length === 0) return indisponivel;

  const sorted = [...new Set(markedDates)].sort();
  const periodStarts = groupIntoPeriods(sorted);
  if (periodStarts.length === 0) return indisponivel;

  // Duração de cada período observado (último dia marcado consecutivo - início + 1).
  const periodLengths: number[] = periodStarts.map((start, i) => {
    const startIdx = sorted.indexOf(start);
    const nextStart = periodStarts[i + 1];
    let end = start;
    for (let j = startIdx; j < sorted.length; j++) {
      if (nextStart && sorted[j] >= nextStart) break;
      if (diffDays(sorted[j], end) > 2) break;
      end = sorted[j];
    }
    return diffDays(end, start) + 1;
  });
  const avgPeriodLength =
    periodLengths.length > 0
      ? Math.round(periodLengths.reduce((a, b) => a + b, 0) / periodLengths.length)
      : DEFAULT_PERIOD_LENGTH;

  // Duração de ciclo = diferença entre inícios consecutivos. Filtra outliers
  // implausíveis (< 15 ou > 45 dias) — provavelmente erro de marcação.
  const cycleLengths: number[] = [];
  for (let i = 1; i < periodStarts.length; i++) {
    const len = diffDays(periodStarts[i], periodStarts[i - 1]);
    if (len >= 15 && len <= 45) cycleLengths.push(len);
  }
  const estimatedCycleLength =
    cycleLengths.length > 0
      ? Math.round(cycleLengths.reduce((a, b) => a + b, 0) / cycleLengths.length)
      : DEFAULT_CYCLE_LENGTH;
  const cyclesObserved = cycleLengths.length;

  const lastStart = periodStarts[periodStarts.length - 1];
  const cycleDay = diffDays(today, lastStart) + 1;
  if (cycleDay < 1) return indisponivel; // dado futuro inconsistente

  const nextPeriodEstimate = addDays(lastStart, estimatedCycleLength);
  const daysOverdue = Math.max(0, cycleDay - estimatedCycleLength - IRREGULARITY_MARGIN_DAYS);
  const irregular = cyclesObserved >= 1 && daysOverdue > 0;

  // Fase atual.
  let phase: CyclePhase;
  const isMenstruatingToday =
    sorted.includes(today) && diffDays(today, lastStart) < avgPeriodLength + 2;
  // Ovulação estimada contando pra trás a partir do próximo período esperado
  // (fase lútea é estável — ver LUTEAL_PHASE_LENGTH_DAYS), não como metade
  // do ciclo total. Clamp evita janela ovulatória colidir com a fase
  // menstrual em ciclos muito curtos (raro, só ocorre perto do piso de 15
  // dias aceito pelo filtro de outliers acima).
  const ovulationDay = Math.max(
    estimatedCycleLength - LUTEAL_PHASE_LENGTH_DAYS,
    avgPeriodLength + 3,
  );
  const ovulatoryStart = ovulationDay - 2;
  const ovulatoryEnd = ovulationDay + 1;
  const lateLutealStart = estimatedCycleLength - 5;

  if (isMenstruatingToday || cycleDay <= avgPeriodLength) {
    phase = "menstrual";
  } else if (cycleDay >= lateLutealStart && !irregular) {
    phase = "late_luteal";
  } else if (cycleDay >= ovulatoryStart && cycleDay <= ovulatoryEnd) {
    phase = "ovulatory";
  } else if (cycleDay < ovulatoryStart) {
    phase = "follicular";
  } else {
    phase = "luteal";
  }

  let confidence: CyclePhaseConfidence;
  if (cyclesObserved >= 3) confidence = "alta";
  else if (cyclesObserved === 2) confidence = "media";
  else if (cyclesObserved === 1 || sorted.length >= 3) confidence = "baixa";
  else confidence = "ausente";

  const lutealKcalHint =
    (phase === "luteal" || phase === "late_luteal") && confidence !== "ausente"
      ? LUTEAL_KCAL_HINT
      : 0;

  return {
    phase,
    cycleDay,
    estimatedCycleLength,
    cyclesObserved,
    nextPeriodEstimate,
    confidence,
    irregular,
    daysOverdue,
    lutealKcalHint,
  };
}

export const CYCLE_PHASE_LABEL: Record<CyclePhase, string> = {
  menstrual: "Menstrual",
  follicular: "Folicular",
  ovulatory: "Ovulatória",
  luteal: "Lútea",
  late_luteal: "Lútea tardia (TPM)",
};

/**
 * Mensagem contextual sobre percepção de esforço/recuperação — nunca
 * prescreve carga/volume automaticamente (evidência objetiva é fraca
 * demais para isso). Refs no cabeçalho do arquivo.
 */
export function cyclePhaseInsight(result: CyclePhaseResult): string | null {
  if (result.phase === "menstrual") {
    return "Fase menstrual — dor muscular e perda de força percebida tendem a ser maiores nesta janela. Se o treino render menos hoje, não é falta de esforço.";
  }
  if (result.phase === "late_luteal") {
    return "TPM (fase lútea tardia) — fadiga, fome e desempenho percebido pior são esperados e relatados pela maioria das atletas nesta fase, mesmo quando a força objetiva muda pouco.";
  }
  if (result.lutealKcalHint > 0) {
    return `Fase lútea — metabolismo basal tende a subir ligeiramente; +${result.lutealKcalHint} kcal de fome hoje é fisiológico, não falta de controle.`;
  }
  return null;
}
