import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** "2025-06-29" → "29/06/25". Duplicada em 3 componentes antes de vir pra cá. */
export function fmtDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

/** Cor de texto pra um "tom" semântico simples. Duplicada (com assinaturas divergindo) em Faltam.tsx e Consistencia.tsx. */
export function toneText(t: "emerald" | "primary" | "sky" | "amber"): string {
  switch (t) {
    case "emerald":
      return "text-emerald-400";
    case "sky":
      return "text-sky-400";
    case "amber":
      return "text-amber-400";
    default:
      return "text-primary";
  }
}

/**
 * Classe de borda/fundo pro botão "cartão selecionável" (sexo, atividade, nível
 * de experiência, objetivo, grupos musculares, etc). Mesmo par ativo/inativo
 * reimplementado em vários lugares (Onboarding, SobreMim, MetasObjetivo, MeusTreinos)
 * — só o padding/grid em volta mudava, a lógica de cor era idêntica.
 * `inactiveBg` cobre a única variação real entre os call sites.
 */
export function optionCardClass(
  active: boolean,
  inactiveBg: "secondary" | "background" = "background",
): string {
  if (active) return "bg-ember border-transparent text-primary-foreground shadow-ember";
  return inactiveBg === "secondary"
    ? "border-border bg-secondary/30"
    : "border-border bg-background text-foreground";
}
