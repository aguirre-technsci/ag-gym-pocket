import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { Brain, ChevronLeft } from "lucide-react";
import { InsightsBody } from "@/components/insights/InsightsBody";
import { useBackHandler } from "@/lib/back-stack";

export const Route = createFileRoute("/insights")({
  head: () => ({
    meta: [
      { title: "Insights — Por que o app sugere isso" },
      {
        name: "description",
        content:
          "Explicações auditáveis das fórmulas (Forbes, Hall, EWMA, EA) por trás dos ajustes.",
      },
    ],
  }),
  component: InsightsPage,
});

function InsightsPage() {
  const navigate = useNavigate();
  const goBack = useCallback(() => {
    navigate({ to: "/tendencias" });
  }, [navigate]);

  // Botão Voltar do Android: retorna pra Tendências (padrão do app)
  useBackHandler(true, goBack);

  return (
    <div className="bg-background pb-28 animate-fade-in">
      <div className="border-b border-border">
        <div className="mx-auto max-w-md px-4 pt-4 pb-3">
          <button
            onClick={goBack}
            className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-muted-foreground active:text-primary mb-2"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Tendências
          </button>
          <p className="text-[10px] uppercase tracking-[0.25em] text-primary font-semibold">
            Modelo
          </p>
          <h1 className="font-display text-4xl leading-none mt-1 flex items-center gap-2">
            <Brain className="h-7 w-7 text-primary" />
            Insights
          </h1>
          <p className="text-xs text-muted-foreground mt-2">
            Por que o app sugere o que sugere — fórmulas, fontes e confiança.
          </p>
        </div>
      </div>

      <section className="mx-auto max-w-md px-4 py-4">
        <InsightsBody />
      </section>
    </div>
  );
}
