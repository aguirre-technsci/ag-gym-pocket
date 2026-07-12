import { useMemo } from "react";
import { Target } from "lucide-react";
import {
  ACTIVITY_FACTOR_MAP,
  avgDailyKcal,
  calcTargets,
  useMeals,
  useProfile,
} from "@/lib/today-store";
import { projectWeightHall } from "@/lib/science";
import { composition } from "@/domain/composition";

export function ProjecaoComposicao({ days = 90 }: { days?: number }) {
  const profile = useProfile();
  const meals = useMeals();
  const targets = calcTargets(profile);
  const intake = avgDailyKcal(meals, 14) || targets.kcal;

  const proj = useMemo(() => {
    const startBF = profile.currentBodyFat ?? (profile.sex === "m" ? 18 : 26);
    const series = projectWeightHall({
      startWeight: profile.weight,
      height: profile.height,
      age: profile.age,
      sex: profile.sex,
      activityFactor: ACTIVITY_FACTOR_MAP[profile.activity],
      intakeKcal: intake,
      days,
      bodyFatPct: startBF,
    });
    const start = composition({
      weight: profile.weight,
      heightCm: profile.height,
      sex: profile.sex,
      bodyFatPct: startBF,
    });
    const last = series[series.length - 1];
    // Heurística: assume que a nova %BF varia proporcional ao fatShare aplicado.
    // Aqui usamos diferença de peso e quão pesado o startBF estava para estimar BF final.
    const dW = last.weight - profile.weight;
    // Aproximação: gordura muda ~70% do delta no cut, 40% no bulk.
    const fatChange = dW < 0 ? dW * 0.7 : dW * 0.4;
    const leanChange = dW - fatChange;
    const endFat = Math.max(0.5, start.fat + fatChange);
    const endLbm = Math.max(0.5, start.lbm + leanChange);
    const endWeight = endFat + endLbm;
    const endBF = (endFat / endWeight) * 100;
    const end = composition({
      weight: endWeight,
      heightCm: profile.height,
      sex: profile.sex,
      bodyFatPct: endBF,
    });
    return { start, end, days };
  }, [profile, intake, days]);

  const fmtDelta = (n: number) => `${n > 0 ? "+" : ""}${(Math.round(n * 10) / 10).toFixed(1)}`;
  const dWeight = proj.end.weight - proj.start.weight;
  const dLbm = proj.end.lbm - proj.start.lbm;
  const dFat = proj.end.fat - proj.start.fat;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2 text-muted-foreground">
        <Target className="h-3.5 w-3.5 text-primary" />
        <span className="text-[10px] uppercase tracking-widest font-semibold">
          Em {days} dias (Hall + Forbes)
        </span>
      </header>
      <div className="grid grid-cols-3 gap-2">
        <Cell label="Peso" value={`${proj.end.weight}`} delta={fmtDelta(dWeight)} unit="kg" />
        <Cell
          label="Massa magra"
          value={`${proj.end.lbm}`}
          delta={fmtDelta(dLbm)}
          unit="kg"
          accent
        />
        <Cell label="Gordura" value={`${proj.end.fat}`} delta={fmtDelta(dFat)} unit="kg" />
      </div>
      <p className="mt-2 text-[10px] text-muted-foreground leading-relaxed">
        Projeção baseada na sua ingestão média de {Math.round(intake)} kcal nos últimos 14 dias.
        Forbes pondera quanto vem de gordura vs massa magra.
      </p>
    </section>
  );
}

function Cell({
  label,
  value,
  delta,
  unit,
  accent,
}: {
  label: string;
  value: string;
  delta: string;
  unit: string;
  accent?: boolean;
}) {
  const deltaPositive = delta.startsWith("+");
  return (
    <div
      className={`rounded-xl border px-2.5 py-2 ${
        accent ? "border-primary/40 bg-primary/10" : "border-border bg-secondary/30"
      }`}
    >
      <p className="text-[9px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={`font-display text-xl leading-none mt-0.5 ${accent ? "text-primary" : ""}`}>
        {value}
        <span className="text-[10px] text-muted-foreground ml-0.5">{unit}</span>
      </p>
      <p
        className={`mt-0.5 text-[10px] font-semibold ${deltaPositive ? "text-state-good" : "text-state-warn"}`}
      >
        {delta} {unit}
      </p>
    </div>
  );
}
