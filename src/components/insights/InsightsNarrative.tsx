// ============================================================
// InsightsNarrative — abertura da página /insights.
//
// Em vez de despejar dezenas de cards técnicos, abre com uma
// frase única que resume o estado fisiológico do organismo:
//   "Fase: recomposição · RED-S adequado · Deload não necessário"
//
// Comunica ao usuário "isto é o que o modelo está vendo agora".
// ============================================================

import { Brain } from "lucide-react";
import { useDecisionEngine } from "@/lib/useDecisionEngine";
import { PHASE_LABEL } from "@/domain/composition";
import { ConfidenceDot } from "@/components/ui/ConfidenceDot";

type Tone = "good" | "warn" | "alert" | "info";

const BAR: Record<Tone, string> = {
  good: "bg-[var(--state-good)]",
  warn: "bg-[var(--state-warn)]",
  alert: "bg-[var(--state-alert)]",
  info: "bg-[var(--state-info)]",
};
const TXT: Record<Tone, string> = {
  good: "text-[color:var(--state-good)]",
  warn: "text-[color:var(--state-warn)]",
  alert: "text-[color:var(--state-alert)]",
  info: "text-[color:var(--state-info)]",
};

export function InsightsNarrative() {
  const engine = useDecisionEngine();
  const { phase, deload, recompSignal, decision } = engine;

  const tokens: { text: string; tone: Tone }[] = [];

  tokens.push(
    phase.phase === "indeterminada"
      ? { text: "Fase: dados insuficientes", tone: "info" as Tone }
      : {
          text: `Fase: ${PHASE_LABEL[phase.phase].toLowerCase()}`,
          tone: phase.confidence === "alta" ? "good" : "info",
        },
  );

  if (recompSignal.detected) {
    tokens.push({
      text: "Recomposição detectada",
      tone: recompSignal.confidence === "alta" ? "good" : "warn",
    });
  }

  if (deload.recommendation === "deload_forte") {
    tokens.push({ text: "Deload forte sugerido", tone: "alert" });
  } else if (deload.recommendation === "deload_sugerido") {
    tokens.push({ text: "Deload sugerido", tone: "warn" });
  } else if (deload.recommendation === "monitorar") {
    tokens.push({ text: "Monitorar fadiga", tone: "warn" });
  } else {
    tokens.push({ text: "Sem deload necessário", tone: "good" });
  }

  let dominant: Tone = "good";
  for (const t of tokens) {
    if (t.tone === "alert") {
      dominant = "alert";
      break;
    }
    if (t.tone === "warn") dominant = "warn";
  }

  return (
    <section className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
      <div className={`h-0.5 ${BAR[dominant]}`} />
      <div className="p-4">
        <div className="flex items-center justify-between mb-1.5">
          <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.25em] font-semibold text-muted-foreground/70">
            <Brain className="h-3 w-3" /> Leitura do modelo
          </span>
          <ConfidenceDot level={decision.overallConfidence} />
        </div>
        <h2 className="font-display text-xl leading-tight">O que o sistema está vendo agora</h2>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
          {tokens.map((t, i) => (
            <span key={i} className="flex items-center gap-1.5">
              {i > 0 && <span className="text-muted-foreground/40">·</span>}
              <span className={`h-1.5 w-1.5 rounded-full ${BAR[t.tone]}`} />
              <span className={TXT[t.tone]}>{t.text}</span>
            </span>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground leading-relaxed">
          Abaixo: as fórmulas, sinais e fontes que sustentam essa leitura.
        </p>
      </div>
    </section>
  );
}
