import { Minus, Plus } from "lucide-react";

export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  suffix,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  suffix?: string;
}) {
  return (
    <div className="flex items-center gap-1 rounded-xl bg-secondary/60 border border-border px-2 py-1.5">
      <button
        onClick={() => onChange(Math.max(min, value - step))}
        className="flex h-7 w-7 items-center justify-center rounded-lg text-primary active:scale-90"
        aria-label="Diminuir"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="flex-1 text-center text-sm font-semibold tabular-nums min-w-[48px]">
        {Number.isInteger(value) ? value : value.toFixed(2).replace(/\.?0+$/, "")}
        {suffix ? ` ${suffix}` : ""}
      </span>
      <button
        onClick={() => onChange(value + step)}
        className="flex h-7 w-7 items-center justify-center rounded-lg text-primary active:scale-90"
        aria-label="Aumentar"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
