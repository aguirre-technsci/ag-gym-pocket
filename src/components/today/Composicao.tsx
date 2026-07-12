import { Activity as ActIcon } from "lucide-react";
import { useProfile } from "@/lib/today-store";
import { composition, classifyFFMI } from "@/domain/composition";

export function Composicao() {
  const profile = useProfile();
  const comp = composition({
    weight: profile.weight,
    heightCm: profile.height,
    sex: profile.sex,
    bodyFatPct: profile.currentBodyFat,
  });
  const bfMeasured = profile.currentBodyFat != null;
  const ffmiClass = classifyFFMI(comp.ffmi, profile.sex);

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2 text-muted-foreground">
        <ActIcon className="h-3.5 w-3.5" />
        <span className="text-[10px] uppercase tracking-widest font-semibold">
          Composição corporal
        </span>
      </header>
      <div className="grid grid-cols-2 gap-2">
        <Tile label="Peso" value={`${comp.weight}`} unit="kg" />
        <Tile
          label={bfMeasured ? "BF medido" : "BF estimado"}
          value={`${comp.bodyFatPct}`}
          unit="%"
          dim={!bfMeasured}
        />
        <Tile label="Massa magra" value={`${comp.lbm}`} unit="kg" accent />
        <Tile label="Gordura" value={`${comp.fat}`} unit="kg" />
      </div>
      <div className="mt-2 rounded-xl border border-border bg-secondary/30 px-3 py-2 flex items-baseline justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">FFMI</p>
          <p className="font-display text-2xl leading-none mt-0.5">{comp.ffmi}</p>
        </div>
        <p className="text-[11px] text-muted-foreground capitalize">{ffmiClass}</p>
      </div>
      {!bfMeasured && (
        <p className="mt-2 text-[10px] text-muted-foreground">
          Informe seu %BF em Metas para cálculos exatos. Hoje usando estimativa conservadora (
          {comp.bodyFatPct}%).
        </p>
      )}
    </section>
  );
}

function Tile({
  label,
  value,
  unit,
  accent,
  dim,
}: {
  label: string;
  value: string;
  unit: string;
  accent?: boolean;
  dim?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border px-3 py-2 ${
        accent ? "border-primary/40 bg-primary/10" : "border-border bg-secondary/30"
      } ${dim ? "opacity-80" : ""}`}
    >
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={`font-display text-2xl leading-none mt-0.5 ${accent ? "text-primary" : ""}`}>
        {value}
        <span className="text-[11px] text-muted-foreground ml-1">{unit}</span>
      </p>
    </div>
  );
}
