import { useState } from "react";
import { Flame, Beef, Droplet, Pill, Minus, Plus } from "lucide-react";
import {
  addCreatine,
  addWater,
  calcTargets,
  calcAdjustedTDEE,
  sumMacros,
  useMeals,
  useProfile,
  useWaterToday,
  useDailyActivity,
  useTodayWorkoutKcal,
  todayStr,
  waterTargetFor,
} from "@/lib/today-store";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toneText } from "@/lib/utils";

type Zone = "red" | "yellow" | "green" | "blue" | "darkred";
type AdjustKey = "water" | "creatine";

export function Faltam() {
  const profile = useProfile();
  const meals = useMeals();
  const water = useWaterToday();
  const act = useDailyActivity();
  const workoutKcal = useTodayWorkoutKcal();
  const targets = calcTargets(profile);
  const waterTarget = waterTargetFor(profile, act);
  const today = todayStr();
  const m = sumMacros(meals.filter((x) => x.date === today));
  const [adjust, setAdjust] = useState<AdjustKey | null>(null);

  // Meta calórica ajustada: TDEE base + treino + cardio
  // Em bulk/manter: o usuário precisa comer mais para cobrir o gasto real do dia.
  // Em cut: não soma o gasto (o déficit é calculado sobre o TDEE total via calcTargets).
  const { tdeeAdjusted, cardioKcal, stepsKcal } = calcAdjustedTDEE({
    tdeeBase: targets.kcal,
    trainKcal: workoutKcal,
    cardioLevel: act.cardio ?? "none",
    weightKg: profile.weight,
    steps: act.steps,
  });
  const adjustedBase = profile.goal === "cut" ? targets.kcal : tdeeAdjusted;
  const kcalTarget = adjustedBase;
  const kcalMax =
    profile.goal === "cut"
      ? targets.max.kcal
      : targets.max.kcal + workoutKcal + cardioKcal + stepsKcal;
  const kcalMin = targets.min.kcal;
  const kcalBonus = tdeeAdjusted - targets.kcal; // para o rótulo

  type Row = {
    icon: typeof Beef;
    label: string;
    consumed: number;
    min: number;
    target: number;
    max: number;
    unit: string;
    tone: "emerald" | "primary" | "sky";
    onToggle?: () => void;
  };
  const creatineConsumed = act.creatineG ?? (act.creatine ? targets.creatine : 0);
  const rows: Row[] = [
    {
      icon: Beef,
      label: "Proteína",
      consumed: Math.round(m.prot),
      min: targets.min.prot,
      target: targets.prot,
      max: targets.max.prot,
      unit: "g",
      tone: "emerald",
    },
    {
      icon: Flame,
      label: (() => {
        const parts = [];
        if (workoutKcal > 0) parts.push(`+${workoutKcal} treino`);
        if (stepsKcal > 0) parts.push(`+${stepsKcal} passos`);
        return parts.length > 0 ? `Calorias (${parts.join(" · ")})` : "Calorias";
      })(),
      consumed: Math.round(m.kcal),
      min: kcalMin,
      target: kcalTarget,
      max: kcalMax,
      unit: "kcal",
      tone: "primary",
    },
    {
      icon: Droplet,
      label: "Água",
      consumed: water,
      min: targets.min.water,
      target: waterTarget,
      max: targets.max.water,
      unit: "ml",
      tone: "sky",
      onToggle: () => setAdjust("water"),
    },
    {
      icon: Pill,
      label: "Creatina",
      consumed: creatineConsumed,
      min: targets.min.creatine,
      target: targets.creatine,
      max: targets.max.creatine,
      unit: "g",
      tone: "primary",
      onToggle: () => setAdjust("creatine"),
    },
  ];

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2 text-muted-foreground">
        <span className="text-[10px] uppercase tracking-widest font-semibold">
          Check de Alimentação — piso · meta · alta
        </span>
      </header>
      <ul className="space-y-2">
        {rows.map((r) => {
          const zone: Zone =
            r.consumed > r.max
              ? "darkred"
              : r.consumed >= r.target
                ? r.consumed > r.target
                  ? "blue"
                  : "green"
                : r.consumed >= r.min
                  ? "yellow"
                  : "red";
          // Real zone: green exactly at target, blue above (up to max)
          const realZone: Zone =
            r.consumed > r.max
              ? "darkred"
              : r.consumed > r.target
                ? "blue"
                : r.consumed >= r.target
                  ? "green"
                  : r.consumed >= r.min
                    ? "yellow"
                    : "red";
          const scaleMax = Math.max(r.max, r.consumed);
          const minPct = (r.min / scaleMax) * 100;
          const targetPct = (r.target / scaleMax) * 100;
          const maxPct = (r.max / scaleMax) * 100;
          const consumedPct = Math.min(100, (r.consumed / scaleMax) * 100);
          const remaining = Math.max(0, r.target - r.consumed);
          const toMin = Math.max(0, r.min - r.consumed);
          const overMax = Math.max(0, r.consumed - r.max);
          return (
            <li
              key={r.label}
              className={`rounded-xl border border-border bg-secondary/30 px-3 py-2.5 ${r.onToggle ? "cursor-pointer hover:bg-secondary/50 transition-colors" : ""}`}
              onClick={r.onToggle}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <r.icon className={`h-4 w-4 ${toneText(r.tone)}`} />
                  <span className="text-sm font-medium">{r.label}</span>
                  <ZoneDot zone={realZone} />
                </div>
                <p className="font-display text-lg leading-none">
                  {realZone === "darkred" ? (
                    <>
                      <span className="text-red-700">−{overMax}</span>
                      <span className="text-[10px] text-muted-foreground ml-0.5">{r.unit}</span>
                    </>
                  ) : realZone === "blue" ? (
                    <span className="text-sky-400">ok+</span>
                  ) : realZone === "green" ? (
                    <span className="text-emerald-400">ok</span>
                  ) : realZone === "yellow" ? (
                    <>
                      <span className="text-amber-400">+{remaining}</span>
                      <span className="text-[10px] text-muted-foreground ml-0.5">{r.unit}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-rose-400">+{toMin}</span>
                      <span className="text-[10px] text-muted-foreground ml-0.5">{r.unit}</span>
                    </>
                  )}
                </p>
              </div>
              <div className="mt-2 relative h-1.5 rounded-full bg-rose-500/20 overflow-hidden">
                {/* yellow segment: piso → meta */}
                <div
                  className="absolute inset-y-0 bg-amber-400/25"
                  style={{ left: `${minPct}%`, right: `${100 - targetPct}%` }}
                />
                {/* green segment: meta → faixa alta */}
                <div
                  className="absolute inset-y-0 bg-emerald-500/25"
                  style={{ left: `${targetPct}%`, right: `${100 - maxPct}%` }}
                />
                {/* blue segment: acima da faixa alta */}
                <div
                  className="absolute inset-y-0 bg-sky-500/25"
                  style={{ left: `${maxPct}%`, right: 0 }}
                />
                {/* consumed fill */}
                <div
                  className={`absolute inset-y-0 left-0 ${zoneBar(realZone)}`}
                  style={{ width: `${consumedPct}%`, transition: "width 400ms ease" }}
                />
                {/* tick marks */}
                <div
                  className="absolute top-[-2px] bottom-[-2px] w-px bg-foreground/40"
                  style={{ left: `${minPct}%` }}
                />
                <div
                  className="absolute top-[-2px] bottom-[-2px] w-px bg-foreground/40"
                  style={{ left: `${targetPct}%` }}
                />
                <div
                  className="absolute top-[-2px] bottom-[-2px] w-px bg-foreground/40"
                  style={{ left: `${maxPct}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] text-muted-foreground tabular-nums">
                {r.consumed} · piso {r.min} · meta {r.target} · alta {r.max} {r.unit}
              </p>
            </li>
          );
        })}
      </ul>
      <AdjustDialog
        kind={adjust}
        currentWater={water}
        currentCreatine={creatineConsumed}
        onClose={() => setAdjust(null)}
      />
    </section>
  );
}

function AdjustDialog({
  kind,
  currentWater,
  currentCreatine,
  onClose,
}: {
  kind: AdjustKey | null;
  currentWater: number;
  currentCreatine: number;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState("");
  const isWater = kind === "water";
  const unit = isWater ? "ml" : "g";
  const label = isWater ? "Água" : "Creatina";
  const current = isWater ? currentWater : currentCreatine;
  const presets = isWater ? [100, 250, 500] : [1, 3, 5];

  const apply = (delta: number) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    if (isWater) addWater(delta);
    else addCreatine(delta);
    setAmount("");
    onClose();
  };

  const parsed = Number(amount.replace(",", "."));
  const valid = Number.isFinite(parsed) && parsed > 0;

  return (
    <Dialog
      open={kind !== null}
      onOpenChange={(o) => {
        if (!o) {
          setAmount("");
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Ajustar {label.toLowerCase()}</DialogTitle>
          <DialogDescription>
            Hoje: {current} {unit}. Adicione ou subtraia uma quantidade.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <Button key={p} variant="secondary" size="sm" onClick={() => apply(p)}>
                +{p} {unit}
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Input
              type="number"
              inputMode="decimal"
              placeholder={`Quantidade em ${unit}`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              autoFocus
            />
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1"
              disabled={!valid}
              onClick={() => apply(-parsed)}
            >
              <Minus className="mr-1 h-4 w-4" /> Subtrair
            </Button>
            <Button className="flex-1" disabled={!valid} onClick={() => apply(parsed)}>
              <Plus className="mr-1 h-4 w-4" /> Adicionar
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function zoneBar(z: Zone): string {
  switch (z) {
    case "green":
      return "bg-emerald-500";
    case "yellow":
      return "bg-amber-400";
    case "blue":
      return "bg-sky-500";
    case "darkred":
      return "bg-red-700";
    default:
      return "bg-rose-500";
  }
}
function ZoneDot({ zone }: { zone: Zone }) {
  const cls =
    zone === "green"
      ? "bg-emerald-400"
      : zone === "yellow"
        ? "bg-amber-400"
        : zone === "blue"
          ? "bg-sky-400"
          : zone === "darkred"
            ? "bg-red-700"
            : "bg-rose-400";
  return <span className={`h-1.5 w-1.5 rounded-full ${cls}`} />;
}
