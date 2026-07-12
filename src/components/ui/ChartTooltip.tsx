import type { TooltipProps } from "recharts";

/**
 * Tooltip único e padronizado para todos os Recharts do app.
 * - fundo card sólido, borda fina, sombra leve
 * - tipografia tabular para alinhar números
 * - aceita unit por série via `unitMap` ou um único `unit`
 */
export function ChartTooltip({
  active,
  payload,
  label,
  unit,
  unitMap,
  labelFormatter,
}: TooltipProps<number, string> & {
  unit?: string;
  unitMap?: Record<string, string>;
  labelFormatter?: (label: string | number) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-border bg-card/95 backdrop-blur-sm px-3 py-2 shadow-card text-xs">
      {label !== undefined && (
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">
          {labelFormatter ? labelFormatter(label as string | number) : label}
        </p>
      )}
      <ul className="space-y-0.5">
        {payload.map((p, i) => {
          const u = unitMap?.[p.dataKey as string] ?? unit ?? "";
          return (
            <li key={i} className="flex items-center gap-2 tabular-nums">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ background: p.color ?? "currentColor" }}
              />
              <span className="text-muted-foreground">{p.name ?? p.dataKey}</span>
              <span className="ml-auto font-semibold text-foreground">
                {typeof p.value === "number"
                  ? p.value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })
                  : p.value}
                {u && <span className="text-muted-foreground font-normal ml-0.5">{u}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Props padronizadas para CartesianGrid — eixo leve e discreto. */
export const CHART_GRID_PROPS = {
  stroke: "oklch(0.28 0.005 20)",
  strokeDasharray: "2 4",
  vertical: false,
};

/** Props padronizadas para XAxis/YAxis. */
export const CHART_AXIS_PROPS = {
  stroke: "oklch(0.55 0.01 20)",
  fontSize: 10,
  tickLine: false,
  axisLine: false,
};
