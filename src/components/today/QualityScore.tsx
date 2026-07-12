import { useMemo } from "react";
import { Apple } from "lucide-react";
import {
  calcTargets,
  findFood,
  sumMacros,
  sumMicros,
  todayStr,
  useMeals,
  useProfile,
  useWaterToday,
  useDailyActivity,
  waterTargetFor,
} from "@/lib/today-store";
import { dietQualityScore } from "@/domain/quality";

export function QualityScore() {
  const profile = useProfile();
  const meals = useMeals();
  const water = useWaterToday();
  const act = useDailyActivity();
  const targets = calcTargets(profile);
  const waterTarget = waterTargetFor(profile, act);
  const today = todayStr();

  const breakdown = useMemo(() => {
    const todays = meals.filter((m) => m.date === today);
    const enriched = todays
      .map((m) => {
        const f = findFood(m.foodId);
        return f ? { ...m, food: f } : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
    const macros = sumMacros(todays);
    const micros = sumMicros(todays);
    const fiber = micros.fibra_g ?? 0;
    const fiberRDA = profile.sex === "m" ? 38 : 25;
    return dietQualityScore({
      mealsToday: enriched,
      protConsumed: macros.prot,
      protTarget: targets.prot,
      waterMl: water,
      waterTarget,
      fiberG: fiber,
      fiberRDA,
    });
  }, [meals, today, profile.sex, targets.prot, water, waterTarget]);

  const toneFor = (v: number): string =>
    v >= 80 ? "text-state-good" : v >= 40 ? "text-state-warn" : "text-state-alert";

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Apple className="h-3.5 w-3.5 text-primary" />
          <span className="text-[10px] uppercase tracking-widest font-semibold">Quality Score</span>
        </div>
        <p className={`font-display text-3xl leading-none ${toneFor(breakdown.score)}`}>
          {breakdown.score}
          <span className="text-xs text-muted-foreground">/100</span>
        </p>
      </header>
      <ul className="space-y-1.5">
        {breakdown.components.map((c) => (
          <li key={c.label} className="flex items-center gap-2 text-[11px]">
            <span className="w-24 text-muted-foreground">{c.label}</span>
            <div className="flex-1 h-1.5 rounded-full bg-secondary overflow-hidden">
              <div
                className="h-full bg-primary/70"
                style={{ width: `${c.value}%`, transition: "width 400ms ease" }}
              />
            </div>
            <span className={`w-10 text-right font-semibold ${toneFor(c.value)}`}>{c.value}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[10px] text-muted-foreground leading-relaxed">
        Pondera proteína, água, fibra, frutas, vegetais e ultraprocessados.
      </p>
    </section>
  );
}
