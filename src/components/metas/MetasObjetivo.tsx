import { useEffect, useState } from "react";
import { Goal, Profile, saveProfile, useProfile } from "@/lib/today-store";
import { Target } from "lucide-react";
import { optionCardClass } from "@/lib/utils";

const GOAL_OPTS: { v: Goal; label: string; hint: string }[] = [
  { v: "cut", label: "Cutting", hint: "perder gordura" },
  { v: "manter", label: "Manter", hint: "recomposição" },
  { v: "bulk", label: "Bulking", hint: "ganhar massa" },
];

export function MetasObjetivo() {
  const profile = useProfile();
  const [editing, setEditing] = useState(false);
  const [tw, setTw] = useState(String(profile.targetWeight ?? ""));
  const [tbf, setTbf] = useState(String(profile.targetBodyFat ?? ""));
  const [cbf, setCbf] = useState(String(profile.currentBodyFat ?? ""));
  const [tdate, setTdate] = useState(profile.targetDate ?? "");

  // Sincroniza estado local quando profile muda externamente
  useEffect(() => {
    if (!editing) {
      setTw(String(profile.targetWeight ?? ""));
      setTbf(String(profile.targetBodyFat ?? ""));
      setCbf(String(profile.currentBodyFat ?? ""));
      setTdate(profile.targetDate ?? "");
    }
  }, [profile, editing]);

  const save = () => {
    const next: Profile = {
      ...profile,
      targetWeight: tw ? parseFloat(tw) : undefined,
      targetBodyFat: tbf ? parseFloat(tbf) : undefined,
      currentBodyFat: cbf ? parseFloat(cbf) : undefined,
      targetDate: tdate || undefined,
    };
    saveProfile(next);
    setEditing(false);
  };

  const delta =
    profile.targetWeight !== undefined ? profile.targetWeight - profile.weight : undefined;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember shadow-ember">
          <Target className="h-5 w-5 text-primary-foreground" />
        </span>
        <div className="flex-1">
          <h2 className="font-display text-2xl leading-none">Objetivo</h2>
          <p className="text-[11px] text-muted-foreground mt-1">Peso e composição corporal alvo.</p>
        </div>
        {!editing && profile.goal !== "manter" && (
          <button
            onClick={() => setEditing(true)}
            className="rounded-full border border-border bg-secondary px-3 py-1.5 text-xs"
          >
            Editar
          </button>
        )}
      </header>

      <div className="mb-3">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-1.5">
          Fase
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {GOAL_OPTS.map((o) => (
            <button
              key={o.v}
              onClick={() => saveProfile({ ...profile, goal: o.v })}
              className={`rounded-lg border px-2 py-2 text-xs transition ${optionCardClass(profile.goal === o.v)}`}
            >
              <div className="font-semibold">{o.label}</div>
              <div className="text-[9px] opacity-80">{o.hint}</div>
            </button>
          ))}
        </div>
      </div>

      {profile.goal !== "manter" && (
        <>
          {!editing ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-border bg-secondary/30 p-3">
                <p className="text-[10px] uppercase text-muted-foreground">Peso alvo</p>
                <p className="font-display text-2xl mt-1">
                  {profile.targetWeight ? `${profile.targetWeight} kg` : "—"}
                </p>
                {delta !== undefined && (
                  <p className={`text-[10px] ${delta < 0 ? "text-success" : "text-primary"}`}>
                    {delta > 0 ? "+" : ""}
                    {delta.toFixed(1)} kg
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-border bg-secondary/30 p-3">
                <p className="text-[10px] uppercase text-muted-foreground">% Gordura alvo</p>
                <p className="font-display text-2xl mt-1">
                  {profile.targetBodyFat ? `${profile.targetBodyFat}%` : "—"}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  atual {profile.currentBodyFat ? `${profile.currentBodyFat}%` : "?"}
                </p>
              </div>
              <div className="col-span-2 rounded-xl border border-border bg-secondary/30 p-3">
                <p className="text-[10px] uppercase text-muted-foreground">Prazo (opcional)</p>
                <p className="text-sm mt-1">
                  {profile.targetDate
                    ? new Date(profile.targetDate + "T00:00:00").toLocaleDateString("pt-BR", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })
                    : "sem prazo definido"}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Peso alvo (kg)
                  <input
                    type="number"
                    inputMode="decimal"
                    value={tw}
                    onChange={(e) => setTw(e.target.value)}
                    className="mt-1 w-full rounded-lg bg-background border border-border px-2 py-2 text-sm"
                  />
                </label>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  %BF alvo
                  <input
                    type="number"
                    inputMode="decimal"
                    value={tbf}
                    onChange={(e) => setTbf(e.target.value)}
                    className="mt-1 w-full rounded-lg bg-background border border-border px-2 py-2 text-sm"
                  />
                </label>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  %BF atual
                  <input
                    type="number"
                    inputMode="decimal"
                    value={cbf}
                    onChange={(e) => setCbf(e.target.value)}
                    className="mt-1 w-full rounded-lg bg-background border border-border px-2 py-2 text-sm"
                  />
                </label>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Prazo
                  <input
                    type="date"
                    value={tdate}
                    onChange={(e) => setTdate(e.target.value)}
                    className="mt-1 w-full rounded-lg bg-background border border-border px-2 py-2 text-sm"
                  />
                </label>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  onClick={save}
                  className="flex-1 rounded-lg bg-ember px-3 py-2 text-sm font-semibold text-primary-foreground shadow-ember"
                >
                  Salvar
                </button>
                <button
                  onClick={() => setEditing(false)}
                  className="rounded-lg border border-border px-3 py-2 text-sm"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
