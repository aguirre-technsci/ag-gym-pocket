import { useState } from "react";
import {
  WEEKDAY_LABELS,
  WEEKDAY_LONG,
  addCustomExercise,
  removeCustomExercise,
  useCustomExercises,
  findExercise,
  removePlannedExercise,
  reorderPlan,
  usePlan,
  useProfile,
  useDailyActivity,
} from "@/lib/today-store";
import {
  Plus,
  X,
  CalendarDays,
  HeartPulse,
  Dumbbell,
  GripVertical,
  ChevronUp,
  ChevronDown,
  Play,
  CheckCircle2,
  Trash2,
} from "lucide-react";
import { loadListLabel } from "@/domain/training";
import { TreinoOverview } from "./TreinoOverview";
import { useDragReorder } from "@/lib/useDragReorder";
import { EditExerciseModal } from "./EditExerciseModal";
import { AddExerciseModal } from "./AddExerciseModal";

// ─── Componente principal ─────────────────────────────────────────────────────
export function RotinaSemanal({
  activeDay: activeDayProp,
  onDayChange,
}: {
  activeDay?: number;
  onDayChange?: (day: number) => void;
} = {}) {
  const plan = usePlan();
  const profile = useProfile();
  const act = useDailyActivity();
  const customExercises = useCustomExercises();
  const [activeDayInternal, setActiveDayInternal] = useState<number>(() => new Date().getDay());
  const activeDay = activeDayProp ?? activeDayInternal;
  const setActiveDay = (d: number) => {
    setActiveDayInternal(d);
    onDayChange?.(d);
  };
  const [adding, setAdding] = useState(false);
  const [liveSession, setLiveSession] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);

  const items = (plan[activeDay] ?? []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const sched = profile.weeklySchedule ?? {};
  const schedDay = sched[activeDay];
  const groups = schedDay?.groups ?? [];
  const cardioMin = schedDay?.cardioMin ?? 0;
  const isToday = activeDay === new Date().getDay();

  const getDragHandlers = useDragReorder((from, to) => reorderPlan(activeDay, from, to));

  return (
    <>
      {liveSession && (
        <TreinoOverview
          weekday={activeDay}
          workoutName={groups.join(" + ") || "Treino"}
          items={items}
          profile={profile}
          onBack={() => setLiveSession(false)}
          onAddExercise={() => {
            setLiveSession(false);
            setAdding(true);
          }}
        />
      )}

      {editId &&
        (() => {
          const planned = items.find((p) => p.id === editId) ?? null;
          return planned ? (
            <EditExerciseModal
              weekday={activeDay}
              planned={planned}
              onClose={() => setEditId(null)}
            />
          ) : null;
        })()}

      {adding && <AddExerciseModal weekday={activeDay} onClose={() => setAdding(false)} />}

      <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
        <header className="mb-3 flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ember shadow-ember">
            <CalendarDays className="h-5 w-5 text-primary-foreground" />
          </span>
          <div>
            <h2 className="font-display text-2xl leading-none">Rotina semanal</h2>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Planeje e execute seus treinos.
            </p>
          </div>
        </header>

        {/* Seletor de dia */}
        <div className="flex gap-1 mb-3 overflow-x-auto -mx-1 px-1">
          {WEEKDAY_LABELS.map((lbl, i) => {
            const count = (plan[i] ?? []).length;
            const dayGroups = sched[i]?.groups ?? [];
            const hasCardio = (sched[i]?.cardioMin ?? 0) > 0;
            const active = i === activeDay;
            return (
              <button
                key={i}
                onClick={() => {
                  setActiveDay(i);
                  setAdding(false);
                }}
                className={`flex-1 min-w-[42px] rounded-lg border px-1 py-2 text-center transition ${
                  active
                    ? "bg-ember border-transparent shadow-ember text-primary-foreground"
                    : "bg-secondary/40 border-border text-foreground"
                }`}
              >
                <div className="text-[10px] uppercase font-semibold">{lbl}</div>
                <div
                  className={`text-[9px] ${active ? "opacity-80" : "text-muted-foreground"}`}
                  title={
                    dayGroups.length > 0
                      ? `${dayGroups.length} grupo${dayGroups.length !== 1 ? "s" : ""} muscular${dayGroups.length !== 1 ? "es" : ""}: ${dayGroups.join(", ")}`
                      : count > 0
                        ? `${count} exercício${count !== 1 ? "s" : ""}`
                        : hasCardio
                          ? "Só cardio"
                          : "Descanso"
                  }
                >
                  {dayGroups.length > 0
                    ? `${dayGroups.length}g`
                    : count > 0
                      ? `${count}ex`
                      : hasCardio
                        ? "♥"
                        : "—"}
                </div>
              </button>
            );
          })}
        </div>

        {/* Legenda dos indicadores dos dias */}
        <p className="text-[9px] text-muted-foreground mb-3 -mt-1">
          <span className="font-semibold">Xg</span> = grupos musculares &nbsp;·&nbsp;
          <span className="font-semibold">Xex</span> = exercícios &nbsp;·&nbsp;
          <span className="font-semibold">♥</span> = cardio &nbsp;·&nbsp;
          <span className="font-semibold">—</span> = descanso
        </p>

        {/* Toolbar do dia selecionado */}
        <div className="flex items-center justify-between mb-3 gap-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            {WEEKDAY_LONG[activeDay]}
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setAdding(true)}
              className="flex h-8 items-center gap-1 rounded-full bg-secondary border border-border px-3 text-xs font-semibold active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" /> Exercício
            </button>
            {items.length > 0 && isToday && !act.trained && (
              <button
                onClick={() => setLiveSession(true)}
                className="flex h-8 items-center gap-1 rounded-full bg-ember px-3 text-xs font-semibold text-primary-foreground shadow-ember active:scale-95"
              >
                <Play className="h-3.5 w-3.5" /> Iniciar
              </button>
            )}
            {isToday && act.trained && (
              <span className="flex h-8 items-center gap-1 rounded-full bg-success/15 border border-success/30 px-3 text-xs font-semibold text-success">
                <CheckCircle2 className="h-3.5 w-3.5" /> Feito!
              </span>
            )}
          </div>
        </div>

        {/* Grupos musculares do perfil */}
        {(groups.length > 0 || cardioMin > 0) && (
          <div className="mb-3 rounded-xl border border-border bg-secondary/20 px-3 py-2.5">
            <p className="text-[9px] uppercase tracking-widest font-semibold text-muted-foreground mb-2">
              Planejado em Perfil
            </p>
            <div className="flex flex-wrap gap-1.5">
              {groups.map((g) => (
                <span
                  key={g}
                  className="flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary"
                >
                  <Dumbbell className="h-2.5 w-2.5" />
                  {g}
                </span>
              ))}
              {cardioMin > 0 && (
                <span className="flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-400">
                  <HeartPulse className="h-2.5 w-2.5" />
                  {cardioMin}min cardio
                </span>
              )}
            </div>
          </div>
        )}

        {/* Lista de exercícios com reordenação */}
        <ul className="space-y-2">
          {items.map((p, idx) => {
            const ex = findExercise(p.exerciseId);
            return (
              <li
                key={p.id}
                data-drag-item
                className="flex items-center gap-2 rounded-xl border border-border bg-secondary/30 p-3"
              >
                <div
                  className="flex flex-col items-center gap-0.5 touch-none cursor-grab active:cursor-grabbing py-1 px-0.5"
                  {...getDragHandlers(idx, items.length)}
                  aria-label="Segurar para reordenar"
                >
                  <ChevronUp
                    className={`h-3 w-3 ${idx === 0 ? "opacity-10" : "text-muted-foreground/60"}`}
                  />
                  <GripVertical className="h-5 w-5 text-muted-foreground/50" />
                  <ChevronDown
                    className={`h-3 w-3 ${idx === items.length - 1 ? "opacity-10" : "text-muted-foreground/60"}`}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                    <p className="text-sm font-medium whitespace-nowrap">{ex?.name}</p>
                    {ex?.custom && (
                      <span className="rounded-full bg-primary/10 px-1.5 text-[9px] font-semibold text-primary">
                        ★
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {ex?.group} · {p.series}×{p.reps} @ {loadListLabel(p.carga, profile.weight, ex)}{" "}
                    · 🕐 {p.restSec ?? 90}s
                  </p>
                </div>
                <button
                  onClick={() => removePlannedExercise(activeDay, p.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground active:scale-90"
                  aria-label="Remover"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            );
          })}

          {items.length === 0 && groups.length === 0 && cardioMin === 0 && (
            <p className="text-xs text-muted-foreground italic py-1">
              Descanso — configure grupos em Perfil → Meus Treinos.
            </p>
          )}
          {items.length === 0 && (groups.length > 0 || cardioMin > 0) && (
            <p className="text-xs text-muted-foreground italic py-1">
              Toque em "+ Exercício" para detalhar o plano do dia, ou use a Biblioteca Muscular
              abaixo para importar.
            </p>
          )}
        </ul>

        {/* Exercícios customizados do usuário */}
        {customExercises.length > 0 && (
          <div className="mt-4 border-t border-border pt-3">
            <p className="text-[9px] uppercase tracking-widest font-semibold text-muted-foreground mb-2">
              Meus exercícios ★
            </p>
            <div className="flex flex-wrap gap-1.5">
              {customExercises.map((ex) => (
                <div
                  key={ex.id}
                  className="flex items-center gap-1 rounded-full border border-primary/20 bg-primary/5 pl-2.5 pr-1 py-0.5"
                >
                  <span className="text-[10px] font-medium text-primary">{ex.name}</span>
                  <span className="text-[9px] text-muted-foreground">· {ex.group}</span>
                  <button
                    onClick={() => removeCustomExercise(ex.id)}
                    className="ml-0.5 rounded-full p-0.5 text-muted-foreground hover:text-destructive"
                    aria-label="Remover exercício"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </>
  );
}
