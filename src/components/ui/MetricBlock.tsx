// MetricBlock — exibe valor numérico + unidade + label de forma consistente.
// Usa font-metric (mono) para o número, alinhamento e hierarquia clara.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type MetricBlockProps = {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: string;
  state?: "good" | "warn" | "alert" | "info" | "neutral";
  className?: string;
  size?: "sm" | "md" | "lg";
};

const STATE_COLOR: Record<NonNullable<MetricBlockProps["state"]>, string> = {
  good: "text-state-good",
  warn: "text-state-warn",
  alert: "text-state-alert",
  info: "text-state-info",
  neutral: "text-foreground",
};

const SIZE: Record<NonNullable<MetricBlockProps["size"]>, string> = {
  sm: "text-lg",
  md: "text-2xl",
  lg: "text-4xl",
};

export function MetricBlock({
  label,
  value,
  unit,
  hint,
  state = "neutral",
  className,
  size = "md",
}: MetricBlockProps) {
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
        {label}
      </span>
      <div className="flex items-baseline gap-1">
        <span
          className={cn("font-[var(--font-metric)] leading-none", SIZE[size], STATE_COLOR[state])}
        >
          {value}
        </span>
        {unit && <span className="text-[11px] text-muted-foreground font-medium">{unit}</span>}
      </div>
      {hint && <span className="text-[10px] text-muted-foreground mt-0.5">{hint}</span>}
    </div>
  );
}
