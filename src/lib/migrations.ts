// Schema migration registry.
//
// On boot, hydrate() reads the stored schemaVersion from `meta` and runs any
// pending migration in order. v1 is the initial release — no-op migration
// just records the current version.

import { db, META_KEYS, SCHEMA_VERSION } from "./db";

type Migration = { from: number; to: number; run: () => Promise<void> };

const migrations: Migration[] = [
  // Future migrations go here:
  // { from: 1, to: 2, run: async () => { ... } },

  // v10 -> v11: o catálogo de exercícios renomeou a string canônica
  // "Ombro" -> "Ombros" em todo o código (ver CHANGELOG), mas isso nunca
  // tocou dados já persistidos no IndexedDB. Quem já tinha "Ombro" salvo em
  // profile.weeklySchedule[*].groups, em chaves de muscleGroupLibrary ou em
  // customExercises.group ficou com um valor que não bate mais com
  // ex.group === "Ombros" do catálogo atual — o que quebra o sync
  // biblioteca-muscular -> plano do dia (syncLibraryToDay nunca encontra
  // match e simplesmente não importa os exercícios de ombro).
  {
    from: 10,
    to: 11,
    run: async () => {
      const fix = (s: string) => (s === "Ombro" ? "Ombros" : s);

      const profileRow = await db.profile.get("profile");
      if (profileRow?.value?.weeklySchedule) {
        const sched = profileRow.value.weeklySchedule;
        let changed = false;
        const nextSched: typeof sched = {};
        for (const [day, d] of Object.entries(sched)) {
          const groups = (d?.groups ?? []).map(fix);
          if (groups.some((g, i) => g !== d?.groups?.[i])) changed = true;
          nextSched[Number(day)] = { ...d, groups };
        }
        if (changed) {
          await db.profile.put({
            key: "profile",
            value: { ...profileRow.value, weeklySchedule: nextSched },
          });
        }
      }

      const libRow = await db.muscleGroupLibrary.get("library");
      if (libRow?.value && "Ombro" in libRow.value) {
        const lib = { ...libRow.value };
        lib.Ombros = [...(lib.Ombros ?? []), ...(lib.Ombro ?? [])];
        delete lib.Ombro;
        await db.muscleGroupLibrary.put({ key: "library", value: lib });
      }

      const customExercises = await db.customExercises.toArray();
      for (const ex of customExercises) {
        if (ex.group === "Ombro") {
          await db.customExercises.put({ ...ex, group: "Ombros" });
        }
      }
    },
  },
];

export async function runMigrations(): Promise<void> {
  const row = await db.meta.get(META_KEYS.schemaVersion);
  let current = typeof row?.value === "number" ? row.value : 0;

  // Apply in order.
  for (const m of migrations) {
    if (m.from === current) {
      await m.run();
      current = m.to;
      await db.meta.put({ key: META_KEYS.schemaVersion, value: current });
    }
  }

  if (current !== SCHEMA_VERSION) {
    // First run or fresh DB — record the current version.
    await db.meta.put({ key: META_KEYS.schemaVersion, value: SCHEMA_VERSION });
  }
}

// On the very first boot of this new (Dexie-backed) version we wipe the old
// localStorage keys from the previous (synchronous) implementation so users
// don't see stale half-migrated data. User chose "start fresh" at planning
// time; this is the single hand-off point.
//
// Guard duplo: verifica `firstRunDone` E `onboardingDone` antes de qualquer
// limpeza. Se o onboarding já foi concluído (usuário tem dados), nunca limpar
// — mesmo que `firstRunDone` ainda não exista (builds antigos não o gravavam).
export async function clearLegacyStorageOnce(): Promise<void> {
  const [firstRunRow, onboardingRow] = await Promise.all([
    db.meta.get(META_KEYS.firstRunDone),
    db.meta.get("onboardingDone"),
  ]);

  // Se já passou pelo firstRun OU se o onboarding foi concluído → nada a fazer.
  if (firstRunRow?.value === true || onboardingRow?.value === true) {
    // Garante que firstRunDone está gravado para futuras inicializações.
    if (!firstRunRow?.value) {
      await db.meta.put({ key: META_KEYS.firstRunDone, value: true });
    }
    return;
  }

  if (typeof window !== "undefined") {
    try {
      const legacyKeys = [
        "today.meals.v1",
        "today.sessions.v1",
        "today.checks.v1",
        "today.profile.v2",
        "today.water.v1",
        "today.weight.v1",
        "today.foods.v1",
        "today.foods.override.v1",
        "today.plan.v1",
      ];
      for (const k of legacyKeys) localStorage.removeItem(k);
    } catch {
      // ignore
    }
  }
  await db.meta.put({ key: META_KEYS.firstRunDone, value: true });
}
