// ConfidenceDot — mostra o nível de confiança de uma recomendação.
// Três bolinhas — preenchidas conforme alta/média/baixa.

import { cn } from "@/lib/utils";

export type Confidence = "alta" | "media" | "baixa" | "insuficiente";

export type ConfidenceDotProps = {
  level: Confidence | string;
  label?: boolean;
  className?: string;
};

function normalize(level: string): Confidence {
  const l = level.toLowerCase();
  if (l.startsWith("alt")) return "alta";
  if (l.startsWith("med") || l.startsWith("méd")) return "media";
  if (l.startsWith("bai")) return "baixa";
  return "insuficiente";
}

const FILLED: Record<Confidence, number> = {
  alta: 3,
  media: 2,
  baixa: 1,
  insuficiente: 0,
};

const COLOR: Record<Confidence, string> = {
  alta: "bg-state-good",
  media: "bg-state-warn",
  baixa: "bg-state-alert",
  insuficiente: "bg-muted",
};

export function ConfidenceDot({ level, label = true, className }: ConfidenceDotProps) {
  const norm = normalize(String(level));
  const filled = FILLED[norm];
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span className="flex items-center gap-0.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={cn("h-1.5 w-1.5 rounded-full", i < filled ? COLOR[norm] : "bg-border")}
          />
        ))}
      </span>
      {label && (
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
          {norm === "insuficiente" ? "—" : norm}
        </span>
      )}
    </span>
  );
}
