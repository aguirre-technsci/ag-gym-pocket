import { useEffect, useMemo, useState } from "react";
import { Sparkles, CheckCircle2, Circle } from "lucide-react";
import {
  MEAL_LABELS,
  MEAL_ORDER,
  baseFoods,
  calcTargets,
  findFood,
  sumMacros,
  macrosOf,
  todayStr,
  useMeals,
  useProfile,
} from "@/lib/today-store";
import type { MealKey } from "@/lib/today-store-types";
import { proteinDistributionScore } from "@/domain/nutrition";
import { SectionCard } from "@/components/ui/SectionCard";
import { SignalChip } from "@/components/ui/SignalChip";

export function SugestaoNutricional() {
  const profile = useProfile();
  const meals = useMeals();
  const targets = calcTargets(profile);
  const today = todayStr();

  // Distribuição de proteína por refeição (Schoenfeld 2018 — MPS)
  const protDist = useMemo(() => {
    const todays = meals.filter((m) => m.date === today);
    const withProt = todays.map((m) => ({ ...m, protG: macrosOf(m).prot }));
    return proteinDistributionScore({ meals: withProt, weightKg: profile.weight });
  }, [meals, today, profile.weight]);

  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => {
    setHour(new Date().getHours());
    const t = setInterval(() => setHour(new Date().getHours()), 5 * 60_000);
    return () => clearInterval(t);
  }, []);

  const suggestions = useMemo(() => {
    if (hour === null) return null;
    const todays = meals.filter((m) => m.date === today);
    const consumedProt = sumMacros(todays).prot;
    const remaining = Math.max(0, targets.prot - consumedProt);
    if (remaining < 5) return null;

    // Hora típica de cada refeição.
    const MEAL_HOUR: Record<MealKey, number> = {
      cafe: 7,
      lanche_m: 10,
      almoco: 13,
      lanche_t: 16,
      jantar: 20,
      ceia: 22,
    };
    const used = new Set(todays.map((m) => m.meal));
    // Refeições restantes ainda compatíveis com o horário (próximas ou em andamento).
    const upcoming = MEAL_ORDER.filter((m) => !used.has(m))
      .filter((m) => MEAL_HOUR[m] >= hour - 1)
      .slice(0, 3);
    // Fallback: se já passou de tudo, sugere ceia.
    const slots = upcoming.length > 0 ? upcoming : MEAL_ORDER.filter((m) => !used.has(m)).slice(-1);
    if (slots.length === 0) return null;

    // Pesos: refeições principais (almoço/jantar) recebem mais, lanches/ceia menos.
    const WEIGHT: Record<MealKey, number> = {
      cafe: 1,
      lanche_m: 0.6,
      almoco: 1.4,
      lanche_t: 0.6,
      jantar: 1.4,
      ceia: 0.8,
    };
    const totalW = slots.reduce((s, m) => s + WEIGHT[m], 0);
    return slots.map((slot) => {
      const need = Math.round((remaining * WEIGHT[slot]) / totalW);
      const top = [...baseFoods]
        .filter((f) => f.prot >= 15)
        .sort((a, b) => b.prot - a.prot)
        .slice(0, 3);
      const pick = top[0];
      const food = pick ? findFood(pick.id) : undefined;
      const grams = food && food.prot > 0 ? Math.round((need / food.prot) * 100) : 0;
      return {
        slot,
        need,
        foodName: food?.name,
        grams,
        alternatives: top.slice(1).map((f) => f.name),
      };
    });
  }, [meals, today, targets.prot, hour]);

  if (!suggestions && protDist.goodMeals === 0) return null;

  const scoreTone = protDist.score >= 75 ? "good" : protDist.score >= 50 ? "warn" : "alert";

  return (
    <SectionCard eyebrow="Como atingir a proteína hoje" icon={Sparkles} className="space-y-3">
      {/* Distribuição de proteína por refeição (MPS — Schoenfeld 2018) */}
      {protDist.perMeal.length > 0 && (
        <div className="rounded-xl border border-border bg-[color:var(--surface-2)] px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
              Distribuição para síntese muscular
            </p>
            <SignalChip state={scoreTone}>{protDist.score}/100</SignalChip>
          </div>
          <div className="flex flex-wrap gap-1">
            {protDist.perMeal.map((m) => (
              <SignalChip key={m.meal} state={m.reachedThreshold ? "good" : "neutral"}>
                {m.reachedThreshold ? (
                  <CheckCircle2 className="h-2.5 w-2.5" />
                ) : (
                  <Circle className="h-2.5 w-2.5" />
                )}
                {MEAL_LABELS[m.meal as MealKey]?.split(" ")[0]} {m.prot}g
              </SignalChip>
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground">
            Meta: ≥{Math.round(profile.weight * 0.4)}g por refeição · {protDist.goodMeals} de{" "}
            {protDist.perMeal.length} refeições efetivas
          </p>
        </div>
      )}

      {suggestions && (
        <ul className="space-y-2">
          {suggestions.map((s) => (
            <li
              key={s.slot}
              className="rounded-xl border border-border bg-[color:var(--surface-2)] px-3 py-2"
            >
              <div className="flex items-baseline justify-between">
                <p className="font-display text-lg leading-none">{MEAL_LABELS[s.slot]}</p>
                <p className="text-[12px] text-primary font-semibold tabular-nums">
                  +{s.need} g prot
                </p>
              </div>
              {s.foodName && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  ~{s.grams} g de <span className="text-foreground">{s.foodName}</span>
                  {s.alternatives.length > 0 && ` · ou ${s.alternatives.join(" / ")}`}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
