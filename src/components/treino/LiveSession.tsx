import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { useBackHandler } from "@/lib/back-stack";
import {
  findExercise,
  addSession,
  setDailyActivity,
  estimateTrainingKcal,
  getVariationGroup,
  updatePlannedExercise,
} from "@/lib/today-store";
import type { PlannedExercise, SerieDetailEntry, SerieType, SessionEntry } from "@/lib/today-store";
import {
  X,
  Pause,
  Play,
  Plus,
  CheckCircle2,
  MoreVertical,
  ListChecks,
  BarChart3,
  SkipForward,
  Pencil,
  StickyNote,
  GripVertical,
} from "lucide-react";
import { calcSessionERS } from "@/domain/training/effectiveReps";
import {
  effectiveLoad,
  offsetFromLoad,
  loadFieldLabel,
  defaultPlannedMode,
} from "@/domain/training";
import type { ExecutableExercise, TrainingStrategy } from "@/domain/training-strategy";
import { ExerciseAnimation } from "./ExerciseAnimation";
import { useDragReorder } from "@/lib/useDragReorder";

// ─── Utilitários ──────────────────────────────────────────────────────────────
export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

/** Formata o campo de carga exibido: peso extra com sinal para bodyweight, kg normal para o resto. */
function fmtLoad(value: number, ex: { usesBodyWeight?: boolean } | undefined): string {
  if (!ex?.usesBodyWeight) return `${value}kg`;
  if (value === 0) return "0kg (corporal)";
  return `${value > 0 ? "+" : ""}${value}kg`;
}

function recommendedRestSec(exerciseType: string | undefined, avgRir: number): number {
  const isCompound = exerciseType === "Composto";
  if (isCompound) {
    if (avgRir <= 1) return 300;
    if (avgRir <= 2) return 180;
    return 120;
  }
  if (avgRir <= 1) return 120;
  if (avgRir <= 2) return 90;
  return 60;
}

// ─── Tipos ────────────────────────────────────────────────────────────────────
type Phase = "prep" | "active" | "rest_serie" | "rest_exercise" | "done";

interface SerieLog {
  carga: number;
  reps: number;
  rir: number;
  sec: number;
  type: SerieType;
  failed?: boolean;
  edited?: boolean;
}

interface SessionBufferEntry {
  exerciseId: string;
  carga: number;
  reps: number;
  series: number;
  rir: number;
  rpe: number;
  durationSec: number;
}

const PREP_SECONDS = 3;

// Dica curta exibida abaixo do seletor de RIR, conforme o valor escolhido.
const RIR_HINTS: Record<number, string> = {
  0: "0 — falhou ou chegou bem perto disso, sem reps sobrando.",
  1: "1 — sobrou só mais uma rep, esforço quase máximo.",
  2: "2 — sobravam umas 2 reps, esforço alto e controlado.",
  3: "3 — confortável, dava pra fazer mais algumas reps.",
  4: "4 — leve, sobrou bastante margem.",
};

// Tipos de série com rótulo e cor
const SERIE_TYPES: { value: SerieType; label: string; color: string }[] = [
  { value: "normal", label: "Normal", color: "bg-primary/20 text-primary border-primary/40" },
  { value: "warmup", label: "Aquecimento", color: "bg-sky-500/20 text-sky-400 border-sky-500/40" },
  {
    value: "feeler",
    label: "Feeler",
    color: "bg-violet-500/20 text-violet-400 border-violet-500/40",
  },
  {
    value: "backoff",
    label: "Back-off",
    color: "bg-amber-500/20 text-amber-400 border-amber-500/40",
  },
  { value: "drop", label: "Drop set", color: "bg-rose-500/20 text-rose-400 border-rose-500/40" },
];

function serieTypeInfo(t: SerieType) {
  return SERIE_TYPES.find((s) => s.value === t) ?? SERIE_TYPES[0];
}

// ─── Componente principal ─────────────────────────────────────────────────────
export function LiveSession({
  items,
  profile,
  weekday,
  onDone,
}: {
  items: ExecutableExercise<PlannedExercise>[] | PlannedExercise[];
  profile: { weight: number };
  /** Dia do plano ao qual `items` pertence. Sem isso os ajustes feitos durante
   * o treino (carga/reps reais) não conseguem ser salvos de volta no plano. */
  weekday?: number;
  onDone: () => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const sessionBuffer = useRef<SessionBufferEntry[]>([]);

  // Fila de exercícios — cópia local editável, pra permitir reordenar os que
  // ainda não começaram (arrastar na aba "Exercícios" durante o treino). O
  // exercício atual e os já concluídos nunca mudam de posição — só o resto
  // da fila (ver `reorderUpcoming`).
  const [queue, setQueue] = useState(items);

  // ── índice de exercício + séries já feitas no exercício atual ──
  const [plannedIdx, setPlannedIdx] = useState(0);
  const [seriesLog, setSeriesLog] = useState<SerieLog[]>([]);
  // séries extras adicionadas manualmente (além das planejadas)
  const [extraSeries, setExtraSeries] = useState(0);
  const [phase, setPhase] = useState<Phase>("prep");
  const [paused, setPaused] = useState(false);
  const [view, setView] = useState<"exercise" | "stats">("exercise");
  const [confirmExit, setConfirmExit] = useState(false);
  // Troca de variação por slot — quando o usuário decide "hoje é melhor fazer
  // essa outra variação" via swipe. Mapeia plannedIdx → exerciseId escolhido.
  // Séries/carga/reps planejados continuam os mesmos; só a identidade do
  // exercício (e o registro da sessão) muda para o slot.
  const [exerciseSwap, setExerciseSwap] = useState<Record<number, string>>({});

  // Gesto/botão de voltar Android:
  // - Se phase === "done": chama onDone diretamente
  // - Senão: abre confirmação de saída (nunca encerra o app abruptamente)
  // handleExit é definida abaixo via useCallback; usamos ref para evitar dependência circular
  const handleExitRef = useRef<() => void>(() => {});
  // Sincronizado com setConfirmExit após render (abaixo do estado)
  useEffect(() => {
    handleExitRef.current = () => setConfirmExit(true);
  });
  useBackHandler(phase !== "done", () => {
    if (phase === "done") {
      onDone();
      return;
    }
    handleExitRef.current();
  });
  const [menuOpen, setMenuOpen] = useState(false);

  // edição inline de série já concluída
  const [editingSerieIdx, setEditingSerieIdx] = useState<number | null>(null);

  // contadores
  const [prepLeft, setPrepLeft] = useState(PREP_SECONDS);
  const [activeElapsed, setActiveElapsed] = useState(0);
  const [restElapsed, setRestElapsed] = useState(0);
  const [totalElapsed, setTotalElapsed] = useState(0);
  const exerciseElapsedRef = useRef(0);

  // resumo (preenchido em "done")
  const [doneSummary, setDoneSummary] = useState<{
    sRPE: number;
    sessionMinutes: number;
    avgSessionRpe: number;
  } | null>(null);

  const current = queue[plannedIdx];
  const effectiveExerciseId = current ? (exerciseSwap[plannedIdx] ?? current.exerciseId) : "";
  const ex = current ? findExercise(effectiveExerciseId) : undefined;
  // Variações vinculadas ao exercício originalmente planejado (a família toda
  // se mantém disponível pra troca, mesmo depois de já ter trocado uma vez).
  const variationSiblings = current ? getVariationGroup(current.exerciseId) : [];
  const nextItem = queue[plannedIdx + 1];
  const nextEx = nextItem ? findExercise(nextItem.exerciseId) : undefined;
  // total de séries = planejadas + extras adicionadas
  const totalSeries = (current?.series ?? 0) + extraSeries;
  const serieIdx = seriesLog.length; // próxima série a executar
  const mode = current?.mode ?? defaultPlannedMode(ex);
  const perSerie = current?.perSeriePlan?.[serieIdx];

  // valores padrão da série atual
  const [curCarga, setCurCarga] = useState(0);
  const [curReps, setCurReps] = useState(0);
  const [curRir, setCurRir] = useState(2);
  const [showRirInfo, setShowRirInfo] = useState(false);
  const [curSerieType, setCurSerieType] = useState<SerieType>("normal");
  const [curTimeTarget, setCurTimeTarget] = useState(0);

  // reset valores ao mudar de série/exercício
  useEffect(() => {
    if (!current) return;
    const plannedLoad = perSerie?.carga ?? current.carga;
    // curCarga é o que o Stepper mostra: peso extra (offset) para bodyweight,
    // carga normal para os demais. effectiveLoad/offsetFromLoad fazem a
    // ponte — o que é gravado (carga efetiva) nunca muda de significado.
    setCurCarga(ex?.usesBodyWeight ? offsetFromLoad(plannedLoad, profile.weight, ex) : plannedLoad);
    setCurReps(perSerie?.reps ?? current.reps);
    setCurTimeTarget(perSerie?.duracaoSec ?? current.perSeriePlan?.[0]?.duracaoSec ?? 30);
    // RIR: manter o da série anterior se houver, senão usar padrão 2
    if (seriesLog.length > 0) {
      setCurRir(seriesLog[seriesLog.length - 1].rir);
    } else {
      setCurRir(2);
    }
    setCurSerieType("normal");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plannedIdx, serieIdx]);

  // reset extras ao mudar de exercício
  useEffect(() => {
    setExtraSeries(0);
  }, [plannedIdx]);

  // ── timer global ──
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setTotalElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused]);

  // ── timer por fase ──
  useEffect(() => {
    if (paused) return;
    if (phase === "prep") {
      const t = setInterval(() => {
        setPrepLeft((s) => {
          if (s <= 1) {
            clearInterval(t);
            setActiveElapsed(0);
            setPhase("active");
            return PREP_SECONDS;
          }
          return s - 1;
        });
      }, 1000);
      return () => clearInterval(t);
    }
    if (phase === "active") {
      const t = setInterval(() => {
        setActiveElapsed((s) => {
          const next = s + 1;
          exerciseElapsedRef.current += 1;
          return next;
        });
      }, 1000);
      return () => clearInterval(t);
    }
    if (phase === "rest_serie" || phase === "rest_exercise") {
      const t = setInterval(() => setRestElapsed((s) => s + 1), 1000);
      return () => clearInterval(t);
    }
  }, [phase, paused]);

  // ── persistência de um exercício concluído ──
  const persistExercise = useCallback(
    (itemIdx: number, log: SerieLog[], exerciseElapsed: number) => {
      const curItem = queue[itemIdx];
      if (!log.length || !curItem) return;
      // Se o usuário trocou de variação nesse slot, registra a sessão sob o
      // exercício efetivamente realizado — não o que estava originalmente planejado.
      const recordExerciseId = exerciseSwap[itemIdx] ?? curItem.exerciseId;

      const workLogs = log.filter((l) => l.type !== "warmup" && l.type !== "feeler");
      const logsForAvg = workLogs.length > 0 ? workLogs : log;
      const avgReps = Math.round(logsForAvg.reduce((a, l) => a + l.reps, 0) / logsForAvg.length);
      const lastLoad = logsForAvg[logsForAvg.length - 1]?.carga ?? curItem.carga;
      const avgRir = Math.round(logsForAvg.reduce((a, l) => a + l.rir, 0) / logsForAvg.length);
      const avgRpe = Math.max(6, 10 - avgRir);
      const seriesCount = log.length;
      const allWarmup = log.every((l) => l.type === "warmup" || l.type === "feeler");
      const dominantType: SerieType = allWarmup ? "warmup" : "normal";

      const seriesDetail: SerieDetailEntry[] = log.map(
        (l, idx) =>
          ({
            idx,
            carga: l.carga,
            reps: l.reps,
            rir: l.rir,
            type: l.type,
            sec: l.sec,
            done: true,
            edited: l.edited,
            failed: l.failed,
          }) as SerieDetailEntry,
      );

      const synth: SessionEntry = {
        id: crypto.randomUUID(),
        date: today,
        exerciseId: recordExerciseId,
        carga: lastLoad,
        reps: avgReps,
        series: seriesCount,
        rir: avgRir,
        rpe: avgRpe,
        durationSec: exerciseElapsed,
        serieType: dominantType,
        seriesDetail,
      };
      const kcal = estimateTrainingKcal({
        sessions: [synth],
        durationSec: exerciseElapsed,
        weightKg: profile.weight,
      });

      addSession(recordExerciseId, lastLoad, avgReps, seriesCount, {
        rir: avgRir,
        durationSec: exerciseElapsed,
        kcalBurned: kcal,
        seriesDetail,
        serieType: dominantType,
        // Contextual apenas — histórico/filtro por protocolo. Não entra em
        // ACWR, fadiga, e1RM, TDEE de treino ou tendência de força, que
        // continuam lendo só peso×reps×séries×RIR brutos.
        protocol: (curItem as Partial<{ protocol: TrainingStrategy }>).protocol,
      } as Parameters<typeof addSession>[4]);

      sessionBuffer.current.push({
        exerciseId: recordExerciseId,
        carga: lastLoad,
        reps: avgReps,
        series: seriesCount,
        rir: avgRir,
        rpe: avgRpe,
        durationSec: exerciseElapsed,
      });

      // Salva os valores realmente executados de volta no plano do dia — o
      // treino de hoje deixa de ser um buffer descartável. Mesmos agregados já
      // usados para a sessão (ver EditExerciseModal.save para o mesmo padrão).
      if (weekday !== undefined && curItem.id) {
        updatePlannedExercise(weekday, curItem.id, {
          series: seriesCount,
          reps: avgReps,
          carga: lastLoad,
          perSeriePlan: log.map((l) => ({ reps: l.reps, carga: l.carga })),
        });
      }
    },
    [queue, today, profile.weight, exerciseSwap, weekday],
  );

  // ── conclui sessão e marca dia ──
  const finishSession = useCallback(() => {
    const buf = sessionBuffer.current;
    const avgRpe = buf.length > 0 ? buf.reduce((a, b) => a + b.rpe, 0) / buf.length : 7.5;
    const sessionMinutes = Math.max(1, Math.round(totalElapsed / 60));
    const sRPE = Math.round(avgRpe * sessionMinutes);
    setDailyActivity({ trained: true, sRPE } as Parameters<typeof setDailyActivity>[0]);
    setDoneSummary({ sRPE, sessionMinutes, avgSessionRpe: Math.round(avgRpe * 10) / 10 });
    setPhase("done");
  }, [totalElapsed]);

  // ── encerra série atual e decide próximo estado ──
  const finishSerie = useCallback(
    (failed = false) => {
      const entry: SerieLog = {
        // curCarga é o que o Stepper mostra (peso extra p/ bodyweight); o log
        // sempre guarda a carga efetiva real, o que todo o domínio consome.
        carga: effectiveLoad(profile.weight, ex, curCarga),
        reps: mode === "tempo" ? Math.round(activeElapsed) : curReps,
        rir: curRir,
        sec: activeElapsed,
        type: curSerieType,
        failed: failed || undefined,
      };
      const log = [...seriesLog, entry];
      const isLast = log.length >= totalSeries;

      setSeriesLog(log);
      setActiveElapsed(0);
      setRestElapsed(0);
      setEditingSerieIdx(null);
      // Se o usuário pausou durante a série e concluiu pausado, a fase seguinte
      // (descanso) ficaria congelada até um despause manual "escondido" — o
      // pause é sobre a série em si, não sobre o fluxo do treino inteiro.
      setPaused(false);

      if (isLast) {
        persistExercise(plannedIdx, log, exerciseElapsedRef.current);
        const nextIdx = plannedIdx + 1;
        if (nextIdx >= queue.length) {
          finishSession();
          return;
        }
        setPhase("rest_exercise");
      } else {
        setPhase("rest_serie");
      }
    },
    [
      curCarga,
      curReps,
      curRir,
      curSerieType,
      mode,
      activeElapsed,
      seriesLog,
      totalSeries,
      plannedIdx,
      queue.length,
      persistExercise,
      finishSession,
      profile.weight,
      ex,
    ],
  );

  // ── pula o exercício inteiro sem contabilizar ──
  // Diferente de terminar o exercício: nenhuma série é persistida (nada de
  // `persistExercise`/`addSession`/`sessionBuffer`), então não entra no
  // histórico nem no resumo da sessão. Só faz sentido antes de qualquer série
  // ter sido concluída — ver guard `seriesLog.length === 0` no JSX do menu.
  const skipExercise = useCallback(() => {
    const nextIdx = plannedIdx + 1;
    exerciseElapsedRef.current = 0;
    setSeriesLog([]);
    setExtraSeries(0);
    setEditingSerieIdx(null);
    setMenuOpen(false);
    setPaused(false);
    if (nextIdx >= queue.length) {
      finishSession();
      return;
    }
    setPlannedIdx(nextIdx);
    setPrepLeft(PREP_SECONDS);
    setPhase("prep");
  }, [plannedIdx, queue.length, finishSession]);

  // ── pula descanso:
  //    rest_serie → direto para "active" (sem prep entre séries do mesmo exercício)
  //    rest_exercise → prep do próximo exercício (prep faz sentido ao trocar de exercício)
  const skipRest = useCallback(() => {
    setPaused(false);
    if (phase === "rest_serie") {
      setRestElapsed(0);
      setActiveElapsed(0);
      setPhase("active"); // sem prep — mesmo exercício, já aqueceu
    } else if (phase === "rest_exercise") {
      const nextIdx = plannedIdx + 1;
      exerciseElapsedRef.current = 0;
      setSeriesLog([]);
      setPlannedIdx(nextIdx);
      setRestElapsed(0);
      setPrepLeft(PREP_SECONDS);
      setPhase("prep"); // prep faz sentido ao trocar de exercício
    }
  }, [phase, plannedIdx]);

  // ── reordena um exercício ainda não iniciado (arrastar na aba "Exercícios") ──
  // from/to são índices dentro da lista de PRÓXIMOS exercícios (offset de
  // plannedIdx + 1) — nunca mexe no exercício atual nem nos já concluídos,
  // então não bagunça `sessionBuffer`/histórico já gravado.
  const reorderUpcoming = useCallback(
    (from: number, to: number) => {
      setQueue((prev) => {
        const offset = plannedIdx + 1;
        const next = [...prev];
        const [moved] = next.splice(offset + from, 1);
        next.splice(offset + to, 0, moved);
        return next;
      });
    },
    [plannedIdx],
  );
  const getDragHandlers = useDragReorder(reorderUpcoming);

  // ── tempo-alvo de descanso ──
  const restTarget = useMemo(() => {
    if (phase === "rest_serie") {
      return current?.restSec ?? recommendedRestSec(ex?.exerciseType, curRir);
    }
    if (phase === "rest_exercise") {
      return (
        current?.restBetweenExercisesSec ??
        nextItem?.restSec ??
        recommendedRestSec(nextEx?.exerciseType, 2)
      );
    }
    return 0;
  }, [phase, current, ex, curRir, nextItem, nextEx]);

  const restRemaining = Math.max(0, restTarget - restElapsed);
  const restDone = restElapsed >= restTarget;

  // auto-avança ao fim do descanso de série → direto para active
  useEffect(() => {
    if (phase === "rest_serie" && restDone && restTarget > 0) {
      setRestElapsed(0);
      setActiveElapsed(0);
      setPhase("active");
    }
  }, [phase, restDone, restTarget]);

  // Nota: modo "tempo" NÃO avança sozinho ao atingir o alvo — o countdown
  // trava em 00:00 (via Math.max(0, ...) no cálculo de `bottomCenter`) mas
  // `activeElapsed` continua contando normalmente até o usuário apertar
  // "Concluir série". Isso permite segurar um exercício isométrico além do
  // tempo planejado sem que a série feche sozinha no meio do movimento.

  // global progress
  const totalSeriesAll = queue.reduce((a, p) => a + p.series, 0);
  const completedSeriesAll =
    queue.slice(0, plannedIdx).reduce((a, p) => a + p.series, 0) + seriesLog.length;
  const globalPct =
    totalSeriesAll > 0 ? Math.round((completedSeriesAll / totalSeriesAll) * 100) : 0;

  // ── edição inline de série concluída ──
  const updateSerieLog = useCallback((idx: number, patch: Partial<SerieLog>) => {
    setSeriesLog((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch, edited: true } : l)));
  }, []);

  // ── remove uma série já registrada (planejada ou extra) ──
  // Só permitido enquanto o exercício ainda não foi persistido — isto é,
  // antes de `persistExercise` rodar em `finishSerie` (que só dispara quando
  // a ÚLTIMA série do exercício é concluída). Em "active"/"rest_serie" do
  // mesmo exercício isso ainda vale; em "rest_exercise"/"done" o exercício já
  // foi gravado em `addSession`/`sessionBuffer`, então remover daqui não
  // desfaria a gravação — por isso os botões só aparecem nessas duas fases
  // (ver guard no JSX). Permite apagar série válida também (não só extra),
  // pra corrigir uma série registrada errada e refazer — só decrementa o
  // contador de extras se a série removida realmente era uma extra.
  const removeSerie = useCallback(
    (idx: number) => {
      setSeriesLog((prev) => (idx < prev.length ? prev.filter((_, i) => i !== idx) : prev));
      if (idx >= (current?.series ?? 0)) {
        setExtraSeries((n) => Math.max(0, n - 1));
      }
      setEditingSerieIdx(null);
    },
    [current],
  );

  // Swipe horizontal entre "Estatísticas"/"Exercícios" — mesmo padrão de
  // AddExerciseModal.tsx (dx/dy + threshold). Só 2 views, então qualquer
  // direção alterna entre elas.
  // Fica antes dos returns condicionais abaixo (fix: era declarado depois de
  // "if (confirmExit) return", violando a Regra dos Hooks — useRef não pode
  // ser pulado condicionalmente entre renders).
  const viewSwipeRef = useRef<{ x: number; y: number } | null>(null);
  // Corpo (Exercício/Estatísticas) é um único container com scroll — ao
  // trocar de aba o scrollTop antigo "vazava" pro conteúdo novo (alturas
  // diferentes), e persistia ao voltar pra aba original. Reseta pro topo
  // sempre que `view` muda.
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bodyScrollRef.current?.scrollTo(0, 0);
  }, [view]);

  // ─── Tela "concluído" ──────────────────────────────────────────────────────
  if (phase === "done") {
    const ersEntries = sessionBuffer.current.map((b, i) => ({
      id: `live-${i}`,
      exerciseId: b.exerciseId,
      date: today,
      carga: b.carga,
      reps: b.reps,
      series: b.series,
      rir: b.rir,
    }));
    const e1rmMap = new Map<string, number>();
    ersEntries.forEach((e) => {
      const prev = e1rmMap.get(e.exerciseId) ?? 0;
      const est = e.carga * (1 + e.reps / 30);
      if (est > prev) e1rmMap.set(e.exerciseId, est);
    });
    const sessionMin = Math.max(1, totalElapsed / 60);
    let ersResult: ReturnType<typeof calcSessionERS> | null = null;
    try {
      ersResult = ersEntries.length > 0 ? calcSessionERS(ersEntries, e1rmMap, sessionMin) : null;
    } catch (_e) {
      void _e;
    }

    return (
      <div
        data-no-swipe
        className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-background/97 backdrop-blur-xl p-6"
      >
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-ember shadow-ember mb-6">
          <CheckCircle2 className="h-10 w-10 text-primary-foreground" />
        </div>
        <h2 className="font-display text-4xl text-center">Treino concluído</h2>
        <p className="mt-2 text-sm text-muted-foreground text-center">
          {fmtTime(totalElapsed)} · {queue.length} exercício{queue.length !== 1 ? "s" : ""} ·{" "}
          {completedSeriesAll} séries
        </p>
        {doneSummary && (
          <p className="mt-1 text-xs text-muted-foreground text-center">
            sRPE: <span className="font-semibold text-foreground">{doneSummary.sRPE}</span> · RPE
            médio {doneSummary.avgSessionRpe.toFixed(1)}
          </p>
        )}
        {ersResult && (
          <div className="mt-5 w-full max-w-xs rounded-2xl border border-border bg-card/80 p-4 space-y-2">
            <p className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground text-center">
              Qualidade do estímulo
            </p>
            <div className="flex justify-around">
              <div className="text-center">
                <p className="text-2xl font-display">{ersResult.totalERS.toFixed(1)}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">Estímulo efetivo</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-display">{ersResult.sfr.toFixed(2)}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">Estímulo/fadiga</p>
              </div>
            </div>
          </div>
        )}
        <button
          onClick={onDone}
          className="mt-6 rounded-2xl bg-ember px-10 py-3.5 font-semibold text-primary-foreground shadow-ember active:scale-95 text-base"
        >
          Fechar
        </button>
      </div>
    );
  }

  // ─── Modal de confirmação de saída ────────────────────────────────────────
  if (confirmExit) {
    const markDayTrained = () => {
      if (sessionBuffer.current.length === 0) return;
      const buf = sessionBuffer.current;
      const avgRpe = buf.reduce((a, b) => a + b.rpe, 0) / buf.length;
      const sessionMinutes = Math.max(1, Math.round(totalElapsed / 60));
      const sRPE = Math.round(avgRpe * sessionMinutes);
      setDailyActivity({ trained: true, sRPE } as Parameters<typeof setDailyActivity>[0]);
    };

    return (
      <div
        data-no-swipe
        className="fixed inset-0 z-[80] flex items-center justify-center bg-background/80 backdrop-blur-md p-6"
      >
        <div className="rounded-2xl border border-border bg-card p-6 w-full max-w-sm space-y-4">
          <h3 className="font-display text-xl">Sair do treino?</h3>
          <p className="text-sm text-muted-foreground">
            {seriesLog.length > 0
              ? `Você tem ${seriesLog.length} série(s) do exercício atual ainda não salvas.`
              : "Quer salvar o progresso antes de sair?"}
          </p>
          <div className="space-y-2">
            <button
              onClick={() => {
                if (seriesLog.length > 0)
                  persistExercise(plannedIdx, seriesLog, exerciseElapsedRef.current);
                markDayTrained();
                onDone();
              }}
              className="w-full rounded-xl bg-ember py-3 text-sm font-semibold text-primary-foreground shadow-ember active:scale-95"
            >
              Salvar e sair
            </button>
            <button
              onClick={onDone}
              className="w-full rounded-xl border border-destructive/40 bg-destructive/10 py-3 text-sm font-semibold text-destructive active:scale-95"
            >
              Sair sem salvar
            </button>
            <button
              onClick={() => setConfirmExit(false)}
              className="w-full rounded-xl border border-border bg-secondary py-3 text-sm font-medium active:scale-95"
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─── Tela ativa (companion) ───────────────────────────────────────────────
  const bottomCenter = (() => {
    if (phase === "prep") return { big: String(prepLeft), label: "Prepare-se!" };
    if (phase === "active") {
      if (mode === "tempo" && curTimeTarget > 0) {
        return { big: fmtTime(Math.max(0, curTimeTarget - activeElapsed)), label: "Em série" };
      }
      return { big: fmtTime(activeElapsed), label: "Em série" };
    }
    if (phase === "rest_serie" || phase === "rest_exercise") {
      return {
        big: fmtTime(restRemaining),
        label: phase === "rest_exercise" ? "Descanso (próximo)" : "Descanso",
      };
    }
    return { big: "—", label: "" };
  })();

  const bottomAction = (() => {
    if (phase === "prep") return null;
    if (phase === "active") return { label: "Concluir série", onClick: () => finishSerie(false) };
    if (phase === "rest_exercise") return { label: "Próximo exercício", onClick: skipRest };
    return null; // rest_serie: auto-avança, mas tem skip
  })();

  const handleViewTouchStart = (e: React.TouchEvent) => {
    let el: HTMLElement | null = e.target as HTMLElement;
    while (el && el !== e.currentTarget) {
      if (el.dataset.noSwipe !== undefined) return;
      el = el.parentElement;
    }
    viewSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const handleViewTouchEnd = (e: React.TouchEvent) => {
    if (!viewSwipeRef.current) return;
    const dx = e.changedTouches[0].clientX - viewSwipeRef.current.x;
    const dy = e.changedTouches[0].clientY - viewSwipeRef.current.y;
    viewSwipeRef.current = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    setView((v) => (v === "exercise" ? "stats" : "exercise"));
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-background"
      data-no-swipe
      style={{ paddingTop: "max(env(safe-area-inset-top), 0.75rem)" }}
      onTouchStart={handleViewTouchStart}
      onTouchEnd={handleViewTouchEnd}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3">
        <button
          onClick={() => setConfirmExit(true)}
          aria-label="Sair"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-1 rounded-full bg-secondary/60 p-1">
          <button
            onClick={() => setView("stats")}
            className={`flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium ${view === "stats" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}
          >
            <BarChart3 className="h-3 w-3" /> Estatísticas
          </button>
          <button
            onClick={() => setView("exercise")}
            className={`flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium ${view === "exercise" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}
          >
            <ListChecks className="h-3 w-3" /> Exercícios
          </button>
        </div>
        <div className="w-10" />
      </div>

      {/* Corpo */}
      <div
        ref={bodyScrollRef}
        className="flex-1 overflow-y-auto px-4"
        style={{ paddingBottom: "calc(max(env(safe-area-inset-bottom), 0.5rem) + 12rem)" }}
      >
        <p className="text-[11px] text-muted-foreground font-medium mb-2">
          Exercício {plannedIdx + 1}/{queue.length}
        </p>

        {view === "stats" ? (
          <StatsView
            totalElapsed={totalElapsed}
            completedSeriesAll={completedSeriesAll}
            totalSeriesAll={totalSeriesAll}
            sessionBuffer={sessionBuffer.current}
            liveSeries={seriesLog}
          />
        ) : (
          <>
            {/* Card do exercício */}
            <div className="rounded-2xl bg-card border border-border overflow-hidden mb-4 relative">
              <div className="aspect-video bg-secondary/40 relative">
                <ExerciseAnimation
                  exerciseId={effectiveExerciseId}
                  className="h-full w-full"
                  paused={paused}
                />
              </div>
              <div className="flex items-start justify-between px-4 py-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold leading-tight truncate">
                    {ex?.name ?? "—"}
                  </h2>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {ex?.group}
                    {ex?.equipment ? ` · ${ex.equipment}` : ""}
                  </p>
                </div>
                <div className="relative">
                  <button
                    onClick={() => setMenuOpen((s) => !s)}
                    aria-label="Mais"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground active:scale-95"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                  {menuOpen && (
                    <div className="absolute right-0 top-9 z-20 w-44 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
                      <button
                        onClick={skipExercise}
                        disabled={seriesLog.length > 0}
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs font-medium text-foreground disabled:opacity-40 disabled:cursor-not-allowed active:bg-secondary/60"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                        Pular exercício
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Variações — troca de exercício no slot ("hoje é melhor fazer este") */}
            {variationSiblings.length > 1 &&
              seriesLog.length === 0 &&
              (phase === "prep" || phase === "active") && (
                <div className="mb-3 -mt-1">
                  <div data-no-swipe className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                    {variationSiblings.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => setExerciseSwap((prev) => ({ ...prev, [plannedIdx]: v.id }))}
                        className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold border transition-colors ${
                          v.id === effectiveExerciseId
                            ? "bg-ember text-primary-foreground border-transparent"
                            : "bg-secondary/40 text-muted-foreground border-border"
                        }`}
                      >
                        {v.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            {/* Observação do exercício — lembrete sempre exibido ao abrir */}
            {ex?.note && (
              <div className="mb-3 rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 flex items-start gap-2">
                <StickyNote className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-200/90 leading-snug">{ex.note}</p>
              </div>
            )}

            {/* Carga efetiva — peso corporal + peso extra, calculado em tempo real */}
            {ex?.usesBodyWeight && (phase === "active" || phase === "prep") && (
              <div className="mb-3 flex items-center justify-between rounded-xl border border-border bg-secondary/30 px-4 py-2.5 text-xs">
                <span className="text-muted-foreground">
                  Corporal {profile.weight}kg
                  {curCarga !== 0 ? ` ${curCarga > 0 ? "+" : ""}${curCarga}kg extra` : ""}
                </span>
                <span className="font-semibold">
                  {effectiveLoad(profile.weight, ex, curCarga).toFixed(1)}kg efetivos
                </span>
              </div>
            )}

            {/* Seletor RIR (quando em idle antes de começar ou active) */}
            {(phase === "active" || phase === "prep") && (
              <div className="mb-3 rounded-xl border border-border bg-card px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                        RIR:
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        Quantas reps a mais você aguentaria
                      </p>
                    </div>
                    <button
                      onClick={() => setShowRirInfo((v) => !v)}
                      aria-label="O que é RIR?"
                      className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border border-muted-foreground/40 text-[9px] text-muted-foreground"
                    >
                      ?
                    </button>
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-1">
                    {[0, 1, 2, 3, 4].map((v) => (
                      <button
                        key={v}
                        onClick={() => setCurRir(v)}
                        className={`h-8 w-8 rounded-lg text-sm font-semibold transition-colors ${
                          curRir === v
                            ? "bg-ember text-primary-foreground shadow-ember"
                            : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-foreground/70">{RIR_HINTS[curRir]}</p>
                {showRirInfo && (
                  <p className="mt-2 rounded-lg bg-secondary/30 px-2.5 py-2 text-[11px] leading-snug text-muted-foreground">
                    RIR (reps in reserve) é a sua estimativa de quantas repetições a mais você
                    conseguiria fazer com boa forma antes de falhar. Quanto mais perto de 0, mais
                    perto da falha — é assim que o app sabe o quão pesada cada série realmente foi.
                  </p>
                )}
              </div>
            )}

            {/* Seletor tipo de série (active) */}
            {phase === "active" && (
              <div
                data-no-swipe
                className="mb-3 flex gap-1.5 overflow-x-auto scrollbar-none pb-0.5"
              >
                {SERIE_TYPES.map(({ value, label, color }) => (
                  <button
                    key={value}
                    onClick={() => setCurSerieType(value)}
                    className={`flex-shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition-all ${
                      curSerieType === value
                        ? color
                        : "border-border bg-secondary/40 text-muted-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Cards de séries */}
            <div className="space-y-2">
              {Array.from({ length: totalSeries }).map((_, i) => {
                const done = i < seriesLog.length;
                const active = !done && i === serieIdx;
                const log = done ? seriesLog[i] : null;
                const plan = current?.perSeriePlan?.[i];
                const targetReps = plan?.reps ?? current?.reps ?? 0;
                const targetCargaEffective = plan?.carga ?? current?.carga ?? 0;
                const targetCarga = ex?.usesBodyWeight
                  ? offsetFromLoad(targetCargaEffective, profile.weight, ex)
                  : targetCargaEffective;
                const targetTime = plan?.duracaoSec ?? curTimeTarget;
                const isEditing = editingSerieIdx === i;
                const typeInfo = log ? serieTypeInfo(log.type) : null;
                const isExtra = i >= (current?.series ?? 0);

                return (
                  <div
                    key={i}
                    className={`flex flex-col gap-0 rounded-xl border overflow-hidden transition ${
                      active
                        ? "border-primary bg-primary/5"
                        : done
                          ? "border-success/30 bg-success/5"
                          : "border-border bg-card"
                    }`}
                  >
                    <div className="flex items-center gap-3 px-4 py-3">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold flex-shrink-0 ${
                          done
                            ? "bg-success text-success-foreground"
                            : active
                              ? "bg-primary text-primary-foreground"
                              : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {done ? "✓" : i + 1}
                      </span>
                      <div className="flex-1 text-sm min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="font-medium">
                            Série {i + 1}
                            {isExtra ? " (extra)" : ""}
                          </p>
                          {done && typeInfo && typeInfo.value !== "normal" && (
                            <span
                              className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${typeInfo.color}`}
                            >
                              {typeInfo.label}
                            </span>
                          )}
                          {done && log?.edited && (
                            <span className="text-[9px] text-muted-foreground italic">editado</span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {done && log
                            ? isEditing
                              ? null
                              : mode === "tempo"
                                ? `${fmtTime(log.sec)} · RIR ${log.rir}`
                                : `${log.reps} reps · ${fmtLoad(offsetFromLoad(log.carga, profile.weight, ex), ex)} · RIR ${log.rir}`
                            : mode === "tempo"
                              ? `${fmtTime(targetTime)}`
                              : mode === "reps"
                                ? `${targetReps} reps`
                                : mode === "carga"
                                  ? fmtLoad(targetCarga, ex)
                                  : `${targetReps} reps · ${fmtLoad(targetCarga, ex)}`}
                        </p>
                      </div>

                      {/* Botão editar série concluída */}
                      {done && !isEditing && (
                        <button
                          onClick={() => setEditingSerieIdx(i)}
                          aria-label="Editar série"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground/60 active:scale-90"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}

                      {/* Apagar série — vale pra série válida também (não só
                          extra), pra poder corrigir uma série registrada
                          errada. Só enquanto o exercício ainda não foi
                          persistido (ver removeSerie). Some assim que o
                          usuário avança pro próximo exercício. */}
                      {(done || isExtra) &&
                        !active &&
                        !isEditing &&
                        (phase === "active" || phase === "rest_serie") && (
                          <button
                            onClick={() => removeSerie(i)}
                            aria-label={isExtra ? "Apagar série extra" : "Apagar série"}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-destructive/70 active:scale-90"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}

                      {/* Steppers só no card ativo */}
                      {active && phase !== "prep" && (
                        <div className="flex items-center gap-1.5">
                          {mode !== "tempo" && mode !== "carga" && (
                            <Stepper value={curReps} setValue={setCurReps} suffix="r" />
                          )}
                          {mode !== "tempo" && mode !== "reps" && (
                            <Stepper
                              value={curCarga}
                              setValue={setCurCarga}
                              values={
                                ex?.supportsAssistance ? ASSISTANCE_WEIGHT_STEPS : WEIGHT_STEPS
                              }
                              suffix={ex?.usesBodyWeight ? "extra" : "kg"}
                            />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Inline edit de série concluída */}
                    {done && isEditing && log && (
                      <div className="border-t border-border/60 bg-background/40 px-4 py-3 space-y-3">
                        {mode !== "tempo" && (
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-muted-foreground w-16">Reps</span>
                            <Stepper
                              value={log.reps}
                              setValue={(v) => updateSerieLog(i, { reps: v })}
                              suffix="r"
                            />
                          </div>
                        )}
                        {mode !== "tempo" && mode !== "reps" && (
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-muted-foreground w-16">
                              {loadFieldLabel(ex)}
                            </span>
                            <Stepper
                              value={offsetFromLoad(log.carga, profile.weight, ex)}
                              setValue={(v) =>
                                updateSerieLog(i, { carga: effectiveLoad(profile.weight, ex, v) })
                              }
                              values={
                                ex?.supportsAssistance ? ASSISTANCE_WEIGHT_STEPS : WEIGHT_STEPS
                              }
                              suffix={ex?.usesBodyWeight ? "extra" : "kg"}
                            />
                          </div>
                        )}
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-muted-foreground w-16">RIR</span>
                          <div className="flex gap-1">
                            {[0, 1, 2, 3, 4].map((v) => (
                              <button
                                key={v}
                                onClick={() => updateSerieLog(i, { rir: v })}
                                className={`h-7 w-7 rounded-lg text-xs font-semibold ${
                                  log.rir === v
                                    ? "bg-ember text-primary-foreground"
                                    : "bg-secondary text-muted-foreground"
                                }`}
                              >
                                {v}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-muted-foreground w-16">Tipo</span>
                          <div className="flex flex-wrap gap-1">
                            {SERIE_TYPES.map(({ value, label, color }) => (
                              <button
                                key={value}
                                onClick={() => updateSerieLog(i, { type: value })}
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                  log.type === value
                                    ? color
                                    : "border-border bg-secondary/40 text-muted-foreground"
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <button
                          onClick={() => setEditingSerieIdx(null)}
                          className="w-full rounded-lg bg-secondary py-1.5 text-xs font-medium text-foreground"
                        >
                          Feito
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Botão adicionar série extra — só enquanto o exercício ainda
                  não foi persistido (mesma janela de removeSerie). Fora
                  disso (rest_exercise/done/prep) a série extra criada nunca
                  teria como ser executada — ficava uma série "fantasma" que
                  parecia ativa mas travada, sem botão "Concluir série"
                  disponível pra ela. */}
              {(phase === "active" || phase === "rest_serie") && (
                <button
                  onClick={() => setExtraSeries((n) => n + 1)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border py-2.5 text-xs text-muted-foreground active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5" /> Adicionar série
                </button>
              )}
            </div>

            {/* Próximos exercícios — arrastáveis pra reordenar a fila
                (não mexe no exercício atual nem nos já concluídos, ver
                `reorderUpcoming`). */}
            {(() => {
              const upcoming = queue.slice(plannedIdx + 1);
              if (upcoming.length === 0) return null;
              return (
                <div className="mt-5">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold mb-2">
                    Próximos exercícios{" "}
                    <span className="normal-case text-muted-foreground/70">
                      · segure <GripVertical className="inline h-3 w-3" /> para reordenar
                    </span>
                  </p>
                  <ul className="space-y-2">
                    {upcoming.map((item, i) => {
                      const uEx = findExercise(item.exerciseId);
                      return (
                        <li
                          key={item.id ?? `${item.exerciseId}-${i}`}
                          data-drag-item
                          className="flex items-center gap-3 rounded-xl border border-border bg-card/60 px-3 py-2"
                        >
                          <div className="h-12 w-12 overflow-hidden rounded-lg bg-secondary/40 flex-shrink-0">
                            <ExerciseAnimation
                              exerciseId={item.exerciseId}
                              className="h-full w-full"
                              fallbackLabel={uEx?.group?.slice(0, 3)}
                              paused
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{uEx?.name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {item.series} séries · {uEx?.group}
                            </p>
                          </div>
                          <div
                            data-no-swipe
                            className="flex h-8 w-8 flex-shrink-0 items-center justify-center touch-none cursor-grab active:cursor-grabbing"
                            {...getDragHandlers(i, upcoming.length)}
                            aria-label="Segurar para reordenar"
                          >
                            <GripVertical className="h-4 w-4 text-muted-foreground/40" />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })()}
          </>
        )}
      </div>

      {/* Barra inferior fixa */}
      <div
        className="fixed inset-x-0 bottom-0 border-t border-border bg-card/95 backdrop-blur"
        style={{ paddingBottom: "max(env(safe-area-inset-bottom), 0.5rem)" }}
      >
        {/* Progresso global */}
        <div className="h-1 w-full bg-secondary">
          <div
            className="h-full bg-ember transition-all duration-500"
            style={{ width: `${globalPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between px-3 py-3 gap-3">
          {/* Pause/Play */}
          <button
            onClick={() => setPaused((s) => !s)}
            aria-label={paused ? "Retomar" : "Pausar"}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95"
          >
            {paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
          </button>

          {/* Centro: número grande + label */}
          <div className="flex-1 text-center">
            <p
              className={`font-display tabular-nums leading-none ${phase === "prep" ? "text-5xl text-primary" : "text-3xl"}`}
            >
              {bottomCenter.big}
            </p>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">
              {bottomCenter.label} · total {fmtTime(totalElapsed)}
            </p>
          </div>

          {/* Pular descanso de série (apenas rest_serie) */}
          {phase === "rest_serie" && (
            <button
              onClick={skipRest}
              aria-label="Pular descanso"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          )}

          {/* Ação principal */}
          {bottomAction && (
            <button
              onClick={bottomAction.onClick}
              className="flex h-12 min-w-[120px] items-center justify-center rounded-full bg-ember px-5 text-sm font-semibold text-primary-foreground shadow-ember active:scale-95"
            >
              {bottomAction.label}
            </button>
          )}
        </div>
      </div>

      {menuOpen && <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />}
    </div>
  );
}

// ─── Subcomponentes ───────────────────────────────────────────────────────────
// Pesos disponíveis na academia: 0, depois incrementos de 1 até 10,
// de 2 em 2 até 100, de 10 em 10 até 200 e de 20 em 20 até 300 (leg press,
// hack squat e outras máquinas de carga alta passam de 100kg facilmente —
// a lista precisa cobrir isso ou o stepper trava no maior valor listado).
// Se o usuário digitou um valor fora da lista (via input direto), o stepper
// sobe/desce para o vizinho mais próximo da lista.
const WEIGHT_STEPS = [
  0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 16, 18, 20, 22, 24, 25, 26, 28, 30, 32, 34, 35, 36, 38,
  40, 42, 44, 45, 46, 48, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 110, 120, 130, 140, 150, 160,
  170, 180, 190, 200, 220, 240, 260, 280, 300,
];
// Espelho de WEIGHT_STEPS para o lado negativo — usado no peso extra de
// exercícios de peso corporal que suportam assistência (negativo = kg
// "removidos" via elástico/máquina assistida).
const ASSISTANCE_WEIGHT_STEPS = [
  ...WEIGHT_STEPS.slice(1)
    .reverse()
    .map((v) => -v),
  ...WEIGHT_STEPS,
];

function Stepper({
  value,
  setValue,
  step,
  values,
  suffix,
}: {
  value: number;
  setValue: (n: number) => void;
  /** Passo fixo para decrementar/incrementar (ex: reps). Ignorado se `values` fornecido. */
  step?: number;
  /** Lista discreta de valores possíveis (ex: pesos da academia). */
  values?: number[];
  suffix: string;
}) {
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/\.?0+$/, ""));

  const decrement = () => {
    if (values) {
      // Encontra o maior valor da lista estritamente menor que o atual
      const prev = [...values].reverse().find((v) => v < value);
      if (prev !== undefined) setValue(prev);
      else setValue(values[0]); // já está no mínimo
    } else {
      setValue(Math.max(0, value - (step ?? 1)));
    }
  };

  const increment = () => {
    if (values) {
      // Encontra o menor valor da lista estritamente maior que o atual
      const next = values.find((v) => v > value);
      if (next !== undefined) setValue(next);
      // se já está no máximo, fica parado
    } else {
      setValue(value + (step ?? 1));
    }
  };

  return (
    <div className="flex items-center gap-0.5 rounded-lg bg-secondary/60 px-1 py-0.5">
      <button
        onClick={decrement}
        className="h-7 w-7 text-base text-muted-foreground active:scale-90"
      >
        −
      </button>
      <span className="min-w-[44px] text-center text-xs font-semibold tabular-nums">
        {fmt(value)}
        <span className="text-[9px] text-muted-foreground ml-0.5">{suffix}</span>
      </span>
      <button
        onClick={increment}
        className="h-7 w-7 text-base text-muted-foreground active:scale-90"
      >
        +
      </button>
    </div>
  );
}

function StatsView({
  totalElapsed,
  completedSeriesAll,
  totalSeriesAll,
  sessionBuffer,
  liveSeries,
}: {
  totalElapsed: number;
  completedSeriesAll: number;
  totalSeriesAll: number;
  sessionBuffer: SessionBufferEntry[];
  /** Séries já concluídas do exercício em andamento — ainda não entraram em
   * `sessionBuffer` (só é persistido quando a ÚLTIMA série do exercício
   * termina), mas já representam carga real levantada. Sem isso o volume
   * fica parado em 0 até o primeiro exercício inteiro terminar. */
  liveSeries: SerieLog[];
}) {
  const persistedKg = sessionBuffer.reduce((a, b) => a + b.carga * b.reps * b.series, 0);
  const liveKg = liveSeries.reduce((a, l) => a + l.carga * l.reps, 0);
  const totalKg = persistedKg + liveKg;
  const volumeLabel =
    totalKg < 1000 ? `${Math.round(totalKg)}kg` : `${(totalKg / 1000).toFixed(1)}t`;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Tempo" value={fmtTime(totalElapsed)} />
        <Stat label="Séries" value={`${completedSeriesAll}/${totalSeriesAll}`} />
        <Stat label="Volume" value={volumeLabel} />
      </div>
      <div className="rounded-2xl border border-border bg-card p-3">
        <p className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground mb-2">
          Exercícios concluídos
        </p>
        {sessionBuffer.length === 0 ? (
          <p className="text-xs text-muted-foreground italic">Nenhum ainda — continue treinando!</p>
        ) : (
          <ul className="space-y-1">
            {sessionBuffer.map((b, i) => {
              const ex = findExercise(b.exerciseId);
              return (
                <li key={i} className="flex items-center justify-between text-xs">
                  <span className="truncate">{ex?.name ?? b.exerciseId}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {b.series}×{b.reps} @ {b.carga}kg
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3 text-center">
      <p className="text-lg font-display leading-none">{value}</p>
      <p className="text-[9px] uppercase tracking-wider text-muted-foreground mt-1">{label}</p>
    </div>
  );
}
