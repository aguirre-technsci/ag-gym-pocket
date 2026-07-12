// ============================================================
// AddExerciseModal — Adiciona exercício ao plano do dia.
//
// Fluxo:
//   1. ExercisePicker (fullscreen grid) → usuário seleciona
//   2. Painel de configuração (séries / reps / carga / descanso)
//   3. Confirma → addPlannedExercise + onClose
// ============================================================

import { useState, useEffect, useRef } from "react";
import { useBackHandler } from "@/lib/back-stack";
import { addPlannedExercise, getVariationGroup, useProfile } from "@/lib/today-store";
import type { Exercise } from "@/lib/today-store-types";
import { loadFieldLabel, effectiveLoad, defaultPlannedMode } from "@/domain/training";
import { ChevronLeft, StickyNote, Shuffle } from "lucide-react";
import { ExercisePicker } from "./ExercisePicker";
import { ExerciseAnimation } from "./ExerciseAnimation";
import { Stepper } from "@/components/ui/Stepper";

// ─── Painel de configuração ───────────────────────────────────────────────────
function ConfigPanel({
  ex,
  weekday,
  onBack,
  onDone,
  onSwap,
  list,
}: {
  ex: Exercise;
  weekday: number;
  onBack: () => void;
  onDone: () => void;
  onSwap?: (v: Exercise) => void;
  list?: Exercise[];
}) {
  const profile = useProfile();
  const [series, setSeries] = useState(3);
  const [reps, setReps] = useState(10);
  // Para exercícios de peso corporal este valor é o LASTRO (offset com sinal,
  // positivo = peso adicionado, negativo = assistência) — não a carga final.
  const [carga, setCarga] = useState(ex.usesBodyWeight ? 0 : 20);
  const [restSec, setRestSec] = useState(90);
  const [restBetweenEx, setRestBetweenEx] = useState(120);
  // Peso corporal sem fração antropométrica clara (crunch, prancha etc.) —
  // não pergunta peso, mesmo critério de BibliotecaMuscular/EditExerciseModal.
  const repsOnly = defaultPlannedMode(ex) === "reps";

  useBackHandler(true, onBack);

  // Navegação por swipe entre os exercícios do filtro atual (circular).
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => {
    // Não inicia rastreamento se o toque começou em área com scroll próprio
    // (ex: título longo do exercício com overflow-x).
    let el: HTMLElement | null = e.target as HTMLElement;
    while (el && el !== e.currentTarget) {
      if (el.dataset.noSwipe !== undefined) return;
      el = el.parentElement;
    }
    swipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!swipeRef.current || !onSwap || !list || list.length < 2) {
      swipeRef.current = null;
      return;
    }
    const dx = e.changedTouches[0].clientX - swipeRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeRef.current.y;
    swipeRef.current = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

    const idx = list.findIndex((v) => v.id === ex.id);
    if (idx < 0) return;
    const dir = dx < 0 ? 1 : -1; // esquerda → próximo, direita → anterior
    const next = list[(idx + dir + list.length) % list.length];
    onSwap(next);
  };

  const submit = () => {
    // Carga efetiva = peso corporal × fator + peso extra. Para exercícios normais,
    // effectiveLoad devolve o próprio valor digitado (sem transformação).
    const effective = effectiveLoad(profile.weight, ex, repsOnly ? 0 : carga);
    addPlannedExercise(weekday, ex.id, series, reps, effective, {
      restSec,
      restBetweenExercisesSec: restBetweenEx,
      mode: repsOnly ? "reps" : undefined,
    });
    onDone();
  };

  return (
    <div
      data-no-swipe
      className="fixed inset-0 z-[80] flex flex-col bg-background"
      style={{ paddingTop: "max(env(safe-area-inset-top), 0.75rem)" }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Header */}
      <div className="flex items-center gap-3 px-4 pb-4">
        <button
          onClick={onBack}
          aria-label="Voltar"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-foreground active:scale-95"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
            Configurar
          </p>
          <div data-no-swipe className="overflow-x-auto scrollbar-none">
            <h2 className="font-display text-xl leading-tight whitespace-nowrap">{ex.name}</h2>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-28 space-y-5">
        {/* Miniatura do exercício */}
        <div className="relative w-full rounded-2xl overflow-hidden bg-secondary/20 flex items-center justify-center">
          <div className="relative z-10 w-[78%] aspect-square rounded-xl bg-white overflow-hidden flex items-center justify-center my-4">
            <ExerciseAnimation exerciseId={ex.id} className="h-full w-full" />
          </div>
        </div>

        {/* Tags do exercício */}
        <div className="flex flex-wrap gap-1.5">
          <Tag label={ex.group} color="primary" />
          {ex.secondaryGroups?.map((g) => (
            <Tag key={g} label={g} color="secondary" />
          ))}
          {ex.equipment && <Tag label={ex.equipment} color="neutral" />}
          {ex.exerciseType && <Tag label={ex.exerciseType} color="neutral" />}
          {ex.position && <Tag label={ex.position} color="neutral" />}
        </div>

        {/* ID do exercício */}
        <p className="text-[10px] font-mono text-muted-foreground/40">{ex.id}</p>

        {/* Exercícios relacionados */}
        {(() => {
          const related = getVariationGroup(ex.id).filter((v) => v.id !== ex.id);
          if (!related.length) return null;
          return (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Shuffle className="h-3.5 w-3.5 text-muted-foreground" />
                <p className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
                  Exercícios relacionados
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {related.map((v) => (
                  <button
                    key={v.id}
                    onClick={onSwap ? () => onSwap(v) : undefined}
                    className="flex-shrink-0 flex flex-col rounded-xl border border-border bg-secondary/30 px-3 py-2 text-left active:bg-secondary/60 transition-colors"
                  >
                    <p className="text-[11px] font-semibold leading-tight">{v.name}</p>
                    <p className="text-[9px] text-muted-foreground mt-0.5">
                      {v.equipment ?? v.group}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Observação do exercício — lembrete sempre exibido */}
        {ex.note && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 flex items-start gap-2">
            <StickyNote className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
            <p className="text-[11px] text-amber-200/90 leading-snug">{ex.note}</p>
          </div>
        )}

        {/* Séries + Descanso entre séries */}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Séries">
            <Stepper value={series} onChange={(v) => setSeries(Math.max(1, v))} min={1} />
          </Field>
          <Field label="Descanso entre séries">
            <Stepper value={restSec} onChange={setRestSec} step={15} min={0} suffix="s" />
          </Field>
        </div>

        {/* Reps + Carga/Peso extra — sem campo de peso quando o exercício
            é de peso corporal sem fração clara (crunch, prancha etc.):
            perguntar "kg" ali só gera atrito, o cálculo já é automático. */}
        {repsOnly ? (
          <Field label="Repetições">
            <Stepper value={reps} onChange={(v) => setReps(Math.max(1, v))} min={1} />
          </Field>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Repetições">
              <Stepper value={reps} onChange={(v) => setReps(Math.max(1, v))} min={1} />
            </Field>
            <Field label={`${loadFieldLabel(ex)} (kg)`}>
              <Stepper
                value={carga}
                onChange={(v) => setCarga(ex.supportsAssistance ? v : Math.max(0, v))}
                step={2.5}
                min={ex.supportsAssistance ? -profile.weight : 0}
                suffix="kg"
              />
            </Field>
          </div>
        )}

        {/* Carga efetiva — só exibida para exercícios de peso corporal com
            fração real (ali o número ajuda; pros de fator 0 é sempre "0kg
            efetivos", informação vazia, e o campo já nem aparece acima) */}
        {ex.usesBodyWeight && !repsOnly && (
          <div className="flex items-center justify-between rounded-xl border border-border bg-secondary/30 px-3 py-2 text-xs">
            <span className="text-muted-foreground">
              Peso corporal {profile.weight}kg
              {carga !== 0 ? ` ${carga > 0 ? "+" : ""}${carga}kg` : ""}
            </span>
            <span className="font-semibold">
              {effectiveLoad(profile.weight, ex, carga).toFixed(1)}kg efetivos
            </span>
          </div>
        )}

        {/* Descanso até próximo exercício */}
        <Field label="Descanso até próximo exercício">
          <Stepper value={restBetweenEx} onChange={setRestBetweenEx} step={30} min={0} suffix="s" />
        </Field>
      </div>

      {/* Botão Adicionar */}
      <div
        className="absolute inset-x-0 bottom-0 px-4 border-t border-border bg-card/95 backdrop-blur pt-3"
        style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1rem)" }}
      >
        <button
          onClick={submit}
          className="flex w-full items-center justify-center rounded-full bg-ember py-4 text-sm font-semibold text-primary-foreground shadow-ember active:scale-[0.98]"
        >
          Adicionar ao plano
        </button>
      </div>
    </div>
  );
}

// ─── Tags inline ──────────────────────────────────────────────────────────────
function Tag({ label, color }: { label: string; color: "primary" | "secondary" | "neutral" }) {
  const cls =
    color === "primary"
      ? "border-primary/40 bg-primary/10 text-primary"
      : color === "secondary"
        ? "border-border bg-secondary/60 text-muted-foreground"
        : "border-border/60 bg-secondary/40 text-muted-foreground";
  return (
    <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${cls}`}>
      {label}
    </span>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-foreground/80">{label}</p>
      {children}
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────
export function AddExerciseModal({ weekday, onClose }: { weekday: number; onClose: () => void }) {
  const [selectedEx, setSelectedEx] = useState<Exercise | null>(null);
  const [filteredList, setFilteredList] = useState<Exercise[]>([]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <>
      <ExercisePicker
        onSelect={(ex) => setSelectedEx(ex)}
        onClose={onClose}
        selectedId={selectedEx?.id}
        hidden={!!selectedEx}
        onFilteredChange={setFilteredList}
      />
      {selectedEx && (
        <ConfigPanel
          ex={selectedEx}
          weekday={weekday}
          onBack={() => setSelectedEx(null)}
          onDone={onClose}
          onSwap={(v) => setSelectedEx(v)}
          list={filteredList}
        />
      )}
    </>
  );
}
