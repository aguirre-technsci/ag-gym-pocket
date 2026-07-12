import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  addWeightLog,
  removeWeightLog,
  saveProfile,
  todayStr,
  useProfile,
  useWeightLogs,
} from "@/lib/today-store";
import { Plus, Scale, X } from "lucide-react";

export function RegistroPeso() {
  const logs = useWeightLogs();
  const profile = useProfile();
  const [adding, setAdding] = useState(false);
  const [weight, setWeight] = useState(String(profile.weight));
  const [bf, setBf] = useState("");

  const sorted = useMemo(() => [...logs].sort((a, b) => a.date.localeCompare(b.date)), [logs]);

  const submit = () => {
    const w = parseFloat(weight);
    if (!w) return;
    const bfNum = bf ? parseFloat(bf) : undefined;
    addWeightLog(w, bfNum);
    // Atualiza perfil pra refletir peso atual mais recente
    saveProfile({
      ...profile,
      weight: w,
      currentBodyFat: bfNum ?? profile.currentBodyFat,
    });
    setAdding(false);
    setBf("");
  };

  const data = sorted.map((l) => ({ date: l.date.slice(5), weight: l.weight, full: l }));

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember shadow-ember">
            <Scale className="h-5 w-5 text-primary-foreground" />
          </span>
          <div>
            <h2 className="font-display text-2xl leading-none">Pesagens</h2>
            <p className="text-[11px] text-muted-foreground mt-1">{logs.length} registro(s)</p>
          </div>
        </div>
        {!adding && (
          <button
            onClick={() => setAdding(true)}
            className="flex h-9 items-center gap-1 rounded-full bg-ember px-3 text-xs font-semibold text-primary-foreground shadow-ember active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" /> Hoje
          </button>
        )}
      </header>

      {adding && (
        <div className="mb-3 rounded-xl border border-primary/40 bg-secondary/40 p-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Peso (kg)
              <input
                type="number"
                inputMode="decimal"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="mt-0.5 w-full rounded bg-background border border-border px-2 py-1.5 text-sm"
              />
            </label>
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
              %BF (opcional)
              <input
                type="number"
                inputMode="decimal"
                value={bf}
                onChange={(e) => setBf(e.target.value)}
                className="mt-0.5 w-full rounded bg-background border border-border px-2 py-1.5 text-sm"
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              onClick={submit}
              className="flex-1 rounded-lg bg-ember px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-ember"
            >
              Registrar ({todayStr().slice(5)})
            </button>
            <button
              onClick={() => setAdding(false)}
              className="rounded-lg border border-border px-3 py-1.5 text-xs"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {sorted.length >= 2 && (
        <div className="h-40 mb-3" data-no-swipe>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid stroke="oklch(0.28 0.005 20)" strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="date" stroke="var(--muted-foreground)" fontSize={10} />
              <YAxis stroke="var(--muted-foreground)" fontSize={10} domain={["auto", "auto"]} />
              <Tooltip
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
                formatter={(v: number) => [`${v} kg`, "Peso"]}
              />
              <Line
                type="monotone"
                dataKey="weight"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={{ r: 3, fill: "var(--primary)" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <ul className="space-y-1.5 max-h-48 overflow-y-auto">
        {sorted
          .slice()
          .reverse()
          .map((l) => (
            <li
              key={l.id}
              className="flex items-center justify-between rounded-lg border border-border bg-secondary/30 px-3 py-2 text-xs"
            >
              <span className="text-muted-foreground">{l.date}</span>
              <span className="font-semibold">
                {l.weight} kg
                {l.bodyFat !== undefined && (
                  <span className="ml-2 text-muted-foreground">{l.bodyFat}%</span>
                )}
              </span>
              <button
                onClick={() => removeWeightLog(l.id)}
                className="text-muted-foreground hover:text-destructive"
                aria-label="Remover"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        {sorted.length === 0 && (
          <li className="text-xs text-muted-foreground italic">Nenhuma pesagem registrada.</li>
        )}
      </ul>
    </section>
  );
}
