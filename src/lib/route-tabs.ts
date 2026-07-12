// ============================================================
// route-tabs — padrão único de sub-abas por rota.
//
// As rotas com SubTabBar (corpo, nutrição, treino) repetiam o mesmo
// bloco: validar `tab`/`entry` na URL, useState + useEffect para
// sincronizar, useBackHandler voltando pra aba default, useSubTabNav
// pro swipe. Centralizado aqui — qualquer rota nova com sub-abas só
// chama tabSearchValidator() no validateSearch e useRouteTabs() no
// componente.
// ============================================================

import { useEffect, useState } from "react";
import { useBackHandler } from "@/lib/back-stack";
import { useSubTabNav } from "@/lib/subtab-edge";

export type TabSearch<T extends string> = {
  tab: T | undefined;
  entry: "last" | undefined;
};

/** Para usar em `validateSearch` da rota. */
export function tabSearchValidator<T extends readonly string[]>(tabs: T) {
  return (search: Record<string, unknown>): TabSearch<T[number]> => ({
    tab: (tabs.includes(search.tab as T[number]) ? search.tab : undefined) as T[number] | undefined,
    entry: (search.entry === "last" ? "last" : undefined) as "last" | undefined,
  });
}

/**
 * Estado da aba ativa + sincronização com a URL + back handler + swipe.
 * `defaultTab` cai para `tabs[0]` quando omitido.
 */
export function useRouteTabs<T extends readonly string[]>(
  tabs: T,
  search: TabSearch<T[number]>,
  defaultTab: T[number] = tabs[0],
) {
  const { tab: tabParam, entry } = search;

  const [tab, setTab] = useState<T[number]>(
    tabParam && tabs.includes(tabParam)
      ? tabParam
      : entry === "last"
        ? tabs[tabs.length - 1]
        : defaultTab,
  );

  useEffect(() => {
    if (tabParam && tabs.includes(tabParam)) setTab(tabParam);
    else if (entry === "last") setTab(tabs[tabs.length - 1]);
  }, [tabParam, entry, tabs]);

  useBackHandler(tab !== defaultTab, () => setTab(defaultTab));
  useSubTabNav(tabs, tab, setTab);

  return [tab, setTab] as const;
}
