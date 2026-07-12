import { useMemo } from "react";
import { Flame, Beef, Dumbbell, Droplet, Utensils } from "lucide-react";
import {
  calcTargets,
  sumMacros,
  useMeals,
  useProfile,
  useSessions,
  useDailyActivity,
  useAllDailyActivity,
  waterTargetFor,
} from "@/lib/today-store";
import { buildDailyFlags, categoryStreaks } from "@/domain/adherence";
import { toneText } from "@/lib/utils";

export function Consistencia() {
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
    // Água: hoje sabemos via store; outros dias usamos meta como neutro.
    const waterByDate: Record<string, number> = {};
    const flags = buildDailyFlags({
      protByDate,
      proteinTarget: targets.prot,
      trainedDates,
      mealsByDate,
      waterByDate,
      waterTarget,
    });
    return categoryStreaks(flags);
  }, [meals, sessions, allAct, targets.prot, waterTarget]);

  const items = [
    { label: "Proteína", icon: Beef, value: streaks.protein, tone: "emerald" },
    { label: "Treino", icon: Dumbbell, value: streaks.training, tone: "primary" },
    { label: "Refeições", icon: Utensils, value: streaks.meals, tone: "amber" },
    { label: "Água", icon: Droplet, value: streaks.water, tone: "sky" },
  ] as const;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2 text-muted-foreground">
        <Flame className="h-3.5 w-3.5 text-primary" />
        <span className="text-[10px] uppercase tracking-widest font-semibold">Sequência atual</span>
      </header>
      <div className="grid grid-cols-2 gap-2">
        {items.map((it) => {
          const Icon = it.icon;
          return (
            <div
              key={it.label}
              className="rounded-xl border border-border bg-secondary/30 px-3 py-2"
            >
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <Icon className={`h-3.5 w-3.5 ${toneText(it.tone)}`} />
                <span className="text-[10px] uppercase tracking-widest font-semibold">
                  {it.label}
                </span>
              </div>
              <p className="font-display text-2xl leading-none mt-0.5">
                {it.value}
                <span className="text-[11px] text-muted-foreground ml-1">dias</span>
              </p>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[10px] text-muted-foreground leading-relaxed">
        Aderência prevê resultados melhor que um único dia perfeito.
      </p>
    </section>
  );
}
