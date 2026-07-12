// today-store — facade for the rest of the app.
//
// Phase 1 architecture:
// - Persistence lives in IndexedDB (Dexie) — see `src/lib/db.ts`.
// - In-memory `cache` mirrors Dexie tables and is the source for sync hooks.
// - `hydrateStore()` runs once on boot and fills the cache.
// - Every mutation: update cache → notify subscribers → persist to Dexie →
//   append a typed event to the event log.
//
// UI hooks remain synchronous (useSyncExternalStore) so no React component
// had to change. Scientific logic is moving out into `src/domain/`.

import { useEffect, useState, useSyncExternalStore } from "react";
import { db, META_KEYS } from "./db";
import { appendEvent } from "./events";
import { clearLegacyStorageOnce, runMigrations } from "./migrations";
import { dynamicProteinTarget } from "@/domain/physiology";
import { ewmaFromLogs } from "@/domain/statistics";
import { waterBonusFor } from "@/domain/activity";
import type { DailyWellness } from "@/domain/recovery";
import type {
  Activity,
  CardioLevel,
  CheckItem,
  DailyActivity,
  Food,
  Goal,
  MealEntry,
  MealKey,
  MeasurementEntry,
  MeasurementKey,
  MicroKey,
  Micros,
  PlannedExercise,
  Profile,
  SerieDetailEntry,
  SerieType,
  SessionEntry,
  Sex,
  WeekdayPlan,
  WeightLog,
} from "./today-store-types";

// Update otimista: o state em memória (e a UI) já mudaram antes desta
// chamada. safeDbWrite só garante que uma falha de disco (quota cheia,
// storage evictado pelo Android) fica logada em vez de silenciosa — não
// existe retry/fila aqui, o dado pode mesmo divergir entre memória e
// Dexie até o próximo write bem-sucedido daquele registro. Ver STATE.md.
function safeDbWrite(write: () => Promise<unknown>): void {
  write().catch((err) => {
    console.error("[persist] write failed", err);
    appendEvent("PersistError", { error: String(err) });
  });
}

export type {
  Activity,
  CardioLevel,
  CheckItem,
  DailyActivity,
  Food,
  Goal,
  MealEntry,
  MealKey,
  MeasurementEntry,
  MeasurementKey,
  MicroKey,
  Micros,
  PlannedExercise,
  Profile,
  SerieDetailEntry,
  SerieType,
  SessionEntry,
  Sex,
  WeekdayPlan,
  WeightLog,
};
export type {
  Exercise,
  ExerciseCategory,
  ExerciseType,
  ExerciseEquipment,
  ExercisePosition,
  MuscleContribution,
  CardioSession,
} from "./today-store-types";
export type { BodyFatRegionEntry, BodyFatRegionKey, ExperienceLevel } from "./today-store-types";
export type { CycleLog } from "./today-store-types";
export { GROUP_MET, BODY_FAT_REGION_DEFS } from "./today-store-types";
import type {
  Exercise,
  BodyFatRegionEntry,
  BodyFatRegionKey,
  CardioSession,
  CycleLog,
} from "./today-store-types";
import { GROUP_MET, BODY_FAT_REGION_DEFS } from "./today-store-types";

// ---------------- Micros catalog ----------------

export type MicroDef = {
  key: MicroKey;
  label: string;
  unit: string;
  rda_m: number;
  rda_f: number;
};

export const MICRO_DEFS: MicroDef[] = [
  { key: "fibra_g", label: "Fibra", unit: "g", rda_m: 38, rda_f: 25 },
  { key: "ferro_mg", label: "Ferro", unit: "mg", rda_m: 8, rda_f: 18 },
  { key: "calcio_mg", label: "Cálcio", unit: "mg", rda_m: 1000, rda_f: 1000 },
  { key: "magnesio_mg", label: "Magnésio", unit: "mg", rda_m: 420, rda_f: 320 },
  { key: "zinco_mg", label: "Zinco", unit: "mg", rda_m: 11, rda_f: 8 },
  { key: "sodio_mg", label: "Sódio", unit: "mg", rda_m: 2300, rda_f: 2300 },
  { key: "potassio_mg", label: "Potássio", unit: "mg", rda_m: 3400, rda_f: 2600 },
  { key: "vitA_ug", label: "Vit. A", unit: "µg", rda_m: 900, rda_f: 700 },
  { key: "vitC_mg", label: "Vit. C", unit: "mg", rda_m: 90, rda_f: 75 },
  { key: "vitD_ug", label: "Vit. D", unit: "µg", rda_m: 15, rda_f: 15 },
  { key: "vitE_mg", label: "Vit. E", unit: "mg", rda_m: 15, rda_f: 15 },
  { key: "vitB6_mg", label: "Vit. B6", unit: "mg", rda_m: 1.3, rda_f: 1.3 },
  { key: "vitB12_ug", label: "Vit. B12", unit: "µg", rda_m: 2.4, rda_f: 2.4 },
  { key: "folato_ug", label: "Folato", unit: "µg", rda_m: 400, rda_f: 400 },
  { key: "omega3_mg", label: "Ômega-3", unit: "mg", rda_m: 1600, rda_f: 1100 },
];

// ---------------- Seed data ----------------

const FOODS_BASE: Food[] = [
  {
    id: "f1",
    name: "Ovo inteiro",
    kcal: 155,
    prot: 13,
    carb: 1.1,
    gord: 11,
    micros: {
      ferro_mg: 1.2,
      calcio_mg: 50,
      vitA_ug: 160,
      vitD_ug: 2,
      vitB12_ug: 1.1,
      vitB6_mg: 0.17,
      folato_ug: 47,
      zinco_mg: 1.3,
      sodio_mg: 124,
      potassio_mg: 126,
      omega3_mg: 74,
    },
  },
  {
    id: "f2",
    name: "Peito de frango grelhado",
    kcal: 165,
    prot: 31,
    carb: 0,
    gord: 3.6,
    micros: {
      ferro_mg: 1,
      vitB6_mg: 0.6,
      vitB12_ug: 0.3,
      zinco_mg: 1,
      sodio_mg: 74,
      potassio_mg: 256,
      magnesio_mg: 29,
    },
  },
  {
    id: "f3",
    name: "Arroz branco cozido",
    kcal: 130,
    prot: 2.7,
    carb: 28,
    gord: 0.3,
    micros: {
      fibra_g: 0.4,
      ferro_mg: 0.2,
      magnesio_mg: 12,
      sodio_mg: 1,
      potassio_mg: 35,
      folato_ug: 58,
    },
  },
  {
    id: "f4",
    name: "Feijão preto cozido",
    kcal: 132,
    prot: 8.9,
    carb: 23,
    gord: 0.5,
    micros: {
      fibra_g: 8.7,
      ferro_mg: 2.1,
      calcio_mg: 27,
      magnesio_mg: 70,
      potassio_mg: 355,
      folato_ug: 149,
      zinco_mg: 1.1,
    },
  },
  {
    id: "f5",
    name: "Batata doce cozida",
    kcal: 86,
    prot: 1.6,
    carb: 20,
    gord: 0.1,
    micros: {
      fibra_g: 3,
      ferro_mg: 0.6,
      calcio_mg: 30,
      vitA_ug: 709,
      vitC_mg: 2.4,
      potassio_mg: 337,
      magnesio_mg: 25,
    },
  },
  {
    id: "f6",
    name: "Aveia em flocos",
    kcal: 389,
    prot: 16.9,
    carb: 66,
    gord: 6.9,
    micros: {
      fibra_g: 10.6,
      ferro_mg: 4.7,
      magnesio_mg: 177,
      zinco_mg: 4,
      potassio_mg: 429,
      folato_ug: 56,
    },
  },
  {
    id: "f7",
    name: "Banana",
    kcal: 89,
    prot: 1.1,
    carb: 23,
    gord: 0.3,
    micros: {
      fibra_g: 2.6,
      vitC_mg: 8.7,
      vitB6_mg: 0.37,
      potassio_mg: 358,
      magnesio_mg: 27,
      folato_ug: 20,
    },
  },
  {
    id: "f9",
    name: "Pão integral",
    kcal: 247,
    prot: 13,
    carb: 41,
    gord: 3.4,
    micros: {
      fibra_g: 7,
      ferro_mg: 2.5,
      calcio_mg: 107,
      magnesio_mg: 76,
      sodio_mg: 472,
      potassio_mg: 248,
      folato_ug: 42,
    },
  },
  {
    id: "f10",
    name: "Leite desnatado",
    kcal: 35,
    prot: 3.4,
    carb: 5,
    gord: 0.1,
    micros: {
      calcio_mg: 122,
      vitA_ug: 60,
      vitD_ug: 1,
      vitB12_ug: 0.5,
      sodio_mg: 42,
      potassio_mg: 156,
    },
  },
  {
    id: "f11",
    name: "Azeite de oliva",
    kcal: 884,
    prot: 0,
    carb: 0,
    gord: 100,
    micros: { vitE_mg: 14.3, vitA_ug: 0, omega3_mg: 760 },
  },
  {
    id: "f12",
    name: "Atum em água",
    kcal: 116,
    prot: 26,
    carb: 0,
    gord: 1,
    micros: {
      ferro_mg: 1.3,
      vitB12_ug: 2.5,
      vitD_ug: 1.7,
      sodio_mg: 320,
      potassio_mg: 237,
      omega3_mg: 280,
      vitB6_mg: 0.32,
    },
  },
];

const EXERCISES: Exercise[] = [
  {
    id: "e1",
    name: "Supino reto",
    group: "Peito",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Barra",
    secondaryGroups: ["Tríceps", "Ombros"],
    position: "Deitado",
    muscleContributions: { Peito: 1.0, Tríceps: 0.5, Ombros: 0.3 },
    variationIds: ["e2", "e24", "e95"],
  },
  {
    id: "e2",
    name: "Supino inclinado",
    group: "Peito",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Barra",
    secondaryGroups: ["Tríceps", "Ombros"],
    position: "Inclinado",
    muscleContributions: { Peito: 1.0, Tríceps: 0.5, Ombros: 0.4 },
    variationIds: ["e1", "e24", "e95"],
  },
  {
    id: "e3",
    name: "Crucifixo",
    group: "Peito",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Halteres",
    position: "Deitado",
    muscleContributions: { Peito: 1.0, Ombros: 0.2 },
    variationIds: ["e25", "e72"],
  },
  {
    id: "e4",
    name: "Agachamento livre",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Barra",
    secondaryGroups: ["Costas", "Abdômen"],
    position: "Em pé",
    muscleContributions: { Pernas: 1.0, Costas: 0.4, Abdômen: 0.3 },
    variationIds: ["e16", "e60", "e97"],
  },
  {
    id: "e5",
    name: "Leg press",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Máquina",
    position: "Sentado",
    muscleContributions: { Pernas: 1.0 },
    variationIds: ["e49"],
  },
  {
    id: "e6",
    name: "Levantamento terra",
    group: "Costas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Barra",
    secondaryGroups: ["Pernas", "Ombros", "Abdômen"],
    position: "Em pé",
    muscleContributions: { Costas: 1.0, Pernas: 0.6, Ombros: 0.3, Abdômen: 0.3 },
    variationIds: ["e64", "e8", "e89", "e92"],
  },
  {
    id: "e7",
    name: "Barra fixa",
    group: "Costas",
    category: "Calistenia",
    exerciseType: "Composto",
    equipment: "Peso corporal",
    secondaryGroups: ["Bíceps", "Ombros"],
    muscleContributions: { Costas: 1.0, Bíceps: 0.5, Ombros: 0.2 },
    variationIds: ["e37", "e39", "e40", "e94"],
    usesBodyWeight: true,
    bodyWeightFactor: 1.0,
    supportsAddedWeight: true,
    supportsAssistance: true,
  },
  {
    id: "e8",
    name: "Remada curvada",
    group: "Costas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Barra",
    secondaryGroups: ["Bíceps", "Ombros"],
    position: "Em pé",
    muscleContributions: { Costas: 1.0, Bíceps: 0.4, Ombros: 0.2 },
    variationIds: ["e6"],
  },
  {
    id: "e9",
    name: "Desenvolvimento",
    group: "Ombros",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Barra",
    secondaryGroups: ["Tríceps"],
    muscleContributions: { Ombros: 1.0, Tríceps: 0.5 },
    variationIds: ["e71", "e73"],
  },
  {
    id: "e10",
    name: "Elevação lateral",
    group: "Ombros",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Halteres",
    unilateral: true,
    position: "Em pé",
    muscleContributions: { Ombros: 1.0 },
    variationIds: ["e88", "e90"],
  },
  {
    id: "e11",
    name: "Rosca direta",
    group: "Bíceps",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Barra",
    position: "Em pé",
    muscleContributions: { Bíceps: 1.0 },
    variationIds: ["e18", "e45", "e57"],
  },
  {
    id: "e12",
    name: "Tríceps pulley",
    group: "Tríceps",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Cabo",
    position: "Em pé",
    muscleContributions: { Tríceps: 1.0 },
    variationIds: ["e29", "e28", "e27"],
  },
  {
    id: "e13",
    name: "Crunch abdominal",
    group: "Abdômen",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Deitado",
    muscleContributions: { Abdômen: 1.0 },
    variationIds: ["e32", "e33", "e34", "e35", "e81", "e85"],
    usesBodyWeight: true,
    bodyWeightFactor: 0,
    supportsAddedWeight: true,
  },
  {
    id: "e14",
    name: "Elevação de pernas",
    group: "Abdômen",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Deitado",
    muscleContributions: { Abdômen: 1.0 },
    variationIds: ["e77", "e87"],
    usesBodyWeight: true,
    bodyWeightFactor: 0.35,
    supportsAddedWeight: true,
  },
  {
    id: "e15",
    name: "Prancha",
    group: "Abdômen",
    category: "Calistenia",
    exerciseType: "Composto",
    equipment: "Peso corporal",
    secondaryGroups: ["Costas"],
    muscleContributions: { Abdômen: 1.0, Costas: 0.3 },
    variationIds: ["e63"],
    usesBodyWeight: true,
    bodyWeightFactor: 0,
    supportsAddedWeight: true,
  },
  {
    id: "e16",
    name: "Stiff",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Barra",
    secondaryGroups: ["Costas"],
    position: "Em pé",
    muscleContributions: { Pernas: 1.0, Costas: 0.3 },
    variationIds: ["e75", "e4", "e64"],
  },
  {
    id: "e17",
    name: "Avanço com halteres",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    unilateral: true,
    position: "Em pé",
    muscleContributions: { Pernas: 1.0 },
    variationIds: ["e59", "e61", "e62"],
  },
  {
    id: "e18",
    name: "Rosca martelo",
    group: "Bíceps",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Halteres",
    unilateral: true,
    position: "Em pé",
    secondaryGroups: ["Antebraço"],
    muscleContributions: { Bíceps: 1.0, Antebraço: 0.5 },
    variationIds: ["e11", "e57", "e45"],
  },
  {
    id: "e19",
    name: "Tríceps testa",
    group: "Tríceps",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Barra",
    position: "Deitado",
    muscleContributions: { Tríceps: 1.0 },
    variationIds: ["e93"],
  },
  {
    id: "e20",
    name: "Encolhimento de ombros",
    group: "Trapézio",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Halteres",
    position: "Em pé",
    muscleContributions: { Trapézio: 1.0 },
    variationIds: ["e46"],
  },
  {
    id: "e21",
    name: "Hip thrust",
    group: "Glúteos",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Barra",
    secondaryGroups: ["Pernas"],
    muscleContributions: { Glúteos: 1.0, Pernas: 0.4 },
    variationIds: ["e80"],
  },
  {
    id: "e22",
    name: "Agachamento sumô",
    group: "Glúteos",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    secondaryGroups: ["Pernas"],
    position: "Em pé",
    muscleContributions: { Glúteos: 1.0, Pernas: 0.6 },
    variationIds: ["e23", "e54", "e60"],
  },
  {
    id: "e23",
    name: "Cadeira abdutora",
    group: "Glúteos",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    position: "Sentado",
    muscleContributions: { Glúteos: 1.0 },
    variationIds: ["e22", "e54"],
  },

  // ── Peito ──────────────────────────────────────────────
  {
    id: "e24",
    name: "Supino declinado",
    group: "Peito",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Máquina",
    position: "Deitado",
    muscleContributions: { Peito: 0.75, Tríceps: 0.25 },
    variationIds: ["e95", "e1", "e2"],
  },
  {
    id: "e25",
    name: "Crucifixo – Voador",
    group: "Peito",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    position: "Sentado",
    muscleContributions: { Peito: 1.0 },
    variationIds: ["e72", "e95", "e3"],
  },
  {
    id: "e26",
    name: "Paralelas para peitoral",
    group: "Peito",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Peso corporal",
    muscleContributions: { Peito: 0.6, Tríceps: 0.3, Ombros: 0.1 },
    variationIds: ["e74", "e76", "e79", "e82", "e84", "e86", "e91", "e96"],
    usesBodyWeight: true,
    bodyWeightFactor: 1.0,
    supportsAddedWeight: true,
    supportsAssistance: true,
  },

  // ── Tríceps ────────────────────────────────────────────
  {
    id: "e27",
    name: "Extensão de tríceps",
    group: "Tríceps",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    position: "Em pé",
    muscleContributions: { Tríceps: 1.0 },
    variationIds: ["e12", "e28", "e29"],
  },
  {
    id: "e28",
    name: "Extensão de tríceps por trás",
    group: "Tríceps",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    position: "Em pé",
    muscleContributions: { Tríceps: 1.0 },
    variationIds: ["e12", "e27", "e29"],
  },
  {
    id: "e29",
    name: "Extensão de tríceps unilateral",
    group: "Tríceps",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    unilateral: true,
    position: "Em pé",
    muscleContributions: { Tríceps: 1.0 },
    variationIds: ["e12", "e27", "e28"],
  },

  // ── Ombros ──────────────────────────────────────────────
  {
    id: "e30",
    name: "Elevação lateral unilateral inclinado",
    group: "Ombros",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    unilateral: true,
    position: "Em pé",
    muscleContributions: { Ombros: 1.0 },
    variationIds: ["e88"],
  },
  {
    id: "e31",
    name: "Elevação frontal",
    group: "Ombros",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    position: "Em pé",
    muscleContributions: { Ombros: 0.9, Peito: 0.1 },
    variationIds: ["e98"],
  },

  // ── Abdômen ────────────────────────────────────────────
  {
    id: "e32",
    name: "Abdominal reto",
    group: "Abdômen",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Deitado",
    muscleContributions: { Abdômen: 1.0 },
    variationIds: ["e13", "e33", "e34", "e35", "e81", "e85"],
    usesBodyWeight: true,
    bodyWeightFactor: 0,
    supportsAddedWeight: true,
  },
  {
    id: "e33",
    name: "Abdominal tocar calcanhares",
    group: "Abdômen",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Deitado",
    muscleContributions: { Abdômen: 1.0 },
    variationIds: ["e13", "e32", "e34", "e35", "e81", "e85"],
    usesBodyWeight: true,
    bodyWeightFactor: 0,
    supportsAddedWeight: true,
  },
  {
    id: "e34",
    name: "Abdominal alternado supra-infra",
    group: "Abdômen",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Deitado",
    muscleContributions: { Abdômen: 1.0 },
    variationIds: ["e13", "e32", "e33", "e35", "e81", "e85"],
    usesBodyWeight: true,
    bodyWeightFactor: 0,
    supportsAddedWeight: true,
  },
  {
    id: "e35",
    name: "Abdominal com inversão",
    group: "Abdômen",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Deitado",
    muscleContributions: { Abdômen: 1.0 },
    variationIds: ["e13", "e32", "e33", "e34", "e81", "e85"],
    usesBodyWeight: true,
    bodyWeightFactor: 0,
    supportsAddedWeight: true,
  },

  // ── Costas ─────────────────────────────────────────────
  {
    id: "e36",
    name: "Remada baixa com barra V",
    group: "Costas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Polia",
    position: "Sentado",
    muscleContributions: { Costas: 0.7, Bíceps: 0.2, Ombros: 0.1 },
    variationIds: ["e37", "e38", "e39", "e40", "e94", "e41"],
  },
  {
    id: "e37",
    name: "Puxada com triângulo",
    group: "Costas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Polia",
    position: "Sentado",
    muscleContributions: { Costas: 0.7, Bíceps: 0.3 },
    variationIds: ["e36", "e38", "e39", "e40", "e94", "e7"],
  },
  {
    id: "e38",
    name: "Remada baixa",
    group: "Costas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Polia",
    position: "Sentado",
    muscleContributions: { Costas: 0.7, Bíceps: 0.2, Ombros: 0.1 },
    variationIds: ["e36", "e37", "e39", "e40", "e94", "e41"],
  },
  {
    id: "e39",
    name: "Puxada – pegada aberta",
    group: "Costas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Polia",
    position: "Sentado",
    muscleContributions: { Costas: 0.75, Bíceps: 0.25 },
    variationIds: ["e36", "e37", "e38", "e40", "e94", "e7"],
  },
  {
    id: "e40",
    name: "Puxada estendida",
    group: "Costas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Polia",
    position: "Em pé",
    muscleContributions: { Costas: 0.8, Bíceps: 0.2 },
    variationIds: ["e36", "e37", "e38", "e39", "e94", "e7"],
  },
  {
    id: "e41",
    name: "Remada",
    group: "Costas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Máquina",
    position: "Sentado",
    muscleContributions: { Costas: 0.7, Bíceps: 0.2, Ombros: 0.1 },
    variationIds: ["e36", "e38"],
  },

  // ── Bíceps ─────────────────────────────────────────────
  {
    id: "e42",
    name: "Rosca de punho",
    group: "Antebraço",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Haltere",
    position: "Sentado",
    muscleContributions: { Antebraço: 1.0 },
    variationIds: ["e43", "e44"],
  },
  {
    id: "e43",
    name: "Flexão de punho invertida",
    group: "Antebraço",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    position: "Em pé",
    muscleContributions: { Antebraço: 1.0 },
    variationIds: ["e42", "e44"],
  },
  {
    id: "e44",
    name: "Rosca de punho na polia",
    group: "Antebraço",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    position: "Em pé",
    muscleContributions: { Antebraço: 1.0 },
    variationIds: ["e42", "e43"],
  },
  {
    id: "e45",
    name: "Rosca Scott",
    group: "Bíceps",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    position: "Sentado",
    muscleContributions: { Bíceps: 1.0 },
    variationIds: ["e11", "e18"],
  },

  // ── Trapézio ───────────────────────────────────────────
  {
    id: "e46",
    name: "Remada alta",
    group: "Trapézio",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Polia",
    position: "Em pé",
    muscleContributions: { Trapézio: 0.6, Ombros: 0.4 },
    variationIds: ["e20"],
  },

  // ── Pernas ─────────────────────────────────────────────
  {
    id: "e47",
    name: "Extensão de pernas",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    position: "Sentado",
    muscleContributions: { Pernas: 1.0 },
    variationIds: ["e5", "e48"],
  },
  {
    id: "e48",
    name: "Extensão de pernas unilateral",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    unilateral: true,
    position: "Sentado",
    muscleContributions: { Pernas: 1.0 },
    variationIds: ["e5", "e47"],
  },
  {
    id: "e49",
    name: "Leg press inclinado",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Máquina",
    position: "Sentado",
    muscleContributions: { Pernas: 0.7, Glúteos: 0.3 },
    variationIds: ["e5"],
  },
  {
    id: "e50",
    name: "Agachamento na máquina",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Máquina",
    position: "Em pé",
    muscleContributions: { Pernas: 0.7, Glúteos: 0.3 },
    variationIds: ["e83"],
  },
  {
    id: "e51",
    name: "Flexão de pernas sentado",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    position: "Sentado",
    muscleContributions: { Pernas: 1.0 },
    variationIds: ["e58", "e52"],
  },
  {
    id: "e58",
    name: "Flexão de pernas sentado unilateral",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    unilateral: true,
    position: "Sentado",
    muscleContributions: { Pernas: 1.0 },
    variationIds: ["e51", "e52"],
  },
  {
    id: "e52",
    name: "Flexão de pernas deitado",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    position: "Deitado",
    muscleContributions: { Pernas: 1.0 },
    variationIds: ["e51", "e58"],
  },

  // ── Glúteos ────────────────────────────────────────────
  {
    id: "e53",
    name: "Elevação de quadril",
    group: "Glúteos",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    position: "Deitado",
    muscleContributions: { Glúteos: 1.0 },
    variationIds: ["e80"],
  },
  {
    id: "e54",
    name: "Cadeira adutora",
    group: "Glúteos",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    position: "Sentado",
    muscleContributions: { Glúteos: 0.6, Pernas: 0.4 },
    variationIds: ["e22", "e23"],
  },

  // ── Panturrilha ────────────────────────────────────────
  {
    id: "e55",
    name: "Elevação de panturrilha no leg press",
    group: "Panturrilha",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    position: "Sentado",
    muscleContributions: { Panturrilha: 1.0 },
    variationIds: ["e70", "e56"],
  },
  {
    id: "e56",
    name: "Elevação de panturrilha em pé",
    group: "Panturrilha",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    position: "Em pé",
    muscleContributions: { Panturrilha: 1.0 },
    variationIds: ["e55", "e70"],
  },

  // ── Antebraço ──────────────────────────────────────────
  {
    id: "e57",
    name: "Rosca martelo polia",
    group: "Bíceps",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    position: "Em pé",
    secondaryGroups: ["Antebraço"],
    muscleContributions: { Bíceps: 1.0, Antebraço: 0.6 },
    variationIds: ["e11", "e18"],
  },

  // ── Pernas / Glúteos – halteres ───────────────────────────────────────────
  {
    id: "e59",
    name: "Agachamento Afundo",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    unilateral: true,
    position: "Em pé",
    secondaryGroups: ["Glúteos", "Adutores", "Isquiotibiais"],
    muscleContributions: { Pernas: 1.0, Glúteos: 0.6, Adutores: 0.3, Isquiotibiais: 0.3 },
    variationIds: ["e17", "e61", "e62"],
  },
  {
    id: "e60",
    name: "Agachamento com halteres",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    position: "Em pé",
    secondaryGroups: ["Abdômen", "Adutores", "Glúteos", "Isquiotibiais"],
    muscleContributions: {
      Pernas: 1.0,
      Glúteos: 0.5,
      Adutores: 0.3,
      Abdômen: 0.2,
      Isquiotibiais: 0.2,
    },
    variationIds: ["e4", "e22", "e78", "e97"],
  },
  {
    id: "e61",
    name: "Agachamento Búlgaro",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    unilateral: true,
    position: "Em pé",
    secondaryGroups: ["Glúteos", "Adutores", "Panturrilhas"],
    muscleContributions: { Pernas: 1.0, Glúteos: 0.6, Adutores: 0.3, Panturrilhas: 0.2 },
    variationIds: ["e17", "e59", "e62", "e69"],
  },
  {
    id: "e62",
    name: "Step up",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    unilateral: true,
    position: "Em pé",
    secondaryGroups: ["Abdômen", "Glúteos", "Isquiotibiais"],
    muscleContributions: { Pernas: 1.0, Glúteos: 0.5, Isquiotibiais: 0.3, Abdômen: 0.2 },
    variationIds: ["e17", "e59", "e61"],
  },

  // ── Abdômen / Lombares – solo ──────────────────────────────────────────────
  {
    id: "e63",
    name: "Abdominal Superman",
    group: "Abdômen",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Deitado",
    secondaryGroups: ["Lombares"],
    muscleContributions: { Abdômen: 0.5, Lombares: 1.0 },
    variationIds: ["e15"],
    usesBodyWeight: true,
    bodyWeightFactor: 0,
  },

  // ── Pernas / Lombares – stiff halteres ────────────────────────────────────
  {
    id: "e64",
    name: "Levantamento Terra/Stiff",
    group: "Lombares",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    position: "Em pé",
    secondaryGroups: ["Glúteos", "Isquiotibiais"],
    muscleContributions: { Lombares: 1.0, Glúteos: 0.6, Isquiotibiais: 0.5 },
    variationIds: ["e6", "e16", "e75", "e92", "e89"],
  },

  // ── Glúteos / Abdutores – solo ─────────────────────────────────────────────
  {
    id: "e65",
    name: "Extensão e Abdução de Quadril no Solo",
    group: "Abdutores",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    unilateral: true,
    position: "Ajoelhado",
    secondaryGroups: ["Glúteos"],
    muscleContributions: { Abdutores: 1.0, Glúteos: 0.6 },
    variationIds: ["e66", "e67", "e68"],
  },

  // ── Glúteos – polia ────────────────────────────────────────────────────────
  {
    id: "e66",
    name: "Extensão de Glúteos Diagonal",
    group: "Glúteos",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    unilateral: true,
    position: "Em pé",
    muscleContributions: { Glúteos: 1.0 },
    variationIds: ["e65", "e67", "e68"],
  },
  {
    id: "e67",
    name: "Extensão de Quadril",
    group: "Glúteos",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    unilateral: true,
    position: "Em pé",
    muscleContributions: { Glúteos: 1.0 },
    variationIds: ["e65", "e66", "e68"],
  },
  {
    id: "e68",
    name: "Extensão de Glúteos",
    group: "Glúteos",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    unilateral: true,
    position: "Em pé",
    secondaryGroups: ["Isquiotibiais"],
    muscleContributions: { Glúteos: 1.0, Isquiotibiais: 0.5 },
    variationIds: ["e66", "e67", "e65"],
  },

  // ── Pernas / Glúteos – agachamentos ───────────────────────────────────────
  {
    id: "e69",
    name: "Agachamento Búlgaro Taça (halteres)",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    unilateral: true,
    position: "Em pé",
    secondaryGroups: ["Glúteos", "Adutores", "Panturrilhas"],
    muscleContributions: { Pernas: 1.0, Glúteos: 0.6, Adutores: 0.3, Panturrilhas: 0.2 },
    variationIds: ["e61"],
  },
  {
    id: "e78",
    name: "Agachamento no Banco (halteres)",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    position: "Em pé",
    secondaryGroups: ["Glúteos", "Adutores", "Panturrilhas"],
    muscleContributions: { Pernas: 1.0, Glúteos: 0.5, Adutores: 0.3, Panturrilhas: 0.2 },
    variationIds: ["e60"],
  },
  {
    id: "e83",
    name: "Agachamento Profundo no Hack (máquina)",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Máquina",
    position: "Sentado",
    secondaryGroups: ["Glúteos"],
    muscleContributions: { Pernas: 1.0, Glúteos: 0.4 },
    variationIds: ["e50"],
  },

  // ── Panturrilha – unilateral ───────────────────────────────────────────────
  {
    id: "e70",
    name: "Elevação de Panturrilha Unilateral no Leg Press (máquina)",
    group: "Panturrilha",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    unilateral: true,
    position: "Sentado",
    muscleContributions: { Panturrilha: 1.0 },
    variationIds: ["e55", "e56"],
  },

  // ── Ombros – desenvolvimentos ───────────────────────────────────────────────
  {
    id: "e71",
    name: "Desenvolvimento de Ombros em Pé (halteres)",
    group: "Ombros",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    position: "Em pé",
    secondaryGroups: ["Bíceps", "Tríceps"],
    muscleContributions: { Ombros: 1.0, Tríceps: 0.4, Bíceps: 0.2 },
    variationIds: ["e9", "e73"],
  },
  {
    id: "e73",
    name: "Desenvolvimento de Ombros Sentado (barra)",
    group: "Ombros",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Barra",
    position: "Sentado",
    secondaryGroups: ["Peito", "Bíceps", "Tríceps"],
    muscleContributions: { Ombros: 1.0, Tríceps: 0.4, Peito: 0.2, Bíceps: 0.1 },
    variationIds: ["e9", "e71"],
  },

  // ── Peito – crucifixo / voador ────────────────────────────────────────────
  {
    id: "e72",
    name: "Crucifixo com Braços Flexionados – Voador (máquina)",
    group: "Peito",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Máquina",
    position: "Sentado",
    secondaryGroups: ["Ombros"],
    muscleContributions: { Peito: 1.0, Ombros: 0.2 },
    variationIds: ["e25", "e3"],
  },

  // ── Peito – flexões ────────────────────────────────────────────────────────
  {
    id: "e74",
    name: "Flexão de Braços com Pegada Aberta",
    group: "Peito",
    category: "Calistenia",
    exerciseType: "Composto",
    equipment: "Peso corporal",
    position: "Em pé",
    secondaryGroups: ["Bíceps", "Antebraço", "Tríceps"],
    muscleContributions: { Peito: 1.0, Tríceps: 0.4, Bíceps: 0.2, Antebraço: 0.1 },
    variationIds: ["e26", "e76", "e79", "e82", "e84", "e86", "e91", "e96"],
    usesBodyWeight: true,
    bodyWeightFactor: 0.64,
    supportsAddedWeight: true,
    supportsAssistance: true,
  },
  {
    id: "e76",
    name: "Flexão de Braços Declinado",
    group: "Peito",
    category: "Calistenia",
    exerciseType: "Composto",
    equipment: "Peso corporal",
    position: "Em pé",
    secondaryGroups: ["Bíceps", "Antebraço", "Tríceps"],
    muscleContributions: { Peito: 1.0, Tríceps: 0.4, Bíceps: 0.2, Antebraço: 0.1 },
    variationIds: ["e26", "e74", "e79", "e82", "e84", "e86", "e91", "e96"],
    usesBodyWeight: true,
    bodyWeightFactor: 0.7,
    supportsAddedWeight: true,
    supportsAssistance: true,
  },
  {
    id: "e79",
    name: "Flexão de Braços Unilateral",
    group: "Peito",
    category: "Calistenia",
    exerciseType: "Composto",
    equipment: "Peso corporal",
    unilateral: true,
    position: "Em pé",
    secondaryGroups: ["Bíceps", "Antebraço", "Tríceps"],
    muscleContributions: { Peito: 1.0, Tríceps: 0.4, Bíceps: 0.2, Antebraço: 0.1 },
    variationIds: ["e26", "e74", "e76", "e82", "e84", "e86", "e91", "e96"],
    usesBodyWeight: true,
    bodyWeightFactor: 0.64,
    supportsAddedWeight: true,
    supportsAssistance: true,
  },
  {
    id: "e82",
    name: "Flexão de Braços Diamante",
    group: "Peito",
    category: "Calistenia",
    exerciseType: "Composto",
    equipment: "Peso corporal",
    position: "Em pé",
    secondaryGroups: ["Bíceps", "Antebraço", "Tríceps"],
    muscleContributions: { Peito: 1.0, Tríceps: 0.5, Bíceps: 0.2, Antebraço: 0.1 },
    variationIds: ["e26", "e74", "e76", "e79", "e84", "e86", "e91", "e96"],
    usesBodyWeight: true,
    bodyWeightFactor: 0.64,
    supportsAddedWeight: true,
    supportsAssistance: true,
  },
  {
    id: "e86",
    name: "Flexão de Braços com Palmas",
    group: "Peito",
    category: "Calistenia",
    exerciseType: "Composto",
    equipment: "Peso corporal",
    position: "Em pé",
    secondaryGroups: ["Bíceps", "Antebraço", "Tríceps"],
    muscleContributions: { Peito: 1.0, Tríceps: 0.4, Bíceps: 0.2, Antebraço: 0.1 },
    variationIds: ["e26", "e74", "e76", "e79", "e82", "e84", "e91", "e96"],
    usesBodyWeight: true,
    bodyWeightFactor: 0.64,
    supportsAddedWeight: true,
    supportsAssistance: true,
  },

  // ── Tríceps – flexão fechada ───────────────────────────────────────────────
  {
    id: "e84",
    name: "Flexão de Braços Fechada",
    group: "Tríceps",
    category: "Calistenia",
    exerciseType: "Composto",
    equipment: "Peso corporal",
    position: "Em pé",
    secondaryGroups: ["Peito"],
    muscleContributions: { Tríceps: 1.0, Peito: 0.4 },
    variationIds: ["e26", "e74", "e76", "e79", "e82", "e86", "e93", "e91", "e96"],
    usesBodyWeight: true,
    bodyWeightFactor: 0.64,
    supportsAddedWeight: true,
    supportsAssistance: true,
  },

  // ── Glúteos – elevação de quadril ─────────────────────────────────────────
  {
    id: "e80",
    name: "Elevação de Quadril no Banco (halteres)",
    group: "Glúteos",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    position: "Deitado",
    secondaryGroups: ["Isquiotibiais"],
    muscleContributions: { Glúteos: 1.0, Isquiotibiais: 0.4 },
    variationIds: ["e21", "e53"],
  },

  // ── Glúteos / Isquiotibiais – stiff halteres ──────────────────────────────
  {
    id: "e75",
    name: "Levantamento Terra Com Pernas Estendidas – Stiff",
    group: "Glúteos",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    position: "Em pé",
    secondaryGroups: ["Isquiotibiais"],
    muscleContributions: { Glúteos: 1.0, Isquiotibiais: 0.7 },
    variationIds: ["e64", "e16", "e92"],
  },

  // ── Abdômen / Oblíquos ────────────────────────────────────────────────────
  {
    id: "e77",
    name: "Elevação de Pernas Lateral (barra fixa)",
    group: "Abdômen",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Em pé",
    secondaryGroups: ["Oblíquos"],
    muscleContributions: { Abdômen: 1.0, Oblíquos: 0.8 },
    variationIds: ["e14", "e87"],
    usesBodyWeight: true,
    bodyWeightFactor: 0.4,
    supportsAddedWeight: true,
  },
  {
    id: "e81",
    name: "Abdominal Oblíquo Alternado com Pés Apoiados – com anilha",
    group: "Abdômen",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Deitado",
    secondaryGroups: ["Oblíquos"],
    muscleContributions: { Abdômen: 1.0, Oblíquos: 0.8 },
    variationIds: ["e32", "e33", "e34", "e35", "e13"],
  },
  {
    id: "e85",
    name: "Abdominal Sentado",
    group: "Abdômen",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Sentado",
    muscleContributions: { Abdômen: 1.0 },
    variationIds: ["e32", "e13", "e33", "e34", "e35"],
    usesBodyWeight: true,
    bodyWeightFactor: 0,
    supportsAddedWeight: true,
  },
  {
    id: "e87",
    name: "Elevação de Pernas na Paralela",
    group: "Abdômen",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Em pé",
    muscleContributions: { Abdômen: 1.0 },
    variationIds: ["e14", "e77"],
    usesBodyWeight: true,
    bodyWeightFactor: 0.4,
    supportsAddedWeight: true,
  },

  // ── Ombros – elevações unilateral / sentado ────────────────────────────────
  {
    id: "e88",
    name: "Elevação Lateral Unilateral (polia)",
    group: "Ombros",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    unilateral: true,
    position: "Em pé",
    muscleContributions: { Ombros: 1.0 },
    variationIds: ["e10", "e30", "e90"],
  },
  {
    id: "e90",
    name: "Elevação Lateral Sentado com Braços Flexionados (halteres)",
    group: "Ombros",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Halteres",
    position: "Sentado",
    secondaryGroups: ["Trapézio"],
    muscleContributions: { Ombros: 1.0, Trapézio: 0.2 },
    variationIds: ["e10", "e88"],
  },
  {
    id: "e98",
    name: "Elevação Frontal – com corda (polia)",
    group: "Ombros",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Polia",
    position: "Em pé",
    muscleContributions: { Ombros: 0.9, Peito: 0.1 },
    variationIds: ["e31"],
  },

  // ── Costas – levantamentos terra ──────────────────────────────────────────
  {
    id: "e89",
    name: "Levantamento Terra (halteres)",
    group: "Costas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Halteres",
    position: "Em pé",
    secondaryGroups: ["Pernas", "Glúteos", "Isquiotibiais", "Antebraço", "Trapézio"],
    muscleContributions: {
      Costas: 1.0,
      Pernas: 0.6,
      Glúteos: 0.5,
      Isquiotibiais: 0.4,
      Trapézio: 0.3,
      Antebraço: 0.2,
    },
    variationIds: ["e6", "e64"],
  },
  {
    id: "e92",
    name: "Levantamento Terra Romeno (barra)",
    group: "Lombares",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Barra",
    position: "Em pé",
    secondaryGroups: ["Glúteos", "Quadríceps", "Adutores", "Isquiotibiais", "Panturrilhas"],
    muscleContributions: {
      Lombares: 1.0,
      Glúteos: 0.7,
      Isquiotibiais: 0.5,
      Quadríceps: 0.3,
      Adutores: 0.2,
      Panturrilhas: 0.1,
    },
    variationIds: ["e6", "e64", "e75"],
  },

  // ── Peito – flexões variantes ─────────────────────────────────────────────
  {
    id: "e91",
    name: "Flexão de Braços Lateral",
    group: "Peito",
    category: "Calistenia",
    exerciseType: "Composto",
    equipment: "Peso corporal",
    position: "Em pé",
    secondaryGroups: ["Bíceps", "Antebraço", "Tríceps"],
    muscleContributions: { Peito: 1.0, Tríceps: 0.4, Bíceps: 0.2, Antebraço: 0.1 },
    variationIds: ["e26", "e74", "e76", "e79", "e82", "e84", "e86", "e96"],
    usesBodyWeight: true,
    bodyWeightFactor: 0.64,
    supportsAddedWeight: true,
    supportsAssistance: true,
  },
  {
    id: "e96",
    name: "Flexão de Braços de Joelhos",
    group: "Peito",
    category: "Calistenia",
    exerciseType: "Composto",
    equipment: "Peso corporal",
    position: "Em pé",
    secondaryGroups: ["Bíceps", "Antebraço", "Tríceps"],
    muscleContributions: { Peito: 1.0, Tríceps: 0.3, Bíceps: 0.2, Antebraço: 0.1 },
    variationIds: ["e26", "e74", "e76", "e79", "e82", "e84", "e86", "e91"],
    usesBodyWeight: true,
    bodyWeightFactor: 0.49,
    supportsAddedWeight: true,
  },

  // ── Tríceps – extensão no banco ────────────────────────────────────────────
  {
    id: "e93",
    name: "Extensão de Tríceps no Banco",
    group: "Tríceps",
    category: "Musculação",
    exerciseType: "Isolado",
    equipment: "Peso corporal",
    position: "Sentado",
    muscleContributions: { Tríceps: 1.0 },
    variationIds: ["e19", "e84"],
  },

  // ── Costas – puxada polia alta ────────────────────────────────────────────
  {
    id: "e94",
    name: "Puxada – com triângulo (polia alta)",
    group: "Costas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Polia",
    position: "Sentado",
    secondaryGroups: ["Ombros", "Bíceps"],
    muscleContributions: { Costas: 0.75, Trapézio: 0.5, Bíceps: 0.3, Ombros: 0.2 },
    variationIds: ["e37", "e39", "e7", "e36", "e38", "e40"],
  },

  // ── Peito – supino máquina pegada neutra ──────────────────────────────────
  {
    id: "e95",
    name: "Supino – pegada neutra (máquina)",
    group: "Peito",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Máquina",
    position: "Sentado",
    secondaryGroups: ["Isquiotibiais"],
    muscleContributions: { Peito: 1.0, Tríceps: 0.3 },
    variationIds: ["e24", "e25", "e1", "e2"],
  },

  // ── Pernas – agachamento frontal no banco ─────────────────────────────────
  {
    id: "e97",
    name: "Agachamento Frontal no Banco (barra)",
    group: "Pernas",
    category: "Musculação",
    exerciseType: "Composto",
    equipment: "Barra",
    position: "Em pé",
    secondaryGroups: ["Glúteos"],
    muscleContributions: { Pernas: 1.0, Glúteos: 0.4 },
    variationIds: ["e4", "e60"],
  },
];

export const DEFAULT_CHECKS = [
  "Beber 3L de água",
  "Tomar creatina (5 g)",
  "Dormir 7h+",
  "10min de mobilidade",
];

export const MEAL_LABELS: Record<MealKey, string> = {
  cafe: "Café da manhã",
  lanche_m: "Lanche da manhã",
  almoco: "Almoço",
  lanche_t: "Lanche da tarde",
  jantar: "Jantar",
  ceia: "Ceia",
};

export const MEAL_ORDER: MealKey[] = ["cafe", "lanche_m", "almoco", "lanche_t", "jantar", "ceia"];

export const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const WEEKDAY_LONG = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export const DEFAULT_PROFILE: Profile = {
  weight: 75,
  height: 175,
  age: 28,
  sex: "m",
  activity: "mod",
  goal: "manter",
};

const ACTIVITY_FACTOR: Record<Activity, number> = {
  sed: 1.2,
  leve: 1.375,
  mod: 1.55,
  alto: 1.725,
  atleta: 1.9,
};

export const ACTIVITY_FACTOR_MAP = ACTIVITY_FACTOR;

const PROTEIN_PER_KG: Record<Goal, number> = {
  cut: 2.2,
  manter: 1.8,
  bulk: 2.0,
};

const GOAL_KCAL_ADJUST: Record<Goal, number> = {
  cut: -400,
  manter: 0,
  bulk: 300,
};

export const KCAL_PER_KG = 7700;

/** Tolerância pra considerar a meta "batida" (ruído de balança/medição). */
const GOAL_TOLERANCE_KG = 0.3;
const GOAL_TOLERANCE_BF = 1;

/**
 * Meta batida = peso alvo (se definido) E %BF alvo (se definido) dentro da
 * tolerância. Sem nenhum alvo definido, nunca "bate" (nada pra checar).
 *
 * Peso e %BF usam o EWMA dos últimos registros (`ewmaFromLogs`, α=0.25 ≈
 * janela de ~7 dias — já documentado em domain/statistics como o filtro de
 * ruído diário), não o valor bruto: evita o "flicker" de trocar pra `manter`
 * num dia de oscilação de balança/bioimpedância e voltar pro goal anterior
 * no dia seguinte. `WeightLog.bodyFat` já é salvo a cada pesagem em
 * `BioimpedanciaQuickAdd`/`RegistroPeso` — reaproveita esse histórico, não
 * precisa de tabela nova. Sem nenhum registro com %BF ainda, cai no valor
 * bruto do perfil (`currentBodyFat`).
 */
export const goalReached = (p: Profile, logs: WeightLog[] = []): boolean => {
  if (p.goal === "manter") return false;
  if (p.targetWeight === undefined && p.targetBodyFat === undefined) return false;

  const weightEwma = ewmaFromLogs(logs, 21, 0.25);
  const smoothedWeight = weightEwma.length > 0 ? weightEwma[weightEwma.length - 1].ewma : p.weight;
  const weightOk =
    p.targetWeight === undefined || Math.abs(smoothedWeight - p.targetWeight) <= GOAL_TOLERANCE_KG;

  const bfLogs = logs
    .filter((l) => l.bodyFat !== undefined)
    .map((l) => ({ ...l, weight: l.bodyFat as number }));
  const bfEwma = ewmaFromLogs(bfLogs, 21, 0.25);
  const smoothedBf = bfEwma.length > 0 ? bfEwma[bfEwma.length - 1].ewma : p.currentBodyFat;
  const bfOk =
    p.targetBodyFat === undefined ||
    smoothedBf === undefined ||
    Math.abs(smoothedBf - p.targetBodyFat) <= GOAL_TOLERANCE_BF;

  return weightOk && bfOk;
};

/**
 * Ajuste de kcal/dia pro objetivo (cut/bulk). Sem peso alvo + prazo, usa o
 * valor fixo de sempre. Com os dois, calcula o ajuste necessário pra chegar
 * na meta até a data — já limitado à taxa fisiológica segura
 * (`physiologicalDeltaLimit`), o mesmo teto usado nas Projeções. Isso cobre
 * o "aumento gradual até achar um ajuste viável": como o teto seguro já é o
 * maior ajuste possível, não existe ajuste maior pra testar depois dele.
 */
export const dynamicGoalKcalAdjust = (p: Profile): number => {
  if (p.goal === "manter" || !p.targetWeight || !p.targetDate) return GOAL_KCAL_ADJUST[p.goal];
  const days = Math.max(1, Math.round((+new Date(p.targetDate) - Date.now()) / 86400000));
  const neededKg = p.targetWeight - p.weight;
  if (neededKg === 0) return 0;
  const limit = physiologicalDeltaLimit(p.weight, days, neededKg < 0 ? "loss" : "gain");
  const safeKg = Math.sign(neededKg) * Math.min(Math.abs(neededKg), limit);
  return Math.round((safeKg * KCAL_PER_KG) / days);
};

// ---------------- Targets ----------------

export type Targets = {
  kcal: number;
  prot: number;
  carb: number;
  gord: number;
  water: number;
  creatine: number;
  bmr: number;
  tdee: number;
  /** Pisos fisiológicos / dose eficaz mínima. */
  min: {
    kcal: number; // EA ≥ 30 kcal/kg LBM (Loucks 2003)
    prot: number; // 1.6 g/kg (Morton/ISSN)
    water: number; // 30 ml/kg
    creatine: number; // 3 g (ISSN/Kreider)
  };
  /** Faixa alta — limite superior aceitável / ainda útil. */
  max: {
    kcal: number; // meta + 20% (superávit máximo razoável)
    prot: number; // 3.0 g/kg (retorno decrescente acima)
    water: number; // 50 ml/kg (referência superior)
    creatine: number; // 10 g (limite superior de referência)
  };
};

export const calcTargets = (p: Profile): Targets => {
  const base =
    p.sex === "m"
      ? 10 * p.weight + 6.25 * p.height - 5 * p.age + 5
      : 10 * p.weight + 6.25 * p.height - 5 * p.age - 161;
  const bmr = Math.round(base);
  const tdee = Math.round(bmr * ACTIVITY_FACTOR[p.activity]);
  const autoKcal = Math.max(1200, tdee + dynamicGoalKcalAdjust(p));
  // Proteína dinâmica: usa LBM quando há %BF medida (Phillips/Helms).
  const autoProt = dynamicProteinTarget({
    weight: p.weight,
    bodyFatPct: p.currentBodyFat,
    goal: p.goal,
  });
  const autoWater = Math.round(p.weight * 35);

  // Modo manual: quando goal=manter e manualTargetsEnabled, usa valores do usuário.
  const useManual = p.goal === "manter" && p.manualTargetsEnabled;
  const kcal = useManual && p.manualKcal ? p.manualKcal : autoKcal;
  const prot = useManual && p.manualProt ? p.manualProt : autoProt;
  const water = useManual && p.manualWater ? p.manualWater : autoWater;

  const gord = Math.round((kcal * 0.25) / 9);
  const carb = Math.max(0, Math.round((kcal - prot * 4 - gord * 9) / 4));
  // Consenso atual (ISSN 2017, Kreider): 3–5 g/dia em dose fixa supre
  // saturação muscular para a grande maioria. Modo avançado: 0,03 g/kg.
  const creatine = 5;
  // Piso de proteína: 1.6 g/kg (Morton 2018 / ISSN). Usa peso total
  // como referência conservadora; a meta superior já considera LBM.
  const protMin = Math.round(p.weight * 1.6);
  // Piso de água: 30 ml/kg (consenso EFSA/ACSM).
  const waterMin = Math.round(p.weight * 30);
  // Piso calórico = EA mínimo (Loucks 2003): 30 kcal/kg LBM.
  // Usa %BF medido quando disponível; senão um default por sexo.
  const bf = p.currentBodyFat ?? (p.sex === "m" ? 18 : 26);
  const lbm = p.weight * (1 - bf / 100);
  const kcalMin = Math.max(bmr, Math.round(lbm * 30));
  return {
    kcal,
    prot,
    carb,
    gord,
    water,
    creatine,
    bmr,
    tdee,
    min: { kcal: kcalMin, prot: protMin, water: waterMin, creatine: 3 },
    max: {
      kcal: Math.round(autoKcal * 1.2),
      prot: Math.round(p.weight * 3.0),
      water: Math.round(p.weight * 50),
      creatine: 10,
    },
  };
};

/**
 * Meta mínima de hidratação considerando treino e cardio do dia.
 * Base = 35 ml/kg + bônus por atividade.
 */
export function waterTargetFor(
  p: Profile,
  act?: { trained?: boolean; cardio?: CardioLevel } | null,
): number {
  const base = Math.round(p.weight * 35);
  const bonus = waterBonusFor({
    trained: !!act?.trained,
    cardio: act?.cardio ?? "none",
  });
  return base + bonus;
}

// ---------------- In-memory cache (mirrors Dexie tables) ----------------

export type FoodOverride = Partial<Omit<Food, "id" | "custom">>;
export type OverrideMap = Record<string, FoodOverride>;

export type ExerciseOverride = Partial<Omit<Exercise, "id" | "custom">>;
export type ExerciseOverrideMap = Record<string, ExerciseOverride>;

type State = {
  meals: MealEntry[];
  sessions: SessionEntry[];
  weight: WeightLog[];
  checks: CheckItem[];
  customFoods: Food[];
  overrides: OverrideMap;
  water: Record<string, number>;
  plan: WeekdayPlan;
  profile: Profile;
  dailyAct: Record<string, DailyActivity>;
  measurements: MeasurementEntry[];
  wellness: DailyWellness[];
  customExercises: Exercise[];
  exerciseOverrides: ExerciseOverrideMap;
  bodyFatRegions: BodyFatRegionEntry[];
  cardioSessions: CardioSession[];
  /** Biblioteca de exercícios por grupo muscular. Record<groupName, PlannedExercise[]> */
  muscleGroupLibrary: Record<string, PlannedExercise[]>;
  /** Dias de menstruação marcados manualmente (opt-in, ver domain/physiology/cyclePhase.ts). */
  cycleLogs: CycleLog[];
  hydrated: boolean;
  isFirstRun: boolean;
};

const state: State = {
  meals: [],
  sessions: [],
  weight: [],
  checks: [],
  customFoods: [],
  overrides: {},
  water: {},
  plan: {},
  profile: DEFAULT_PROFILE,
  dailyAct: {},
  measurements: [],
  wellness: [],
  customExercises: [],
  exerciseOverrides: {},
  bodyFatRegions: [],
  cardioSessions: [],
  muscleGroupLibrary: {},
  cycleLogs: [],
  hydrated: false,
  isFirstRun: false,
};

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ---------------- Hydration ----------------

let hydratePromise: Promise<void> | null = null;

// Flag: true enquanto dados sintéticos de debug estão injetados.
// Bloqueia hydrateStore() de sobrescrever o dataset com dados reais.
let debugInjected = false;
// Snapshot do perfil REAL, atualizado apenas pela hidratação real
// (PhysioDB) e por saveProfile() fora de debug. Sobrevive a sessões
// de debug — getCurrentProfile() sempre lê daqui, nunca de
// state.profile (que pode estar com a identidade sintética).
let realProfileSnapshot: Profile = DEFAULT_PROFILE;

export function hydrateStore(): Promise<void> {
  if (debugInjected) return Promise.resolve(); // debug ativo — não sobrescreve
  if (hydratePromise) return hydratePromise;
  if (typeof window === "undefined") return Promise.resolve();
  hydratePromise = (async () => {
    // Ler onboardingDone ANTES de clearLegacyStorageOnce — essa funcao grava
    // firstRunDone=true como migracao de legado, o que corromperia a deteccao.
    const onboardingRow = await db.meta.get("onboardingDone");
    const isFirstRun = !onboardingRow?.value;
    await clearLegacyStorageOnce();
    await runMigrations();
    const [
      meals,
      sessions,
      weight,
      checks,
      customFoods,
      profileRow,
      overridesRow,
      waterRow,
      planRow,
      dailyActArr,
      measurements,
      wellness,
      customExercises,
    ] = await Promise.all([
      db.meals.toArray(),
      db.sessions.toArray(),
      db.weightLogs.toArray(),
      db.checks.toArray(),
      db.customFoods.toArray(),
      db.profile.get("profile"),
      db.foodOverrides.get("overrides"),
      db.water.get("water"),
      db.plan.get("plan"),
      db.dailyAct.toArray(),
      db.measurements.toArray(),
      db.wellness.toArray(),
      db.customExercises.toArray(),
    ]);
    const bodyFatRegions: BodyFatRegionEntry[] = await db.bodyFatRegions.toArray().catch(() => []);
    const cardioSessions: CardioSession[] = await db.cardioSessions.toArray().catch(() => []);
    const exerciseOverridesRow = await db.exerciseOverrides.get("overrides").catch(() => undefined);
    const muscleGroupLibraryRow = await db.muscleGroupLibrary.get("library").catch(() => undefined);
    const cycleLogs: CycleLog[] = await db.cycleLogs.toArray().catch(() => []);
    state.meals = meals;
    state.sessions = sessions.map((s) => {
      if (typeof s.rir === "number") return s;
      const rir = typeof s.rpe === "number" ? Math.max(0, 10 - s.rpe) : 2;
      return { ...s, rir };
    });

    state.weight = weight;
    state.checks = checks;
    state.customFoods = customFoods;
    state.profile = profileRow?.value ?? DEFAULT_PROFILE;
    realProfileSnapshot = state.profile;
    state.overrides = overridesRow?.value ?? {};
    state.water = waterRow?.value ?? {};
    state.plan = planRow?.value ?? {};
    state.dailyAct = Object.fromEntries(dailyActArr.map((d) => [d.date, d]));
    state.measurements = measurements;
    state.wellness = wellness;
    state.customExercises = customExercises;
    state.exerciseOverrides = exerciseOverridesRow?.value ?? {};
    state.bodyFatRegions = bodyFatRegions;
    state.cardioSessions = cardioSessions;
    state.muscleGroupLibrary = muscleGroupLibraryRow?.value ?? {};
    state.cycleLogs = cycleLogs;
    // Usa o valor lido antes da migracao (onboardingDone separado de firstRunDone)
    state.isFirstRun = isFirstRun;
    state.hydrated = true;
    notify();
  })();
  return hydratePromise;
}

export const useHydrated = () =>
  useSyncExternalStore<boolean>(
    subscribe,
    () => state.hydrated,
    () => false,
  );

// Sinal reativo de "há dados sintéticos injetados agora" — diferente
// de "console de debug desbloqueado" (useDebugStore().enabled, que
// reflete só a autenticação). Usado pela UI (ex.: ProfileDrawer) para
// avisar quando o que está sendo exibido é a identidade simulada.
export const useIsDebugDataInjected = () =>
  useSyncExternalStore<boolean>(
    subscribe,
    () => debugInjected,
    () => false,
  );

// ── Debug: injeção de dados sintéticos na memória ────────
// Sobrescreve o state com o dataset gerado pelo debugStore,
// sem tocar no PhysioDB. Os hooks do app enxergam tudo
// imediatamente via notify() — incluindo useProfile(), então a
// aba Perfil passa a mostrar a identidade sintética enquanto o
// debug está ativo. Nada aqui é persistido no Dexie real; ao
// desativar/limpar o debug, clearDebugDataset() reidrata o
// perfil (e todo o resto) a partir do PhysioDB real.
export function injectDebugDataset(dataset: {
  profile: Profile;
  wellness: import("@/domain/recovery/wellness").DailyWellness[];
  sessions: import("./today-store-types").SessionEntry[];
  weightLogs: import("./today-store-types").WeightLog[];
  meals: import("./today-store-types").MealEntry[];
  cardioSessions: import("./today-store-types").CardioSession[];
  dailyActivities: import("./today-store-types").DailyActivity[];
  water: Record<string, number>;
  checks: import("./today-store-types").CheckItem[];
  measurements: import("./today-store-types").MeasurementEntry[];
  bodyFatRegions: import("./today-store-types").BodyFatRegionEntry[];
}): void {
  state.profile = dataset.profile;
  state.meals = dataset.meals;
  state.sessions = dataset.sessions.map((s) => {
    if (typeof s.rir === "number") return s;
    const rir = typeof s.rpe === "number" ? Math.max(0, 10 - s.rpe) : 2;
    return { ...s, rir };
  });
  state.weight = dataset.weightLogs;
  state.wellness = dataset.wellness;
  state.cardioSessions = dataset.cardioSessions;
  state.dailyAct = Object.fromEntries(dataset.dailyActivities.map((d) => [d.date, d]));
  state.water = dataset.water;
  state.checks = dataset.checks;
  state.measurements = dataset.measurements;
  state.bodyFatRegions = dataset.bodyFatRegions;
  state.hydrated = true;
  debugInjected = true; // bloqueia hydrateStore enquanto debug ativo
  notify();
}

// ── Debug: perfil real (referência) ──────────────────────
// Devolve o perfil REAL atual (mesmo com debug ativo, antes da
// injeção, o caller decide quando chamar). Não é mais usado para
// ancorar a geração de dados sintéticos (que agora usa uma
// identidade sintética independente, ver generateSyntheticProfile
// em syntheticGenerator.ts) — mantido como utilitário caso algum
// relatório precise comparar "real" vs "simulado".
export function getCurrentProfile(): Profile {
  return realProfileSnapshot;
}

// ── Debug: snapshot puro do estado atual ─────────────────
// Usado pelo gerador de relatórios de debug para alimentar
// computeDecisionEngine() sem precisar de hooks do React.
export type StoreSnapshotForReport = {
  profile: Profile;
  wellness: DailyWellness[];
  sessions: SessionEntry[];
  weightLogs: WeightLog[];
  meals: MealEntry[];
  act: DailyActivity;
  measurements: MeasurementEntry[];
  cardioSessions: CardioSession[];
  water: Record<string, number>;
  checks: CheckItem[];
  dailyAct: Record<string, DailyActivity>;
};

export function getStoreSnapshotForReport(): StoreSnapshotForReport {
  const t = todayStr();
  return {
    profile: state.profile,
    wellness: state.wellness,
    sessions: state.sessions,
    weightLogs: state.weight,
    meals: state.meals,
    act: state.dailyAct[t] ?? { date: t, trained: false, cardio: "none" },
    measurements: state.measurements,
    cardioSessions: state.cardioSessions,
    water: state.water,
    checks: state.checks,
    dailyAct: state.dailyAct,
  };
}

// Limpa os dados injetados e re-hidrata do banco real
// Alias semântico: força o Decision Engine a recalcular
// ao notificar todos os subscribers do store.
export function reloadDecisionEngine(): void {
  notify();
}

export function clearDebugDataset(): void {
  debugInjected = false; // libera hydrateStore
  hydratePromise = null;
  // Restaura o perfil real imediatamente (sem esperar o round-trip
  // assíncrono do hydrateStore) — evita qualquer flash da identidade
  // sintética na aba Perfil ao desativar/limpar o debug.
  state.profile = realProfileSnapshot;
  state.meals = [];
  state.sessions = [];
  state.weight = [];
  state.wellness = [];
  state.cardioSessions = [];
  state.dailyAct = {};
  state.water = {};
  state.checks = [];
  state.measurements = [];
  state.bodyFatRegions = [];
  state.hydrated = false;
  notify();
  hydrateStore();
}

// ---------------- Hooks: read ----------------

const EMPTY_ARR: readonly never[] = [];
const serverArr = <T>(): T[] => EMPTY_ARR as unknown as T[];

export const useMeals = () =>
  useSyncExternalStore<MealEntry[]>(subscribe, () => state.meals, serverArr);

export const useSessions = () =>
  useSyncExternalStore<SessionEntry[]>(subscribe, () => state.sessions, serverArr);

export const useWeightLogs = () =>
  useSyncExternalStore<WeightLog[]>(subscribe, () => state.weight, serverArr);

// Foods = base merged with overrides + custom. Memoized by content key.
let foodsMemoKey = "";
let foodsMemoValue: Food[] = [];
const mergeOverride = (base: Food, ov?: FoodOverride): Food => {
  if (!ov) return base;
  return {
    ...base,
    ...ov,
    micros: { ...(base.micros ?? {}), ...(ov.micros ?? {}) },
  };
};
const getFoods = (): Food[] => {
  const customLen = state.customFoods.length;
  const ovKey = Object.keys(state.overrides).sort().join("|");
  const key = `${customLen}:${state.customFoods.map((c) => c.id).join(",")}:${ovKey}`;
  if (key === foodsMemoKey) return foodsMemoValue;
  foodsMemoKey = key;
  foodsMemoValue = [
    ...FOODS_BASE.map((b) => mergeOverride(b, state.overrides[b.id])),
    ...state.customFoods,
  ];
  return foodsMemoValue;
};

export const useFoods = () => useSyncExternalStore<Food[]>(subscribe, getFoods, () => FOODS_BASE);

export const usePlan = () =>
  useSyncExternalStore<WeekdayPlan>(
    subscribe,
    () => state.plan,
    () => ({}),
  );

export const useProfile = () =>
  useSyncExternalStore<Profile>(
    subscribe,
    () => state.profile,
    () => DEFAULT_PROFILE,
  );

/** Hook de conveniência: retorna o nível de experiência do usuário.
 *  Default "iniciante" quando não configurado — safe for new users. */
export const useExperienceLevel = () => {
  const profile = useProfile();
  return profile.experienceLevel ?? "iniciante";
};

export const useWaterToday = () =>
  useSyncExternalStore<number>(
    subscribe,
    () => state.water[todayStr()] ?? 0,
    () => 0,
  );

/** Mapa completo de água por data (date → ml). Usado pelo Decision Engine
 *  para calcular streaks históricos de hidratação. */
export const useWaterMap = () =>
  useSyncExternalStore<Record<string, number>>(
    subscribe,
    () => state.water,
    () => ({}),
  );

/** Soma as kcal queimadas em sessões de hoje (campo kcalBurned, calculado pelo modo ao vivo). */
export const useTodayWorkoutKcal = () =>
  useSyncExternalStore<number>(
    subscribe,
    () => {
      const today = todayStr();
      return state.sessions
        .filter((s) => s.date === today && s.kcalBurned)
        .reduce((a, s) => a + (s.kcalBurned ?? 0), 0);
    },
    () => 0,
  );

const DEFAULT_DAILY_ACT: DailyActivity = {
  date: "",
  trained: false,
  cardio: "none",
};

let dailyActSnapKey = "";
let dailyActSnap: DailyActivity = DEFAULT_DAILY_ACT;
const getDailyActSnap = (): DailyActivity => {
  const t = todayStr();
  const stored = state.dailyAct[t];
  const key = stored
    ? `s:${t}:${stored.trained ? 1 : 0}:${stored.cardio}:${stored.creatine ? 1 : 0}:${stored.creatineG ?? -1}`
    : `d:${t}`;
  if (key !== dailyActSnapKey) {
    dailyActSnapKey = key;
    dailyActSnap = stored ?? { date: t, trained: false, cardio: "none" };
  }
  return dailyActSnap;
};

export const useDailyActivity = () =>
  useSyncExternalStore<DailyActivity>(subscribe, getDailyActSnap, () => DEFAULT_DAILY_ACT);

export const useAllDailyActivity = () =>
  useSyncExternalStore<Record<string, DailyActivity>>(
    subscribe,
    () => state.dailyAct,
    () => ({}),
  );

export const setDailyActivity = (patch: Partial<DailyActivity>) => {
  const t = todayStr();
  const prev = state.dailyAct[t] ?? { date: t, trained: false, cardio: "none" as CardioLevel };
  const next: DailyActivity = { ...prev, ...patch, date: t };
  state.dailyAct = { ...state.dailyAct, [t]: next };
  notify();
  // Nunca persiste no Dexie real enquanto dados de debug estão injetados.
  if (!debugInjected) {
    safeDbWrite(() => db.dailyAct.put(next));
    appendEvent("DailyCheckSet", { kind: "activity", ...next });
  }
};

// ---------------- Checks (today only) ----------------

let checksSliceKey = "";
let checksSlice: CheckItem[] = [];
const getChecksSnap = (): CheckItem[] => {
  const t = todayStr();
  const key = `${t}:${state.checks.length}:${state.checks.map((c) => (c.done ? "1" : "0")).join("")}`;
  if (key !== checksSliceKey) {
    checksSliceKey = key;
    checksSlice = state.checks.filter((c) => c.date === t);
  }
  return checksSlice;
};

const ensureTodayChecks = () => {
  if (!state.hydrated) return;
  const t = todayStr();
  if (state.checks.some((c) => c.date === t)) return;
  const seeded: CheckItem[] = DEFAULT_CHECKS.map((label, i) => ({
    id: `c-${t}-${i}`,
    label,
    done: false,
    date: t,
  }));
  state.checks = [...state.checks, ...seeded];
  safeDbWrite(() => db.checks.bulkPut(seeded));
  notify();
};

export const useChecks = () => {
  const data = useSyncExternalStore<CheckItem[]>(subscribe, getChecksSnap, serverArr);
  // Seed today's checklist once hydration is done.
  useEffect(() => {
    ensureTodayChecks();
  }, [data.length]);
  return data;
};

// ---------------- Master data ----------------

export const exercises = EXERCISES;
export const baseFoods = FOODS_BASE;
export const isBaseExercise = (id: string) => EXERCISES.some((e) => e.id === id);

const mergeExerciseOverride = (base: Exercise, ov?: ExerciseOverride): Exercise => {
  if (!ov) return base;
  return {
    ...base,
    ...ov,
    muscleContributions: ov.muscleContributions
      ? { ...(base.muscleContributions ?? {}), ...ov.muscleContributions }
      : base.muscleContributions,
  };
};

// Exercícios base mesclados com overrides do usuário. Memoizado por chave de
// conteúdo (mesmo padrão de getFoods) para não recriar o array a cada render.
let exercisesMemoKey = "";
let exercisesMemoValue: Exercise[] = [];
const getAllExercisesMerged = (): Exercise[] => {
  const ovKey = Object.keys(state.exerciseOverrides).sort().join("|");
  const customLen = state.customExercises.length;
  const key = `${ovKey}:${customLen}:${state.customExercises.map((c) => c.id).join(",")}`;
  if (key === exercisesMemoKey) return exercisesMemoValue;
  exercisesMemoKey = key;
  exercisesMemoValue = [
    ...EXERCISES.map((b) => mergeExerciseOverride(b, state.exerciseOverrides[b.id])),
    ...state.customExercises,
  ];
  return exercisesMemoValue;
};

export const findExercise = (id: string): Exercise | undefined => {
  const base = EXERCISES.find((e) => e.id === id);
  if (base) return mergeExerciseOverride(base, state.exerciseOverrides[id]);
  return state.customExercises.find((e) => e.id === id);
};
export const findFood = (id: string): Food | undefined => {
  const base = FOODS_BASE.find((f) => f.id === id);
  if (base) return mergeOverride(base, state.overrides[id]);
  return state.customFoods.find((f) => f.id === id);
};
export const isBaseFood = (id: string) => FOODS_BASE.some((f) => f.id === id);

export const useCustomExercises = () =>
  useSyncExternalStore<Exercise[]>(subscribe, () => state.customExercises, serverArr);

/** Retorna todos os exercícios: base (com overrides aplicados) + custom do usuário. */
export const useAllExercises = (): Exercise[] =>
  useSyncExternalStore<Exercise[]>(subscribe, getAllExercisesMerged, () => EXERCISES);

export const addCustomExercise = (
  name: string,
  group: string,
  opts?: Partial<Omit<Exercise, "id" | "name" | "group" | "custom">>,
): Exercise => {
  // ponytail: next sequential eXX after the base catalog (e1..e99)
  const nextNum = EXERCISES.length + state.customExercises.length + 1;
  const id = `e${nextNum}`;
  const ex: Exercise = { id, name, group, custom: true, ...opts };
  state.customExercises = [...state.customExercises, ex];
  notify();
  safeDbWrite(() => db.customExercises.put(ex));
  appendEvent("ExerciseAdded", ex);
  return ex;
};

export const removeCustomExercise = (id: string) => {
  state.customExercises = state.customExercises.filter((e) => e.id !== id);
  // Remove também qualquer vínculo de variação que outros exercícios tinham com este.
  for (const other of getAllExercisesMerged()) {
    if (other.variationIds?.includes(id)) {
      unlinkExerciseVariation(other.id, id);
    }
  }
  notify();
  safeDbWrite(() => db.customExercises.delete(id));
  appendEvent("ExerciseRemoved", { id });
};

/**
 * Atualiza qualquer exercício (base ou custom) — nome, grupo, secundários,
 * equipamento, tipo, posição, observação, etc. Para exercícios base, a
 * mudança é guardada como override (o catálogo original nunca é mutado);
 * para custom, atualiza o registro diretamente.
 */
export const updateExercise = (id: string, payload: ExerciseOverride) => {
  if (isBaseExercise(id)) {
    state.exerciseOverrides = {
      ...state.exerciseOverrides,
      [id]: { ...state.exerciseOverrides[id], ...payload },
    };
    notify();
    safeDbWrite(() =>
      db.exerciseOverrides.put({ key: "overrides", value: state.exerciseOverrides }),
    );
    appendEvent("ExerciseUpdated", { id, payload, base: true });
    return;
  }
  state.customExercises = state.customExercises.map((x) =>
    x.id === id ? { ...x, ...payload } : x,
  );
  notify();
  const updated = state.customExercises.find((x) => x.id === id);
  if (updated) safeDbWrite(() => db.customExercises.put(updated));
  appendEvent("ExerciseUpdated", { id, payload, base: false });
};

/** Restaura um exercício base ao estado original do catálogo (remove o override). */
export const resetExerciseOverride = (id: string) => {
  if (!(id in state.exerciseOverrides)) return;
  const { [id]: _drop, ...rest } = state.exerciseOverrides;
  void _drop;
  state.exerciseOverrides = rest;
  notify();
  safeDbWrite(() => db.exerciseOverrides.put({ key: "overrides", value: state.exerciseOverrides }));
  appendEvent("ExerciseUpdated", { id, base: true, reset: true });
};

/**
 * Vincula dois exercícios como variações um do outro (link simétrico).
 * Útil para alternar entre eles na hora do treino sem perder o histórico —
 * cada variação continua sendo um exercício independente.
 */
export const linkExerciseVariation = (idA: string, idB: string) => {
  if (idA === idB) return;
  const a = findExercise(idA);
  const b = findExercise(idB);
  if (!a || !b) return;
  if (!(a.variationIds ?? []).includes(idB)) {
    updateExercise(idA, { variationIds: [...(a.variationIds ?? []), idB] });
  }
  if (!(b.variationIds ?? []).includes(idA)) {
    updateExercise(idB, { variationIds: [...(b.variationIds ?? []), idA] });
  }
};

/** Remove o vínculo de variação entre dois exercícios (ambos os lados). */
export const unlinkExerciseVariation = (idA: string, idB: string) => {
  const a = findExercise(idA);
  const b = findExercise(idB);
  if (a?.variationIds?.includes(idB)) {
    updateExercise(idA, { variationIds: a.variationIds.filter((x) => x !== idB) });
  }
  if (b?.variationIds?.includes(idA)) {
    updateExercise(idB, { variationIds: b.variationIds.filter((x) => x !== idA) });
  }
};

/**
 * Retorna o "grupo de variações" de um exercício: ele mesmo + todos os
 * exercícios conectados a ele (transitivamente, via BFS sobre variationIds),
 * já resolvidos com `findExercise`. Usado no LiveSession para o seletor de
 * variação ("nesse dia é melhor fazer tal exercício").
 */
export const getVariationGroup = (id: string): Exercise[] => {
  const visited = new Set<string>([id]);
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift()!;
    const ex = findExercise(cur);
    for (const nid of ex?.variationIds ?? []) {
      if (!visited.has(nid)) {
        visited.add(nid);
        queue.push(nid);
      }
    }
  }
  return Array.from(visited)
    .map((vid) => findExercise(vid))
    .filter((e): e is Exercise => !!e);
};

// ---------------- Mutators ----------------

export const addMeal = (meal: MealKey, foodId: string, grams: number, date?: string) => {
  const entry: MealEntry = {
    id: crypto.randomUUID(),
    date: date ?? todayStr(),
    meal,
    foodId,
    grams,
  };
  state.meals = [...state.meals, entry];
  notify();
  if (!debugInjected) {
    safeDbWrite(() => db.meals.put(entry));
    appendEvent("MealAdded", entry);
  }
};

export const updateMeal = (id: string, grams: number, foodId?: string) => {
  state.meals = state.meals.map((m) =>
    m.id === id ? { ...m, grams, ...(foodId ? { foodId } : {}) } : m,
  );
  notify();
  if (!debugInjected) {
    const updated = state.meals.find((m) => m.id === id);
    if (updated) safeDbWrite(() => db.meals.put(updated));
  }
};

export const removeMeal = (id: string) => {
  state.meals = state.meals.filter((m) => m.id !== id);
  notify();
  if (!debugInjected) {
    safeDbWrite(() => db.meals.delete(id));
    appendEvent("MealRemoved", { id });
  }
};

export const addSession = (
  exerciseId: string,
  carga: number,
  reps: number,
  series: number,
  opts?: {
    date?: string;
    rir?: number;
    rpe?: number;
    durationSec?: number;
    kcalBurned?: number;
    /** Tipo predominante da sessão (ausente = "normal"). */
    serieType?: import("./today-store-types").SerieType;
    /** Detalhe série-a-série (novo — opcional para retrocompat). */
    seriesDetail?: import("./today-store-types").SerieDetailEntry[];
    /**
     * Protocolo de treino usado (Training Strategy Framework). Apenas
     * contextual — nunca é lido por ACWR, fadiga, e1RM, TDEE de treino ou
     * tendência de força.
     */
    protocol?: import("./today-store-types").SessionEntry["protocol"];
  },
) => {
  // RIR é a fonte de verdade; rpe é derivado pra compat com módulos legados.
  const rir =
    opts?.rir !== undefined ? opts.rir : opts?.rpe !== undefined ? Math.max(0, 10 - opts.rpe) : 2;
  const rpe = opts?.rpe ?? Math.max(6, Math.min(10, 10 - rir));
  const entry: SessionEntry = {
    id: crypto.randomUUID(),
    date: opts?.date ?? todayStr(),
    exerciseId,
    carga,
    reps,
    series,
    rir,
    rpe,
    durationSec: opts?.durationSec,
    kcalBurned: opts?.kcalBurned,
    serieType: opts?.serieType,
    seriesDetail: opts?.seriesDetail,
    protocol: opts?.protocol,
  };
  state.sessions = [...state.sessions, entry];
  notify();
  // Nunca persiste no Dexie real enquanto dados de debug estão injetados.
  if (!debugInjected) {
    safeDbWrite(() => db.sessions.put(entry));
    appendEvent("SessionCompleted", entry);
  }
};

export const removeSession = (id: string) => {
  state.sessions = state.sessions.filter((s) => s.id !== id);
  notify();
  if (!debugInjected) {
    safeDbWrite(() => db.sessions.delete(id));
    appendEvent("SessionRemoved", { id });
  }
};

/**
 * Atualiza um SessionEntry persistido (usado pela edição pós-conclusão na LiveSession).
 * Recalcula rpe a partir de rir para manter consistência analítica.
 * Preserva id e date — imutáveis.
 */
export const updateSession = (
  id: string,
  patch: Partial<
    Pick<
      import("./today-store-types").SessionEntry,
      | "carga"
      | "reps"
      | "series"
      | "rir"
      | "rpe"
      | "kcalBurned"
      | "durationSec"
      | "serieType"
      | "seriesDetail"
    >
  >,
) => {
  state.sessions = state.sessions.map((s) => {
    if (s.id !== id) return s;
    const rir = patch.rir !== undefined ? patch.rir : s.rir;
    const rpe = patch.rpe !== undefined ? patch.rpe : Math.max(6, Math.min(10, 10 - rir));
    return { ...s, ...patch, rir, rpe };
  });
  notify();
  if (!debugInjected) {
    const updated = state.sessions.find((s) => s.id === id);
    if (updated) safeDbWrite(() => db.sessions.put(updated));
  }
};

export const toggleCheck = (id: string) => {
  let updated: CheckItem | undefined;
  state.checks = state.checks.map((c) => {
    if (c.id !== id) return c;
    updated = { ...c, done: !c.done };
    return updated;
  });
  notify();
  if (updated) {
    const toPersist = updated;
    if (!debugInjected) {
      safeDbWrite(() => db.checks.put(toPersist));
      appendEvent("DailyCheckSet", toPersist);
    }
  }
};

export const addCustomFood = (f: Omit<Food, "id" | "custom">) => {
  const food: Food = { ...f, id: `cf-${crypto.randomUUID()}`, custom: true };
  state.customFoods = [...state.customFoods, food];
  notify();
  safeDbWrite(() => db.customFoods.put(food));
  appendEvent("FoodAdded", food);
};

export const updateFood = (id: string, payload: Omit<Food, "id" | "custom">) => {
  if (isBaseFood(id)) {
    state.overrides = { ...state.overrides, [id]: payload };
    notify();
    safeDbWrite(() => db.foodOverrides.put({ key: "overrides", value: state.overrides }));
    appendEvent("FoodUpdated", { id, payload, base: true });
    return;
  }
  state.customFoods = state.customFoods.map((x) => (x.id === id ? { ...x, ...payload } : x));
  notify();
  const updated = state.customFoods.find((x) => x.id === id);
  if (updated) safeDbWrite(() => db.customFoods.put(updated));
  appendEvent("FoodUpdated", { id, payload, base: false });
};

export const removeFood = (id: string) => {
  if (isBaseFood(id)) {
    if (!(id in state.overrides)) return;
    const { [id]: _drop, ...rest } = state.overrides;
    void _drop;
    state.overrides = rest;
    notify();
    safeDbWrite(() => db.foodOverrides.put({ key: "overrides", value: state.overrides }));
    appendEvent("FoodRemoved", { id, base: true });
    return;
  }
  state.customFoods = state.customFoods.filter((f) => f.id !== id);
  notify();
  safeDbWrite(() => db.customFoods.delete(id));
  appendEvent("FoodRemoved", { id, base: false });
};

// Compat aliases (deprecated but kept).
export const updateCustomFood = updateFood;
export const removeCustomFood = removeFood;

export const addWeightLog = (weight: number, bodyFat?: number, date?: string) => {
  const entry: WeightLog = {
    id: crypto.randomUUID(),
    date: date ?? todayStr(),
    weight,
    bodyFat,
  };
  state.weight = [...state.weight, entry];
  notify();
  if (!debugInjected) {
    safeDbWrite(() => db.weightLogs.put(entry));
    appendEvent("WeightLogged", entry);
  }
};

export const removeWeightLog = (id: string) => {
  state.weight = state.weight.filter((w) => w.id !== id);
  notify();
  if (!debugInjected) {
    safeDbWrite(() => db.weightLogs.delete(id));
    appendEvent("WeightRemoved", { id });
  }
};

export const addPlannedExercise = (
  weekday: number,
  exerciseId: string,
  series: number,
  reps: number,
  carga: number,
  opts?: {
    restSec?: number;
    mode?: import("./today-store-types").PlannedMode;
    timeUnit?: "min" | "sec";
    perSeriePlan?: import("./today-store-types").PlannedSerieTarget[];
    notes?: string;
    restBetweenExercisesSec?: number;
  },
): string => {
  const plan = { ...state.plan };
  const day = plan[weekday] ? [...plan[weekday]] : [];
  const order = day.length;
  const id = crypto.randomUUID();
  day.push({
    id,
    exerciseId,
    series,
    reps,
    carga,
    order,
    restSec: opts?.restSec ?? 90,
    mode: opts?.mode,
    timeUnit: opts?.timeUnit,
    perSeriePlan: opts?.perSeriePlan,
    notes: opts?.notes,
    restBetweenExercisesSec: opts?.restBetweenExercisesSec,
  });
  plan[weekday] = day;
  state.plan = plan;
  notify();
  safeDbWrite(() => db.plan.put({ key: "plan", value: plan }));
  appendEvent("PlanUpdated", { weekday, action: "add", exerciseId });
  return id;
};

export const updatePlannedExercise = (
  weekday: number,
  id: string,
  patch: Partial<Omit<import("./today-store-types").PlannedExercise, "id">>,
) => {
  if (!state.plan[weekday]) return;
  const day = state.plan[weekday].map((p) => (p.id === id ? { ...p, ...patch } : p));
  const plan = { ...state.plan, [weekday]: day };
  state.plan = plan;
  notify();
  safeDbWrite(() => db.plan.put({ key: "plan", value: plan }));
  appendEvent("PlanUpdated", { weekday, action: "update", id });
};

export const reorderPlan = (weekday: number, fromIdx: number, toIdx: number) => {
  if (!state.plan[weekday]) return;
  const day = [...state.plan[weekday]];
  const [moved] = day.splice(fromIdx, 1);
  day.splice(toIdx, 0, moved);
  const reordered = day.map((p, i) => ({ ...p, order: i }));
  const plan = { ...state.plan, [weekday]: reordered };
  state.plan = plan;
  notify();
  safeDbWrite(() => db.plan.put({ key: "plan", value: plan }));
  appendEvent("PlanUpdated", { weekday, action: "reorder" });
};

export const removePlannedExercise = (weekday: number, id: string) => {
  if (!state.plan[weekday]) return;
  const plan = { ...state.plan, [weekday]: state.plan[weekday].filter((p) => p.id !== id) };
  state.plan = plan;
  notify();
  safeDbWrite(() => db.plan.put({ key: "plan", value: plan }));
  appendEvent("PlanUpdated", { weekday, action: "remove", id });
};

// ── Biblioteca por grupo muscular ─────────────────────────────────────────────

export const useMuscleGroupLibrary = () =>
  useSyncExternalStore<Record<string, PlannedExercise[]>>(
    subscribe,
    () => state.muscleGroupLibrary,
    () => ({}),
  );

const saveMuscleGroupLibrary = (lib: Record<string, PlannedExercise[]>) => {
  state.muscleGroupLibrary = lib;
  notify();
  safeDbWrite(() => db.muscleGroupLibrary.put({ key: "library", value: lib }));
};

/** Salva (upsert) um exercício na biblioteca do grupo muscular. */
export const upsertLibraryExercise = (group: string, planned: PlannedExercise) => {
  const lib = { ...state.muscleGroupLibrary };
  const existing = lib[group] ? [...lib[group]] : [];
  const idx = existing.findIndex((p) => p.id === planned.id);
  if (idx >= 0) existing[idx] = planned;
  else existing.push({ ...planned, order: existing.length });
  lib[group] = existing;
  saveMuscleGroupLibrary(lib);
  appendEvent("LibraryUpdated", { group, action: "upsert", id: planned.id });
  syncDaysForGroup(group);
};

/** Remove um exercício da biblioteca do grupo muscular. */
export const removeLibraryExercise = (group: string, id: string) => {
  const lib = { ...state.muscleGroupLibrary };
  lib[group] = (lib[group] ?? []).filter((p) => p.id !== id);
  saveMuscleGroupLibrary(lib);
  appendEvent("LibraryUpdated", { group, action: "remove", id });
  syncDaysForGroup(group);
};

/** Reordena exercícios na biblioteca de um grupo. */
export const reorderLibrary = (group: string, fromIdx: number, toIdx: number) => {
  const lib = { ...state.muscleGroupLibrary };
  const arr = [...(lib[group] ?? [])];
  const [moved] = arr.splice(fromIdx, 1);
  arr.splice(toIdx, 0, moved);
  lib[group] = arr.map((p, i) => ({ ...p, order: i }));
  saveMuscleGroupLibrary(lib);
  appendEvent("LibraryUpdated", { group, action: "reorder" });
};

/** Importa exercícios de um grupo da biblioteca para um dia do plano (sem duplicar). */
export const importLibraryToDay = (weekday: number, group: string, ids: string[]) => {
  const libItems = (state.muscleGroupLibrary[group] ?? []).filter((p) => ids.includes(p.id));
  const plan = { ...state.plan };
  const day = plan[weekday] ? [...plan[weekday]] : [];
  const existingExIds = new Set(day.map((p) => p.exerciseId));
  for (const p of libItems) {
    if (existingExIds.has(p.exerciseId)) continue;
    day.push({ ...p, id: crypto.randomUUID(), order: day.length });
    existingExIds.add(p.exerciseId);
  }
  plan[weekday] = day;
  state.plan = plan;
  notify();
  safeDbWrite(() => db.plan.put({ key: "plan", value: plan }));
  appendEvent("PlanUpdated", { weekday, action: "importFromLibrary", group });
};

/**
 * Sincroniza o plano de um dia com a biblioteca muscular dos grupos configurados.
 * - Adiciona exercícios da biblioteca que ainda não estão no plano.
 * - Remove órfãos: exercícios no plano cujo grupo pertence ao dia configurado
 *   mas que foram apagados da biblioteca.
 * - Exercícios adicionados manualmente (grupo não pertence aos grupos do dia) são preservados.
 */
export const syncLibraryToDay = (weekday: number, groups: string[]) => {
  const groupSet = new Set(groups);

  // exerciseIds atualmente na biblioteca dos grupos do dia
  const libExIds = new Set<string>();
  for (const group of groups) {
    for (const p of state.muscleGroupLibrary[group] ?? []) {
      libExIds.add(p.exerciseId);
    }
  }

  const plan = { ...state.plan };
  let day = plan[weekday] ? [...plan[weekday]] : [];

  // Remove exercícios cujo grupo pertence ao dia mas não estão mais na biblioteca
  day = day.filter((p) => {
    if (libExIds.has(p.exerciseId)) return true; // ainda na biblioteca → manter
    const ex = findExercise(p.exerciseId);
    // Se o exercício pertence a um grupo do dia → foi removido da biblioteca → remover
    if (ex && groupSet.has(ex.group)) return false;
    return true; // manual ou grupo diferente → manter
  });

  // Adiciona novos da biblioteca
  const existingExIds = new Set(day.map((p) => p.exerciseId));
  for (const group of groups) {
    for (const p of state.muscleGroupLibrary[group] ?? []) {
      if (existingExIds.has(p.exerciseId)) continue;
      day.push({ ...p, id: crypto.randomUUID(), order: day.length });
      existingExIds.add(p.exerciseId);
    }
  }

  day = day.map((p, i) => ({ ...p, order: i }));
  plan[weekday] = day;
  state.plan = plan;
  notify();
  safeDbWrite(() => db.plan.put({ key: "plan", value: plan }));
  appendEvent("PlanUpdated", { weekday, action: "syncFromLibrary" });
};

/** Reconcilia todos os dias da semana com grupos configurados contra a biblioteca atual. */
export const syncAllScheduledDays = (sched: Record<number, { groups?: string[] }>) => {
  for (const weekday of Object.keys(sched)) {
    const groups = sched[Number(weekday)]?.groups ?? [];
    if (groups.length > 0) syncLibraryToDay(Number(weekday), groups);
  }
};

/** Reconcilia todo dia cujo schedule inclua o grupo dado — chamado direto nas mutações da biblioteca. */
const syncDaysForGroup = (group: string) => {
  const sched = state.profile.weeklySchedule ?? {};
  for (const weekday of Object.keys(sched)) {
    const groups = sched[Number(weekday)]?.groups ?? [];
    if (groups.includes(group)) syncLibraryToDay(Number(weekday), groups);
  }
};

export const saveProfile = (p: Profile) => {
  const prevSchedule = state.profile.weeklySchedule;
  // Garante nova referencia — useSyncExternalStore usa comparacao por referencia.
  state.profile = { ...(goalReached(p, state.weight) ? { ...p, goal: "manter" as Goal } : p) };
  notify();
  // Nunca persiste no Dexie real enquanto dados de debug estão injetados —
  // evita que edições feitas em cima da identidade sintética (ex.: testar
  // o formulário de "Sobre mim" durante uma simulação) vazem pro perfil real.
  if (!debugInjected) {
    realProfileSnapshot = state.profile;
    safeDbWrite(() => db.profile.put({ key: "profile", value: state.profile }));
    appendEvent("ProfileUpdated", state.profile);
  }
  if (state.profile.weeklySchedule !== prevSchedule) {
    syncAllScheduledDays(state.profile.weeklySchedule ?? {});
  }
};

export const addWater = (ml: number) => {
  const map = { ...state.water };
  const t = todayStr();
  map[t] = Math.max(0, (map[t] ?? 0) + ml);
  state.water = map;
  notify();
  if (!debugInjected) {
    safeDbWrite(() => db.water.put({ key: "water", value: map }));
    appendEvent("WaterAdded", { date: t, ml, total: map[t] });
  }
};

export const addCreatine = (g: number) => {
  const t = todayStr();
  const prev = state.dailyAct[t] ?? { date: t, trained: false, cardio: "none" as CardioLevel };
  const current = prev.creatineG ?? (prev.creatine ? 5 : 0);
  const nextG = Math.max(0, current + g);
  const next: DailyActivity = { ...prev, date: t, creatineG: nextG, creatine: nextG > 0 };
  state.dailyAct = { ...state.dailyAct, [t]: next };
  notify();
  if (!debugInjected) {
    safeDbWrite(() => db.dailyAct.put(next));
    appendEvent("DailyCheckSet", { kind: "creatine", date: t, g, total: nextG });
  }
};

// ---------------- Macros / volume helpers ----------------

export const macrosOf = (entry: MealEntry) => {
  const f = findFood(entry.foodId);
  if (!f) {
    // Snapshot direto (ex: entradas de debug ou importação)
    return {
      kcal: entry.kcal ?? 0,
      prot: entry.prot ?? 0,
      carb: entry.carb ?? 0,
      gord: entry.gord ?? 0,
    };
  }
  const k = entry.grams / 100;
  return { kcal: f.kcal * k, prot: f.prot * k, carb: f.carb * k, gord: f.gord * k };
};

export const sumMacros = (entries: MealEntry[]) =>
  entries.reduce(
    (acc, e) => {
      const m = macrosOf(e);
      acc.kcal += m.kcal;
      acc.prot += m.prot;
      acc.carb += m.carb;
      acc.gord += m.gord;
      return acc;
    },
    { kcal: 0, prot: 0, carb: 0, gord: 0 },
  );

export const microsOf = (entry: MealEntry): Micros => {
  const f = findFood(entry.foodId);
  if (!f?.micros) return {};
  const k = entry.grams / 100;
  const out: Micros = {};
  for (const key of Object.keys(f.micros) as MicroKey[]) {
    out[key] = (f.micros[key] ?? 0) * k;
  }
  return out;
};

export const sumMicros = (entries: MealEntry[]): Micros => {
  const acc: Micros = {};
  for (const e of entries) {
    const m = microsOf(e);
    for (const key of Object.keys(m) as MicroKey[]) {
      acc[key] = (acc[key] ?? 0) + (m[key] ?? 0);
    }
  }
  return acc;
};

export const volumeOf = (s: SessionEntry) => s.carga * s.reps * s.series;

// ---------------- Aggregations / projections ----------------

export const lastNDates = (n: number, refIso?: string): string[] => {
  const ref = refIso ? new Date(refIso + "T00:00:00") : new Date();
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(ref);
    d.setDate(d.getDate() - i);
    out.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    );
  }
  return out;
};

export const kcalByDay = (meals: MealEntry[], dates: string[]) =>
  dates.map((d) => ({
    date: d,
    kcal: sumMacros(meals.filter((m) => m.date === d)).kcal,
    prot: sumMacros(meals.filter((m) => m.date === d)).prot,
  }));

export const avgDailyKcal = (meals: MealEntry[], lastNDays: number): number => {
  const dates = lastNDates(lastNDays);
  const kcals = dates.map((d) => sumMacros(meals.filter((m) => m.date === d)).kcal);
  const nonZero = kcals.filter((k) => k > 0);
  if (nonZero.length === 0) return 0;
  return nonZero.reduce((a, b) => a + b, 0) / nonZero.length;
};

export const weeklyVolume = (sessions: SessionEntry[], weeks: number) => {
  const out: { week: string; volume: number }[] = [];
  const now = new Date();
  for (let i = weeks - 1; i >= 0; i--) {
    const end = new Date(now);
    end.setDate(end.getDate() - i * 7);
    const start = new Date(end);
    start.setDate(start.getDate() - 6);
    const startIso = start.toISOString().slice(0, 10);
    const endIso = end.toISOString().slice(0, 10);
    const vol = sessions
      .filter((s) => s.date >= startIso && s.date <= endIso)
      .reduce((a, s) => a + volumeOf(s), 0);
    out.push({ week: `${start.getDate()}/${start.getMonth() + 1}`, volume: vol });
  }
  return out;
};

export const maxLoadOverTime = (sessions: SessionEntry[], exerciseId: string) => {
  const byDate = new Map<string, number>();
  sessions
    .filter((s) => s.exerciseId === exerciseId)
    .forEach((s) => {
      byDate.set(s.date, Math.max(byDate.get(s.date) ?? 0, s.carga));
    });
  return [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, carga]) => ({ date, carga }));
};

export const volumeByGroup = (sessions: SessionEntry[], days: number) => {
  const recent = lastNDates(days);
  const map = new Map<string, number>();
  sessions
    .filter((s) => recent.includes(s.date))
    .forEach((s) => {
      const ex = findExercise(s.exerciseId);
      const g = ex?.group ?? "Outro";
      map.set(g, (map.get(g) ?? 0) + volumeOf(s));
    });
  return [...map.entries()].map(([group, volume]) => ({ group, volume }));
};

/**
 * Volume Load por exercício = carga × reps × séries.
 * Retorna lista ordenada decrescente por load total.
 */
export const volumeLoadByExercise = (sessions: SessionEntry[], days: number) => {
  const recent = lastNDates(days);
  const map = new Map<string, { load: number; name: string; group: string }>();
  sessions
    .filter((s) => recent.includes(s.date))
    .forEach((s) => {
      const ex = findExercise(s.exerciseId);
      const name = ex?.name ?? s.exerciseId;
      const group = ex?.group ?? "Outro";
      const prev = map.get(s.exerciseId) ?? { load: 0, name, group };
      map.set(s.exerciseId, { ...prev, load: prev.load + volumeOf(s) });
    });
  return [...map.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.load - a.load);
};

/**
 * Séries efetivas por músculo, contando créditos diretos (1.0)
 * e indiretos (contribuição do músculo secundário).
 * Permite dizer "você fez X séries diretas + Y indiretas de Tríceps".
 */
export type MuscleVolumeEntry = {
  group: string;
  directSets: number;
  indirectSets: number;
  effectiveSets: number;
};

export const effectiveMuscleVolume = (
  sessions: SessionEntry[],
  days: number,
): MuscleVolumeEntry[] => {
  const recent = lastNDates(days);
  const direct = new Map<string, number>();
  const indirect = new Map<string, number>();

  sessions
    .filter((s) => recent.includes(s.date))
    .forEach((s) => {
      const ex = findExercise(s.exerciseId);
      if (!ex) return;
      const sets = s.series;

      // Direct: grupo principal = 1.0 por série
      direct.set(ex.group, (direct.get(ex.group) ?? 0) + sets);

      if (ex.muscleContributions) {
        for (const [muscle, coef] of Object.entries(ex.muscleContributions)) {
          if (muscle === ex.group) continue; // skip principal (already counted)
          indirect.set(muscle, (indirect.get(muscle) ?? 0) + sets * (coef ?? 0));
        }
      } else if (ex.secondaryGroups) {
        // Fallback: secondary groups get 0.5 credit
        for (const mg of ex.secondaryGroups) {
          indirect.set(mg, (indirect.get(mg) ?? 0) + sets * 0.5);
        }
      }
    });

  const allGroups = new Set([...direct.keys(), ...indirect.keys()]);
  return [...allGroups]
    .map((g) => {
      const d = direct.get(g) ?? 0;
      const i = indirect.get(g) ?? 0;
      return {
        group: g,
        directSets: d,
        indirectSets: Math.round(i * 10) / 10,
        effectiveSets: Math.round((d + i) * 10) / 10,
      };
    })
    .sort((a, b) => b.effectiveSets - a.effectiveSets);
};

/**
 * Calcula gasto calórico da sessão de treino com MET ajustado.
 * MET base por grupo muscular, corrigido por RPE médio e percentual de
 * exercícios compostos — mais próximo da literatura recente que usar
 * apenas FC ou MET fixo.
 *
 * Fórmula: kcal = MET_adj × peso_kg × horas
 * MET_adj = MET_base × fator_rpe × fator_compostos
 */
export function estimateTrainingKcal(opts: {
  sessions: SessionEntry[];
  durationSec: number;
  weightKg: number;
}): number {
  const { sessions, durationSec, weightKg } = opts;
  if (!sessions.length || durationSec <= 0) return 0;

  // MET base: média ponderada por grupo
  let metSum = 0;
  let n = 0;
  let rpeSum = 0;
  let nRpe = 0;
  let compositeCount = 0;

  for (const s of sessions) {
    const ex = findExercise(s.exerciseId);
    const met = GROUP_MET[ex?.group ?? ""] ?? 5.0;
    metSum += met;
    n++;
    if (s.rpe !== undefined) {
      rpeSum += s.rpe;
      nRpe++;
    } else if (s.rir !== undefined) {
      rpeSum += Math.max(6, 10 - s.rir);
      nRpe++;
    }
    if (ex?.exerciseType === "Composto") compositeCount++;
  }

  const metBase = n > 0 ? metSum / n : 5.0;
  const avgRpe = nRpe > 0 ? rpeSum / nRpe : 7.5;
  const compositeFrac = n > 0 ? compositeCount / n : 0.5;

  // RPE factor: RPE 6 → 0.85; RPE 10 → 1.15 (linear)
  const rpeFactor = 0.85 + ((avgRpe - 6) / 4) * 0.3;
  // Compound factor: 100% compostos → +15%; 0% → base
  const compoundFactor = 1.0 + compositeFrac * 0.15;

  const metAdj = Math.min(8.0, Math.max(3.5, metBase * rpeFactor * compoundFactor));
  const hours = durationSec / 3600;
  return Math.round(metAdj * weightKg * hours);
}

/**
 * TDEE ajustado considerando treino e cardio do dia.
 *   tdeeAjustado = tdeeBase + kcalTreino + kcalCardio
 * kcalCardio estimado pelo nível de cardio declarado.
 */
export function calcAdjustedTDEE(opts: {
  tdeeBase: number;
  trainKcal: number;
  cardioLevel: import("./today-store-types").CardioLevel;
  weightKg: number;
  /** Passos do dia — NEAT estimado: steps × 0.04 kcal (Tudor-Locke 2011) */
  steps?: number;
}): { tdeeAdjusted: number; cardioKcal: number; stepsKcal: number } {
  const cardioKcalMap: Record<import("./today-store-types").CardioLevel, number> = {
    none: 0,
    leve: Math.round(opts.weightKg * 0.5 * 0.3 * 5),
    mod: Math.round(opts.weightKg * 0.5 * 0.5 * 5),
    int: Math.round(opts.weightKg * 0.5 * 0.8 * 5),
  };
  const cardioKcal = cardioKcalMap[opts.cardioLevel];
  const stepsKcal = opts.steps ? Math.round(opts.steps * 0.04) : 0;
  return {
    cardioKcal,
    stepsKcal,
    tdeeAdjusted: opts.tdeeBase + opts.trainKcal + cardioKcal + stepsKcal,
  };
}

// Projections

export const physiologicalDeltaLimit = (
  weight: number,
  days: number,
  direction: "loss" | "gain",
): number => {
  const weeks = days / 7;
  const pct = direction === "loss" ? 0.01 : 0.005;
  return weight * pct * weeks;
};

export type Projection = {
  days: number;
  label: string;
  projectedWeight: number;
  requiredKcalDelta: number;
  withinSafeLimit: boolean;
  reachable: boolean;
};

export const projectWeightTrend = (
  currentWeight: number,
  avgDaily: number,
  tdee: number,
  days: number,
): number => {
  if (avgDaily <= 0) return currentWeight;
  const deltaKg = ((avgDaily - tdee) * days) / KCAL_PER_KG;
  const direction = deltaKg < 0 ? "loss" : "gain";
  const limit = physiologicalDeltaLimit(currentWeight, days, direction);
  const clamped = Math.sign(deltaKg) * Math.min(Math.abs(deltaKg), limit);
  return Math.round((currentWeight + clamped) * 10) / 10;
};

export const buildProjections = (
  currentWeight: number,
  targetWeight: number | undefined,
  avgDaily: number,
  tdee: number,
  targetDateDays?: number,
): Projection[] => {
  const horizons: { days: number; label: string }[] = [
    { days: 14, label: "2 semanas" },
    { days: 30, label: "1 mês" },
    { days: 90, label: "3 meses" },
    { days: 180, label: "6 meses" },
    { days: 365, label: "1 ano" },
  ];
  if (targetDateDays && targetDateDays > 0 && !horizons.some((h) => h.days === targetDateDays)) {
    horizons.push({ days: targetDateDays, label: "Seu prazo" });
    horizons.sort((a, b) => a.days - b.days);
  }
  return horizons.map((h) => {
    const projected = projectWeightTrend(currentWeight, avgDaily, tdee, h.days);
    let requiredKcalDelta = 0;
    let withinSafeLimit = true;
    let reachable = true;
    if (targetWeight && targetWeight > 0) {
      const neededKg = targetWeight - currentWeight;
      const direction = neededKg < 0 ? "loss" : "gain";
      const limit = physiologicalDeltaLimit(currentWeight, h.days, direction);
      withinSafeLimit = Math.abs(neededKg) <= limit;
      reachable = withinSafeLimit;
      requiredKcalDelta = Math.round((neededKg * KCAL_PER_KG) / h.days);
    }
    return {
      days: h.days,
      label: h.label,
      projectedWeight: projected,
      requiredKcalDelta,
      withinSafeLimit,
      reachable,
    };
  });
};

// ---------------- Boot hook ----------------

/**
 * Triggers hydration on mount. Components can also call hydrateStore()
 * directly during boot.
 */
export function useBootstrapStore() {
  const [ready, setReady] = useState(state.hydrated);
  useEffect(() => {
    if (state.hydrated) {
      setReady(true);
      return;
    }
    let alive = true;
    hydrateStore().then(() => {
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

/** Retorna true apenas na primeira vez que o app e aberto. */
export function useIsFirstRun(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => state.isFirstRun,
    () => false,
  );
}

/** Marca o onboarding como concluido. */
export async function markFirstRunDone(): Promise<void> {
  state.isFirstRun = false;
  notify();
  await db.meta.put({ key: "onboardingDone", value: true });
}

// ---------------- Measurements (circunferências) ----------------

export const MEASUREMENT_DEFS: { key: MeasurementKey; label: string }[] = [
  { key: "pescoco", label: "Pescoço" },
  { key: "ombro", label: "Ombros" },
  { key: "peito", label: "Peito" },
  { key: "cintura", label: "Cintura" },
  { key: "quadril", label: "Quadril" },
  { key: "biceps_d", label: "Bíceps D" },
  { key: "biceps_e", label: "Bíceps E" },
  { key: "antebraco_d", label: "Antebraço D" },
  { key: "antebraco_e", label: "Antebraço E" },
  { key: "coxa_d", label: "Coxa D" },
  { key: "coxa_e", label: "Coxa E" },
  { key: "panturrilha_d", label: "Panturrilha D" },
  { key: "panturrilha_e", label: "Panturrilha E" },
];

export const useMeasurements = () =>
  useSyncExternalStore<MeasurementEntry[]>(subscribe, () => state.measurements, serverArr);

export const addMeasurement = (key: MeasurementKey, cm: number, date?: string) => {
  const entry: MeasurementEntry = {
    id: crypto.randomUUID(),
    date: date ?? todayStr(),
    key,
    cm,
  };
  state.measurements = [...state.measurements, entry];
  notify();
  if (!debugInjected) safeDbWrite(() => db.measurements.put(entry));
};

export const removeMeasurement = (id: string) => {
  state.measurements = state.measurements.filter((m) => m.id !== id);
  notify();
  if (!debugInjected) safeDbWrite(() => db.measurements.delete(id));
};

// ---------------- Body Fat Regions ----------------

export const useBodyFatRegions = () =>
  useSyncExternalStore<BodyFatRegionEntry[]>(subscribe, () => state.bodyFatRegions, serverArr);

export const addBodyFatRegion = (
  region: BodyFatRegionKey,
  value: number,
  isMm?: boolean,
  date?: string,
) => {
  const entry: BodyFatRegionEntry = {
    id: crypto.randomUUID(),
    date: date ?? todayStr(),
    region,
    value,
    isMm,
  };
  state.bodyFatRegions = [...state.bodyFatRegions, entry];
  notify();
  if (!debugInjected) safeDbWrite(() => db.bodyFatRegions.put(entry));
};

export const removeBodyFatRegion = (id: string) => {
  state.bodyFatRegions = state.bodyFatRegions.filter((e) => e.id !== id);
  notify();
  if (!debugInjected) safeDbWrite(() => db.bodyFatRegions.delete(id));
};

// ── Cardio Sessions ──────────────────────────────────────────────────────────

export const useCardioSessions = () =>
  useSyncExternalStore<CardioSession[]>(subscribe, () => state.cardioSessions, serverArr);

export async function addCardioSession(session: Omit<CardioSession, "id">): Promise<void> {
  const entry: CardioSession = { ...session, id: crypto.randomUUID() };
  state.cardioSessions = [entry, ...state.cardioSessions];
  notify();
  if (!debugInjected) await db.cardioSessions.put(entry);
}

export async function deleteCardioSession(id: string): Promise<void> {
  state.cardioSessions = state.cardioSessions.filter((s) => s.id !== id);
  notify();
  if (!debugInjected) await db.cardioSessions.delete(id);
}

// ---------------- Wellness (recuperação) ----------------

export const useWellness = () =>
  useSyncExternalStore<DailyWellness[]>(subscribe, () => state.wellness, serverArr);

export const useWellnessToday = () =>
  useSyncExternalStore<DailyWellness | null>(
    subscribe,
    () => state.wellness.find((w) => w.date === todayStr()) ?? null,
    () => null,
  );

export const saveWellness = (entry: DailyWellness) => {
  const idx = state.wellness.findIndex((w) => w.date === entry.date);
  if (idx >= 0) {
    state.wellness = state.wellness.map((w, i) => (i === idx ? entry : w));
  } else {
    state.wellness = [...state.wellness, entry];
  }
  notify();
  if (!debugInjected) {
    safeDbWrite(() => db.wellness.put(entry));
    appendEvent("WellnessLogged", entry);
  }
};

export const removeWellness = (date: string) => {
  state.wellness = state.wellness.filter((w) => w.date !== date);
  notify();
  if (!debugInjected) safeDbWrite(() => db.wellness.delete(date));
};

// ---------------- Ciclo menstrual (marcação dia a dia, opt-in) ----------------

export const useCycleLogs = () =>
  useSyncExternalStore<CycleLog[]>(subscribe, () => state.cycleLogs, serverArr);

export const useCycleLogToday = () =>
  useSyncExternalStore<boolean>(
    subscribe,
    () => state.cycleLogs.some((c) => c.date === todayStr()),
    () => false,
  );

/** Marca um dia como dia de menstruação. Idempotente. */
export const markCycleDay = (date: string) => {
  if (state.cycleLogs.some((c) => c.date === date)) return;
  const entry: CycleLog = { date };
  state.cycleLogs = [...state.cycleLogs, entry];
  notify();
  if (!debugInjected) {
    safeDbWrite(() => db.cycleLogs.put(entry));
    appendEvent("CycleLogAdded", entry);
  }
};

/** Desmarca um dia previamente marcado. */
export const unmarkCycleDay = (date: string) => {
  state.cycleLogs = state.cycleLogs.filter((c) => c.date !== date);
  notify();
  if (!debugInjected) {
    safeDbWrite(() => db.cycleLogs.delete(date));
    appendEvent("CycleLogRemoved", { date });
  }
};
