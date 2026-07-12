import { useState, useMemo } from "react";
import { findExercise, updatePlannedExercise, updateExercise, useProfile } from "@/lib/today-store";
import type {
  PlannedExercise,
  PlannedMode,
  PlannedSerieTarget,
  Exercise,
} from "@/lib/today-store-types";
import {
  loadFieldLabel,
  effectiveLoad,
  offsetFromLoad,
  defaultPlannedMode,
} from "@/domain/training";
import { X, ChevronRight, ChevronDown, StickyNote } from "lucide-react";
import { ExerciseAnimation } from "./ExerciseAnimation";
import { Stepper } from "@/components/ui/Stepper";
import { useBackHandler } from "@/lib/back-stack";

const MODES: { v: PlannedMode; label: string }[] = [
  { v: "reps_carga", label: "Reps e carga" },
  { v: "tempo", label: "Tempo" },
  { v: "reps", label: "Repetições" },
  { v: "carga", label: "Carga" },
];

/**
 * Modal full-screen para editar um exercício do plano.
 * Espelha as screenshots: tabs de tipo de série, número de séries, descanso,
 * grid de séries, observações.
 */
export function EditExerciseModal({
  weekday,
  planned,
  onClose,
}: {
  weekday: number;
  planned: PlannedExercise;
  onClose: () => void;
}) {
  const ex = findExercise(planned.exerciseId);
  const profile = useProfile();
  useBackHandler(true, onClose);
  const [mode, setMode] = useState<PlannedMode>(planned.mode ?? defaultPlannedMode(ex));
  const [timeUnit, setTimeUnit] = useState<"min" | "sec">(planned.timeUnit ?? "min");
  const [series, setSeries] = useState(planned.series);
  const [restSec, setRestSec] = useState(planned.restSec ?? 90);
  const [restBetweenExercisesSec, setRestBetweenExercisesSec] = useState(
    planned.restBetweenExercisesSec ?? 120,
  );
  const [notes, setNotes] = useState(planned.notes ?? "");
  const [showDetail, setShowDetail] = useState(false);

  // perSeriePlan inicial: pega o que existe, completa com defaults do plano legado
  const initialPlan: PlannedSerieTarget[] = useMemo(() => {
    const base: PlannedSerieTarget = {
      reps: planned.reps,
      carga: planned.carga,
      duracaoSec: undefined,
    };
    const existing = planned.perSeriePlan ?? [];
    return Array.from({ length: series }).map((_, i) => existing[i] ?? { ...base });
  }, [planned, series]);

  const [perSerie, setPerSerie] = useState<PlannedSerieTarget[]>(initialPlan);

  // Ajusta tamanho do perSerie quando o usuário muda o número de séries
  const ensureLength = (n: number) => {
    const last = perSerie[perSerie.length - 1] ?? { reps: planned.reps, carga: planned.carga };
    if (n > perSerie.length) {
      setPerSerie([
        ...perSerie,
        ...Array.from({ length: n - perSerie.length }).map(() => ({ ...last })),
      ]);
    } else if (n < perSerie.length) {
      setPerSerie(perSerie.slice(0, n));
    }
  };

  const updateSerie = (idx: number, patch: Partial<PlannedSerieTarget>) => {
    setPerSerie((arr) => arr.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const save = () => {
    // Agregados: usar a média/última série para manter retrocompat
    const work = perSerie;
    const avgReps = Math.round(
      work.reduce((a, s) => a + (s.reps ?? planned.reps), 0) / Math.max(1, work.length),
    );
    const lastCarga = work[work.length - 1]?.carga ?? planned.carga;
    updatePlannedExercise(weekday, planned.id, {
      series,
      reps: mode === "carga" || mode === "tempo" ? planned.reps : avgReps,
      carga:
        mode === "tempo"
          ? planned.carga
          : mode === "reps"
            ? effectiveLoad(profile.weight, ex, 0)
            : lastCarga,
      restSec,
      restBetweenExercisesSec,
      mode,
      timeUnit: mode === "tempo" ? timeUnit : undefined,
      perSeriePlan: perSerie,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-background overflow-hidden"
      style={{
        paddingTop: "max(env(safe-area-inset-top), 0.75rem)",
      }}
    >
      {/* Header */}
      <div className="flex items-center gap-3 px-4 pb-3">
        <button
          onClick={onClose}
          aria-label="Fechar"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-foreground active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
        <h2 className="font-display text-xl">Editar exercício</h2>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-24 space-y-5">
        {/* Exercício */}
        <div className="space-y-3">
          <div className="relative w-full rounded-2xl overflow-hidden bg-secondary/20 flex items-center justify-center">
            <div className="relative z-10 w-[78%] aspect-square rounded-xl bg-white overflow-hidden flex items-center justify-center my-4">
              <ExerciseAnimation
                exerciseId={planned.exerciseId}
                className="h-full w-full"
                fallbackLabel={ex?.group?.slice(0, 3)}
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-base font-semibold truncate">{ex?.name ?? "—"}</p>
            <button
              onClick={() => setShowDetail((v) => !v)}
              className="flex flex-shrink-0 items-center gap-1 rounded-lg border border-border bg-secondary/40 px-2.5 py-1 text-[11px] text-muted-foreground"
            >
              Ver mais{" "}
              {showDetail ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
            </button>
          </div>
          {showDetail && ex && (
            <div className="rounded-xl border border-border bg-secondary/20 px-3 py-2.5 space-y-1 text-[11px] text-muted-foreground">
              <p>
                <span className="text-foreground/80 font-medium">Grupo:</span>{" "}
                {[ex.group, ...(ex.secondaryGroups ?? [])].filter(Boolean).join(", ")}
              </p>
              {ex.exerciseType && (
                <p>
                  <span className="text-foreground/80 font-medium">Tipo:</span> {ex.exerciseType}
                </p>
              )}
              {ex.equipment && (
                <p>
                  <span className="text-foreground/80 font-medium">Equipamento:</span>{" "}
                  {ex.equipment}
                </p>
              )}
              {ex.position && (
                <p>
                  <span className="text-foreground/80 font-medium">Posição:</span> {ex.position}
                </p>
              )}
              {ex.unilateral && <p>Exercício unilateral</p>}
            </div>
          )}
        </div>

        {/* Observação do exercício — lembrete sempre exibido */}
        {ex?.note && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 flex items-start gap-2">
            <StickyNote className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
            <p className="text-[11px] text-amber-200/90 leading-snug">{ex.note}</p>
          </div>
        )}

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

        {/* Unidade de tempo (só quando mode=tempo) */}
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

        {/* Número de séries + descanso */}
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
            <p className="mb-2 text-xs font-semibold text-foreground/90">Descanso entre séries:</p>
            <Stepper value={restSec} onChange={setRestSec} step={15} min={0} suffix="s" />
          </div>
        </div>

        {/* Descanso entre exercícios */}
        <div>
          <p className="mb-2 text-xs font-semibold text-foreground/90">
            Descanso até o próximo exercício:
          </p>
          <Stepper
            value={restBetweenExercisesSec}
            onChange={setRestBetweenExercisesSec}
            step={15}
            min={0}
            suffix="s"
          />
        </div>

        {/* Séries */}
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

        {/* Observações */}
        <div>
          <p className="mb-2 text-xs font-semibold text-foreground/90">Observações</p>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Adicione uma observação"
            rows={3}
            className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm outline-none placeholder:text-muted-foreground/60"
          />
        </div>
      </div>

      {/* Botão Salvar */}
      <div
        className="px-4 pt-2"
        style={{ paddingBottom: "max(env(safe-area-inset-bottom), 0.75rem)" }}
      >
        <button
          onClick={save}
          className="flex w-full items-center justify-center rounded-full bg-ember py-4 text-base font-semibold text-primary-foreground shadow-ember active:scale-[0.98]"
        >
          Salvar
        </button>
      </div>
    </div>
  );
}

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
  ex: Exercise | undefined;
  bodyWeight: number;
  onChange: (patch: Partial<PlannedSerieTarget>) => void;
}) {
  const label = `${idx + 1}º`;
  const inputCls =
    "w-full bg-transparent text-base font-semibold text-right tabular-nums outline-none placeholder:text-muted-foreground/50";
  // serie.carga é sempre a carga efetiva (o que o domínio consome). O campo
  // exibido/editado para exercícios de peso corporal é o peso extra derivado —
  // sem precisar de um campo novo no schema (ver domain/training/bodyweightLoad).
  const displayLoad =
    serie.carga === undefined ? undefined : offsetFromLoad(serie.carga, bodyWeight, ex);
  const onLoadChange = (raw: string) => {
    if (raw === "") {
      onChange({ carga: undefined });
      return;
    }
    const typed = parseFloat(raw) || 0;
    onChange({ carga: effectiveLoad(bodyWeight, ex, typed) });
  };

  if (mode === "reps_carga") {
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
  }

  if (mode === "tempo") {
    return (
      <div className="flex items-center gap-3">
        <span className="w-8 text-sm text-muted-foreground">{label}</span>
        <div className="flex flex-1 items-center gap-2 rounded-xl bg-secondary/40 border border-border px-3 py-3">
          <span className="text-sm text-muted-foreground">Duração</span>
          <input
            type="number"
            inputMode="numeric"
            placeholder=""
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
  }

  if (mode === "reps") {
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
  }

  // carga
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
