import { useMemo } from "react";
import { AlertTriangle, Info, AlertOctagon } from "lucide-react";
import {
  findExercise,
  useMeals,
  useProfile,
  useSessions,
  useWaterToday,
  calcTargets,
} from "@/lib/today-store";
import { computeAlignment, LEVEL_LABEL, type AlignmentAlert } from "@/domain/alignment";

function scoreColor(s: number): string {
  if (s >= 90) return "text-state-good";
  if (s >= 75) return "text-state-info";
  if (s >= 50) return "text-state-warn";
  return "text-state-alert";
}
function scoreBar(s: number): string {
  if (s >= 90) return "bg-state-good";
  if (s >= 75) return "bg-state-info";
  if (s >= 50) return "bg-state-warn";
  return "bg-state-alert";
}

function AlertRow({ alert }: { alert: AlignmentAlert }) {
  const Icon =
    alert.severity === "danger" ? AlertOctagon : alert.severity === "warn" ? AlertTriangle : Info;
  const tone =
    alert.severity === "danger"
      ? "text-state-alert"
      : alert.severity === "warn"
        ? "text-state-warn"
        : "text-muted-foreground";
  return (
    <li className="flex items-start gap-2 text-xs">
      <Icon className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${tone}`} />
      <span className="text-foreground/90">{alert.message}</span>
    </li>
  );
}

export function Alinhamento() {
  const profile = useProfile();
  const meals = useMeals();
  const sessions = useSessions();
  const water = useWaterToday();

  const result = useMemo(
    () =>
      computeAlignment({
        profile,
        meals,
        sessions,
        waterToday: water,
        targets: calcTargets(profile),
        findGroup: (id) => findExercise(id)?.group,
      }),
    [profile, meals, sessions, water],
  );

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2 text-muted-foreground">
        <span className="text-[10px] uppercase tracking-widest font-semibold">
          Sintonia — treino · nutrição · recuperação
        </span>
      </header>

      <div className="flex items-end gap-4">
        <div className="flex-1">
          <p className={`font-display text-5xl leading-none ${scoreColor(result.score)}`}>
            {result.score}
            <span className="text-base text-muted-foreground ml-1">%</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{LEVEL_LABEL[result.level]}</p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <SubCard label="Nutrição" value={result.sub.nutrition} />
        <SubCard label="Treino" value={result.sub.training} />
        <SubCard
          label="Recuperação"
          value={result.sub.recovery}
          subtitle={result.recoveryEstimated ? "estimado" : undefined}
        />
      </div>

      {result.alerts.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {result.alerts.map((a, i) => (
            <AlertRow key={i} alert={a} />
          ))}
        </ul>
      )}

      <p className="mt-3 text-[10px] text-muted-foreground/80 leading-relaxed">
        Avalia continuamente se seu comportamento (treino · nutrição · recuperação) está alinhado ao
        objetivo ativo.
      </p>
    </section>
  );
}

function SubCard({ label, value, subtitle }: { label: string; value: number; subtitle?: string }) {
  return (
    <div className="rounded-xl border border-border bg-secondary/30 p-2.5">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
        {label}
        {subtitle && <span className="ml-1 text-muted-foreground/60">· {subtitle}</span>}
      </p>
      <p className={`font-display text-2xl leading-none mt-1 ${scoreColor(value)}`}>
        {value}
        <span className="text-[10px] text-muted-foreground ml-0.5">%</span>
      </p>
      <div className="mt-1.5 h-1 rounded-full bg-secondary overflow-hidden">
        <div
          className={`h-full ${scoreBar(value)}`}
          style={{ width: `${value}%`, transition: "width 400ms ease" }}
        />
      </div>
    </div>
  );
}
