import { useState } from "react";
import { Plus, Minus, Trash2, FlaskConical, UtensilsCrossed } from "lucide-react";
import { useFoods, addCustomFood, findFood } from "@/lib/today-store";
import type { Food } from "@/lib/today-store-types";

type Ingredient = { foodId: string; grams: number };

type CompositeKind = "shake" | "prato";

const KIND_CONFIG: Record<
  CompositeKind,
  {
    icon: typeof FlaskConical;
    title: string;
    defaultName: string;
    namePlaceholder: string;
    saveLabel: string;
    totalLabel: string;
    hint: string;
  }
> = {
  shake: {
    icon: FlaskConical,
    title: "Montar Shake / Vitamina",
    defaultName: "Shake de Vitamina",
    namePlaceholder: "Nome do shake",
    saveLabel: "Salvar Shake",
    totalLabel: "Shake total",
    hint: "Salvo como por 100g • registre {grams}g para contar o shake inteiro",
  },
  prato: {
    icon: UtensilsCrossed,
    title: "Montar Prato",
    defaultName: "Prato",
    namePlaceholder: "Nome do prato",
    saveLabel: "Salvar Prato",
    totalLabel: "Prato total",
    hint: "Salvo como por 100g • registre {grams}g para contar o prato inteiro",
  },
};

function calcMacros(ingredients: Ingredient[]): Pick<Food, "kcal" | "prot" | "carb" | "gord"> {
  let kcal = 0,
    prot = 0,
    carb = 0,
    gord = 0;
  for (const ing of ingredients) {
    const f = findFood(ing.foodId);
    if (!f) continue;
    const k = ing.grams / 100;
    kcal += f.kcal * k;
    prot += f.prot * k;
    carb += f.carb * k;
    gord += f.gord * k;
  }
  return {
    kcal: Math.round(kcal),
    prot: Math.round(prot * 10) / 10,
    carb: Math.round(carb * 10) / 10,
    gord: Math.round(gord * 10) / 10,
  };
}

export function CompositeFoodBuilder({
  kind,
  onClose,
}: {
  kind: CompositeKind;
  onClose: () => void;
}) {
  const cfg = KIND_CONFIG[kind];
  const Icon = cfg.icon;
  const foods = useFoods();
  const [name, setName] = useState(cfg.defaultName);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);

  const filtered = foods
    .filter((f) => f.kind !== kind && f.name.toLowerCase().includes(search.toLowerCase()))
    .slice(0, 8);

  const addIngredient = (foodId: string) => {
    setIngredients((prev) => {
      const exists = prev.find((i) => i.foodId === foodId);
      if (exists) return prev;
      return [...prev, { foodId, grams: 100 }];
    });
    setSearch("");
    setShowSearch(false);
  };

  const updateGrams = (foodId: string, grams: number) => {
    setIngredients((prev) =>
      prev.map((i) => (i.foodId === foodId ? { ...i, grams: Math.max(1, grams) } : i)),
    );
  };

  const removeIngredient = (foodId: string) => {
    setIngredients((prev) => prev.filter((i) => i.foodId !== foodId));
  };

  const macros = calcMacros(ingredients);
  const totalGrams = ingredients.reduce((a, i) => a + i.grams, 0);

  const save = () => {
    if (!name.trim() || ingredients.length === 0) return;
    // Salva como alimento customizado com macros por 100g (proporcionais ao total)
    const factor = totalGrams > 0 ? 100 / totalGrams : 1;
    addCustomFood({
      name: name.trim(),
      kcal: Math.round(macros.kcal * factor),
      prot: Math.round(macros.prot * factor * 10) / 10,
      carb: Math.round(macros.carb * factor * 10) / 10,
      gord: Math.round(macros.gord * factor * 10) / 10,
      kind,
      ingredients,
    });
    onClose();
  };

  return (
    <div className="rounded-xl border border-primary/40 bg-secondary/40 p-3 space-y-3">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-primary shrink-0" />
        <p className="text-sm font-semibold">{cfg.title}</p>
      </div>

      {/* Nome */}
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={cfg.namePlaceholder}
        className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm"
      />

      {/* Ingredientes */}
      {ingredients.length > 0 && (
        <div className="space-y-2">
          {ingredients.map((ing) => {
            const f = findFood(ing.foodId);
            if (!f) return null;
            return (
              <div key={ing.foodId} className="flex items-center gap-2">
                <p className="flex-1 text-xs truncate">{f.name}</p>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => updateGrams(ing.foodId, ing.grams - 10)}
                    className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <input
                    type="number"
                    value={ing.grams}
                    onChange={(e) => updateGrams(ing.foodId, parseInt(e.target.value) || 1)}
                    className="w-14 rounded bg-background border border-border px-1 py-0.5 text-xs text-center"
                  />
                  <span className="text-[10px] text-muted-foreground">g</span>
                  <button
                    onClick={() => updateGrams(ing.foodId, ing.grams + 10)}
                    className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => removeIngredient(ing.foodId)}
                    className="flex h-6 w-6 items-center justify-center rounded text-destructive/70"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Busca ingredientes */}
      <div className="relative">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setShowSearch(true);
          }}
          onFocus={() => setShowSearch(true)}
          placeholder="+ Adicionar ingrediente"
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm"
        />
        {showSearch && search.length > 0 && filtered.length > 0 && (
          <div className="absolute z-10 top-full mt-1 w-full rounded-xl border border-border bg-card shadow-lg overflow-hidden">
            {filtered.map((f) => (
              <button
                key={f.id}
                onClick={() => addIngredient(f.id)}
                className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-secondary/50 active:bg-secondary"
              >
                <span className="truncate">{f.name}</span>
                <span className="text-[10px] text-muted-foreground ml-2 shrink-0">
                  {Math.round(f.kcal)} kcal/100g
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Preview de macros */}
      {ingredients.length > 0 && (
        <div className="rounded-lg bg-background border border-border p-2.5 space-y-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {cfg.totalLabel} ({totalGrams}g)
          </p>
          <div className="flex gap-3 text-xs font-semibold">
            <span>{macros.kcal} kcal</span>
            <span className="text-blue-400">{macros.prot}P</span>
            <span className="text-amber-400">{macros.carb}C</span>
            <span className="text-rose-400">{macros.gord}G</span>
          </div>
          <p className="text-[9px] text-muted-foreground">
            {cfg.hint.replace("{grams}", String(totalGrams))}
          </p>
        </div>
      )}

      {/* Ações */}
      <div className="flex gap-2">
        <button
          onClick={onClose}
          className="flex-1 rounded-xl border border-border py-2 text-xs text-muted-foreground"
        >
          Cancelar
        </button>
        <button
          onClick={save}
          disabled={!name.trim() || ingredients.length === 0}
          className="flex-1 rounded-xl bg-ember py-2 text-xs font-semibold text-primary-foreground disabled:opacity-40"
        >
          {cfg.saveLabel}
        </button>
      </div>
    </div>
  );
}
