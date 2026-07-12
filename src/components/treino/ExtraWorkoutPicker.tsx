// ============================================================
// ExtraWorkoutPicker — "Outro treino" (antes/depois do marcado).
//
// Não toca em plan[weekday]: monta os itens direto da biblioteca
// muscular (useMuscleGroupLibrary) e cai em LiveSession sem weekday,
// então o resultado real (carga/reps executados) não é escrito de
// volta em nenhum dia do plano — só vira SessionEntry no histórico.
// ============================================================

import { useMemo, useState } from "react";
import { useBackHandler } from "@/lib/back-stack";
import { useMuscleGroupLibrary, useProfile, GROUP_MET, findExercise } from "@/lib/today-store";
import type { PlannedExercise } from "@/lib/today-store-types";
import { ArrowLeft, Dumbbell } from "lucide-react";
import { LiveSession } from "./LiveSession";

const GROUPS = Object.keys(GROUP_MET);

export function ExtraWorkoutPicker({ onClose }: { onClose: () => void }) {
  const library = useMuscleGroupLibrary();
  const profile = useProfile();
  const [selected, setSelected] = useState<string[]>([]);
  const [live, setLive] = useState(false);

  useBackHandler(!live, onClose);

  const items: PlannedExercise[] = useMemo(
    () =>
      selected.flatMap((g) => (library[g] ?? []).map((p) => ({ ...p, id: crypto.randomUUID() }))),
    [selected, library],
  );

  const toggle = (g: string) =>
    setSelected((s) => (s.includes(g) ? s.filter((x) => x !== g) : [...s, g]));

  if (live) {
    return <LiveSession items={items} profile={profile} onDone={onClose} />;
  }

  return (
    <div
      data-no-swipe
      className="fixed inset-0 z-[80] flex flex-col bg-background overflow-hidden"
      style={{ paddingTop: "max(env(safe-area-inset-top), 0.75rem)" }}
    >
      <div className="px-4 pb-3 space-y-3">
        <button
          onClick={onClose}
          aria-label="Voltar"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-foreground active:scale-95"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-display text-3xl leading-none">Outro treino</h1>
        <p className="text-[11px] text-muted-foreground">
          Escolha o grupamento — os exercícios vêm direto da Biblioteca Muscular. O treino marcado
          de hoje fica intacto.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-4">
        <div className="flex flex-wrap gap-1.5 mb-4">
          {GROUPS.map((g) => {
            const count = (library[g] ?? []).length;
            const active = selected.includes(g);
            return (
              <button
                key={g}
                disabled={count === 0}
                onClick={() => toggle(g)}
                className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition disabled:opacity-30 ${
                  active
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-border bg-secondary/30 text-muted-foreground"
                }`}
              >
                <Dumbbell className="h-3 w-3" />
                {g}
                {count > 0 && (
                  <span className="rounded-full bg-primary/15 px-1 text-[9px] font-bold text-primary">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {items.length > 0 && (
          <ul className="space-y-1.5 mb-4">
            {items.map((p) => (
              <li key={p.id} className="rounded-xl border border-border bg-card px-3 py-2 text-sm">
                {p.series}× — {findExercise(p.exerciseId)?.name ?? p.exerciseId}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="px-4" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1rem)" }}>
        <button
          disabled={items.length === 0}
          onClick={() => setLive(true)}
          className="w-full rounded-full bg-ember py-4 text-base font-semibold text-primary-foreground shadow-ember active:scale-[0.98] disabled:opacity-40"
        >
          Iniciar treino
        </button>
      </div>
    </div>
  );
}
