// ============================================================
// IniciarTreinoCTA — Card de entrada do modo companion.
//
// Aparece abaixo do TreinoStatusHeader na aba /treino → Hoje.
// Mostra nome do treino, chips (exercícios/séries/duração estimada)
// e abre TreinoOverview (janela de montar/iniciar) ao tocar no botão —
// nunca navega para a aba Plano. Quando não há exercícios detalhados
// ainda (só grupos no Perfil, ou dia livre), abre o mesmo TreinoOverview
// vazio, com o FAB "+ Adicionar" liberado para montar o treino ali mesmo.
// ============================================================

import { useMemo, useState } from "react";
import { usePlan, useProfile, useDailyActivity, findExercise } from "@/lib/today-store";
import { Play, Timer, Dumbbell, Layers, CheckCircle2, Hammer, PlusCircle } from "lucide-react";
import { TreinoOverview } from "./TreinoOverview";
import { AddExerciseModal } from "./AddExerciseModal";
import { ExtraWorkoutPicker } from "./ExtraWorkoutPicker";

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

export function IniciarTreinoCTA() {
  const plan = usePlan();
  const profile = useProfile();
  const act = useDailyActivity();
  const [overview, setOverview] = useState(false);
  const [addingExercise, setAddingExercise] = useState(false);
  const [extraWorkout, setExtraWorkout] = useState(false);

  const today = new Date().getDay();
  const items = (plan[today] ?? []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const groupsFromProfile = profile.weeklySchedule?.[today]?.groups ?? [];
  const hasGroupPlan = groupsFromProfile.length > 0;

  const { min, max } = useMemo(() => estimateMin(items), [items]);
  const totalSeries = useMemo(() => items.reduce((a, p) => a + p.series, 0), [items]);

  const workoutName = groupsFromProfile.join(" + ") || "Treino de hoje";

  const groups = useMemo(() => {
    const set = new Set<string>();
    for (const p of items) {
      const ex = findExercise(p.exerciseId);
      if (ex?.group) set.add(ex.group);
    }
    return [...set];
  }, [items]);

  return (
    <>
      {overview && (
        <TreinoOverview
          weekday={today}
          workoutName={workoutName}
          items={items}
          profile={profile}
          onBack={() => setOverview(false)}
          onAddExercise={() => setAddingExercise(true)}
        />
      )}
      {addingExercise && (
        <AddExerciseModal weekday={today} onClose={() => setAddingExercise(false)} />
      )}
      {extraWorkout && <ExtraWorkoutPicker onClose={() => setExtraWorkout(false)} />}

      <section className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-card via-card to-ember/10 p-4 shadow-card">
        {/* Glow decorativo */}
        <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-ember/20 blur-3xl" />

        <header className="relative flex items-center gap-2 mb-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-ember shadow-ember">
            <Dumbbell className="h-3.5 w-3.5 text-primary-foreground" />
          </span>
          <span className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
            Sessão de hoje
          </span>
          {act.trained && items.length > 0 && (
            <span className="ml-auto flex items-center gap-1 rounded-full bg-success/15 border border-success/30 px-2 py-0.5 text-[10px] font-semibold text-success">
              <CheckCircle2 className="h-3 w-3" /> Concluído
            </span>
          )}
        </header>

        <h2 className="relative font-display text-2xl leading-tight mb-1">
          {items.length > 0 ? workoutName : hasGroupPlan ? workoutName : "Nenhum treino planejado"}
        </h2>

        {items.length > 0 && groups.length > 0 && (
          <p className="relative text-[11px] text-muted-foreground mb-3">{groups.join(" · ")}</p>
        )}

        {items.length === 0 && hasGroupPlan && (
          <div className="relative flex flex-wrap gap-1.5 mb-3">
            {groupsFromProfile.map((g) => (
              <span
                key={g}
                className="flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary"
              >
                <Dumbbell className="h-2.5 w-2.5" />
                {g}
              </span>
            ))}
          </div>
        )}

        {items.length === 0 && (
          <p className="relative text-[11px] text-muted-foreground mb-4">
            {hasGroupPlan
              ? "Grupos planejados em Perfil. Toque em Montar treino para adicionar os exercícios específicos."
              : "Toque em Montar treino para adicionar exercícios e iniciar uma sessão mesmo sem plano configurado."}
          </p>
        )}

        {items.length > 0 && (
          <div className="relative grid grid-cols-3 gap-2 mb-4">
            <Stat icon={Layers} label="Exercícios" value={String(items.length)} />
            <Stat icon={Dumbbell} label="Séries" value={String(totalSeries)} />
            <Stat icon={Timer} label="Duração" value={`${min}–${max}m`} />
          </div>
        )}

        <button
          onClick={() => setOverview(true)}
          className="relative flex w-full items-center justify-center gap-2 rounded-full bg-ember py-3.5 text-sm font-semibold uppercase tracking-wider text-primary-foreground shadow-ember active:scale-[0.98]"
        >
          {items.length === 0 ? (
            <>
              <Hammer className="h-4 w-4" />
              Montar treino
            </>
          ) : act.trained ? (
            <>
              <PlusCircle className="h-4 w-4" />
              Novo treino
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-current" />
              Ver treino
            </>
          )}
        </button>

        <button
          onClick={() => setExtraWorkout(true)}
          className="relative mt-2 flex w-full items-center justify-center gap-2 rounded-full border border-border bg-background/40 py-2.5 text-xs font-semibold uppercase tracking-wider text-foreground active:scale-[0.98]"
        >
          <PlusCircle className="h-3.5 w-3.5" />
          Outro treino
        </button>
      </section>
    </>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Play; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-background/40 px-2 py-2 text-center">
      <Icon className="mx-auto h-3.5 w-3.5 text-primary mb-1" />
      <p className="font-display text-base leading-none">{value}</p>
      <p className="text-[9px] uppercase tracking-wider text-muted-foreground mt-1">{label}</p>
    </div>
  );
}
