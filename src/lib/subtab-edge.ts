// ============================================================
// subtab-edge — integra o swipe horizontal da navegação
// principal (__root.tsx) com as sub-abas de cada rota.
//
// Cada rota com sub-abas chama useSubTabNav(tabs, activeTab, setTab).
// O swipe handler do __root.tsx chama swipeSubTab(dir):
//   - se houver próxima/anterior sub-aba na rota atual, avança ela
//   - se já está na borda (primeira/última sub-aba), retorna false
//     e o __root.tsx troca de rota principal
// ============================================================

import { useEffect } from "react";

type Advancer = (dir: 1 | -1) => boolean; // retorna true se avançou sub-aba

let currentAdvancer: Advancer | null = null;

/**
 * Tenta avançar a sub-aba da rota atual na direção dada.
 * dir = 1 (próxima) | -1 (anterior).
 * Retorna true se uma sub-aba foi trocada (rota não muda).
 * Retorna false se já estava na borda — quem chamou deve trocar de rota.
 */
export function swipeSubTab(dir: 1 | -1): boolean {
  if (!currentAdvancer) return false;
  return currentAdvancer(dir);
}

/**
 * Registra as sub-abas da rota ativa para que o swipe principal
 * consiga navegar entre elas antes de trocar de rota.
 */
export function useSubTabNav<T extends readonly string[]>(
  tabs: T,
  active: T[number],
  setTab: (t: T[number]) => void,
): void {
  useEffect(() => {
    const advancer: Advancer = (dir: 1 | -1) => {
      const idx = tabs.indexOf(active);
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= tabs.length) return false; // na borda
      setTab(tabs[nextIdx] as T[number]);
      return true;
    };
    currentAdvancer = advancer;
    return () => {
      // Só limpa se ainda for o advancer desta instância — evita race em
      // transições de rota onde a nova rota monta antes da antiga desmontar.
      if (currentAdvancer === advancer) currentAdvancer = null;
    };
  }, [tabs, active, setTab]);
}

/** Limpa o advancer — usado por rotas sem sub-abas. */
export function clearSubTabNav(): void {
  currentAdvancer = null;
}
