// ============================================================
// RED-S — IOC Consensus Statement 2023 (Mountjoy et al.).
//
// Em vez de só EA absoluta, a 2023 reconhece que o risco depende
// de (1) EA, (2) ingestão de carboidrato, (3) carga de treino,
// (4) duração da exposição. Aqui implementamos uma versão pragmática:
//
//   Zona base por EA:
//     >= 30 kcal/kg LBM/dia → adequado
//     25–30                 → atenção
//     20–25                 → risco
//     < 20                  → alto risco
//
//   Modificadores que pioram a zona em 1 nível:
//     - Carb < 3 g/kg em dia de treino
//     - Volume semanal alto (≥ 8 sessões ou ≥ 10h)
//     - Exposição crônica (> 4 semanas em LEA)
//     - Ciclo menstrual atrasado/irregular além da variação normal
//       (sinal clínico de disfunção hipotalâmica funcional — Mountjoy
//       2023 lista irregularidade menstrual como marcador central de
//       RED-S em mulheres, não só consequência tardia).
// ============================================================

export type REDSZone = "adequado" | "atencao" | "risco" | "alto_risco";

export type REDSAssessment = {
  ea: number;
  zone: REDSZone;
  baseZone: REDSZone;
  modifiers: string[];
  message: string;
};

const ORDER: REDSZone[] = ["adequado", "atencao", "risco", "alto_risco"];

function bumpZone(z: REDSZone, steps = 1): REDSZone {
  const i = ORDER.indexOf(z);
  return ORDER[Math.min(ORDER.length - 1, i + steps)];
}

function baseZoneFromEA(ea: number): REDSZone {
  if (ea >= 30) return "adequado";
  if (ea >= 25) return "atencao";
  if (ea >= 20) return "risco";
  return "alto_risco";
}

const MESSAGES: Record<REDSZone, string> = {
  adequado: "Energia disponível adequada para treino, hormônios e recuperação.",
  atencao: "EA na zona de atenção — tolerável por curtos períodos; monitore performance e ciclo.",
  risco:
    "Baixa disponibilidade energética (LEA) — risco de queda hormonal, óssea, imune e de performance.",
  alto_risco:
    "Risco alto de RED-S — aumente ingesta (especialmente carboidrato) ou reduza volume de treino.",
};

export function redSAssessment(opts: {
  intakeKcal: number;
  exerciseKcal: number;
  lbmKg: number;
  carbsGPerKg?: number; // g/kg de peso corporal em dia de treino
  weeklyTrainingHours?: number;
  weeksInLowEA?: number; // se houver histórico de LEA
  /** true quando `cyclePhaseFromLogs().irregular` — ciclo atrasado além da variação normal. */
  cycleIrregular?: boolean;
}): REDSAssessment {
  const lbm = Math.max(1, opts.lbmKg);
  const ea = Math.round(((opts.intakeKcal - opts.exerciseKcal) / lbm) * 10) / 10;
  const baseZone = baseZoneFromEA(ea);

  const modifiers: string[] = [];
  let zone = baseZone;

  if (opts.carbsGPerKg !== undefined && opts.carbsGPerKg < 3) {
    modifiers.push(`carb baixo (${opts.carbsGPerKg.toFixed(1)} g/kg)`);
    zone = bumpZone(zone, 1);
  }
  if (opts.weeklyTrainingHours !== undefined && opts.weeklyTrainingHours >= 10) {
    modifiers.push(`volume alto (${opts.weeklyTrainingHours.toFixed(1)} h/sem)`);
    zone = bumpZone(zone, 1);
  }
  if (opts.weeksInLowEA !== undefined && opts.weeksInLowEA >= 4) {
    modifiers.push(`exposição crônica (${opts.weeksInLowEA} sem em LEA)`);
    zone = bumpZone(zone, 1);
  }
  if (opts.cycleIrregular) {
    modifiers.push("ciclo menstrual atrasado/irregular");
    zone = bumpZone(zone, 1);
  }

  return { ea, zone, baseZone, modifiers, message: MESSAGES[zone] };
}
