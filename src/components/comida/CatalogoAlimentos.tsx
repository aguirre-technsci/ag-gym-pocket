import { useState } from "react";
import {
  Food,
  MICRO_DEFS,
  MicroKey,
  Micros,
  addCustomFood,
  baseFoods,
  isBaseFood,
  removeFood,
  updateFood,
  useFoods,
} from "@/lib/today-store";
import {
  Plus,
  X,
  Salad,
  Pencil,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  UtensilsCrossed,
} from "lucide-react";
import { CompositeFoodBuilder } from "./CompositeFoodBuilder";

type FormState = {
  name: string;
  brand: string;
  kcal: string;
  prot: string;
  carb: string;
  gord: string;
  micros: Partial<Record<MicroKey, string>>;
};

const toForm = (f?: Food): FormState => ({
  name: f?.name ?? "",
  brand: f?.brand ?? "",
  kcal: f ? String(f.kcal) : "",
  prot: f ? String(f.prot) : "",
  carb: f ? String(f.carb) : "",
  gord: f ? String(f.gord) : "",
  micros: Object.fromEntries(
    MICRO_DEFS.map((d) => [d.key, f?.micros?.[d.key] != null ? String(f.micros![d.key]) : ""]),
  ) as Partial<Record<MicroKey, string>>,
});

function FoodForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: Food;
  onSubmit: (f: Omit<Food, "id" | "custom">) => void;
  onCancel: () => void;
}) {
  const [s, setS] = useState<FormState>(toForm(initial));
  const [showMicros, setShowMicros] = useState(false);

  const submit = () => {
    if (!s.name.trim()) return;
    const micros: Micros = {};
    for (const def of MICRO_DEFS) {
      const v = s.micros[def.key];
      if (v != null && v !== "") {
        const n = parseFloat(v);
        if (!Number.isNaN(n)) micros[def.key] = n;
      }
    }
    onSubmit({
      name: s.name.trim(),
      brand: s.brand.trim() || undefined,
      kcal: parseFloat(s.kcal) || 0,
      prot: parseFloat(s.prot) || 0,
      carb: parseFloat(s.carb) || 0,
      gord: parseFloat(s.gord) || 0,
      micros: Object.keys(micros).length ? micros : undefined,
    });
  };

  return (
    <div className="rounded-xl border border-primary/40 bg-secondary/40 p-3 space-y-2">
      <input
        value={s.name}
        onChange={(e) => setS({ ...s, name: e.target.value })}
        placeholder="Nome do alimento"
        className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm"
      />
      <input
        value={s.brand}
        onChange={(e) => setS({ ...s, brand: e.target.value })}
        placeholder="Marca ou forma de preparo (opcional)"
        className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-muted-foreground"
      />
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">macros / 100g</p>
      <div className="grid grid-cols-4 gap-2">
        {(
          [
            ["kcal", "Kcal"],
            ["prot", "Prot"],
            ["carb", "Carb"],
            ["gord", "Gord"],
          ] as const
        ).map(([k, lbl]) => (
          <label key={k} className="text-[9px] uppercase tracking-wider text-muted-foreground">
            {lbl}
            <input
              type="number"
              inputMode="decimal"
              value={s[k]}
              onChange={(e) => setS({ ...s, [k]: e.target.value })}
              className="mt-0.5 w-full rounded bg-background border border-border px-2 py-1.5 text-sm"
            />
          </label>
        ))}
      </div>

      <button
        type="button"
        onClick={() => setShowMicros((v) => !v)}
        className="flex w-full items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium"
      >
        <span>Vitaminas & minerais (opcional)</span>
        {showMicros ? (
          <ChevronUp className="h-3.5 w-3.5" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5" />
        )}
      </button>

      {showMicros && (
        <div className="grid grid-cols-3 gap-2">
          {MICRO_DEFS.map((def) => (
            <label
              key={def.key}
              className="text-[9px] uppercase tracking-wider text-muted-foreground"
            >
              {def.label} <span className="lowercase text-muted-foreground/70">({def.unit})</span>
              <input
                type="number"
                inputMode="decimal"
                value={s.micros[def.key] ?? ""}
                onChange={(e) => setS({ ...s, micros: { ...s.micros, [def.key]: e.target.value } })}
                className="mt-0.5 w-full rounded bg-background border border-border px-2 py-1.5 text-xs"
              />
            </label>
          ))}
        </div>
      )}

      <div className="flex gap-2 pt-1">
        <button
          onClick={submit}
          className="flex-1 rounded-lg bg-ember px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-ember"
        >
          {initial ? "Salvar" : "Adicionar alimento"}
        </button>
        <button onClick={onCancel} className="rounded-lg border border-border px-3 py-1.5 text-xs">
          Cancelar
        </button>
      </div>
    </div>
  );
}

function microSummary(f: Food) {
  if (!f.micros) return null;
  const keys = Object.keys(f.micros) as MicroKey[];
  if (keys.length === 0) return null;
  const top = keys.slice(0, 4).map((k) => {
    const def = MICRO_DEFS.find((d) => d.key === k);
    if (!def) return "";
    const v = f.micros![k];
    return `${def.label} ${Math.round((v ?? 0) * 10) / 10}${def.unit}`;
  });
  return top.join(" · ") + (keys.length > 4 ? ` · +${keys.length - 4}` : "");
}

export function CatalogoAlimentos() {
  const foods = useFoods();
  const [adding, setAdding] = useState(false);
  const [addingComposite, setAddingComposite] = useState<"shake" | "prato" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const filtered = foods.filter((f) => f.name.toLowerCase().includes(q.toLowerCase()));
  const customCount = foods.length - baseFoods.length;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember shadow-ember">
          <Salad className="h-5 w-5 text-primary-foreground" />
        </span>
        <div>
          <h2 className="font-display text-2xl leading-none">Catálogo</h2>
          <p className="text-[11px] text-muted-foreground mt-1">
            {foods.length} alimentos · {customCount} customizados
          </p>
        </div>
      </header>

      {/* Ações — linha própria, cheia largura (3 botões não cabem ao lado do título em telas estreitas) */}
      {!adding && !addingComposite && (
        <div className="mb-3 flex gap-1.5">
          <button
            onClick={() => setAddingComposite("shake")}
            className="flex h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-secondary border border-border text-xs font-semibold text-foreground active:scale-95"
          >
            <FlaskConical className="h-3.5 w-3.5 text-primary" /> Shake
          </button>
          <button
            onClick={() => setAddingComposite("prato")}
            className="flex h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-secondary border border-border text-xs font-semibold text-foreground active:scale-95"
          >
            <UtensilsCrossed className="h-3.5 w-3.5 text-primary" /> Prato
          </button>
          <button
            onClick={() => setAdding(true)}
            className="flex h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-ember text-xs font-semibold text-primary-foreground shadow-ember active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" /> Novo
          </button>
        </div>
      )}

      {addingComposite && (
        <div className="mb-3">
          <CompositeFoodBuilder kind={addingComposite} onClose={() => setAddingComposite(null)} />
        </div>
      )}

      {adding && (
        <div className="mb-3">
          <FoodForm
            onSubmit={(f) => {
              addCustomFood(f);
              setAdding(false);
            }}
            onCancel={() => setAdding(false)}
          />
        </div>
      )}

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar alimento..."
        className="mb-3 w-full rounded-lg bg-background border border-border px-3 py-2 text-sm"
      />

      <ul className="space-y-1.5">
        {filtered.map((f) => {
          const base = isBaseFood(f.id);
          const micro = microSummary(f);
          return (
            <li key={f.id}>
              <div className="flex items-center justify-between rounded-xl border border-border bg-secondary/30 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium flex items-center gap-1.5">
                    {f.kind === "shake" && (
                      <FlaskConical className="h-3 w-3 text-primary shrink-0" />
                    )}
                    {f.kind === "prato" && (
                      <UtensilsCrossed className="h-3 w-3 text-primary shrink-0" />
                    )}
                    {f.name}
                    {f.brand && (
                      <span className="text-[9px] uppercase tracking-wider rounded bg-secondary text-muted-foreground px-1.5 py-0.5 shrink-0">
                        {f.brand}
                      </span>
                    )}
                    {f.custom && !f.brand && (
                      <span className="text-[9px] uppercase tracking-wider rounded bg-primary/15 text-primary px-1.5 py-0.5">
                        seu
                      </span>
                    )}
                    {base && (
                      <span className="text-[9px] uppercase tracking-wider rounded bg-secondary text-muted-foreground px-1.5 py-0.5">
                        padrão
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {Math.round(f.kcal)} kcal · {f.prot}P · {f.carb}C · {f.gord}G / 100g
                  </p>
                  {micro && (
                    <p className="text-[10px] text-muted-foreground/80 mt-0.5 truncate">{micro}</p>
                  )}
                </div>
                <div className="ml-2 flex gap-1">
                  <button
                    onClick={() => setEditingId(editingId === f.id ? null : f.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:text-primary"
                    aria-label="Editar"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => removeFood(f.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive"
                    aria-label={base ? "Restaurar padrão" : "Remover"}
                    title={base ? "Restaurar padrão" : "Remover"}
                  >
                    {base ? <RotateCcw className="h-3.5 w-3.5" /> : <X className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              {editingId === f.id && (
                <div className="mt-2">
                  <FoodForm
                    initial={f}
                    onSubmit={(payload) => {
                      updateFood(f.id, payload);
                      setEditingId(null);
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                </div>
              )}
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="text-xs text-muted-foreground italic">Nenhum alimento encontrado.</li>
        )}
      </ul>
    </section>
  );
}
