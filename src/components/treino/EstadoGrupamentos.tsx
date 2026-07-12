import { useMemo } from "react";
import { Layers } from "lucide-react";
import { findExercise, useSessions, useProfile, useWellness } from "@/lib/today-store";
import {
  classifyVolume,
  dynamicMRVFor,
  isHardSet,
  VOLUME_LANDMARKS,
  type VolumeZone,
} from "@/domain/training";

const ZONE_LABEL: Record<VolumeZone, string> = {
  abaixo_MEV: "Abaixo do MEV",
  MEV_MAV: "MEV",
  MAV_MRV: "MAV",
  acima_MRV: "Acima do MRV",
};

const ZONE_COLOR: Record<VolumeZone, string> = {
  abaixo_MEV: "text-state-alert",
  MEV_MAV: "text-state-info",
  MAV_MRV: "text-state-good",
  acima_MRV: "text-state-warn",
};

export function EstadoGrupamentos() {
  const sessions = useSessions();
  const profile = useProfile();
  const wellness = useWellness();

  const rows = useMemo(() => {
    const since = Date.now() - 7 * 86400_000;
    const w7 = wellness.filter((w) => new Date(w.date).getTime() >= since);
    const map = new Map<string, number>();
    for (const s of sessions) {
      if (new Date(s.date).getTime() < since) continue;
      if (!isHardSet(s)) continue;
      const ex = findExercise(s.exerciseId);
      const g = ex?.group ?? "Outro";
      map.set(g, (map.get(g) ?? 0) + s.series);
    }
    // MRV ajustado por contexto (cutting/sono/estresse/idade) — mesma fonte
    // usada por TreinoHoje/SugestaoProgressao, para que a zona MEV/MAV/MRV
    // mostrada aqui não contradiga a zona mostrada na aba "Hoje".
    return Object.keys(VOLUME_LANDMARKS).map((group) => {
      const hard = map.get(group) ?? 0;
      const mrv = dynamicMRVFor(group, profile, w7);
      const zone = classifyVolume(hard, group, mrv.adjustedMRV);
      const lm = { ...VOLUME_LANDMARKS[group], MRV: mrv.adjustedMRV };
      return { group, hard, zone, lm };
    });
  }, [sessions, profile, wellness]);

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2">
        <Layers className="h-4 w-4 text-primary" />
        <h2 className="font-display text-lg leading-none">Estado dos grupamentos</h2>
      </header>
      <ul className="space-y-2">
        {rows.map((r) => {
          const max = r.lm.MRV * 1.2;
          const mevPct = (r.lm.MEV / max) * 100;
          const mavPct = (r.lm.MAV / max) * 100;
          const mrvPct = (r.lm.MRV / max) * 100;
          const hardPct = Math.min(100, (r.hard / max) * 100);
          return (
            <li key={r.group} className="rounded-xl border border-border bg-secondary/30 p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">{r.group}</p>
                <p className={`text-sm font-medium ${ZONE_COLOR[r.zone]}`}>{ZONE_LABEL[r.zone]}</p>
              </div>
              <div className="mt-2 relative h-1.5 rounded-full bg-state-alert/15 overflow-hidden">
                <div
                  className="absolute inset-y-0 bg-state-info/25"
                  style={{ left: `${mevPct}%`, right: `${100 - mavPct}%` }}
                />
                <div
                  className="absolute inset-y-0 bg-state-good/25"
                  style={{ left: `${mavPct}%`, right: `${100 - mrvPct}%` }}
                />
                <div
                  className="absolute inset-y-0 bg-state-warn/25"
                  style={{ left: `${mrvPct}%`, right: 0 }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-foreground/70"
                  style={{ width: `${hardPct}%`, transition: "width 400ms ease" }}
                />
                {[mevPct, mavPct, mrvPct].map((p, i) => (
                  <div
                    key={i}
                    className="absolute top-[-2px] bottom-[-2px] w-px bg-foreground/40"
                    style={{ left: `${p}%` }}
                  />
                ))}
              </div>
              <p className="mt-1 text-[10px] text-muted-foreground tabular-nums">
                {r.hard} hard sets/sem · MEV {r.lm.MEV} · MAV {r.lm.MAV} · MRV {r.lm.MRV}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[10px] text-muted-foreground/80 leading-relaxed">
        Hard sets diretos (RIR ≤ 3) por grupo principal nos últimos 7 dias — não inclui contribuição
        de sinergistas. Landmarks de Israetel/Helms.
      </p>
    </section>
  );
}
