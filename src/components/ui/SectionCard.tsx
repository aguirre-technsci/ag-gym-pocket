import * as React from "react";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

interface SectionCardProps extends React.HTMLAttributes<HTMLElement> {
  eyebrow?: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
  tone?: "default" | "good" | "warn" | "alert" | "info";
  flush?: boolean;
}

const TONE_BORDER = {
  default: "border-border bg-card",
  good: "border-[color:var(--state-good-bd)] bg-card",
  warn: "border-[color:var(--state-warn-bd)] bg-card",
  alert: "border-[color:var(--state-alert-bd)] bg-card",
  info: "border-[color:var(--state-info-bd)] bg-card",
} as const;

/**
 * Wrapper consistente para blocos de tela.
 * Header opcional com overline + ícone + ação.
 */
export const SectionCard = React.forwardRef<HTMLElement, SectionCardProps>(
  ({ eyebrow, icon: Icon, action, tone = "default", flush, className, children, ...rest }, ref) => (
    <section
      ref={ref}
      className={cn(
        "rounded-2xl border text-card-foreground shadow-card",
        TONE_BORDER[tone],
        flush ? "" : "p-4",
        className,
      )}
      {...rest}
    >
      {(eyebrow || action) && (
        <header
          className={cn("flex items-center justify-between", flush ? "px-4 pt-4 pb-2" : "mb-3")}
        >
          <div className="flex items-center gap-1.5 text-muted-foreground">
            {Icon && <Icon className="h-3.5 w-3.5 text-primary" />}
            {eyebrow && (
              <span className="text-[10px] uppercase tracking-widest font-semibold">{eyebrow}</span>
            )}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  ),
);
SectionCard.displayName = "SectionCard";
