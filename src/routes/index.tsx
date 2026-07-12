import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import {
  calcTargets,
  sumMacros,
  useMeals,
  useProfile,
  useSessions,
  useDailyActivity,
  useAllDailyActivity,
  waterTargetFor,
  useExperienceLevel,
} from "@/lib/today-store";
import { buildDailyFlags, categoryStreaks } from "@/domain/adherence";
import { Flame } from "lucide-react";
import { Faltam } from "@/components/today/Faltam";
import { TreinoHoje } from "@/components/treino/TreinoHoje";
import { TreinoCheckDia } from "@/components/treino/TreinoCheckDia";
import { SugestaoNutricional } from "@/components/today/SugestaoNutricional";
import { QualidadeAlimentar } from "@/components/today/QualidadeAlimentar";
import { DecisionPanel } from "@/components/today/DecisionPanel";
import { HeroStatus } from "@/components/today/HeroStatus";
import { SystemicState } from "@/components/today/SystemicState";
import { CardioStatusCard } from "@/components/cardio/CardioStatusCard";
import { OvertTrainingRiskCard } from "@/components/today/OvertTrainingRiskCard";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Hoje — AG Pocket" }] }),
  component: HojePage,
});

// ─── Streak mini ─────────────────────────────────────────────────────────────
function StreakMini() {
  const profile = useProfile();
  const meals = useMeals();
  const sessions = useSessions();
  const todayAct = useDailyActivity();
  const allAct = useAllDailyActivity();
  const targets = calcTargets(profile);
  const waterTarget = waterTargetFor(profile, todayAct);

  const streaks = useMemo(() => {
    const protByDate: Record<string, number> = {};
    const mealsByDate: Record<string, number> = {};
    meals.forEach((m) => {
      const s = sumMacros([m]);
      protByDate[m.date] = (protByDate[m.date] ?? 0) + s.prot;
      mealsByDate[m.date] = (mealsByDate[m.date] ?? 0) + 1;
    });
    const trainedDates = new Set<string>();
    sessions.forEach((s) => trainedDates.add(s.date));
    Object.values(allAct).forEach((a) => {
      if (a.trained) trainedDates.add(a.date);
    });
    const flags = buildDailyFlags({
      protByDate,
      proteinTarget: targets.prot,
      trainedDates,
      mealsByDate,
      waterByDate: {},
      waterTarget,
    });
    return categoryStreaks(flags);
  }, [meals, sessions, allAct, targets.prot, waterTarget]);

  const best = Math.max(streaks.protein, streaks.training, streaks.meals);
  if (best === 0) return null;

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-card">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ember shadow-ember">
        <Flame className="h-5 w-5 text-primary-foreground" />
      </div>
      <div className="flex-1">
        <p className="text-sm font-semibold leading-none">
          {best} dia{best !== 1 ? "s" : ""} consecutivos
        </p>
        <p className="text-[11px] text-muted-foreground mt-0.5">
          Prot {streaks.protein}d · Treino {streaks.training}d · Refeições {streaks.meals}d
        </p>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
function HojePage() {
  const level = useExperienceLevel();
  const isIniciante = level === "iniciante";
  const isAvancado = level === "avancado";

  return (
    <div className="mx-auto max-w-md px-4 py-4 space-y-3 animate-fade-in">
      {/* 1. Linha-chefe do estado fisiológico */}
      <HeroStatus />

      {/* 2. Check de treino */}
      <TreinoCheckDia />
      <TreinoHoje />

      {/* 3. Check de Alimentação (piso · meta · alta) */}
      <Faltam />

      {/* 4. Como atingir a proteína de hoje */}
      <SugestaoNutricional />

      {/* 5. Estado sistêmico — Readiness · Recovery · Fadiga (intermediário+) */}
      {!isIniciante && <SystemicState />}

      {/* 6. Cardio — proteção cardiovascular (intermediário+) */}
      {!isIniciante && <CardioStatusCard />}

      {/* 7. Decisões do dia (intermediário+) */}
      {!isIniciante && <DecisionPanel />}
      {/* Risco de overtraining — só avançado */}
      {isAvancado && <OvertTrainingRiskCard />}

      {/* Recap qualitativo + motivação */}
      <QualidadeAlimentar />
      <StreakMini />
    </div>
  );
}
