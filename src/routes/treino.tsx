import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { SugestaoProgressao } from "@/components/treino/SugestaoProgressao";
import { EstadoGrupamentos } from "@/components/treino/EstadoGrupamentos";
import { RotinaSemanal } from "@/components/treino/RotinaSemanal";
import { MontarTreinoDia } from "@/components/treino/MontarTreinoDia";
import { EstatisticasTreino } from "@/components/treino/EstatisticasTreino";
import { TendenciaForca } from "@/components/treino/TendenciaForca";
import { StrengthIndex } from "@/components/treino/StrengthIndex";
import { TreinoStatusHeader } from "@/components/treino/TreinoStatusHeader";
import { IniciarTreinoCTA } from "@/components/treino/IniciarTreinoCTA";
import { BibliotecaExercicios } from "@/components/treino/BibliotecaExercicios";
import { VolumeLoad } from "@/components/treino/VolumeLoad";
import { TDEEAjustado } from "@/components/treino/TDEEAjustado";
import { TrainingStrategySelector } from "@/components/treino/TrainingStrategySelector";
import { BibliotecaMuscular } from "@/components/treino/BibliotecaMuscular";
import { SubTabBar } from "@/components/ui/SubTabBar";
import { tabSearchValidator, useRouteTabs } from "@/lib/route-tabs";
import { useExperienceLevel } from "@/lib/today-store";

const ALL_TABS = ["Hoje", "Plano", "Volume", "Protocolos", "Biblioteca", "Histórico"] as const;
type Tab = (typeof ALL_TABS)[number];

export const Route = createFileRoute("/treino")({
  head: () => ({ meta: [{ title: "Treino — AG Pocket" }] }),
  validateSearch: tabSearchValidator(ALL_TABS),
  component: TreinoPage,
});

function TreinoPage() {
  const search = Route.useSearch();
  const level = useExperienceLevel();
  const [planDay, setPlanDay] = useState<number>(() => new Date().getDay());

  const TABS = useMemo(() => {
    if (level === "iniciante") return ["Hoje", "Plano", "Biblioteca"] as const;
    if (level === "intermediario")
      return ["Hoje", "Plano", "Volume", "Biblioteca", "Histórico"] as const;
    return ALL_TABS;
  }, [level]) as readonly Tab[];

  const [tab, setTab] = useRouteTabs(TABS, search);

  return (
    <div className="bg-background pb-4">
      <SubTabBar tabs={TABS} active={tab} onChange={setTab} />
      <div className="mx-auto max-w-md px-4 py-4 space-y-4 animate-fade-in">
        {tab === "Hoje" && (
          <>
            <TreinoStatusHeader />
            <IniciarTreinoCTA />
            <SugestaoProgressao />
            <EstadoGrupamentos />
            <TDEEAjustado />
          </>
        )}
        {tab === "Plano" && (
          <>
            <RotinaSemanal activeDay={planDay} onDayChange={setPlanDay} />
            <BibliotecaMuscular activeDay={planDay} />
            <MontarTreinoDia />
          </>
        )}
        {tab === "Volume" && (
          <>
            <VolumeLoad />
            <EstadoGrupamentos />
          </>
        )}
        {tab === "Protocolos" && <TrainingStrategySelector />}
        {tab === "Biblioteca" && <BibliotecaExercicios />}
        {tab === "Histórico" && (
          <>
            <StrengthIndex />
            <TendenciaForca />
            <EstatisticasTreino />
          </>
        )}
      </div>
    </div>
  );
}
