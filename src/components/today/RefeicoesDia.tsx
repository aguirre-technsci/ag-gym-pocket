import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Coffee,
  Apple,
  Utensils,
  Sandwich,
  Cookie,
  Plus,
  X,
  ChevronRight,
  Search,
  ArrowRight,
  Pencil,
  Check,
  ChevronLeft,
  CalendarDays,
} from "lucide-react";
import {
  MEAL_LABELS,
  MEAL_ORDER,
  type MealKey,
  type MealEntry,
  addMeal,
  findFood,
  macrosOf,
  removeMeal,
  updateMeal,
  sumMacros,
  todayStr,
  useFoods,
  useMeals,
} from "@/lib/today-store";

const ICONS: Record<MealKey, React.ComponentType<{ className?: string }>> = {
  cafe: Coffee,
  lanche_m: Apple,
  almoco: Utensils,
  lanche_t: Sandwich,
  jantar: Utensils,
  ceia: Cookie,
};

const MEAL_TIMES: Record<MealKey, string> = {
  cafe: "6h–9h",
  lanche_m: "9h–11h",
  almoco: "12h–14h",
  lanche_t: "15h–17h",
  jantar: "18h–21h",
  ceia: "21h+",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function dateLabel(iso: string): string {
  const today = todayStr();
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  if (iso === today) return "Hoje";
  if (iso === yesterday) return "Ontem";
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

function isoOffset(iso: string, days: number): string {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// ─── Edit entry inline ────────────────────────────────────────────────────────
function EditEntry({ entry, onDone }: { entry: MealEntry; onDone: () => void }) {
  const foods = useFoods();
  const food = foods.find((f) => f.id === entry.foodId);
  const [grams, setGrams] = useState(String(entry.grams));
  const [foodId, setFoodId] = useState(entry.foodId);
  const [changingFood, setChangingFood] = useState(false);
  const [query, setQuery] = useState("");

  const selectedFood = foods.find((f) => f.id === foodId);
  const g = parseFloat(grams.replace(",", "."));
  const presets = [50, 100, 150, 200];

  const save = () => {
    if (!g || g <= 0) return;
    updateMeal(entry.id, g, foodId !== entry.foodId ? foodId : undefined);
    onDone();
  };

  const filtered = query.trim()
    ? foods.filter((f) => f.name.toLowerCase().includes(query.toLowerCase()))
    : foods;

  if (changingFood) {
    return (
      <div className="rounded-xl border border-primary/30 bg-background overflow-hidden">
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" />
          <input
            autoFocus
            type="text"
            placeholder="Buscar alimento…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <button onClick={() => setChangingFood(false)} className="text-muted-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <ul className="max-h-44 overflow-y-auto divide-y divide-border">
          {filtered.map((f) => (
            <li key={f.id}>
              <button
                onClick={() => {
                  setFoodId(f.id);
                  setChangingFood(false);
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left active:bg-secondary/50"
              >
                <div>
                  <p className="text-sm font-medium">{f.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {f.kcal} kcal · {f.prot}g prot / 100g
                  </p>
                </div>
                {f.id === foodId && <Check className="h-4 w-4 text-primary" />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-primary/30 bg-background p-3 space-y-2.5">
      {/* food name + change */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold">{selectedFood?.name ?? food?.name}</p>
          <p className="text-[11px] text-muted-foreground">
            {selectedFood?.kcal} kcal · {selectedFood?.prot}g prot / 100g
          </p>
        </div>
        <button
          onClick={() => setChangingFood(true)}
          className="text-[11px] text-primary font-medium underline"
        >
          Trocar
        </button>
      </div>

      {/* gram presets */}
      <div className="flex gap-1.5 flex-wrap">
        {presets.map((p) => (
          <button
            key={p}
            onClick={() => setGrams(String(p))}
            className={`rounded-lg px-3 py-1 text-xs font-medium border transition-colors ${
              grams === String(p)
                ? "bg-primary text-primary-foreground border-primary"
                : "border-border bg-secondary/40 text-foreground"
            }`}
          >
            {p}g
          </button>
        ))}
      </div>

      {/* gram input */}
      <input
        type="number"
        inputMode="decimal"
        value={grams}
        onChange={(e) => setGrams(e.target.value)}
        className="w-full rounded-lg bg-secondary border border-border px-3 py-2 text-sm"
        placeholder="gramas"
        autoFocus
      />

      {/* preview */}
      {selectedFood && g > 0 && (
        <p className="text-[11px] text-muted-foreground">
          ≈{" "}
          <span className="text-foreground font-medium">
            {Math.round((selectedFood.kcal * g) / 100)} kcal
          </span>
          {" · "}
          <span className="text-foreground font-medium">
            {Math.round((selectedFood.prot * g) / 100)}g
          </span>{" "}
          prot
        </p>
      )}

      {/* actions */}
      <div className="flex gap-2">
        <button
          onClick={onDone}
          className="flex-1 rounded-lg border border-border px-3 py-2 text-sm"
        >
          Cancelar
        </button>
        <button
          onClick={save}
          className="flex-1 rounded-lg bg-ember px-3 py-2 text-sm font-semibold text-primary-foreground shadow-ember"
        >
          Salvar
        </button>
      </div>
    </div>
  );
}

// ─── Add panel ────────────────────────────────────────────────────────────────
function AddPanel({ meal, date, onClose }: { meal: MealKey; date: string; onClose: () => void }) {
  const foods = useFoods();
  const [query, setQuery] = useState("");
  const [foodId, setFoodId] = useState(foods[0]?.id ?? "");
  const [grams, setGrams] = useState("100");
  const [step, setStep] = useState<"search" | "amount">("search");
  const selectedFood = foods.find((f) => f.id === foodId);
  const presetGrams = [50, 100, 150, 200];

  const filtered = query.trim()
    ? foods.filter((f) => f.name.toLowerCase().includes(query.toLowerCase()))
    : foods;

  const submit = () => {
    const g = parseFloat(grams.replace(",", "."));
    if (!g || g <= 0 || !foodId) return;
    addMeal(meal, foodId, g, date);
    onClose();
  };

  return (
    <div className="mt-2 rounded-xl border border-primary/30 bg-background overflow-hidden">
      {step === "search" ? (
        <>
          <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <input
              autoFocus
              type="text"
              placeholder="Buscar alimento…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ul className="max-h-48 overflow-y-auto divide-y divide-border">
            {filtered.length === 0 && (
              <li className="px-3 py-3 text-xs text-muted-foreground italic">
                Nenhum alimento encontrado.
              </li>
            )}
            {filtered.map((f) => (
              <li key={f.id}>
                <button
                  onClick={() => {
                    setFoodId(f.id);
                    setStep("amount");
                  }}
                  className="flex w-full items-center justify-between px-3 py-2.5 text-left active:bg-secondary/50"
                >
                  <div>
                    <p className="text-sm font-medium">{f.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {f.kcal} kcal · {f.prot}g prot / 100g
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
          <div className="border-t border-border px-3 py-2">
            <Link
              to="/nutricao"
              className="flex items-center gap-1.5 text-[11px] text-primary font-medium"
            >
              <Plus className="h-3.5 w-3.5" />
              Cadastrar novo alimento
              <ArrowRight className="h-3 w-3 ml-auto" />
            </Link>
          </div>
        </>
      ) : (
        <div className="p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold">{selectedFood?.name}</p>
              <p className="text-[11px] text-muted-foreground">
                {selectedFood?.kcal} kcal · {selectedFood?.prot}g prot / 100g
              </p>
            </div>
            <button
              onClick={() => setStep("search")}
              className="text-[11px] text-primary underline"
            >
              Trocar
            </button>
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {presetGrams.map((g) => (
              <button
                key={g}
                onClick={() => setGrams(String(g))}
                className={`rounded-lg px-3 py-1 text-xs font-medium border transition-colors ${
                  grams === String(g)
                    ? "bg-primary text-primary-foreground border-primary"
                    : "border-border bg-secondary/40"
                }`}
              >
                {g}g
              </button>
            ))}
          </div>
          <input
            type="number"
            inputMode="decimal"
            value={grams}
            onChange={(e) => setGrams(e.target.value)}
            className="w-full rounded-lg bg-secondary border border-border px-3 py-2 text-sm"
            placeholder="gramas"
          />
          {selectedFood && parseFloat(grams) > 0 && (
            <p className="text-[11px] text-muted-foreground">
              ≈{" "}
              <span className="text-foreground font-medium">
                {Math.round((selectedFood.kcal * parseFloat(grams)) / 100)} kcal
              </span>
              {" · "}
              <span className="text-foreground font-medium">
                {Math.round((selectedFood.prot * parseFloat(grams)) / 100)}g
              </span>{" "}
              prot
            </p>
          )}
          <div className="flex gap-2">
            <button
              onClick={() => setStep("search")}
              className="flex-1 rounded-lg border border-border px-3 py-2 text-sm"
            >
              Voltar
            </button>
            <button
              onClick={submit}
              className="flex-1 rounded-lg bg-ember px-3 py-2 text-sm font-semibold text-primary-foreground shadow-ember"
            >
              Adicionar
            </button>
          </div>
        </div>
      )}
      <div className="border-t border-border">
        <button
          onClick={onClose}
          className="flex w-full items-center justify-center gap-1.5 py-2 text-xs text-muted-foreground"
        >
          <X className="h-3.5 w-3.5" /> Cancelar
        </button>
      </div>
    </div>
  );
}

// ─── Meal slot ────────────────────────────────────────────────────────────────
function MealSlot({ meal, date, isLast }: { meal: MealKey; date: string; isLast: boolean }) {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const allMeals = useMeals();
  const entries = allMeals.filter((m) => m.date === date && m.meal === meal);
  const totals = sumMacros(entries);
  const hasItems = entries.length > 0;
  const Icon = ICONS[meal];

  return (
    <div className={`${!isLast ? "border-b border-border" : ""}`}>
      {/* Slot header row */}
      <button
        onClick={() => {
          setOpen((s) => !s);
          setEditingId(null);
        }}
        className="flex w-full items-center gap-3 px-4 py-3 active:bg-secondary/30 transition-colors"
      >
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            hasItems ? "bg-ember shadow-ember" : "bg-secondary/50 border border-border"
          }`}
        >
          <Icon
            className={`h-4 w-4 ${hasItems ? "text-primary-foreground" : "text-muted-foreground"}`}
          />
        </span>
        <div className="flex-1 min-w-0 text-left">
          <p className="text-sm font-medium leading-none">{MEAL_LABELS[meal]}</p>
          {hasItems ? (
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {Math.round(totals.kcal)} kcal · {Math.round(totals.prot)}g prot
              {entries.length > 1 && ` · ${entries.length} itens`}
            </p>
          ) : (
            <p className="text-[11px] text-muted-foreground/50 mt-0.5">
              {MEAL_TIMES[meal]} · vazio
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {hasItems && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
          <Plus
            className={`h-4 w-4 transition-transform ${open ? "rotate-45 text-primary" : "text-muted-foreground"}`}
          />
        </div>
      </button>

      {/* Chips preview (closed + has items) */}
      {hasItems && !open && (
        <div className="px-4 pb-2 flex flex-wrap gap-1.5">
          {entries.map((e) => {
            const f = findFood(e.foodId);
            const m = macrosOf(e);
            return (
              <span
                key={e.id}
                className="flex items-center gap-1 rounded-full border border-border bg-secondary/30 px-2 py-0.5 text-[10px]"
              >
                {f?.name} · {Math.round(m.kcal)} kcal
                <button
                  onClick={(ev) => {
                    ev.stopPropagation();
                    removeMeal(e.id);
                  }}
                  className="ml-0.5 text-muted-foreground hover:text-destructive"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {/* Expanded panel */}
      {open && (
        <div className="px-4 pb-3 space-y-1.5">
          {/* Existing entries with edit */}
          {entries.map((e) => {
            const f = findFood(e.foodId);
            const m = macrosOf(e);

            if (editingId === e.id) {
              return (
                <div key={e.id}>
                  <EditEntry entry={e} onDone={() => setEditingId(null)} />
                </div>
              );
            }

            return (
              <div
                key={e.id}
                className="flex items-center justify-between rounded-lg bg-secondary/20 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium truncate">{f?.name}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {e.grams}g · {Math.round(m.kcal)} kcal · {Math.round(m.prot)}g prot
                  </p>
                </div>
                <div className="flex items-center gap-1 ml-2 shrink-0">
                  <button
                    onClick={() => setEditingId(e.id)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:text-primary"
                    title="Editar"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => removeMeal(e.id)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive"
                    title="Remover"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* Add panel */}
          {editingId === null && (
            <AddPanel meal={meal} date={date} onClose={() => setOpen(false)} />
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export function RefeicoesDia() {
  const [date, setDate] = useState(todayStr());
  const allMeals = useMeals();
  const dayMeals = allMeals.filter((m) => m.date === date);
  const totalKcal = Math.round(sumMacros(dayMeals).kcal);
  const totalProt = Math.round(sumMacros(dayMeals).prot);
  const refeicoesCom = MEAL_ORDER.filter((m) => dayMeals.some((e) => e.meal === m)).length;
  const isToday = date === todayStr();

  const goBack = () => setDate(isoOffset(date, -1));
  const goForward = () => {
    if (!isToday) setDate(isoOffset(date, 1));
  };

  return (
    <section className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div>
          <h2 className="font-display text-2xl leading-none">Refeições</h2>
          {totalKcal > 0 ? (
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {totalKcal} kcal · {totalProt}g prot
            </p>
          ) : (
            <p className="text-[11px] text-muted-foreground/50 mt-0.5">Nada registrado</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {refeicoesCom}/{MEAL_ORDER.length}
          </span>
          <Link
            to="/nutricao"
            className="flex items-center gap-1 rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5 text-[11px] font-medium text-foreground active:scale-95 transition"
          >
            Catálogo <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Date navigator */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border bg-secondary/20">
        <button
          onClick={goBack}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground active:scale-95 transition"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <CalendarDays className="h-4 w-4 text-primary" />
          {dateLabel(date)}
          {!isToday && (
            <span className="text-[10px] font-normal text-muted-foreground ml-1">{date}</span>
          )}
        </div>

        <button
          onClick={goForward}
          disabled={isToday}
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
            isToday
              ? "text-muted-foreground/30 cursor-default"
              : "text-muted-foreground hover:text-foreground active:scale-95"
          }`}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Meal slots */}
      {MEAL_ORDER.map((m, i) => (
        <MealSlot key={m} meal={m} date={date} isLast={i === MEAL_ORDER.length - 1} />
      ))}
    </section>
  );
}
