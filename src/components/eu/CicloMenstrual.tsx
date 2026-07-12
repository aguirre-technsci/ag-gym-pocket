// CicloMenstrual — marcação manual dia a dia do período menstrual.
// Opt-in: só renderizado quando profile.sex === "f" (ver corpo.tsx).
// Não é rastreador de fertilidade nem diagnóstico médico — alimenta
// RED-S (irregularidade), uma dica informativa de kcal na fase lútea
// e um insight textual sobre percepção de esforço. Ver
// domain/physiology/cyclePhase.ts para as referências científicas.
import { useMemo, useState } from "react";
import { Droplet, Info, AlertTriangle } from "lucide-react";
import { useCycleLogs, markCycleDay, unmarkCycleDay, todayStr } from "@/lib/today-store";
import { cyclePhaseFromLogs, cyclePhaseInsight, CYCLE_PHASE_LABEL } from "@/domain/physiology";
import { ConfidenceDot } from "@/components/ui/ConfidenceDot";
import { SignalChip } from "@/components/ui/SignalChip";

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

function pad2(n: number) {
  return String(n).padStart(2, "0");
}
function toDateStr(y: number, m: number, d: number) {
  return `${y}-${pad2(m + 1)}-${pad2(d)}`;
}

export function CicloMenstrual() {
  const logs = useCycleLogs();
  const today = todayStr();
  const [viewDate, setViewDate] = useState(() => new Date());

  const markedSet = useMemo(() => new Set(logs.map((l) => l.date)), [logs]);
  const result = useMemo(
    () =>
      cyclePhaseFromLogs(
        logs.map((l) => l.date),
        today,
      ),
    [logs, today],
  );
  const insight = useMemo(() => cyclePhaseInsight(result), [result]);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth(); // 0-11
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthLabel = viewDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const isCurrentMonth = `${year}-${pad2(month + 1)}` === today.slice(0, 7);

  const toggleDay = (dateStr: string) => {
    if (dateStr > today) return; // não marca dias futuros
    if (markedSet.has(dateStr)) unmarkCycleDay(dateStr);
    else markCycleDay(dateStr);
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card space-y-4">
      <div className="flex items-center gap-2">
        <Droplet className="h-4 w-4 text-rose-400" />
        <h2 className="font-display text-lg leading-none">Ciclo Menstrual</h2>
      </div>

      {result.phase !== "indisponivel" ? (
        <div className="flex flex-wrap items-center gap-2">
          <SignalChip state="neutral">{CYCLE_PHASE_LABEL[result.phase]}</SignalChip>
          {result.cycleDay !== null && (
            <span className="text-[11px] text-muted-foreground">
              Dia {result.cycleDay} de ~{result.estimatedCycleLength}
            </span>
          )}
          <ConfidenceDot
            level={result.confidence === "ausente" ? "insuficiente" : result.confidence}
          />
          {result.irregular && (
            <SignalChip state="warn" icon={<AlertTriangle className="h-3 w-3" />}>
              Atraso de {result.daysOverdue}d
            </SignalChip>
          )}
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          Marque os dias de menstruação no calendário abaixo para começar a estimar fase e duração
          do ciclo.
        </p>
      )}

      {insight && (
        <p className="text-[11px] text-muted-foreground leading-relaxed rounded-xl bg-secondary/40 p-2.5">
          {insight}
        </p>
      )}

      {/* Calendário */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <button
            type="button"
            onClick={() => setViewDate(new Date(year, month - 1, 1))}
            className="text-muted-foreground px-2 py-1 text-sm active:scale-95 transition-transform"
            aria-label="Mês anterior"
          >
            ‹
          </button>
          <p className="text-[12px] font-semibold capitalize">{monthLabel}</p>
          <button
            type="button"
            onClick={() => setViewDate(new Date(year, month + 1, 1))}
            disabled={isCurrentMonth}
            className="text-muted-foreground px-2 py-1 text-sm active:scale-95 transition-transform disabled:opacity-30"
            aria-label="Próximo mês"
          >
            ›
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((w, i) => (
            <span
              key={i}
              className="text-[9px] uppercase tracking-wider text-muted-foreground/60 font-semibold"
            >
              {w}
            </span>
          ))}
          {Array.from({ length: firstWeekday }).map((_, i) => (
            <span key={`pad-${i}`} />
          ))}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const dateStr = toDateStr(year, month, day);
            const marked = markedSet.has(dateStr);
            const isToday = dateStr === today;
            const isFuture = dateStr > today;
            return (
              <button
                key={dateStr}
                type="button"
                disabled={isFuture}
                onClick={() => toggleDay(dateStr)}
                className={`h-7 rounded-lg text-[11px] font-semibold transition-transform active:scale-95 disabled:opacity-25 ${
                  marked
                    ? "bg-rose-500/80 text-white"
                    : isToday
                      ? "border border-primary/60 text-foreground"
                      : "bg-secondary/40 text-muted-foreground"
                }`}
              >
                {day}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-start gap-1">
        <Info className="h-2.5 w-2.5 text-muted-foreground/60 mt-0.5 shrink-0" />
        <span className="text-[9px] text-muted-foreground/60 leading-snug">
          Estimativa, não diagnóstico. Fase/confiança melhoram com mais ciclos registrados.
          Evidência objetiva de impacto na força é fraca (Colenso-Semple 2023) — nenhum ajuste
          automático de carga é aplicado, só contexto.
        </span>
      </div>
    </section>
  );
}
