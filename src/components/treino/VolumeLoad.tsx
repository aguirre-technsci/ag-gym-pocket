import { useMemo, useState } from "react";
import { useSessions, volumeLoadByExercise, effectiveMuscleVolume } from "@/lib/today-store";
import { Layers, BarChart3, Info } from "lucide-react";

function fmtLoad(kg: number): string {
  if (kg >= 1000) return `${(kg / 1000).toFixed(1)}t`;
  return `${kg.toLocaleString("pt-BR")}kg`;
}

// ─── Volume Load por exercício ────────────────────────────────────────────────
function VolumeLoadTab() {
  const sessions = useSessions();
  const [days, setDays] = useState(7);
  const data = useMemo(() => volumeLoadByExercise(sessions, days), [sessions, days]);
  const maxLoad = data[0]?.load ?? 1;

  return (
    <div className="space-y-3">
      {/* Period selector */}
      <div className="flex gap-1.5">
        {[7, 14, 30].map((d) => (
          <button
            key={d}
            onClick={() => setDays(d)}
            className={`flex-1 rounded-lg py-1.5 text-[10px] font-semibold transition-colors ${
              days === d
                ? "bg-ember text-primary-foreground"
                : "bg-secondary/40 text-muted-foreground"
            }`}
          >
            {d}d
          </button>
        ))}
      </div>

      {data.length === 0 ? (
        <p className="text-center text-xs text-muted-foreground py-4">
          Nenhuma sessão registrada nos últimos {days} dias
        </p>
      ) : (
        <div className="space-y-2">
          {data.map((item) => (
            <div key={item.id} className="space-y-1">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium">{item.name}</p>
                  <p className="text-[10px] text-muted-foreground">{item.group}</p>
                </div>
                <p className="text-xs font-semibold tabular-nums">{fmtLoad(item.load)}</p>
              </div>
              <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-ember transition-all"
                  style={{ width: `${(item.load / maxLoad) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl bg-secondary/30 border border-border/50 p-2.5 flex gap-2">
        <Info className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5" />
        <p className="text-[10px] text-muted-foreground leading-relaxed">
          Volume Load = Carga × Reps × Séries. Métrica mais completa que apenas séries semanais para
          acompanhar progressão real.
        </p>
      </div>
    </div>
  );
}

// ─── Distribuição muscular efetiva ────────────────────────────────────────────
function DistribuicaoMuscularTab() {
  const sessions = useSessions();
  const [days, setDays] = useState(7);
  const data = useMemo(() => effectiveMuscleVolume(sessions, days), [sessions, days]);
  const maxSets = data[0]?.effectiveSets ?? 1;

  return (
    <div className="space-y-3">
      {/* Period selector */}
      <div className="flex gap-1.5">
        {[7, 14, 30].map((d) => (
          <button
            key={d}
            onClick={() => setDays(d)}
            className={`flex-1 rounded-lg py-1.5 text-[10px] font-semibold transition-colors ${
              days === d
                ? "bg-primary text-primary-foreground"
                : "bg-secondary/40 text-muted-foreground"
            }`}
          >
            {d}d
          </button>
        ))}
      </div>

      {data.length === 0 ? (
        <p className="text-center text-xs text-muted-foreground py-4">Nenhuma sessão registrada</p>
      ) : (
        <div className="space-y-2.5">
          {data.map((item) => (
            <div key={item.group}>
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs font-semibold">{item.group}</p>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="text-muted-foreground">{item.directSets} diretas</span>
                  {item.indirectSets > 0 && (
                    <span className="text-primary">+{item.indirectSets} ind.</span>
                  )}
                  <span className="font-bold">{item.effectiveSets} ef.</span>
                </div>
              </div>
              {/* Stacked bar: direct + indirect */}
              <div className="h-2 bg-secondary rounded-full overflow-hidden flex">
                <div
                  className="h-full bg-ember transition-all"
                  style={{ width: `${(item.directSets / maxSets) * 100}%` }}
                />
                {item.indirectSets > 0 && (
                  <div
                    className="h-full bg-primary/40 transition-all"
                    style={{ width: `${(item.indirectSets / maxSets) * 100}%` }}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl bg-secondary/30 border border-border/50 p-2.5 flex gap-2">
        <Info className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5" />
        <p className="text-[10px] text-muted-foreground leading-relaxed">
          <span className="text-ember font-semibold">■ Diretas</span> = séries com o músculo como
          alvo principal. <span className="text-primary font-semibold">■ Indiretas</span> = crédito
          proporcional como sinergista (ex: tríceps no supino). Volume efetivo combina ambos.
        </p>
      </div>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────
export function VolumeLoad() {
  const [tab, setTab] = useState<"load" | "musculos">("load");

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10">
            {tab === "load" ? (
              <BarChart3 className="h-4 w-4 text-primary" />
            ) : (
              <Layers className="h-4 w-4 text-primary" />
            )}
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
              Análise de Volume
            </p>
            <p className="text-sm font-semibold">
              {tab === "load" ? "Volume Load" : "Distribuição Muscular"}
            </p>
          </div>
        </div>
      </div>

      {/* Tab switcher */}
      <div className="flex gap-1 rounded-xl bg-secondary/40 p-1 mb-3">
        <button
          onClick={() => setTab("load")}
          className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
            tab === "load" ? "bg-card text-foreground shadow-card" : "text-muted-foreground"
          }`}
        >
          Volume Load
        </button>
        <button
          onClick={() => setTab("musculos")}
          className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
            tab === "musculos" ? "bg-card text-foreground shadow-card" : "text-muted-foreground"
          }`}
        >
          Por músculo
        </button>
      </div>

      {tab === "load" ? <VolumeLoadTab /> : <DistribuicaoMuscularTab />}
    </div>
  );
}
