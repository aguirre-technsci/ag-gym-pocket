// ============================================================
// Debug Database — Dexie isolado para snapshots e relatórios.
//
// NUNCA compartilha dados com "PhysioDB" (banco de produção).
// Os dados de debug são 100% in-memory (injectDebugDataset em
// today-store.ts) — não sobrevivem a reload. Este banco serve
// apenas para persistir snapshots exportáveis e relatórios de
// validação; não é usado para hidratar o app.
//
// Bancos:
//   Produção:  "PhysioDB"
//   Debug:     "PhysioDebugDB"
//   Snapshots: "PhysioDebugSnapshots"
// ============================================================

import Dexie, { type Table } from "dexie";
import type { DailyWellness } from "@/domain/recovery";
import type {
  SessionEntry,
  WeightLog,
  MealEntry,
  CardioSession,
  DailyActivity,
  CheckItem,
  Profile,
} from "@/lib/today-store-types";

export type DebugScenario =
  | "disabled"
  | "static_lab"
  | "synthetic_random"
  | "poor_adherence"
  | "diet_fail"
  | "low_ea"
  | "sleep_deprived"
  | "elite_consistency"
  | "contradictory";

export type DebugSnapshot = {
  id?: number;
  scenario: DebugScenario;
  seed: number;
  generatedAt: string;
  days: number;
  // ── Rastreabilidade ────────────────────────────────────
  datasetHash: string; // sha256 truncado do dataset (primeiros 12 chars)
  generatorVersion: string; // ex: "v2.0.0"
  schemaVersion: number; // SCHEMA_VERSION do db.ts
  scenarioVersion: number; // versão dos perfis de cenário
  // ── Dados ─────────────────────────────────────────────
  /** Identidade sintética (peso/altura/idade/sexo/%BF/objetivo/schedule)
   *  usada para gerar este snapshot — NÃO é o perfil real do usuário. */
  profile: Profile;
  wellness: DailyWellness[];
  sessions: SessionEntry[];
  weightLogs: WeightLog[];
  meals: MealEntry[];
  cardioSessions: CardioSession[];
  dailyActivities: DailyActivity[];
  water: Record<string, number>;
  checks: CheckItem[];
};

// ── Debug DB ──────────────────────────────────────────────

class DebugDatabase extends Dexie {
  wellness!: Table<DailyWellness, string>;
  sessions!: Table<SessionEntry, string>;
  weightLogs!: Table<WeightLog, string>;
  meals!: Table<MealEntry, string>;
  cardioSessions!: Table<CardioSession, string>;
  dailyAct!: Table<DailyActivity, string>;
  checks!: Table<CheckItem, string>;
  water!: Table<{ key: string; value: Record<string, number> }, string>;

  constructor() {
    super("ag-pocket-db-debug");
    this.version(1).stores({
      wellness: "date",
      sessions: "id, date, exerciseId",
      weightLogs: "id, date",
      meals: "id, date, meal",
      cardioSessions: "id, date",
      dailyAct: "date",
    });
    // v2: adiciona água e checklist diário ao dataset sintético.
    this.version(2).stores({
      wellness: "date",
      sessions: "id, date, exerciseId",
      weightLogs: "id, date",
      meals: "id, date, meal",
      cardioSessions: "id, date",
      dailyAct: "date",
      checks: "id, date",
      water: "key",
    });
  }
}

// ── Snapshot DB ───────────────────────────────────────────

class SnapshotDatabase extends Dexie {
  snapshots!: Table<DebugSnapshot, number>;
  constructor() {
    super("ag-pocket-db-debug-snapshots");
    this.version(1).stores({ snapshots: "++id, scenario, seed, generatedAt" });
  }
}

export const debugDb = new DebugDatabase();
export const snapshotDb = new SnapshotDatabase();

// ── Reset ─────────────────────────────────────────────────

export async function resetDebugDb(): Promise<void> {
  await debugDb.wellness.clear();
  await debugDb.sessions.clear();
  await debugDb.weightLogs.clear();
  await debugDb.meals.clear();
  await debugDb.cardioSessions.clear();
  await debugDb.dailyAct.clear();
  await debugDb.checks.clear();
  await debugDb.water.clear();
}

// ── Persist snapshot ──────────────────────────────────────

export async function saveDebugSnapshot(snap: Omit<DebugSnapshot, "id">): Promise<number> {
  return snapshotDb.snapshots.add(snap as DebugSnapshot);
}

export async function listDebugSnapshots(): Promise<DebugSnapshot[]> {
  return snapshotDb.snapshots.orderBy("generatedAt").reverse().toArray();
}

export async function exportDebugSnapshot(id: number): Promise<string> {
  const snap = await snapshotDb.snapshots.get(id);
  return JSON.stringify(snap, null, 2);
}
