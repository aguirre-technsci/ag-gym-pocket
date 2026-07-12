import { createFileRoute } from "@tanstack/react-router";
import { RefeicoesDia } from "@/components/today/RefeicoesDia";
import { CatalogoAlimentos } from "@/components/comida/CatalogoAlimentos";
import { EstatisticasComida } from "@/components/comida/EstatisticasComida";
import { ComidaStatusHeader } from "@/components/comida/ComidaStatusHeader";
import { Alimentacao } from "@/components/today/Alimentacao";
import { SubTabBar } from "@/components/ui/SubTabBar";
import { tabSearchValidator, useRouteTabs } from "@/lib/route-tabs";

const TABS = ["Hoje", "Refeições", "Catálogo", "Histórico"] as const;

export const Route = createFileRoute("/nutricao")({
  head: () => ({ meta: [{ title: "Nutrição — AG Pocket" }] }),
  validateSearch: tabSearchValidator(TABS),
  component: NutricaoPage,
});

function NutricaoPage() {
  const search = Route.useSearch();
  const [tab, setTab] = useRouteTabs(TABS, search);

  return (
    <div className="bg-background pb-4">
      <SubTabBar tabs={TABS} active={tab} onChange={setTab} />

      <div className="mx-auto max-w-md px-4 py-4 space-y-4">
        {tab === "Hoje" && (
          <>
            <ComidaStatusHeader />
            <RefeicoesDia />
          </>
        )}
        {tab === "Refeições" && <Alimentacao />}
        {tab === "Catálogo" && <CatalogoAlimentos />}
        {tab === "Histórico" && <EstatisticasComida />}
      </div>
    </div>
  );
}
