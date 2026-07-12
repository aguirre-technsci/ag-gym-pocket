import { useMemo } from "react";
import { Apple, AlertTriangle, Leaf } from "lucide-react";
import { findFood, useMeals, todayStr, MEAL_LABELS } from "@/lib/today-store";
import type { MealKey } from "@/lib/today-store-types";
import { satietyScore, anvisaWarnings } from "@/domain/nutrition";
import { SectionCard } from "@/components/ui/SectionCard";

const WARNING_LABEL: Record<string, string> = {
  sodio_alto: "Sódio alto",
  acucar_adicionado_alto: "Açúcar adicionado",
  gord_sat_alta: "Gordura saturada",
};

/**
 * Mostra:
 * - Saciedade média ponderada por kcal (Holt 1995 adaptado)
 * - Alertas regulatórios ANVISA RDC 429/2020 nos alimentos do dia
 *
 * Os domínios já calculam — esta UI só consome.
 */
export function QualidadeAlimentar() {
  const meals = useMeals();
  const today = todayStr();

  const data = useMemo(() => {
    const todayMeals = meals.filter((m) => m.date === today);
    if (todayMeals.length === 0) return null;

    // Saciedade ponderada por kcal da refeição
    let satWeighted = 0;
    let kcalTotal = 0;
    const warnFoods: { name: string; warns: string[]; meal: MealKey }[] = [];

    for (const m of todayMeals) {
      const food = findFood(m.foodId);
      if (!food) continue;
      const kcal = (food.kcal * m.grams) / 100;
      if (kcal > 0) {
        satWeighted += satietyScore(food) * kcal;
        kcalTotal += kcal;
      }
      // ANVISA: adapta micros → per100g
      const warns = anvisaWarnings({
        per100g: {
          sodio_mg: food.micros?.sodio_mg,
          // sem dados explícitos de açúcar adicionado / gordura saturada
        },
      });
      if (warns.length > 0) {
        warnFoods.push({ name: food.name, warns, meal: m.meal });
      }
    }

    const sat = kcalTotal > 0 ? Math.round(satWeighted / kcalTotal) : null;
    return { sat, warnFoods };
  }, [meals, today]);

  if (!data) return null;
  if (data.sat === null && data.warnFoods.length === 0) return null;

  return (
    <SectionCard eyebrow="Qualidade da comida hoje" icon={Apple} className="space-y-3">
      {data.sat !== null && (
        <div className="flex items-center justify-between rounded-xl border border-border bg-[color:var(--surface-2)] px-3 py-2">
          <div className="flex items-center gap-2">
            <Leaf className="h-4 w-4 text-[color:var(--state-good)]" />
            <div>
              <p className="text-[11px] font-semibold leading-none">Saciedade média</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                Ponderada por kcal · Holt 1995
              </p>
            </div>
          </div>
          <p
            className={`font-display text-2xl leading-none tabular-nums ${
              data.sat >= 60
                ? "text-[color:var(--state-good)]"
                : data.sat >= 40
                  ? "text-[color:var(--state-warn)]"
                  : "text-[color:var(--state-alert)]"
            }`}
          >
            {data.sat}
            <span className="text-[10px] text-muted-foreground ml-0.5">/100</span>
          </p>
        </div>
      )}

      {data.warnFoods.length > 0 && (
        <div className="rounded-xl border border-[color:var(--state-warn-bd)] bg-[color:var(--state-warn-bg)] px-3 py-2">
          <div className="flex items-center gap-1.5 mb-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-[color:var(--state-warn)]" />
            <p className="text-[11px] font-semibold text-[color:var(--state-warn)]">
              Alertas ANVISA · {data.warnFoods.length} aliment
              {data.warnFoods.length === 1 ? "o" : "os"}
            </p>
          </div>
          <ul className="space-y-1">
            {data.warnFoods.slice(0, 4).map((w, i) => (
              <li key={i} className="text-[10px] leading-snug">
                <span className="text-foreground font-medium">{w.name}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {MEAL_LABELS[w.meal]?.split(" ")[0]} ·{" "}
                </span>
                <span className="text-[color:var(--state-warn)]">
                  {w.warns.map((x) => WARNING_LABEL[x] ?? x).join(", ")}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-[9px] text-muted-foreground/70 mt-1.5">
            RDC 429/2020 — limiares por 100 g.
          </p>
        </div>
      )}
    </SectionCard>
  );
}
