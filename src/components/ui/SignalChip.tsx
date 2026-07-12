// SignalChip — pequena pílula que comunica um estado fisiológico/sinal.
// Usado em headers, cards, listas para sinalizar good/warn/alert/info.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type SignalChipProps = {
  state: "good" | "warn" | "alert" | "info" | "neutral";
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
};

const STATES: Record<SignalChipProps["state"], string> = {
  good: "border-[var(--state-good-bd)] bg-[var(--state-good-bg)] text-state-good",
  warn: "border-[var(--state-warn-bd)] bg-[var(--state-warn-bg)] text-state-warn",
  alert: "border-[var(--state-alert-bd)] bg-[var(--state-alert-bg)] text-state-alert",
  info: "border-[var(--state-info-bd)] bg-[var(--state-info-bg)] text-state-info",
  neutral: "border-border bg-secondary text-muted-foreground",
};

export function SignalChip({ state, children, icon, className }: SignalChipProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
        STATES[state],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}
