import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { calcTargets, kcalByDay, lastNDates, useMeals, useProfile } from "@/lib/today-store";
import { Flame, Beef, Target } from "lucide-react";

function Card({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2">
        <Icon className="h-4 w-4 text-primary" />
        <h3 className="font-display text-xl leading-none">{title}</h3>
      </header>
      {children}
    </div>
  );
}

export function EstatisticasComida() {
  const meals = useMeals();
  const profile = useProfile();
  const targets = calcTargets(profile);
  const [windowDays, setWindowDays] = useState(7);

  const data = useMemo(
    () =>
      kcalByDay(meals, lastNDates(windowDays)).map((d) => ({
        ...d,
        short: d.date.slice(5),
      })),
    [meals, windowDays],
  );

  const aderencia = (() => {
    const eligible = data.filter((d) => d.kcal > 0);
    if (eligible.length === 0) return 0;
    const ok = eligible.filter(
      (d) => d.kcal >= targets.kcal * 0.9 && d.kcal <= targets.kcal * 1.1,
    ).length;
    return Math.round((ok / eligible.length) * 100);
  })();

  const avgKcal = (() => {
    const vals = data.filter((d) => d.kcal > 0).map((d) => d.kcal);
    if (vals.length === 0) return 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  })();
  const avgProt = (() => {
    const vals = data.filter((d) => d.prot > 0).map((d) => d.prot);
    if (vals.length === 0) return 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  })();

  return (
    <div className="space-y-3">
      <div className="flex gap-1">
        {[7, 30, 90].map((d) => (
          <button
            key={d}
            onClick={() => setWindowDays(d)}
            className={`flex-1 rounded-md px-2 py-1.5 text-[10px] uppercase tracking-wider font-semibold ${
              windowDays === d
                ? "bg-ember text-primary-foreground shadow-ember"
                : "bg-secondary text-muted-foreground"
            }`}
          >
            {d} dias
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-[10px] uppercase text-muted-foreground">Média kcal</p>
          <p className="font-display text-2xl mt-1">{avgKcal}</p>
          <p className="text-[10px] text-muted-foreground">meta {targets.kcal}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-[10px] uppercase text-muted-foreground">Média prot</p>
          <p className="font-display text-2xl mt-1">{avgProt}g</p>
          <p className="text-[10px] text-muted-foreground">meta {targets.prot}g</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-[10px] uppercase text-muted-foreground">Aderência</p>
          <p className="font-display text-2xl mt-1">{aderencia}%</p>
          <p className="text-[10px] text-muted-foreground">±10% da meta</p>
        </div>
      </div>

      <Card title="Calorias por dia" icon={Flame}>
        <div className="h-44" data-no-swipe>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <CartesianGrid stroke="oklch(0.28 0.005 20)" strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="short" stroke="var(--muted-foreground)" fontSize={10} />
              <YAxis stroke="var(--muted-foreground)" fontSize={10} />
              <Tooltip
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
                formatter={(v: number) => [`${Math.round(v)} kcal`, "Calorias"]}
              />
              <ReferenceLine
                y={targets.kcal}
                stroke="var(--primary)"
                strokeDasharray="4 4"
                label={{ value: "meta", fill: "var(--primary)", fontSize: 9, position: "right" }}
              />
              <Bar dataKey="kcal" fill="var(--primary)" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card title="Proteína por dia" icon={Beef}>
        <div className="h-44" data-no-swipe>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid stroke="oklch(0.28 0.005 20)" strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="short" stroke="var(--muted-foreground)" fontSize={10} />
              <YAxis stroke="var(--muted-foreground)" fontSize={10} />
              <Tooltip
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
                formatter={(v: number) => [`${Math.round(v)} g`, "Proteína"]}
              />
              <ReferenceLine y={targets.prot} stroke="var(--primary)" strokeDasharray="4 4" />
              <Line
                type="monotone"
                dataKey="prot"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={{ r: 3, fill: "var(--primary)" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-primary" />
          <h3 className="font-display text-xl leading-none">Dica</h3>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {avgKcal === 0
            ? "Registre suas refeições no HOJE para ver a evolução aqui."
            : avgKcal < targets.kcal * 0.9
              ? `Você está consumindo ${Math.round(targets.kcal - avgKcal)} kcal a menos que a meta. Bom pra cutting; revise se objetivo é manter/bulk.`
              : avgKcal > targets.kcal * 1.1
                ? `Você está ${Math.round(avgKcal - targets.kcal)} kcal acima da meta. Bom pra bulk; reduza se objetivo é cutting.`
                : "Consumo bem dentro da meta. Mantenha a consistência."}
        </p>
      </div>
    </div>
  );
}
