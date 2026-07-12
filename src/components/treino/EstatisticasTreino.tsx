import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  exercises,
  findExercise,
  maxLoadOverTime,
  useSessions,
  volumeByGroup,
  weeklyVolume,
} from "@/lib/today-store";
import { BarChart3, LineChart as LineIcon, PieChart as PieIcon } from "lucide-react";

const GROUP_COLORS = [
  "oklch(0.68 0.19 35)",
  "oklch(0.74 0.21 40)",
  "oklch(0.6 0.118 184.704)",
  "oklch(0.828 0.189 84.429)",
  "oklch(0.769 0.188 70.08)",
  "oklch(0.72 0.17 150)",
];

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

export function EstatisticasTreino() {
  const sessions = useSessions();
  const [exId, setExId] = useState(exercises[0].id);
  const [windowDays, setWindowDays] = useState(30);

  const weekly = useMemo(() => weeklyVolume(sessions, 8), [sessions]);
  const evo = useMemo(() => maxLoadOverTime(sessions, exId), [sessions, exId]);
  const byGroup = useMemo(() => volumeByGroup(sessions, windowDays), [sessions, windowDays]);
  const totalGroupVol = byGroup.reduce((a, g) => a + g.volume, 0);

  const weeksTrained = new Set(
    sessions.map((s) => {
      const d = new Date(s.date);
      const ws = new Date(d);
      ws.setDate(d.getDate() - d.getDay());
      return ws.toISOString().slice(0, 10);
    }),
  ).size;

  return (
    <div className="space-y-3">
      <Card title="Volume semanal" icon={BarChart3}>
        <div className="h-40" data-no-swipe>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weekly}>
              <CartesianGrid stroke="oklch(0.28 0.005 20)" strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="week" stroke="var(--muted-foreground)" fontSize={10} />
              <YAxis stroke="var(--muted-foreground)" fontSize={10} />
              <Tooltip
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
                formatter={(v: number) => [`${v.toLocaleString("pt-BR")} kg`, "Volume"]}
              />
              <Bar dataKey="volume" fill="var(--primary)" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-[10px] text-muted-foreground">
          Total das últimas 8 semanas · {weeksTrained} semana(s) com treino.
        </p>
      </Card>

      <Card title="Evolução de carga" icon={LineIcon}>
        <select
          value={exId}
          onChange={(e) => setExId(e.target.value)}
          className="mb-3 w-full rounded-lg bg-background border border-border px-3 py-2 text-sm"
        >
          {exercises.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <div className="h-40" data-no-swipe>
          {evo.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <p className="text-xs text-muted-foreground italic">
                Sem registros para {findExercise(exId)?.name}.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={evo}>
                <CartesianGrid
                  stroke="oklch(0.28 0.005 20)"
                  strokeDasharray="2 4"
                  vertical={false}
                />
                <XAxis dataKey="date" stroke="var(--muted-foreground)" fontSize={10} />
                <YAxis stroke="var(--muted-foreground)" fontSize={10} />
                <Tooltip
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(v: number) => [`${v} kg`, "Carga máx"]}
                />
                <Line
                  type="monotone"
                  dataKey="carga"
                  stroke="var(--primary)"
                  strokeWidth={2}
                  dot={{ r: 3, fill: "var(--primary)" }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      <Card title="Volume por grupo muscular" icon={PieIcon}>
        <div className="mb-3 flex gap-1">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setWindowDays(d)}
              className={`rounded-md px-2.5 py-1 text-[10px] uppercase tracking-wider font-semibold ${
                windowDays === d
                  ? "bg-ember text-primary-foreground shadow-ember"
                  : "bg-secondary text-muted-foreground"
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
        {byGroup.length === 0 ? (
          <p className="text-xs text-muted-foreground italic">Sem dados nesse período.</p>
        ) : (
          <div className="h-40" data-no-swipe>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byGroup} layout="vertical">
                <CartesianGrid
                  stroke="oklch(0.28 0.005 20)"
                  strokeDasharray="2 4"
                  vertical={false}
                />
                <XAxis type="number" stroke="var(--muted-foreground)" fontSize={10} />
                <YAxis
                  dataKey="group"
                  type="category"
                  stroke="var(--muted-foreground)"
                  fontSize={9}
                  width={88}
                  tick={{ fontSize: 9 }}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(v: number) => [
                    `${v.toLocaleString("pt-BR")} kg (${Math.round((v / totalGroupVol) * 100)}%)`,
                    "Volume",
                  ]}
                />
                <Bar dataKey="volume" radius={[0, 6, 6, 0]}>
                  {byGroup.map((_, i) => (
                    <Cell key={i} fill={GROUP_COLORS[i % GROUP_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
