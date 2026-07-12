// IndexedDB persistence via Dexie.
// All scientific logic lives in `src/domain/` — this file is pure persistence.

import Dexie, { type Table } from "dexie";
import type { DailyWellness } from "@/domain/recovery";
import type {
  CheckItem,
  DailyActivity,
  Exercise,
  Food,
  MealEntry,
  MeasurementEntry,
  Profile,
  SessionEntry,
  WeekdayPlan,
  WeightLog,
  BodyFatRegionEntry,
  CardioSession,
  CycleLog,
} from "./today-store-types";

export const SCHEMA_VERSION = 12;

// Generic event sourcing record.
export type EventType =
  | "MealAdded"
  | "MealRemoved"
  | "WeightLogged"
  | "WeightRemoved"
  | "WaterAdded"
  | "SessionCompleted"
  | "SessionRemoved"
  | "TargetAdjusted"
  | "DeloadApplied"
  | "DailyCheckSet"
  | "ProfileUpdated"
  | "FoodAdded"
  | "FoodUpdated"
  | "FoodRemoved"
  | "ExerciseUpdated"
  | "ExerciseAdded"
  | "ExerciseRemoved"
  | "PlanUpdated"
  | "LibraryUpdated"
  | "WellnessLogged"
  | "CycleLogAdded"
  | "CycleLogRemoved"
  | "PersistError";

export interface PhysioEvent {
  id?: number;
  timestamp: number;
  type: EventType;
  payload: unknown;
  schemaVersion: number;
}

interface KV<T> {
  key: string;
  value: T;
}

class PhysioDatabase extends Dexie {
  events!: Table<PhysioEvent, number>;
  profile!: Table<KV<Profile>, string>;
  meals!: Table<MealEntry, string>;
  sessions!: Table<SessionEntry, string>;
  weightLogs!: Table<WeightLog, string>;
  checks!: Table<CheckItem, string>;
  customFoods!: Table<Food, string>;
  foodOverrides!: Table<KV<Record<string, Partial<Omit<Food, "id" | "custom">>>>, string>;
  water!: Table<KV<Record<string, number>>, string>;
  plan!: Table<KV<WeekdayPlan>, string>;
  meta!: Table<KV<unknown>, string>;
  dailyAct!: Table<DailyActivity, string>;
  measurements!: Table<MeasurementEntry, string>;
  wellness!: Table<DailyWellness, string>;
  customExercises!: Table<Exercise, string>;
  exerciseOverrides!: Table<KV<Record<string, Partial<Omit<Exercise, "id" | "custom">>>>, string>;
  bodyFatRegions!: Table<BodyFatRegionEntry, string>;
  cardioSessions!: Table<CardioSession, string>;
  muscleGroupLibrary!: Table<
    KV<Record<string, import("./today-store-types").PlannedExercise[]>>,
    string
  >;
  cycleLogs!: Table<CycleLog, string>;

  constructor() {
    super("PhysioDB");
    this.version(1).stores({
      events: "++id, timestamp, type",
      profile: "key",
      meals: "id, date, meal",
      sessions: "id, date, exerciseId",
      weightLogs: "id, date",
      checks: "id, date",
      customFoods: "id",
      foodOverrides: "key",
      water: "key",
      plan: "key",
      meta: "key",
    });
    this.version(2).stores({
      dailyAct: "date",
    });
    this.version(3).stores({
      measurements: "id, date, key",
      progressPhotos: "id, date, side",
    });
    this.version(4).stores({
      wellness: "date",
    });
    this.version(5).stores({
      customExercises: "id",
    });
    this.version(6).stores({
      bodyFatRegions: "id, date, region",
    });
    this.version(7).stores({
      cardioSessions: "id, date, zone, goal",
    });
    this.version(8).stores({
      exerciseOverrides: "key",
    });
    this.version(9).stores({
      muscleGroupLibrary: "key",
    });
    this.version(10).stores({
      progressPhotos: null,
    });
    this.version(11).stores({
      cycleLogs: "date",
    });
  }
}

export const db = new PhysioDatabase();

export const META_KEYS = {
  schemaVersion: "schemaVersion",
  firstRunDone: "firstRunDone",
} as const;
