import { useMemo } from "react";
import {
  avgDailyKcal,
  buildProjections,
  calcTargets,
  useMeals,
  useProfile,
} from "@/lib/today-store";
import { Activity, TrendingUp, AlertTriangle } from "lucide-react";

export function Projecoes() {
  const profile = useProfile();
  const meals = useMeals();
  const targets = calcTargets(profile);
  const avgKcal = avgDailyKcal(meals, 14);
  const targetDateDays = profile.targetDate
    ? Math.round((+new Date(profile.targetDate) - Date.now()) / 86400000)
    : undefined;
  const proj = useMemo(
    () =>
      buildProjections(profile.weight, profile.targetWeight, avgKcal, targets.tdee, targetDateDays),
    [profile.weight, profile.targetWeight, avgKcal, targets.tdee, targetDateDays],
  );

  const dailyDeficit = avgKcal ? Math.round(avgKcal - targets.tdee) : 0;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember shadow-ember">
          <TrendingUp className="h-5 w-5 text-primary-foreground" />
        </span>
        <div>
          <h2 className="font-display text-2xl leading-none">Projeções</h2>
          <p className="text-[11px] text-muted-foreground mt-1">
            Baseado em média de {avgKcal ? Math.round(avgKcal) : "—"} kcal/dia (14d) · TDEE{" "}
            {targets.tdee}
          </p>
        </div>
      </header>

      {avgKcal === 0 && (
        <div className="mb-3 rounded-xl border border-dashed border-border p-3 flex gap-2 items-start">
          <Activity className="h-4 w-4 text-primary shrink-0 mt-0.5" />
          <p className="text-xs text-muted-foreground">
            Registre refeições por alguns dias para projeções precisas. Por enquanto, mostro só a
            meta.
          </p>
        </div>
      )}

      <div className="grid grid-cols-[1fr_auto_auto] gap-x-2 gap-y-1 items-center text-xs">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Prazo</div>
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground text-right">
          Tendência
        </div>
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground text-right">
          Ajuste/dia*
        </div>

        {proj.map((p) => (
          <div key={p.days} className="contents">
            <div className="py-2 border-t border-border font-medium">{p.label}</div>
            <div className="py-2 border-t border-border text-right font-display text-lg leading-none">
              {p.projectedWeight} kg
            </div>
            <div className="py-2 border-t border-border text-right">
              {profile.targetWeight ? (
                <span
                  className={`font-semibold ${
                    !p.reachable
                      ? "text-state-alert"
                      : p.requiredKcalDelta < 0
                        ? "text-success"
                        : "text-primary"
                  }`}
                >
                  {p.requiredKcalDelta > 0 ? "+" : ""}
                  {p.requiredKcalDelta} kcal
                </span>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </div>
          </div>
        ))}
      </div>

      {profile.targetWeight && (
        <div className="mt-3 rounded-xl border border-border bg-secondary/30 p-3 space-y-1.5">
          <p className="text-[11px] text-muted-foreground">
            * "Ajuste/dia" = quanto seu consumo deve variar em relação ao TDEE pra atingir{" "}
            <span className="text-foreground font-semibold">{profile.targetWeight} kg</span> no
            prazo (negativo = déficit / positivo = superávit).
          </p>
          <p className="text-[11px] text-muted-foreground">
            No ritmo atual você está em{" "}
            <span className={dailyDeficit < 0 ? "text-success" : "text-primary"}>
              {dailyDeficit > 0 ? "+" : ""}
              {dailyDeficit} kcal/dia
            </span>{" "}
            vs TDEE.
          </p>
          {proj.some((p) => !p.reachable) && (
            <div className="flex gap-2 items-start text-[11px] text-state-alert">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <p>
                Prazos marcados em vermelho excedem o limite fisiológico saudável (1%/sem perda,
                0,5%/sem ganho).
              </p>
            </div>
          )}
        </div>
      )}

      {!profile.targetWeight && (
        <div className="mt-3 rounded-xl border border-dashed border-primary/40 p-3 text-xs text-muted-foreground">
          Defina seu <span className="text-primary font-semibold">peso alvo</span> acima pra ver
          quanto ajustar por dia.
        </div>
      )}
    </section>
  );
}
