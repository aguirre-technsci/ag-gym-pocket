// ============================================================
// HeroStatus — linha-chefe do estado fisiológico do dia.
//
// Substitui o cartão score-grande por uma narrativa concisa:
//   "Recuperado · Volume na faixa · Déficit leve"
// Comunica o estado dominante em uma frase, com cor.
//
// É a primeira coisa que o usuário lê em "/".
// ============================================================

import { useEffect, useState } from "react";
import { useDecisionEngine } from "@/lib/useDecisionEngine";
import { useProfile } from "@/lib/today-store";
import { ConfidenceDot } from "@/components/ui/ConfidenceDot";

function greeting(h: number): string {
  if (h >= 5 && h < 12) return "Bom dia";
  if (h >= 12 && h < 18) return "Boa tarde";
  return "Boa noite"; // 18h–23h e 0h–4h
}

type Tone = "good" | "warn" | "alert" | "info";

const TONE_BAR: Record<Tone, string> = {
  good: "bg-[var(--state-good)]",
  warn: "bg-[var(--state-warn)]",
  alert: "bg-[var(--state-alert)]",
  info: "bg-[var(--state-info)]",
};

const TONE_TEXT: Record<Tone, string> = {
  good: "text-[color:var(--state-good)]",
  warn: "text-[color:var(--state-warn)]",
  alert: "text-[color:var(--state-alert)]",
  info: "text-[color:var(--state-info)]",
};

export function HeroStatus() {
  const engine = useDecisionEngine();
  const profile = useProfile();
  const [hour, setHour] = useState<number | null>(null);

  useEffect(() => {
    setHour(new Date().getHours());
    const t = setInterval(() => setHour(new Date().getHours()), 5 * 60_000);
    return () => clearInterval(t);
  }, []);

  if (hour === null) {
    return <div className="h-20 rounded-2xl bg-[var(--surface-1)] animate-pulse" />;
  }

  const {
    readiness,
    recovery,
    decision,
    deload,
    kcalToday,
    kcalTarget,
    proteinToday,
    proteinTarget,
  } = engine;
  const dataMaturity = engine.dataMaturity;

  // Estado sem dados ou insuficiente — mostra orientação, não scores
  if (dataMaturity === "sem_dados" || dataMaturity === "insuficiente") {
    return (
      <section className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
        <div className="h-0.5 bg-[var(--state-info)]" />
        <div className="p-4">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] uppercase tracking-[0.25em] font-semibold text-muted-foreground/70">
              {greeting(hour)}
            </span>
          </div>
          <h1 className="font-display text-2xl leading-tight">{decision.headline}</h1>
          <p className="mt-1.5 text-[12px] text-muted-foreground leading-relaxed">
            Registre peso, refeições, bem-estar e treinos para ativar as análises.
          </p>
        </div>
      </section>
    );
  }

  // Estado dominante (cascata de prioridade)
  let tone: Tone = "good";
  if (deload.count >= 3 || readiness.level === "deload") tone = "alert";
  else if (readiness.level === "cauteloso" || recovery.trendAlert) tone = "warn";
  else if (readiness.insufficient) tone = "info";

  // Construir tokens narrativos
  const tokens: { text: string; tone: Tone }[] = [];

  // Recovery / readiness
  if (readiness.insufficient) {
    tokens.push({ text: "Aguardando dados", tone: "info" });
  } else if (readiness.level === "pronto") {
    tokens.push({ text: "Recuperado", tone: "good" });
  } else if (readiness.level === "cauteloso") {
    tokens.push({ text: "Recuperação parcial", tone: "warn" });
  } else {
    tokens.push({ text: "Carga acumulada", tone: "alert" });
  }

  // Carga / volume
  if (engine.volumeAboveMRV.length > 0) {
    tokens.push({ text: `Volume alto: ${engine.volumeAboveMRV[0]}`, tone: "warn" });
  } else if (engine.acwr.zone === "otima") {
    tokens.push({ text: "Volume na faixa", tone: "good" });
  } else if (engine.acwr.zone === "alto_risco") {
    tokens.push({ text: "Carga em pico", tone: "alert" });
  }

  // Nutrição
  if (kcalTarget > 0) {
    const delta = kcalToday - kcalTarget;
    if (proteinToday < proteinTarget * 0.6 && hour >= 18) {
      tokens.push({ text: `Proteína baixa (${Math.round(proteinToday)}g)`, tone: "warn" });
    } else if (profile.goal === "cut" && delta < -200) {
      tokens.push({ text: "Déficit no plano", tone: "good" });
    } else if (profile.goal === "bulk" && delta < 0 && hour >= 18) {
      tokens.push({ text: "Falta superávit", tone: "warn" });
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
      {/* Barra de cor de estado dominante */}
      <div className={`h-0.5 ${TONE_BAR[tone]}`} />
      <div className="p-4">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10px] uppercase tracking-[0.25em] font-semibold text-muted-foreground/70">
            {greeting(hour)}
          </span>
          {!readiness.insufficient && <ConfidenceDot level={decision.overallConfidence} />}
        </div>
        <h1 className="font-display text-2xl leading-tight">{decision.headline}</h1>
        {tokens.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
            {tokens.map((t, i) => (
              <span key={i} className="flex items-center gap-1.5">
                {i > 0 && <span className="text-muted-foreground/40">·</span>}
                <span className={`h-1.5 w-1.5 rounded-full ${TONE_BAR[t.tone]}`} />
                <span className={TONE_TEXT[t.tone]}>{t.text}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
