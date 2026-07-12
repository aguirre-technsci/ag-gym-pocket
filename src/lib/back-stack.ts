// ============================================================
// back-stack — Sistema centralizado de back-press Android
//
// ÚNICA fonte de verdade para o botão/gesto de voltar.
//
// Prioridade de resolução (mais interna → mais externa):
//   1. Handler local registrado (overlay, FAB, drawer, sub-aba)
//   2. Pathname ≠ "/" → navega para "/"
//   3. Pathname === "/" → double-back-to-exit
//
// Sub-abas usam useState local + useBackHandler — sem navigate(),
// sem history empilhado. Simples e confiável.
//
// Tabs principais usam Link com replace=true — sem empilhamento.
// ============================================================

import { useEffect, useRef } from "react";

// ── Pilha de handlers locais ───────────────────────────────

type BackHandler = () => void;
const stack: Array<{ id: number; fn: BackHandler }> = [];
let nextId = 1;

export function pushBackHandler(fn: BackHandler): () => void {
  const id = nextId++;
  stack.push({ id, fn });
  return () => {
    const idx = stack.findIndex((h) => h.id === id);
    if (idx !== -1) stack.splice(idx, 1);
  };
}

/** Executa o handler do topo. Retorna true se havia um handler. */
export function consumeTopBackHandler(): boolean {
  if (stack.length === 0) return false;
  const top = stack[stack.length - 1];
  top.fn();
  return true;
}

/**
 * Registra um handler enquanto `active` for true.
 * Remove automaticamente quando `active` vira false ou componente desmonta.
 */
export function useBackHandler(active: boolean, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    return pushBackHandler(() => onBackRef.current());
  }, [active]);
}
