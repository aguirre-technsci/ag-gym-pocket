import { useState } from "react";
import {
  MEAL_LABELS,
  MEAL_ORDER,
  MealKey,
  addMeal,
  findFood,
  macrosOf,
  removeMeal,
  sumMacros,
  todayStr,
  useFoods,
  useMeals,
} from "@/lib/today-store";
import { Plus, X, Coffee, Sandwich, Utensils, Apple, Cookie } from "lucide-react";

const ICONS: Record<MealKey, React.ComponentType<{ className?: string }>> = {
  cafe: Coffee,
  lanche_m: Apple,
  almoco: Utensils,
  lanche_t: Sandwich,
  jantar: Utensils,
  ceia: Cookie,
};

function AddRow({ meal, onClose }: { meal: MealKey; onClose: () => void }) {
  const foods = useFoods();
  const [foodId, setFoodId] = useState(foods[0]?.id ?? "");
  const [grams, setGrams] = useState("100");

  const submit = () => {
    const g = parseFloat(grams);
    if (!g || g <= 0 || !foodId) return;
    addMeal(meal, foodId, g);
    onClose();
  };

  return (
    <div className="rounded-xl border border-primary/40 bg-secondary/40 p-3 space-y-2">
      <select
        value={foodId}
        onChange={(e) => setFoodId(e.target.value)}
        className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm"
      >
        {foods.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name} — {f.kcal} kcal/100g
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <input
          type="number"
          inputMode="decimal"
          value={grams}
          onChange={(e) => setGrams(e.target.value)}
          className="flex-1 rounded-lg bg-background border border-border px-3 py-2 text-sm"
          placeholder="gramas"
        />
        <button
          onClick={submit}
          className="rounded-lg bg-ember px-4 py-2 text-sm font-semibold text-primary-foreground shadow-ember"
        >
          Adicionar
        </button>
        <button onClick={onClose} className="rounded-lg border border-border px-3 py-2 text-sm">
          Cancelar
        </button>
      </div>
    </div>
  );
}

function MealBlock({ meal }: { meal: MealKey }) {
  const [adding, setAdding] = useState(false);
  const allMeals = useMeals();
  const today = todayStr();
  const entries = allMeals.filter((m) => m.date === today && m.meal === meal);
  const totals = sumMacros(entries);
  const Icon = ICONS[meal];

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember shadow-ember">
            <Icon className="h-5 w-5 text-primary-foreground" />
          </span>
          <div>
            <h3 className="font-display text-xl leading-none">{MEAL_LABELS[meal]}</h3>
            <p className="text-[11px] text-muted-foreground mt-1">
              {Math.round(totals.kcal)} kcal · {Math.round(totals.prot)}P ·{" "}
              {Math.round(totals.carb)}C · {Math.round(totals.gord)}G
            </p>
          </div>
        </div>
        {!adding && (
          <button
            onClick={() => setAdding(true)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-secondary active:scale-95"
            aria-label="Adicionar"
          >
            <Plus className="h-4 w-4" />
          </button>
        )}
      </header>

      <div className="space-y-2">
        {entries.map((e) => {
          const f = findFood(e.foodId);
          const m = macrosOf(e);
          return (
            <div
              key={e.id}
              className="flex items-center justify-between rounded-xl border border-border bg-secondary/30 p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{f?.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  {e.grams}g · {Math.round(m.kcal)} kcal · {Math.round(m.prot)}g prot
                </p>
              </div>
              <button
                onClick={() => removeMeal(e.id)}
                className="ml-2 flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive"
                aria-label="Remover"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}

        {adding && <AddRow meal={meal} onClose={() => setAdding(false)} />}

        {entries.length === 0 && !adding && (
          <p className="text-xs text-muted-foreground italic">Nada registrado.</p>
        )}
      </div>
    </section>
  );
}

export function Alimentacao() {
  return (
    <div className="space-y-3">
      {MEAL_ORDER.map((m) => (
        <MealBlock key={m} meal={m} />
      ))}
    </div>
  );
}
