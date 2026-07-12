import { useMemo, useState } from "react";
import {
  BODY_FAT_REGION_DEFS,
  type BodyFatRegionKey,
  addBodyFatRegion,
  removeBodyFatRegion,
  useBodyFatRegions,
} from "@/lib/today-store";
import { Percent, Plus, Trash2, TrendingDown, TrendingUp, Minus } from "lucide-react";
import { fmtDate } from "@/lib/utils";

export function GorduraPorRegiao() {
  const entries = useBodyFatRegions();
  const [open, setOpen] = useState(false);
  const [region, setRegion] = useState<BodyFatRegionKey>("total");
  const [value, setValue] = useState("");
  const [isMm, setIsMm] = useState(false);

  const summary = useMemo(() => {
    return BODY_FAT_REGION_DEFS.map((def) => {
      const list = entries
        .filter((e) => e.region === def.key)
        .sort((a, b) => a.date.localeCompare(b.date));
      const last = list[list.length - 1];
      const prev = list[list.length - 2];
      const delta = last && prev ? last.value - prev.value : null;
      return { def, last, delta, count: list.length };
    });
  }, [entries]);

  const submit = () => {
    const v = parseFloat(value.replace(",", "."));
    if (!Number.isFinite(v) || v <= 0) return;
    addBodyFatRegion(region, v, isMm);
    setValue("");
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember shadow-ember">
            <Percent className="h-5 w-5 text-primary-foreground" />
          </span>
          <div>
            <h2 className="font-display text-2xl leading-none">% Gordura</h2>
            <p className="text-[11px] text-muted-foreground mt-1">
              Percentual por região corporal.
            </p>
          </div>
        </div>
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-ember text-primary-foreground shadow-ember active:scale-95"
          aria-label="Adicionar registro"
        >
          <Plus className="h-4 w-4" />
        </button>
      </header>

      {open && (
        <div className="mb-3 rounded-xl border border-border bg-secondary/30 p-3 space-y-2">
          <div className="grid grid-cols-[1fr_90px_auto] gap-2">
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value as BodyFatRegionKey)}
              className="rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
            >
              {BODY_FAT_REGION_DEFS.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              inputMode="decimal"
              placeholder={isMm ? "mm" : "%"}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
            />
            <button
              onClick={submit}
              className="rounded-lg bg-ember px-3 py-2 text-sm font-semibold text-primary-foreground shadow-ember"
            >
              Salvar
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Unidade
            </span>
            <div className="flex rounded-lg border border-border overflow-hidden">
              <button
                onClick={() => setIsMm(false)}
                className={`px-3 py-1 text-xs font-semibold transition ${!isMm ? "bg-ember text-primary-foreground" : "bg-background text-muted-foreground"}`}
              >
                %
              </button>
              <button
                onClick={() => setIsMm(true)}
                className={`px-3 py-1 text-xs font-semibold transition ${isMm ? "bg-ember text-primary-foreground" : "bg-background text-muted-foreground"}`}
              >
                mm
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {summary.map(({ def, last, delta }) => {
          const Icon =
            delta == null ? Minus : delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Minus;
          // Para %gordura: queda é positivo (verde), aumento é negativo (rose)
          const tone =
            delta == null
              ? "text-muted-foreground"
              : delta < 0
                ? "text-state-good"
                : delta > 0
                  ? "text-state-alert"
                  : "text-muted-foreground";
          const unit = last?.isMm ? "mm" : "%";
          return (
            <div key={def.key} className="rounded-xl border border-border bg-secondary/30 p-2.5">
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
                {def.label}
              </p>
              <div className="mt-1 flex items-baseline justify-between gap-1">
                <p className="font-display text-xl leading-none text-foreground">
                  {last ? `${last.value.toFixed(1)}` : "—"}
                  {last && <span className="text-xs text-muted-foreground ml-0.5">{unit}</span>}
                </p>
                {delta != null && (
                  <span className={`flex items-center gap-0.5 text-[10px] font-semibold ${tone}`}>
                    <Icon className="h-3 w-3" />
                    {delta > 0 ? "+" : ""}
                    {delta.toFixed(1)}
                  </span>
                )}
              </div>
              {last && (
                <p className="mt-1 text-[10px] text-muted-foreground">{fmtDate(last.date)}</p>
              )}
            </div>
          );
        })}
      </div>

      {entries.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[11px] uppercase tracking-widest text-muted-foreground font-semibold">
            Histórico ({entries.length})
          </summary>
          <ul className="mt-2 max-h-64 overflow-y-auto divide-y divide-border rounded-lg border border-border">
            {entries
              .slice()
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((e) => {
                const def = BODY_FAT_REGION_DEFS.find((d) => d.key === e.region);
                return (
                  <li key={e.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <span className="text-muted-foreground">{fmtDate(e.date)}</span>
                    <span className="flex-1 ml-3 text-foreground">{def?.label ?? e.region}</span>
                    <span className="font-semibold text-foreground mr-3">
                      {e.value.toFixed(1)} {e.isMm ? "mm" : "%"}
                    </span>
                    <button
                      onClick={() => removeBodyFatRegion(e.id)}
                      className="text-muted-foreground hover:text-destructive"
                      aria-label="Remover"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
          </ul>
        </details>
      )}
    </section>
  );
}
