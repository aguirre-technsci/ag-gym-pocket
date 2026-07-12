// ============================================================
// ComidaStatusHeader — Strip de estado nutricional no topo da aba
// "Hoje" de /nutricao.
//
// Mostra meta calórica, déficit/superávit do dia e estado de
// proteína com cor sistêmica, antes da lista de refeições.
// ============================================================

import { Utensils, Flame, Beef } from "lucide-react";
import { useDecisionEngine } from "@/lib/useDecisionEngine";
import { useProfile } from "@/lib/today-store";
import { MetricBlock } from "@/components/ui/MetricBlock";
import { SignalChip } from "@/components/ui/SignalChip";

type State = "good" | "warn" | "alert" | "info" | "neutral";

export function ComidaStatusHeader() {
  const profile = useProfile();
  const { kcalToday, kcalTarget, proteinToday, proteinTarget, ea, tdeeConf } = useDecisionEngine();

  const delta = Math.round(kcalToday - kcalTarget);
  const goal = profile.goal;

  // Estado calórico
  let kcalState: State = "info";
  let kcalLabel = "";
  if (goal === "cut") {
    if (delta <= 0 && delta > -700) {
      kcalState = "good";
      kcalLabel = "Déficit no plano";
    } else if (delta > 0) {
      kcalState = "warn";
      kcalLabel = "Acima da meta";
    } else {
      kcalState = "alert";
      kcalLabel = "Déficit excessivo";
    }
  } else if (goal === "bulk") {
    if (delta >= 0 && delta < 600) {
      kcalState = "good";
      kcalLabel = "Superávit no plano";
    } else if (delta < 0) {
      kcalState = "warn";
      kcalLabel = "Falta calorias";
    } else {
      kcalState = "warn";
      kcalLabel = "Superávit alto";
    }
  } else {
    if (Math.abs(delta) < 200) {
      kcalState = "good";
      kcalLabel = "Manutenção";
    } else if (delta > 0) {
      kcalState = "warn";
      kcalLabel = "Acima da meta";
    } else {
      kcalState = "warn";
      kcalLabel = "Abaixo da meta";
    }
  }

  // Estado proteico
  const protPct = proteinTarget > 0 ? proteinToday / proteinTarget : 0;
  const protState: State = protPct >= 0.95 ? "good" : protPct >= 0.7 ? "warn" : "alert";

  // EA / RED-S
  const eaState: State = ea.ea >= 30 ? "good" : ea.ea >= 20 ? "warn" : "alert";

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="flex items-center gap-2 mb-3">
        <Utensils className="h-3.5 w-3.5 text-primary" />
        <span className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
          Hoje
        </span>
        <span className="ml-auto text-[10px] text-muted-foreground capitalize">
          {goal === "cut" ? "Cutting" : goal === "bulk" ? "Bulking" : "Manutenção"}
        </span>
      </header>

      <div className="grid grid-cols-3 gap-2 mb-3">
        <div className="rounded-xl border border-border/50 bg-[var(--surface-1)] p-2.5">
          <div className="flex items-center gap-1 mb-0.5">
            <Flame className="h-3 w-3 text-primary" />
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
              Calorias
            </span>
          </div>
          <MetricBlock
            label=""
            value={Math.round(kcalToday)}
            unit={`/ ${kcalTarget}`}
            state={kcalState}
            size="md"
          />
          <p
            className={`mt-0.5 text-[10px] ${delta >= 0 ? "text-[color:var(--state-warn)]" : "text-muted-foreground"}`}
          >
            {delta >= 0 ? "+" : ""}
            {delta} kcal
          </p>
        </div>

        <div className="rounded-xl border border-border/50 bg-[var(--surface-1)] p-2.5">
          <div className="flex items-center gap-1 mb-0.5">
            <Beef className="h-3 w-3 text-[color:var(--state-good)]" />
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
              Proteína
            </span>
          </div>
          <MetricBlock
            label=""
            value={Math.round(proteinToday)}
            unit={`/ ${proteinTarget}g`}
            state={protState}
            size="md"
          />
          <p className="mt-0.5 text-[10px] text-muted-foreground">{Math.round(protPct * 100)}%</p>
        </div>

        <div className="rounded-xl border border-border/50 bg-[var(--surface-1)] p-2.5">
          <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
            EA
          </span>
          <MetricBlock label="" value={ea.ea.toFixed(0)} unit="kcal/kg" state={eaState} size="md" />
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            {ea.ea >= 30 ? "Saudável" : ea.ea >= 20 ? "Subótima" : "Risco RED-S"}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <SignalChip state={kcalState}>{kcalLabel}</SignalChip>
        {protState !== "good" && (
          <SignalChip state={protState}>
            Faltam {Math.max(0, Math.round(proteinTarget - proteinToday))}g proteína
          </SignalChip>
        )}
        {tdeeConf.confidence !== "alta" && (
          <SignalChip state="info">TDEE {tdeeConf.confidence}</SignalChip>
        )}
      </div>
    </section>
  );
}
