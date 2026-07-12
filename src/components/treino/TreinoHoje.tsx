import { useMemo, useState } from "react";
import {
  usePlan,
  useProfile,
  useDailyActivity,
  useSessions,
  useWellness,
  findExercise,
  effectiveMuscleVolume,
} from "@/lib/today-store";
import { Play, Dumbbell, ChevronDown, ChevronUp, PlusCircle } from "lucide-react";
import { TreinoOverview } from "./TreinoOverview";
import { AddExerciseModal } from "./AddExerciseModal";
import { ExtraWorkoutPicker } from "./ExtraWorkoutPicker";
import { dynamicMRVFor, isHardSet, classifyVolumeDynamic, loadListLabel } from "@/domain/training";

export function TreinoHoje() {
  const plan = usePlan();
  const profile = useProfile();
  const act = useDailyActivity();
  const sessions = useSessions();
  const wellness = useWellness();
  const [live, setLive] = useState(false);
  const [addingExercise, setAddingExercise] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [extraWorkout, setExtraWorkout] = useState(false);

  const today = new Date().getDay();
  const items = (plan[today] ?? []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const groupContext = useMemo(() => {
    const since = Date.now() - 7 * 86400_000;
    const w7 = wellness.filter((w) => new Date(w.date).getTime() >= since);
    const hardSess = sessions.filter((s) => new Date(s.date).getTime() >= since && isHardSet(s));
    const effVol = effectiveMuscleVolume(hardSess, 7);
    const volByGroup = new Map(effVol.map((e) => [e.group, e.effectiveSets]));

    const todayGroups = new Set<string>();
    for (const p of items) {
      const ex = findExercise(p.exerciseId);
      if (ex?.group) todayGroups.add(ex.group);
    }
    return [...todayGroups].map((g) => {
      const mrv = dynamicMRVFor(g, profile, w7);
      const vol = volByGroup.get(g) ?? 0;
      const zone = classifyVolumeDynamic(vol, g, mrv.adjustedMRV);
      return { group: g, vol: Math.round(vol * 10) / 10, mrv, zone };
    });
  }, [items, sessions, wellness, profile]);

  if (items.length === 0) return null;

  return (
    <>
      {live && (
        <TreinoOverview
          weekday={today}
          workoutName={
            (profile.weeklySchedule?.[today]?.groups ?? []).join(" + ") || "Treino de hoje"
          }
          items={items}
          profile={profile}
          onBack={() => setLive(false)}
          onAddExercise={() => setAddingExercise(true)}
        />
      )}
      {addingExercise && (
        <AddExerciseModal weekday={today} onClose={() => setAddingExercise(false)} />
      )}
      {extraWorkout && <ExtraWorkoutPicker onClose={() => setExtraWorkout(false)} />}
      <div className="rounded-2xl border border-border bg-card shadow-card">
        {/* Header — sempre visível, clicável para expandir */}
        <button
          className="flex w-full items-center justify-between p-4 active:bg-secondary/20 rounded-2xl transition-colors"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ember shadow-ember">
              <Dumbbell className="h-4 w-4 text-primary-foreground" />
            </span>
            <div className="text-left">
              <p className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
                Treino de hoje
              </p>
              <p className="text-sm font-semibold">
                {items.length} exercício{items.length !== 1 ? "s" : ""}
                {act.trained && <span className="ml-1.5 text-success">· treinado</span>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {groupContext.length > 0 && (
              <div className="flex gap-1">
                {groupContext.slice(0, 3).map((g) => (
                  <span
                    key={g.group}
                    className="rounded-full border border-primary/20 bg-primary/5 px-2 py-0.5 text-[9px] font-medium text-primary"
                  >
                    {g.group.split(" ")[0]}
                  </span>
                ))}
              </div>
            )}
            {expanded ? (
              <ChevronUp className="h-4 w-4 text-muted-foreground flex-shrink-0" />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" />
            )}
          </div>
        </button>

        {/* Conteúdo expansível */}
        {expanded && (
          <div className="px-4 pb-4 space-y-3">
            {/* Chips de MRV */}
            {groupContext.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {groupContext.map((g) => {
                  const tone =
                    g.zone === "acima_MRV"
                      ? "border-state-alert/40 bg-state-alert/10 text-state-alert"
                      : g.zone === "MAV_MRV"
                        ? "border-state-warn/40 bg-state-warn/10 text-state-warn"
                        : g.zone === "abaixo_MEV"
                          ? "border-state-info/30 bg-state-info/10 text-state-info"
                          : "border-state-good/30 bg-state-good/10 text-state-good";
                  const dynLabel =
                    g.mrv.deltaPct !== 0
                      ? ` (MRV ${g.mrv.adjustedMRV}${g.mrv.deltaPct < 0 ? "↓" : "↑"})`
                      : ` (MRV ${g.mrv.adjustedMRV})`;
                  return (
                    <span
                      key={g.group}
                      title={g.mrv.reasons.join(" · ") || "MRV base"}
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${tone}`}
                    >
                      {g.group} {g.vol}/{g.mrv.adjustedMRV} sets{dynLabel}
                    </span>
                  );
                })}
              </div>
            )}

            <ul className="space-y-1.5">
              {items.map((p) => {
                const ex = findExercise(p.exerciseId);
                return (
                  <li
                    key={p.id}
                    className="flex items-center justify-between rounded-lg bg-secondary/30 px-3 py-2"
                  >
                    <div>
                      <p className="text-xs font-medium">{ex?.name}</p>
                      <p className="text-[10px] text-muted-foreground">{ex?.group}</p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {p.series}×{p.reps} @ {loadListLabel(p.carga, profile.weight, ex)}
                    </p>
                  </li>
                );
              })}
            </ul>

            <button
              onClick={() => setLive(true)}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-ember py-3.5 text-sm font-semibold uppercase tracking-wider text-primary-foreground shadow-ember active:scale-[0.98]"
            >
              {act.trained ? (
                <>
                  <PlusCircle className="h-4 w-4" /> Novo treino
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" /> Ver treino
                </>
              )}
            </button>

            <button
              onClick={() => setExtraWorkout(true)}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-border bg-background/40 py-2.5 text-xs font-semibold uppercase tracking-wider text-foreground active:scale-[0.98]"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Outro treino
            </button>
          </div>
        )}

        {/* Botão Iniciar sempre visível quando colapsado */}
        {!expanded && (
          <div className="px-4 pb-4 space-y-2">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setLive(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-ember py-3 text-sm font-semibold uppercase tracking-wider text-primary-foreground shadow-ember active:scale-[0.98]"
            >
              {act.trained ? (
                <>
                  <PlusCircle className="h-4 w-4" /> Novo treino
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" /> Ver treino
                </>
              )}
            </button>

            <button
              onClick={(e) => {
                e.stopPropagation();
                setExtraWorkout(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-border bg-background/40 py-2.5 text-xs font-semibold uppercase tracking-wider text-foreground active:scale-[0.98]"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Outro treino
            </button>
          </div>
        )}
      </div>
    </>
  );
}
