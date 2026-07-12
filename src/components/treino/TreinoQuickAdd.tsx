import { useState } from "react";
import {
  usePlan,
  useProfile,
  useAllExercises,
  addPlannedExercise,
  WEEKDAY_LONG,
  findExercise,
  GROUP_MET,
} from "@/lib/today-store";
import { loadFieldLabel, effectiveLoad, loadListLabel } from "@/domain/training";
import { X, Dumbbell, Plus, CalendarDays, Play } from "lucide-react";
import { LiveSession } from "@/components/treino/LiveSession";
import { buildExecutableSession } from "@/domain/training-strategy";

const GROUPS = Object.keys(GROUP_MET);
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

interface Props {
  onClose: () => void;
}

export function TreinoQuickAdd({ onClose }: Props) {
  const plan = usePlan();
  const profile = useProfile();
  const allExercises = useAllExercises();

  const today = new Date().getDay();
  const todayItems = (plan[today] ?? []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  // Grupos planejados via perfil (mesma fonte do TreinoCheckDia)
  const todayGroups: string[] = profile.weeklySchedule?.[today]?.groups ?? [];
  const todayCardioMin: number = profile.weeklySchedule?.[today]?.cardioMin ?? 0;
  const hasTodayPlan = todayItems.length > 0 || todayGroups.length > 0;

  // Qual dia está sendo editado (padrão: hoje)
  const [selectedDay, setSelectedDay] = useState(today);
  const dayItems = (plan[selectedDay] ?? [])
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  // Formulário de adição
  const [exId, setExId] = useState(allExercises[0]?.id ?? "");
  const [series, setSeries] = useState("3");
  const [reps, setReps] = useState("10");
  const [carga, setCarga] = useState("20");
  const [filterGroup, setFilterGroup] = useState("Todos");
  const [showAdd, setShowAdd] = useState(false);
  const [liveSession, setLiveSession] = useState(false);

  const filteredExercises =
    filterGroup === "Todos" ? allExercises : allExercises.filter((e) => e.group === filterGroup);

  const selectedEx = findExercise(exId);

  const handleAdd = () => {
    if (!exId) return;
    const typed = parseFloat(carga) || 0;
    const effective = effectiveLoad(profile.weight, selectedEx, typed);
    addPlannedExercise(selectedDay, exId, parseInt(series) || 3, parseInt(reps) || 10, effective);
    setShowAdd(false);
  };

  if (liveSession) {
    return (
      <LiveSession
        items={buildExecutableSession(todayItems, profile.trainingStrategy ?? "standard")}
        profile={profile}
        weekday={today}
        onDone={() => {
          setLiveSession(false);
          onClose();
        }}
      />
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ember shadow-ember">
            <Dumbbell className="h-4 w-4 text-primary-foreground" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
              Treino
            </p>
            <p className="text-sm font-semibold">Planejar / Iniciar</p>
          </div>
        </div>
        <button onClick={onClose} className="text-muted-foreground p-1">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Treino de hoje — iniciar sessão */}
      {hasTodayPlan && (
        <div className="rounded-xl border border-ember/30 bg-ember/5 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold">Treino de hoje</p>
              <p className="text-[10px] text-muted-foreground">
                {[
                  todayItems.length > 0 &&
                    `${todayItems.length} exercício${todayItems.length !== 1 ? "s" : ""}`,
                  todayGroups.length > 0 &&
                    `${todayGroups.length} grupo${todayGroups.length !== 1 ? "s" : ""}`,
                  todayCardioMin > 0 && `${todayCardioMin}min cardio`,
                ]
                  .filter(Boolean)
                  .join(" · ")}{" "}
                · {WEEKDAY_LONG[today]}
              </p>
            </div>
            {todayItems.length > 0 && (
              <button
                onClick={() => setLiveSession(true)}
                className="flex items-center gap-1.5 rounded-full bg-ember px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-ember active:scale-95"
              >
                <Play className="h-3 w-3" /> Iniciar
              </button>
            )}
          </div>
          {/* Grupos planejados via perfil */}
          {todayGroups.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {todayGroups.map((g) => (
                <span
                  key={g}
                  className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary"
                >
                  {g}
                </span>
              ))}
              {todayCardioMin > 0 && (
                <span className="rounded-full border border-rose-400/30 bg-rose-400/10 px-2 py-0.5 text-[10px] font-semibold text-rose-400">
                  ♥ {todayCardioMin}min
                </span>
              )}
            </div>
          )}
          {/* Exercícios específicos planejados */}
          {todayItems.length > 0 && (
            <div className="space-y-1">
              {todayItems.slice(0, 3).map((p) => {
                const ex = findExercise(p.exerciseId);
                return (
                  <div key={p.id} className="flex items-center justify-between text-[11px]">
                    <span className="text-foreground">{ex?.name ?? p.exerciseId}</span>
                    <span className="text-muted-foreground">
                      {p.series}×{p.reps} @ {loadListLabel(p.carga, profile.weight, ex)}
                    </span>
                  </div>
                );
              })}
              {todayItems.length > 3 && (
                <p className="text-[10px] text-muted-foreground">
                  +{todayItems.length - 3} exercícios
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Seletor de dia */}
      <div>
        <div className="flex items-center gap-1.5 mb-2">
          <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
            Adicionar ao plano
          </p>
        </div>
        <div className="flex gap-1 overflow-x-auto scrollbar-none pb-0.5">
          {WEEKDAYS.map((d) => {
            const count = (plan[d] ?? []).length;
            const isToday = d === today;
            const active = d === selectedDay;
            return (
              <button
                key={d}
                onClick={() => setSelectedDay(d)}
                className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-center transition ${
                  active
                    ? "bg-primary border-transparent text-primary-foreground"
                    : isToday
                      ? "border-primary/40 text-foreground"
                      : "border-border text-muted-foreground"
                }`}
              >
                <div className="text-[10px] font-semibold uppercase">
                  {WEEKDAY_LONG[d].slice(0, 3)}
                </div>
                <div className="text-[9px] mt-0.5 opacity-70">{count > 0 ? `${count}ex` : "—"}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Exercícios do dia selecionado */}
      {dayItems.length > 0 && (
        <div className="space-y-1">
          {dayItems.map((p) => {
            const ex = findExercise(p.exerciseId);
            return (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg bg-secondary/30 px-3 py-1.5 text-[11px]"
              >
                <span className="font-medium">{ex?.name ?? p.exerciseId}</span>
                <span className="text-muted-foreground">
                  {p.series}×{p.reps}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Botão adicionar */}
      {!showAdd ? (
        <button
          onClick={() => setShowAdd(true)}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border py-2.5 text-xs text-muted-foreground active:bg-secondary/30"
        >
          <Plus className="h-3.5 w-3.5" />
          Adicionar exercício a {WEEKDAY_LONG[selectedDay]}
        </button>
      ) : (
        <div className="space-y-2.5 rounded-xl border border-primary/30 bg-secondary/20 p-3">
          <p className="text-[10px] uppercase tracking-wide font-semibold text-primary">
            Novo exercício — {WEEKDAY_LONG[selectedDay]}
          </p>

          {/* Filtro de grupo */}
          <div className="flex gap-1 overflow-x-auto scrollbar-none pb-0.5">
            {["Todos", ...GROUPS].map((g) => (
              <button
                key={g}
                onClick={() => {
                  setFilterGroup(g);
                  const first =
                    g === "Todos" ? allExercises[0] : allExercises.find((e) => e.group === g);
                  if (first) setExId(first.id);
                }}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
                  filterGroup === g
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary/40 text-muted-foreground"
                }`}
              >
                {g}
              </button>
            ))}
          </div>

          {/* Select exercício */}
          <select
            value={exId}
            onChange={(e) => {
              setExId(e.target.value);
              const next = findExercise(e.target.value);
              setCarga(next?.usesBodyWeight ? "0" : "20");
            }}
            className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm"
          >
            {filteredExercises.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>

          {/* Séries / Reps / Carga */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: "Séries", val: series, set: setSeries },
              { label: "Reps", val: reps, set: setReps },
              { label: `${loadFieldLabel(selectedEx)} (kg)`, val: carga, set: setCarga },
            ].map(({ label, val, set }) => (
              <label
                key={label}
                className="text-[9px] uppercase tracking-wider text-muted-foreground"
              >
                {label}
                <input
                  type="number"
                  inputMode="numeric"
                  value={val}
                  onChange={(e) => set(e.target.value)}
                  className="mt-0.5 w-full rounded-lg bg-background border border-border px-2 py-1.5 text-sm"
                />
              </label>
            ))}
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleAdd}
              className="flex-1 rounded-lg bg-ember px-3 py-2 text-xs font-semibold text-primary-foreground shadow-ember active:scale-95"
            >
              Adicionar
            </button>
            <button
              onClick={() => setShowAdd(false)}
              className="rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
