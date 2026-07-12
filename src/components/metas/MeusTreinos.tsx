import { useState } from "react";
import { WEEKDAY_LABELS } from "@/lib/today-store";
import { VOLUME_LANDMARKS } from "@/domain/training";
import type { WeeklySchedule, WeeklyScheduleDay } from "@/lib/today-store-types";
import { Dumbbell, HeartPulse } from "lucide-react";
import { optionCardClass } from "@/lib/utils";

const GROUPS = Object.keys(VOLUME_LANDMARKS);
const EMPTY_DAY: WeeklyScheduleDay = { groups: [], cardioMin: 0 };

function getDay(sched: WeeklySchedule | undefined, w: number): WeeklyScheduleDay {
  return sched?.[w] ?? EMPTY_DAY;
}

export function MeusTreinos({
  value,
  onChange,
  readOnly = false,
}: {
  value: WeeklySchedule | undefined;
  onChange: (next: WeeklySchedule) => void;
  /** Quando true, os botões de grupo/cardio só exibem o estado do dia
   *  selecionado — não editam nada. Usado fora do modo de edição do
   *  "Sobre mim", onde só a navegação entre dias deve ser clicável. */
  readOnly?: boolean;
}) {
  const [activeDay, setActiveDay] = useState<number>(() => new Date().getDay());
  const sched = value ?? {};
  const day = getDay(sched, activeDay);

  const update = (next: WeeklyScheduleDay) => {
    onChange({ ...sched, [activeDay]: next });
  };

  const toggleGroup = (g: string) => {
    if (readOnly) return;
    const has = day.groups.includes(g);
    update({
      ...day,
      groups: has ? day.groups.filter((x) => x !== g) : [...day.groups, g],
    });
  };

  const setCardio = (min: number) => {
    if (readOnly) return;
    update({ ...day, cardioMin: Math.max(0, Math.min(240, min)) });
  };

  const totalCardio = Object.values(sched).reduce((a, d) => a + (d?.cardioMin ?? 0), 0);
  const groupFreq = new Map<string, number>();
  for (const d of Object.values(sched)) {
    for (const g of d?.groups ?? []) groupFreq.set(g, (groupFreq.get(g) ?? 0) + 1);
  }

  const CARDIO_OPTS = [0, 15, 20, 30, 45, 60];

  return (
    <div className="rounded-xl border border-border bg-secondary/30 p-3">
      {/* Header */}
      <div className="flex items-center gap-2 mb-1.5">
        <Dumbbell className="h-3.5 w-3.5 text-primary shrink-0" />
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
          Meus treinos
        </p>
      </div>
      <p className="text-[11px] text-muted-foreground mb-3">
        O que treina em cada dia da semana e quanto cardio.
      </p>

      {/* ── Seletor de dia ──────────────────────────────────────────── */}
      {/* 
        Cada botão tem tamanho mínimo fixo para não espreme o texto.
        overflow-x-auto garante scroll se necessário em telas < 320px.
        Em telas normais (≥ 360px), os 7 botões cabem sem scroll.
      */}
      <div className="flex gap-1 mb-3 overflow-x-auto pb-0.5 scrollbar-none">
        {WEEKDAY_LABELS.map((lbl, i) => {
          const d = getDay(sched, i);
          const has = d.groups.length > 0 || d.cardioMin > 0;
          const active = i === activeDay;
          return (
            <button
              key={i}
              onClick={() => setActiveDay(i)}
              className={`shrink-0 flex-1 min-w-[36px] rounded-lg border px-0.5 py-1.5 text-center transition ${
                active
                  ? "bg-ember border-transparent shadow-ember text-primary-foreground"
                  : has
                    ? "bg-background border-primary/30 text-foreground"
                    : "bg-background border-border text-muted-foreground"
              }`}
            >
              <div className="text-[10px] uppercase font-semibold leading-none">{lbl}</div>
              <div
                className={`text-[8px] mt-0.5 ${active ? "opacity-80" : "text-muted-foreground"}`}
              >
                {d.groups.length ? `${d.groups.length}g` : d.cardioMin ? `${d.cardioMin}'` : "—"}
              </div>
            </button>
          );
        })}
      </div>

      <div className="space-y-3">
        {/* ── Grupos musculares ──────────────────────────────────────── */}
        {/*
          3 colunas é o máximo seguro para nomes longos como "Panturrilha"
          sem transbordar. Em telas muito estreitas, text-[11px] garante
          que o texto ainda cabe.
        */}
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5">
            Grupos musculares
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {GROUPS.map((g) => {
              const on = day.groups.includes(g);
              return (
                <button
                  key={g}
                  onClick={() => toggleGroup(g)}
                  disabled={readOnly}
                  className={`rounded-lg border px-1.5 py-2 text-[11px] font-medium leading-tight text-center transition ${optionCardClass(on)} ${readOnly ? "opacity-90" : ""}`}
                >
                  {g}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Cardio ────────────────────────────────────────────────── */}
        {/*
          Input customizado separado abaixo dos botões (não ao lado),
          para não brigar por espaço horizontal em telas estreitas.
        */}
        <div>
          <div className="flex items-center gap-1.5 mb-1.5">
            <HeartPulse className="h-3 w-3 text-primary shrink-0" />
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Cardio (min)
            </p>
          </div>
          {/* Presets em grid fixo de 3 colunas — cabe em qualquer tela ≥ 280px */}
          <div className="grid grid-cols-3 gap-1.5 mb-1.5">
            {CARDIO_OPTS.map((m) => (
              <button
                key={m}
                onClick={() => setCardio(m)}
                disabled={readOnly}
                className={`rounded-lg border py-1.5 text-xs font-medium transition ${optionCardClass(day.cardioMin === m)} ${readOnly ? "opacity-90" : ""}`}
              >
                {m === 0 ? "Nenhum" : `${m} min`}
              </button>
            ))}
          </div>
          {/* Input customizado em linha separada — sempre tem espaço */}
          <div className="flex items-center gap-2">
            <label className="text-[10px] text-muted-foreground shrink-0">Personalizado:</label>
            <input
              type="number"
              inputMode="numeric"
              value={day.cardioMin || ""}
              placeholder="0"
              disabled={readOnly}
              onChange={(e) => setCardio(parseInt(e.target.value) || 0)}
              className="flex-1 min-w-0 rounded-lg bg-background border border-border px-3 py-1.5 text-sm text-foreground disabled:opacity-60"
            />
            <span className="text-xs text-muted-foreground shrink-0">min</span>
          </div>
        </div>
      </div>

      {/* ── Resumo semanal ─────────────────────────────────────────── */}
      {(groupFreq.size > 0 || totalCardio > 0) && (
        <div className="mt-3 pt-3 border-t border-border">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5">
            Resumo semanal
          </p>
          {/*
            flex-wrap com gap: badges naturalmente quebram linha se
            necessário, nunca transbordam o container.
          */}
          <div className="flex flex-wrap gap-1.5">
            {Array.from(groupFreq.entries()).map(([g, n]) => (
              <span
                key={g}
                className="rounded-full bg-background border border-border px-2.5 py-0.5 text-[11px] text-foreground whitespace-nowrap"
              >
                {g} <span className="text-muted-foreground">×{n}</span>
              </span>
            ))}
            {totalCardio > 0 && (
              <span className="rounded-full bg-background border border-primary/30 px-2.5 py-0.5 text-[11px] text-primary whitespace-nowrap">
                Cardio {totalCardio} min/sem
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
