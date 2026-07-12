import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { useExperienceLevel, useProfile } from "@/lib/today-store";
import { Composicao } from "@/components/today/Composicao";
import { Circunferencias } from "@/components/eu/Circunferencias";
import { GorduraPorRegiao } from "@/components/eu/GorduraPorRegiao";
import { WellnessDiario } from "@/components/eu/WellnessDiario";
import { GraficoBemEstar } from "@/components/eu/GraficoBemEstar";
import { CicloMenstrual } from "@/components/eu/CicloMenstrual";
import { RegistroPeso } from "@/components/metas/RegistroPeso";
import { GraficoAdaptativo } from "@/components/today/GraficoAdaptativo";
import { RecompositionProbabilityPanel } from "@/components/corpo/RecompositionProbabilityPanel";
import { RecoveryCapacityPanel } from "@/components/recovery/RecoveryCapacityPanel";
import { CardioStatusCard } from "@/components/cardio/CardioStatusCard";
import { SubTabBar } from "@/components/ui/SubTabBar";
import { tabSearchValidator, useRouteTabs } from "@/lib/route-tabs";

const ALL_CORPO_TABS = ["Métricas", "Cardio", "Bem-estar"] as const;
type Tab = (typeof ALL_CORPO_TABS)[number];

export const Route = createFileRoute("/corpo")({
  head: () => ({ meta: [{ title: "Corpo — AG Pocket" }] }),
  validateSearch: tabSearchValidator(ALL_CORPO_TABS),
  component: CorpoPage,
});

function CorpoPage() {
  const search = Route.useSearch();
  const level = useExperienceLevel();
  const profile = useProfile();

  // Iniciante: sem aba Cardio (muito técnica sem contexto)
  const TABS = useMemo(() => {
    if (level === "iniciante") return ["Métricas", "Bem-estar"] as const;
    return ALL_CORPO_TABS;
  }, [level]) as readonly Tab[];

  const [tab, setTab] = useRouteTabs(TABS, search, "Métricas");

  return (
    <div className="bg-background pb-4">
      <SubTabBar tabs={TABS} active={tab} onChange={setTab} />

      <div className="mx-auto max-w-md px-4 py-4 space-y-4 animate-fade-in">
        {tab === "Métricas" && (
          <>
            <Composicao />
            {level !== "iniciante" && <RecompositionProbabilityPanel />}
            <RegistroPeso />
            {level === "avancado" && <GraficoAdaptativo />}
            <Circunferencias />
            <GorduraPorRegiao />
          </>
        )}
        {tab === "Cardio" && <CardioStatusCard />}
        {tab === "Bem-estar" && (
          <>
            <WellnessDiario />
            {profile.sex === "f" && <CicloMenstrual />}
            <RecoveryCapacityPanel />
            <GraficoBemEstar />
          </>
        )}
      </div>
    </div>
  );
}
