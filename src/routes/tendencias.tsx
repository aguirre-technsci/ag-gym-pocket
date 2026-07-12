import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ProjecaoComposicao } from "@/components/today/ProjecaoComposicao";
import { GraficoAdaptativo } from "@/components/today/GraficoAdaptativo";
import { AjusteSemanal } from "@/components/today/AjusteSemanal";
import { QualityScore } from "@/components/today/QualityScore";
import { Consistencia } from "@/components/today/Consistencia";
import { Alinhamento } from "@/components/today/Alinhamento";
import { ChevronDown, ChevronUp } from "lucide-react";
import { InsightsBody } from "@/components/insights/InsightsBody";
import { useExperienceLevel } from "@/lib/today-store";

export const Route = createFileRoute("/tendencias")({
  head: () => ({ meta: [{ title: "Tendências — AG Pocket" }] }),
  component: TendenciasPage,
});

function ExpandCard({
  title,
  sub,
  children,
  defaultOpen = false,
}: {
  title: string;
  sub: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-card">
      <button
        onClick={() => setOpen((s) => !s)}
        className="flex w-full items-center justify-between px-4 py-3.5 text-left active:bg-secondary/30 transition-colors"
      >
        <div>
          <p className="text-sm font-semibold leading-none">{title}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{sub}</p>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
        )}
      </button>
      {open && <div className="border-t border-border px-4 pb-4 pt-3">{children}</div>}
    </div>
  );
}

function TendenciasPage() {
  const level = useExperienceLevel();
  const isIniciante = level === "iniciante";
  const isAvancado = level === "avancado";

  return (
    <div className="mx-auto max-w-md px-4 py-4 space-y-3">
      {/* Insights fisiológicos — intermediário+ */}
      {!isIniciante && (
        <ExpandCard title="Insights" sub="Por que o app sugere o que sugere">
          <InsightsBody />
        </ExpandCard>
      )}

      {/* Sintonia — intermediário+ */}
      {!isIniciante && (
        <ExpandCard title="Sintonia" sub="Alinhamento treino · nutrição · recuperação">
          <Alinhamento />
        </ExpandCard>
      )}

      {/* Composição corporal — intermediário+ */}
      {!isIniciante && (
        <ExpandCard title="Composição corporal" sub="Projeção de peso e fase atual">
          <ProjecaoComposicao />
        </ExpandCard>
      )}

      {/* Gráficos EWMA — avançado */}
      {isAvancado && (
        <ExpandCard title="Gráficos de Tendências" sub="EWMA 21 dias · histórico">
          <GraficoAdaptativo />
        </ExpandCard>
      )}

      {/* Ajuste calórico — intermediário+ */}
      {!isIniciante && (
        <ExpandCard title="Ajuste calórico" sub="Recomendação semanal baseada em progresso">
          <AjusteSemanal />
        </ExpandCard>
      )}

      {/* Qualidade nutricional — todos */}
      <ExpandCard title="Qualidade nutricional" sub="Diet Quality Score">
        <QualityScore />
      </ExpandCard>

      {/* Sequência e aderência — todos */}
      <ExpandCard title="Sequência e aderência" sub="Streaks por categoria">
        <Consistencia />
      </ExpandCard>
    </div>
  );
}
