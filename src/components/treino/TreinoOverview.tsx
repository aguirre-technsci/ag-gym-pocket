import { useMemo, useState } from "react";
import { useBackHandler } from "@/lib/back-stack";
import {
  findExercise,
  removePlannedExercise,
  reorderPlan,
  estimateTrainingKcal,
} from "@/lib/today-store";
import type { PlannedExercise, Profile } from "@/lib/today-store-types";
import { loadListLabel } from "@/domain/training";
import {
  ArrowLeft,
  Play,
  Timer,
  Flame,
  Dumbbell,
  MoreVertical,
  Trash2,
  Pencil,
  Plus,
  GripVertical,
} from "lucide-react";
import { ExerciseAnimation } from "./ExerciseAnimation";
import { EditExerciseModal } from "./EditExerciseModal";
import { LiveSession } from "./LiveSession";
import { useDragReorder } from "@/lib/useDragReorder";
import { buildExecutableSession } from "@/domain/training-strategy";

/** Estimativa simples de duração do treino. */
function estimateMinutes(items: PlannedExercise[]): { min: number; max: number } {
  let minSec = 0;
  let maxSec = 0;
  for (const p of items) {
    const series = p.series;
    const restBetween = p.restSec ?? 90;
    const restAfter = p.restBetweenExercisesSec ?? 120;
    // ~30s série mínima, ~50s série típica
    minSec += series * 30 + (series - 1) * restBetween + restAfter;
    maxSec += series * 60 + (series - 1) * restBetween + restAfter;
  }
  return { min: Math.round(minSec / 60), max: Math.round(maxSec / 60) };
}

/** Tela de overview do treino — espelha a primeira screenshot. */
export function TreinoOverview({
  weekday,
  workoutName,
  items,
  profile,
  onBack,
  onAddExercise,
}: {
  weekday: number;
  workoutName: string;
  items: PlannedExercise[];
  profile: Profile;
  onBack: () => void;
  onAddExercise?: () => void;
}) {
  const [live, setLive] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);

  // Back handler: fecha overview (voltando para quem chamou)
  useBackHandler(!live, onBack);

  const editPlanned = items.find((p) => p.id === editId) ?? null;

  // métricas resumidas
  const { min: durMin, max: durMax } = useMemo(() => estimateMinutes(items), [items]);
  const kcalEstim = useMemo(() => {
    const synthSessions = items.map((p) => ({
      id: p.id,
      date: new Date().toISOString().slice(0, 10),
      exerciseId: p.exerciseId,
      carga: p.carga,
      reps: p.reps,
      series: p.series,
      rir: 2,
    }));
    const minutes = (durMin + durMax) / 2;
    try {
      return Math.round(
        estimateTrainingKcal({
          sessions: synthSessions as unknown as Parameters<
            typeof estimateTrainingKcal
          >[0]["sessions"],
          durationSec: minutes * 60,
          weightKg: profile.weight,
        }),
      );
    } catch {
      return 0;
    }
  }, [items, durMin, durMax, profile.weight]);

  const totalCarga = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const p of items) {
      if (
        (p.mode ?? "reps_carga") === "reps_carga" ||
        (p.mode ?? "reps_carga") === "carga" ||
        (p.mode ?? "reps_carga") === "reps"
      ) {
        if (p.carga > 0) {
          total += p.carga * p.series * p.reps;
          count++;
        }
      }
    }
    return count > 0 ? total : null;
  }, [items]);

  // grupos-alvo
  const targetGroups = useMemo(() => {
    const set = new Set<string>();
    const secondaries = new Set<string>();
    for (const p of items) {
      const ex = findExercise(p.exerciseId);
      if (ex?.group) set.add(ex.group);
      ex?.secondaryGroups?.forEach((g) => secondaries.add(g));
    }
    return {
      primary: [...set],
      secondary: [...secondaries].filter((g) => !set.has(g)),
    };
  }, [items]);

  const getDragHandlers = useDragReorder((from, to) => reorderPlan(weekday, from, to));

  // Protocol Engine: traduz o plano (rotina semanal) + protocolo selecionado
  // no perfil em uma sessão executável (ex.: descanso ajustado por protocolo).
  // Não muta `items` nem grava nada — é só uma camada de leitura entre o
  // plano e a LiveSession. Ver docs/ARCHITECTURE.md §Protocol Engine.
  const executableItems = useMemo(
    () => buildExecutableSession(items, profile.trainingStrategy ?? "standard"),
    [items, profile.trainingStrategy],
  );

  if (live) {
    return (
      <LiveSession
        items={executableItems}
        profile={profile}
        weekday={weekday}
        onDone={() => setLive(false)}
      />
    );
  }

  return (
    <div
      data-no-swipe
      className="fixed inset-0 z-[80] flex flex-col bg-background overflow-hidden"
      style={{
        paddingTop: "max(env(safe-area-inset-top), 0.75rem)",
      }}
    >
      {editPlanned && (
        <EditExerciseModal
          weekday={weekday}
          planned={editPlanned}
          onClose={() => setEditId(null)}
        />
      )}

      {/* Header */}
      <div className="px-4 pb-3 space-y-3">
        <button
          onClick={onBack}
          aria-label="Voltar"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-foreground active:scale-95"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <h1 className="font-display text-4xl leading-none">{workoutName}</h1>

        {/* Chips */}
        <div className="flex gap-6 text-sm">
          <div className="flex items-center gap-2">
            <Timer className="h-4 w-4 text-primary" />
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground leading-none">
                Duração
              </p>
              <p className="text-xs font-semibold text-foreground/90 mt-0.5">
                {durMin}–{durMax} min
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-primary" />
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground leading-none">
                Calorias
              </p>
              <p className="text-xs font-semibold text-foreground/90 mt-0.5">{kcalEstim} kcal</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Dumbbell className="h-4 w-4 text-primary" />
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground leading-none">
                Carga
              </p>
              <p className="text-xs font-semibold text-foreground/90 mt-0.5">
                {totalCarga !== null ? `${(totalCarga / 1000).toFixed(1)} t` : "— kg"}
              </p>
            </div>
          </div>
        </div>

        <button
          disabled={items.length === 0}
          onClick={() => setLive(true)}
          className="w-full rounded-full bg-ember py-4 text-base font-semibold text-primary-foreground shadow-ember active:scale-[0.98] disabled:opacity-40"
        >
          Iniciar Treino
        </button>
      </div>

      {/* Corpo */}
      <div className="flex-1 overflow-y-auto">
        <div
          className="pt-2 space-y-5"
          style={{ paddingBottom: "calc(max(env(safe-area-inset-bottom), 1rem) + 5rem)" }}
        >
          {/* Lista vertical de exercícios com GIF + drag */}
          <div className="px-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-[11px] uppercase tracking-widest font-semibold text-muted-foreground">
                {items.length} exercício{items.length !== 1 ? "s" : ""}
              </h2>
              {items.length > 1 && (
                <span className="text-[10px] text-muted-foreground">
                  segure <GripVertical className="inline h-3 w-3" /> para reordenar
                </span>
              )}
            </div>

            {items.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card/30 px-4 py-8 text-center text-sm text-muted-foreground">
                Nenhum exercício adicionado.
              </div>
            ) : (
              <ul className="space-y-2">
                {items.map((p, i) => {
                  const ex = findExercise(p.exerciseId);
                  return (
                    <li
                      key={p.id}
                      data-drag-item
                      className="relative rounded-2xl border border-border bg-card shadow-card"
                      onClick={() => {
                        setMenuId(null);
                        setEditId(p.id);
                      }}
                    >
                      <div className="flex items-center gap-3 overflow-hidden rounded-2xl">
                        {/* GIF */}
                        <div className="h-20 w-20 flex-shrink-0 bg-secondary/40">
                          <ExerciseAnimation
                            exerciseId={p.exerciseId}
                            className="h-full w-full"
                            paused
                          />
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0 py-2">
                          <div className="flex items-center gap-1.5">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary flex-shrink-0">
                              {i + 1}
                            </span>
                            <p className="text-sm font-semibold truncate">{ex?.name ?? "—"}</p>
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-0.5">{ex?.group}</p>
                          <span className="mt-1 inline-block rounded-md bg-ember/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                            {p.series}×
                            {(p.mode ?? "reps_carga") === "tempo"
                              ? `${Math.round(p.perSeriePlan?.[0]?.duracaoSec ?? 30)}s`
                              : p.reps}
                            {p.carga > 0 || ex?.usesBodyWeight
                              ? ` · ${loadListLabel(p.carga, profile.weight, ex)}`
                              : ""}
                          </span>
                        </div>

                        {/* Drag handle + menu */}
                        <div
                          className="flex flex-col items-center gap-1 pr-3 py-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={() => setMenuId(menuId === p.id ? null : p.id)}
                            aria-label="Mais"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground/60 active:scale-90"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                          <div
                            className="flex h-7 w-7 items-center justify-center touch-none cursor-grab active:cursor-grabbing"
                            {...getDragHandlers(i, items.length)}
                            aria-label="Segurar para reordenar"
                          >
                            <GripVertical className="h-4 w-4 text-muted-foreground/40" />
                          </div>
                        </div>
                      </div>

                      {menuId === p.id && (
                        <div
                          className="absolute right-4 top-10 z-20 w-40 overflow-hidden rounded-xl border border-border bg-card shadow-2xl"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={() => {
                              setEditId(p.id);
                              setMenuId(null);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs active:bg-secondary/50"
                          >
                            <Pencil className="h-3.5 w-3.5 text-muted-foreground" /> Editar
                          </button>
                          <button
                            onClick={() => {
                              removePlannedExercise(weekday, p.id);
                              setMenuId(null);
                            }}
                            className="flex w-full items-center gap-2 border-t border-border px-3 py-2 text-left text-xs text-destructive active:bg-destructive/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Remover
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Músculos-alvo */}
          {(targetGroups.primary.length > 0 || targetGroups.secondary.length > 0) && (
            <div className="px-4">
              <h2 className="text-[11px] uppercase tracking-widest font-semibold text-muted-foreground mb-2">
                Músculos alvo
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {targetGroups.primary.map((g) => (
                  <span
                    key={g}
                    className="rounded-full border border-success/40 bg-success/15 px-3 py-1 text-xs font-medium text-success"
                  >
                    {g}
                  </span>
                ))}
                {targetGroups.secondary.map((g) => (
                  <span
                    key={g}
                    className="rounded-full border border-border bg-secondary/40 px-3 py-1 text-xs text-muted-foreground"
                  >
                    {g}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* FAB Adicionar — oculto durante sessão ativa */}
      {onAddExercise && !live && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-end px-4"
          style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1rem)" }}
        >
          <button
            onClick={onAddExercise}
            className="pointer-events-auto flex items-center gap-2 rounded-full bg-primary/90 px-5 py-3 text-sm font-semibold text-primary-foreground shadow-2xl active:scale-95"
          >
            <Plus className="h-4 w-4" /> Adicionar
          </button>
        </div>
      )}
    </div>
  );
}
