import { useMemo, useState } from "react";
import {
  usePlan,
  useSessions,
  useProfile,
  todayStr,
  findExercise,
  WEEKDAY_LONG,
} from "@/lib/today-store";
import { CheckCircle2, XCircle, AlertCircle, Dumbbell, ChevronRight } from "lucide-react";
import { TreinoOverview } from "./TreinoOverview";
import { AddExerciseModal } from "./AddExerciseModal";

type Status = "ok" | "parcial" | "nao" | "folga";

function statusColor(s: Status) {
  return {
    ok: "text-state-good",
    parcial: "text-state-warn",
    nao: "text-state-alert",
    folga: "text-muted-foreground",
  }[s];
}

function StatusIcon({ s }: { s: Status }) {
  const cls = `h-4 w-4 ${statusColor(s)}`;
  if (s === "ok") return <CheckCircle2 className={cls} />;
  if (s === "parcial") return <AlertCircle className={cls} />;
  if (s === "nao") return <XCircle className={cls} />;
  return <CheckCircle2 className={`h-4 w-4 text-muted-foreground opacity-40`} />;
}

export function TreinoCheckDia() {
  const plan = usePlan();
  const sessions = useSessions();
  const profile = useProfile();
  const [overview, setOverview] = useState(false);
  const [addingExercise, setAddingExercise] = useState(false);

  const today = new Date().getDay();
  const todayDate = todayStr();

  // Grupos planejados via weeklySchedule (perfil)
  const plannedGroups: string[] = profile.weeklySchedule?.[today]?.groups ?? [];

  // Exercícios planejados via plano semanal (RotinaSemanal)
  const plannedExercises = plan[today] ?? [];

  // Sessões realizadas hoje
  const todaySessions = useMemo(
    () => sessions.filter((s) => s.date === todayDate),
    [sessions, todayDate],
  );

  // Grupos treinados hoje (diretos)
  const trainedGroups = useMemo(() => {
    const groups = new Set<string>();
    for (const s of todaySessions) {
      const ex = findExercise(s.exerciseId);
      if (ex?.group) groups.add(ex.group);
    }
    return groups;
  }, [todaySessions]);

  // --- Status geral do treino ---
  const hasPlan = plannedGroups.length > 0 || plannedExercises.length > 0;
  const hasTrained = todaySessions.length > 0;

  // Evita duplicação: quando existem exercícios planejados, o card TreinoHoje
  // já cobre o CTA + listagem. Este recap só aparece em folgas ou quando o
  // plano é apenas por grupo (sem exercícios específicos).
  if (plannedExercises.length > 0) return null;

  let treinoStatus: Status = "folga";
  if (hasPlan && !hasTrained) treinoStatus = "nao";
  else if (hasPlan && hasTrained) {
    const allGroupsDone = plannedGroups.every((g) => trainedGroups.has(g));
    treinoStatus = allGroupsDone ? "ok" : "parcial";
  } else if (!hasPlan && hasTrained) treinoStatus = "ok";

  // --- Status por grupo planejado ---
  const groupStatus = plannedGroups.map((g) => ({
    group: g,
    done: trainedGroups.has(g),
  }));

  const label = {
    ok: "Treino completo",
    parcial: "Treino parcial",
    nao: "Treino não realizado",
    folga: "Dia de folga",
  }[treinoStatus];

  const subtitle = {
    ok: hasPlan
      ? "Todos os grupos planejados foram treinados"
      : `${todaySessions.length} séries registradas hoje`,
    parcial: `${trainedGroups.size} de ${plannedGroups.length} grupos treinados`,
    nao: `${plannedGroups.length} grupos planejados para hoje`,
    folga: "Nenhum treino planejado para hoje",
  }[treinoStatus];

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
      {overview && (
        <TreinoOverview
          weekday={today}
          workoutName={plannedGroups.join(" + ") || "Treino de hoje"}
          items={plannedExercises}
          profile={profile}
          onBack={() => setOverview(false)}
          onAddExercise={() => setAddingExercise(true)}
        />
      )}
      {addingExercise && (
        <AddExerciseModal weekday={today} onClose={() => setAddingExercise(false)} />
      )}

      <div className="flex items-center gap-2 mb-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10">
          <Dumbbell className="h-4 w-4 text-primary" />
        </span>
        <div>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
            {WEEKDAY_LONG[today]}
          </p>
          <p className="text-sm font-semibold">Check do treino</p>
        </div>
      </div>

      {/* Status geral */}
      {treinoStatus === "nao" ? (
        <button
          onClick={() => setOverview(true)}
          className="flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 mb-3 border-state-alert/30 bg-state-alert/5 active:scale-[0.98] transition-transform text-left"
        >
          <StatusIcon s="nao" />
          <div className="flex-1">
            <p className={`text-sm font-semibold ${statusColor("nao")}`}>{label}</p>
            <p className="text-[10px] text-muted-foreground">{subtitle}</p>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
        </button>
      ) : (
        <div
          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 mb-3 ${
            treinoStatus === "ok"
              ? "border-state-good/30 bg-state-good/5"
              : treinoStatus === "parcial"
                ? "border-state-warn/30 bg-state-warn/5"
                : "border-border bg-secondary/20"
          }`}
        >
          <StatusIcon s={treinoStatus} />
          <div>
            <p className={`text-sm font-semibold ${statusColor(treinoStatus)}`}>{label}</p>
            <p className="text-[10px] text-muted-foreground">{subtitle}</p>
          </div>
        </div>
      )}

      {/* Grupos planejados */}
      {groupStatus.length > 0 && (
        <div className="mb-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5">
            Grupos planejados
          </p>
          <div className="flex flex-wrap gap-1.5">
            {groupStatus.map(({ group, done }) => (
              <span
                key={group}
                className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  done
                    ? "border-state-good/40 bg-state-good/10 text-state-good"
                    : "border-state-alert/30 bg-state-alert/5 text-state-alert"
                }`}
              >
                {done ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                {group}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Séries extras não planejadas */}
      {hasTrained && !hasPlan && (
        <p className="text-[10px] text-muted-foreground">
          {todaySessions.length} séries registradas hoje sem plano pré-definido.
        </p>
      )}
    </div>
  );
}
