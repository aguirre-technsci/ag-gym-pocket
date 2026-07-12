import { useState, useMemo } from "react";
import {
  useMuscleGroupLibrary,
  upsertLibraryExercise,
  removeLibraryExercise,
  reorderLibrary,
  findExercise,
  useProfile,
  GROUP_MET,
} from "@/lib/today-store";
import type {
  Exercise,
  PlannedExercise,
  PlannedMode,
  PlannedSerieTarget,
} from "@/lib/today-store-types";
import {
  loadListLabel,
  loadFieldLabel,
  effectiveLoad,
  offsetFromLoad,
  defaultPlannedMode,
} from "@/domain/training";
import {
  Library,
  Plus,
  Trash2,
  GripVertical,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
} from "lucide-react";
import { useDragReorder } from "@/lib/useDragReorder";
import { useBackHandler } from "@/lib/back-stack";
import { ExercisePicker } from "./ExercisePicker";
import { Stepper } from "@/components/ui/Stepper";

const GROUPS = Object.keys(GROUP_MET);

const MODES: { v: PlannedMode; label: string }[] = [
  { v: "reps_carga", label: "Reps e carga" },
  { v: "tempo", label: "Tempo" },
  { v: "reps", label: "Repetições" },
  { v: "carga", label: "Carga" },
];

function SerieRow({
  idx,
  serie,
  mode,
  timeUnit,
  ex,
  bodyWeight,
  onChange,
}: {
  idx: number;
  serie: PlannedSerieTarget;
  mode: PlannedMode;
  timeUnit: "min" | "sec";
  ex: Exercise;
  bodyWeight: number;
  onChange: (patch: Partial<PlannedSerieTarget>) => void;
}) {
  const label = `${idx + 1}º`;
  const inputCls =
    "w-full bg-transparent text-base font-semibold text-right tabular-nums outline-none placeholder:text-muted-foreground/50";
  const displayLoad =
    serie.carga === undefined ? undefined : offsetFromLoad(serie.carga, bodyWeight, ex);
  const onLoadChange = (raw: string) => {
    if (raw === "") {
      onChange({ carga: undefined });
      return;
    }
    onChange({ carga: effectiveLoad(bodyWeight, ex, parseFloat(raw) || 0) });
  };

  if (mode === "reps_carga")
    return (
      <div className="flex items-center gap-3">
        <span className="w-8 text-sm text-muted-foreground">{label}</span>
        <div className="flex flex-1 items-center gap-2 rounded-xl bg-secondary/40 border border-border px-3 py-2.5">
          <input
            type="number"
            inputMode="numeric"
            placeholder="reps"
            value={serie.reps ?? ""}
            onChange={(e) =>
              onChange({ reps: e.target.value === "" ? undefined : parseInt(e.target.value) || 0 })
            }
            className={inputCls}
          />
          <span className="text-[11px] text-muted-foreground">reps</span>
        </div>
        <span className="text-muted-foreground/60">×</span>
        <div className="flex flex-1 items-center gap-2 rounded-xl bg-secondary/40 border border-border px-3 py-2.5">
          <input
            type="number"
            inputMode="decimal"
            placeholder="kg"
            value={displayLoad ?? ""}
            onChange={(e) => onLoadChange(e.target.value)}
            className={inputCls}
          />
          <span className="text-[11px] text-muted-foreground">
            {ex?.usesBodyWeight ? "extra" : "kg"}
          </span>
        </div>
      </div>
    );

  if (mode === "tempo")
    return (
      <div className="flex items-center gap-3">
        <span className="w-8 text-sm text-muted-foreground">{label}</span>
        <div className="flex flex-1 items-center gap-2 rounded-xl bg-secondary/40 border border-border px-3 py-3">
          <span className="text-sm text-muted-foreground">Duração</span>
          <input
            type="number"
            inputMode="numeric"
            value={
              serie.duracaoSec === undefined
                ? ""
                : timeUnit === "min"
                  ? Math.round(serie.duracaoSec / 60)
                  : serie.duracaoSec
            }
            onChange={(e) => {
              const raw = e.target.value === "" ? undefined : parseInt(e.target.value) || 0;
              onChange({
                duracaoSec: raw === undefined ? undefined : timeUnit === "min" ? raw * 60 : raw,
              });
            }}
            className={inputCls}
          />
          <span className="text-[11px] text-muted-foreground">
            {timeUnit === "min" ? "min" : "s"}
          </span>
        </div>
      </div>
    );

  if (mode === "reps")
    return (
      <div className="flex items-center gap-3">
        <span className="w-8 text-sm text-muted-foreground">{label}</span>
        <div className="flex flex-1 items-center gap-2 rounded-xl bg-secondary/40 border border-border px-3 py-3">
          <span className="text-sm text-muted-foreground">Repetições</span>
          <input
            type="number"
            inputMode="numeric"
            value={serie.reps ?? ""}
            onChange={(e) =>
              onChange({ reps: e.target.value === "" ? undefined : parseInt(e.target.value) || 0 })
            }
            className={inputCls}
          />
          <span className="text-[11px] text-muted-foreground">reps</span>
        </div>
      </div>
    );

  return (
    <div className="flex items-center gap-3">
      <span className="w-8 text-sm text-muted-foreground">{label}</span>
      <div className="flex flex-1 items-center gap-2 rounded-xl bg-secondary/40 border border-border px-3 py-3">
        <span className="text-sm text-muted-foreground">{loadFieldLabel(ex)}</span>
        <input
          type="number"
          inputMode="decimal"
          value={displayLoad ?? ""}
          onChange={(e) => onLoadChange(e.target.value)}
          className={inputCls}
        />
        <span className="text-[11px] text-muted-foreground">kg</span>
      </div>
    </div>
  );
}

/** Painel per-série para salvar exercício na biblioteca — mesmo padrão do EditExerciseModal. */
function LibraryConfigPanel({
  ex,
  group,
  onBack,
  onDone,
}: {
  ex: Exercise;
  group: string;
  onBack: () => void;
  onDone: () => void;
}) {
  const profile = useProfile();
  const [mode, setMode] = useState<PlannedMode>(defaultPlannedMode(ex));
  const [timeUnit, setTimeUnit] = useState<"min" | "sec">("min");
  const [series, setSeries] = useState(3);
  const [restSec, setRestSec] = useState(90);

  useBackHandler(true, onBack);

  const defaultSerie: PlannedSerieTarget = {
    reps: 10,
    carga: effectiveLoad(profile.weight, ex, ex.usesBodyWeight ? 0 : 20),
  };
  const initialPlan = useMemo(
    () => Array.from({ length: series }, () => ({ ...defaultSerie })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [perSerie, setPerSerie] = useState<PlannedSerieTarget[]>(initialPlan);

  const ensureLength = (n: number) => {
    const last = perSerie[perSerie.length - 1] ?? defaultSerie;
    if (n > perSerie.length) {
      setPerSerie([
        ...perSerie,
        ...Array.from({ length: n - perSerie.length }, () => ({ ...last })),
      ]);
    } else if (n < perSerie.length) {
      setPerSerie(perSerie.slice(0, n));
    }
  };

  const updateSerie = (idx: number, patch: Partial<PlannedSerieTarget>) =>
    setPerSerie((arr) => arr.map((s, i) => (i === idx ? { ...s, ...patch } : s)));

  const save = () => {
    const avgReps = Math.round(
      perSerie.reduce((a, s) => a + (s.reps ?? 10), 0) / Math.max(1, perSerie.length),
    );
    const lastCarga = perSerie[perSerie.length - 1]?.carga ?? 20;
    const planned: PlannedExercise = {
      id: crypto.randomUUID(),
      exerciseId: ex.id,
      series,
      reps: mode === "carga" || mode === "tempo" ? 0 : avgReps,
      carga:
        mode === "tempo" ? 0 : mode === "reps" ? effectiveLoad(profile.weight, ex, 0) : lastCarga,
      order: 0,
      restSec,
      mode,
      timeUnit: mode === "tempo" ? timeUnit : undefined,
      perSeriePlan: perSerie,
    };
    upsertLibraryExercise(group, planned);
    onDone();
  };

  return (
    <div
      data-no-swipe
      className="fixed inset-0 z-[80] flex flex-col bg-background"
      style={{ paddingTop: "max(env(safe-area-inset-top), 0.75rem)" }}
    >
      <div className="flex items-center gap-3 px-4 pb-3">
        <button
          onClick={onBack}
          aria-label="Voltar"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-foreground active:scale-95"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h2 className="font-display text-xl truncate">{ex.name}</h2>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-24 space-y-5">
        {/* Tipo de série */}
        <div>
          <p className="mb-2 text-xs font-semibold text-foreground/90">Tipo de séries:</p>
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {MODES.map((m) => (
              <button
                key={m.v}
                onClick={() => setMode(m.v)}
                className={`flex-shrink-0 rounded-xl border px-4 py-2 text-sm font-medium transition active:scale-95 ${
                  mode === m.v
                    ? "border-primary text-primary bg-primary/5"
                    : "border-border text-muted-foreground bg-secondary/40"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {mode === "tempo" && (
          <div>
            <p className="mb-2 text-xs font-semibold text-foreground/90">Unidade de tempo:</p>
            <div className="flex gap-2">
              {(["min", "sec"] as const).map((u) => (
                <button
                  key={u}
                  onClick={() => setTimeUnit(u)}
                  className={`rounded-xl border px-5 py-2 text-sm font-medium transition active:scale-95 ${
                    timeUnit === u
                      ? "border-primary text-primary bg-primary/5"
                      : "border-border text-muted-foreground bg-secondary/40"
                  }`}
                >
                  {u === "min" ? "Minutos" : "Segundos"}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Séries + Descanso */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="mb-2 text-xs font-semibold text-foreground/90">Número de séries</p>
            <Stepper
              value={series}
              onChange={(v) => {
                const n = Math.max(1, v);
                setSeries(n);
                ensureLength(n);
              }}
              min={1}
            />
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-foreground/90">Descanso entre séries</p>
            <Stepper value={restSec} onChange={setRestSec} step={15} min={0} suffix="s" />
          </div>
        </div>

        {/* Editor per-série */}
        <div>
          <p className="mb-2 text-xs font-semibold text-foreground/90">Séries</p>
          <div className="space-y-2">
            {perSerie.map((s, i) => (
              <SerieRow
                key={i}
                idx={i}
                serie={s}
                mode={mode}
                timeUnit={timeUnit}
                ex={ex}
                bodyWeight={profile.weight}
                onChange={(patch) => updateSerie(i, patch)}
              />
            ))}
          </div>
        </div>
      </div>

      <div
        className="px-4 pt-2"
        style={{ paddingBottom: "max(env(safe-area-inset-bottom), 0.75rem)" }}
      >
        <button
          onClick={save}
          className="flex w-full items-center justify-center rounded-full bg-ember py-4 text-base font-semibold text-primary-foreground shadow-ember active:scale-[0.98]"
        >
          Salvar na biblioteca
        </button>
      </div>
    </div>
  );
}

/** Painel de biblioteca muscular — exibido dentro do RotinaSemanal. */
export function BibliotecaMuscular({ activeDay: _activeDay }: { activeDay: number }) {
  const library = useMuscleGroupLibrary();
  const profile = useProfile();
  const [activeGroup, setActiveGroup] = useState(GROUPS[0]);
  const [picking, setPicking] = useState(false);
  const [pickedEx, setPickedEx] = useState<Exercise | null>(null);

  const items = library[activeGroup] ?? [];

  const getDragHandlers = useDragReorder((from, to) => reorderLibrary(activeGroup, from, to));

  const handlePickerSelect = (ex: Exercise) => {
    setPicking(false);
    setPickedEx(ex);
  };

  const handleConfigDone = () => {
    setPickedEx(null);
  };

  return (
    <>
      <div className="rounded-2xl border border-border bg-card p-4 shadow-card space-y-3">
        <header className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <Library className="h-5 w-5 text-primary" />
          </span>
          <div>
            <h2 className="font-display text-xl leading-none">Biblioteca muscular</h2>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Configure os exercícios por grupamento. A Rotina Semanal sincroniza automaticamente.
            </p>
          </div>
        </header>

        {/* Seletor de grupo */}
        <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1">
          {GROUPS.map((g) => {
            const count = (library[g] ?? []).length;
            return (
              <button
                key={g}
                onClick={() => setActiveGroup(g)}
                className={`flex-shrink-0 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  g === activeGroup
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-border bg-secondary/30 text-muted-foreground"
                }`}
              >
                {g}
                {count > 0 && (
                  <span className="ml-1 rounded-full bg-primary/15 px-1 text-[9px] font-bold text-primary">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Lista de exercícios do grupo */}
        <ul className="space-y-2">
          {items.map((p, idx) => {
            const ex = findExercise(p.exerciseId);
            return (
              <li
                key={p.id}
                data-drag-item
                className="flex items-center gap-2 rounded-xl border border-border bg-secondary/20 p-2.5"
              >
                <div
                  className="flex flex-col items-center gap-0.5 touch-none cursor-grab active:cursor-grabbing py-1 px-0.5"
                  {...getDragHandlers(idx, items.length)}
                  aria-label="Segurar para reordenar"
                >
                  <ChevronUp
                    className={`h-2.5 w-2.5 ${idx === 0 ? "opacity-10" : "text-muted-foreground/50"}`}
                  />
                  <GripVertical className="h-4 w-4 text-muted-foreground/40" />
                  <ChevronDown
                    className={`h-2.5 w-2.5 ${idx === items.length - 1 ? "opacity-10" : "text-muted-foreground/50"}`}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium truncate">{ex?.name ?? "—"}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {p.series}×{p.reps} @ {loadListLabel(p.carga, profile.weight, ex)} ·{" "}
                    {p.restSec ?? 90}s
                  </p>
                </div>
                <button
                  onClick={() => removeLibraryExercise(activeGroup, p.id)}
                  aria-label="Remover da biblioteca"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground active:scale-90"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}

          {items.length === 0 && (
            <p className="text-xs text-muted-foreground italic py-1">
              Nenhum exercício salvo para {activeGroup}. Adicione abaixo.
            </p>
          )}
        </ul>

        {/* Ações */}
        <div className="flex gap-2 pt-1">
          <button
            onClick={() => setPicking(true)}
            className="flex items-center gap-1.5 rounded-xl border border-border bg-secondary/40 px-3 py-2 text-xs font-semibold active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" /> Adicionar exercício
          </button>
        </div>
      </div>

      {/* ExercisePicker pré-filtrado pelo grupo ativo */}
      {picking && (
        <ExercisePicker
          onSelect={handlePickerSelect}
          onClose={() => setPicking(false)}
          initialGroupFilter={activeGroup}
        />
      )}

      {/* Painel de configuração após selecionar exercício */}
      {pickedEx && (
        <LibraryConfigPanel
          ex={pickedEx}
          group={activeGroup}
          onBack={() => {
            setPickedEx(null);
            setPicking(true);
          }}
          onDone={handleConfigDone}
        />
      )}
    </>
  );
}
