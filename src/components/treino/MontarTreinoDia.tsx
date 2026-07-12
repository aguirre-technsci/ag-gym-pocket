// ============================================================
// MontarTreinoDia — Seção da aba Plano para montar/iniciar o
// treino do dia atual.
//
// Fica abaixo da RotinaSemanal e serve como ponto de entrada
// para o TreinoOverview do dia de hoje:
//   - Mostra exercícios já planejados para hoje com resumo
//   - Botão de iniciar (ou montar, se vazio)
//   - Nunca duplica a lógica da RotinaSemanal — só consome o plano
// ============================================================

import { useMemo, useState } from "react";
import {
  usePlan,
  useProfile,
  useDailyActivity,
  findExercise,
  WEEKDAY_LONG,
} from "@/lib/today-store";
import { Play, Dumbbell, Timer, Layers, Hammer, CheckCircle2 } from "lucide-react";
import { loadListLabel } from "@/domain/training";
import { TreinoOverview } from "./TreinoOverview";
import { AddExerciseModal } from "./AddExerciseModal";

function estimateMin(items: ReturnType<typeof usePlan>[number]): { min: number; max: number } {
  let minSec = 0,
    maxSec = 0;
  for (const p of items) {
    const rest = p.restSec ?? 90;
    const after = p.restBetweenExercisesSec ?? 120;
    minSec += p.series * 30 + (p.series - 1) * rest + after;
    maxSec += p.series * 60 + (p.series - 1) * rest + after;
  }
  return { min: Math.round(minSec / 60), max: Math.round(maxSec / 60) };
}

export function MontarTreinoDia() {
  const plan = usePlan();
  const profile = useProfile();
  const act = useDailyActivity();
  const [overview, setOverview] = useState(false);
  const [adding, setAdding] = useState(false);

  const today = new Date().getDay();
  const items = useMemo(
    () => (plan[today] ?? []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [plan, today],
  );
  const groupsFromProfile = profile.weeklySchedule?.[today]?.groups ?? [];
  const workoutName = groupsFromProfile.join(" + ") || "Treino de hoje";
  const { min, max } = useMemo(() => estimateMin(items), [items]);
  const totalSeries = useMemo(() => items.reduce((a, p) => a + p.series, 0), [items]);

  const targetGroups = useMemo(() => {
    const set = new Set<string>();
    items.forEach((p) => {
      const ex = findExercise(p.exerciseId);
      if (ex?.group) set.add(ex.group);
    });
    return [...set];
  }, [items]);

  return (
    <>
      {/* TreinoOverview e AddExerciseModal ficam em fixed/z-50, fora do fluxo */}
      {overview && (
        <TreinoOverview
          weekday={today}
          workoutName={workoutName}
          items={items}
          profile={profile}
          onBack={() => setOverview(false)}
          onAddExercise={() => setAdding(true)}
        />
      )}
      {adding && <AddExerciseModal weekday={today} onClose={() => setAdding(false)} />}

      <section className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ember shadow-ember">
              <Dumbbell className="h-4 w-4 text-primary-foreground" />
            </span>
            <div>
              <p className="text-[9px] uppercase tracking-widest font-semibold text-muted-foreground leading-none">
                Treino de hoje · {WEEKDAY_LONG[today]}
              </p>
              <p className="text-sm font-semibold leading-tight mt-0.5 truncate max-w-[200px]">
                {workoutName}
              </p>
            </div>
          </div>
          {act.trained && (
            <span className="flex items-center gap-1 rounded-full bg-success/15 border border-success/30 px-2 py-1 text-[10px] font-semibold text-success">
              <CheckCircle2 className="h-3 w-3" /> Feito
            </span>
          )}
        </div>

        {/* Corpo */}
        <div className="px-4 py-3 space-y-3">
          {items.length > 0 ? (
            <>
              {/* Métricas rápidas */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-border/60 bg-secondary/30 px-2 py-2 text-center">
                  <Layers className="mx-auto h-3.5 w-3.5 text-primary mb-1" />
                  <p className="font-display text-base leading-none">{items.length}</p>
                  <p className="text-[9px] uppercase tracking-wider text-muted-foreground mt-1">
                    Exercícios
                  </p>
                </div>
                <div className="rounded-xl border border-border/60 bg-secondary/30 px-2 py-2 text-center">
                  <Dumbbell className="mx-auto h-3.5 w-3.5 text-primary mb-1" />
                  <p className="font-display text-base leading-none">{totalSeries}</p>
                  <p className="text-[9px] uppercase tracking-wider text-muted-foreground mt-1">
                    Séries
                  </p>
                </div>
                <div className="rounded-xl border border-border/60 bg-secondary/30 px-2 py-2 text-center">
                  <Timer className="mx-auto h-3.5 w-3.5 text-primary mb-1" />
                  <p className="font-display text-base leading-none">
                    {min}–{max}
                  </p>
                  <p className="text-[9px] uppercase tracking-wider text-muted-foreground mt-1">
                    Minutos
                  </p>
                </div>
              </div>

              {/* Grupos-alvo */}
              {targetGroups.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {targetGroups.map((g) => (
                    <span
                      key={g}
                      className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[10px] font-medium text-primary"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              )}

              {/* Lista resumida de exercícios */}
              <ul className="space-y-1">
                {items.map((p, i) => {
                  const ex = findExercise(p.exerciseId);
                  return (
                    <li
                      key={p.id}
                      className="flex items-center gap-2 rounded-lg bg-secondary/20 px-2.5 py-1.5"
                    >
                      <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-ember/20 text-[9px] font-bold text-primary">
                        {i + 1}
                      </span>
                      <span className="flex-1 truncate text-xs font-medium">{ex?.name ?? "—"}</span>
                      <span className="text-[10px] text-muted-foreground flex-shrink-0">
                        {p.series}×{p.reps} · {loadListLabel(p.carga, profile.weight, ex)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="text-xs text-muted-foreground py-1">
              {groupsFromProfile.length > 0
                ? "Grupos configurados em Perfil. Use '+ Exercício' acima para detalhar o plano."
                : "Nenhum exercício planejado para hoje. Use '+ Exercício' acima ou configure grupos em Perfil → Meus Treinos."}
            </p>
          )}

          {/* Botão principal */}
          <button
            onClick={() => setOverview(true)}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-ember py-3.5 text-sm font-semibold uppercase tracking-wider text-primary-foreground shadow-ember active:scale-[0.98]"
          >
            {items.length === 0 ? (
              <>
                <Hammer className="h-4 w-4" /> Montar treino
              </>
            ) : act.trained ? (
              <>
                <Play className="h-4 w-4 fill-current" /> Revisar treino
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" /> Ver treino
              </>
            )}
          </button>
        </div>
      </section>
    </>
  );
}
