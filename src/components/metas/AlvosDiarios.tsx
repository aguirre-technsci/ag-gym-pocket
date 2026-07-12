import { useState, useEffect } from "react";
import { calcTargets, useProfile, saveProfile } from "@/lib/today-store";
import { Beef, Droplet, Pill, Flame, Sparkles, Pencil, RotateCcw } from "lucide-react";

function TargetTile({
  icon: Icon,
  label,
  value,
  unit,
  sub,
  highlight,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  unit: string;
  sub?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-3 ${highlight ? "border-primary/40 bg-primary/5" : "border-border bg-secondary/30"}`}
    >
      <div className="flex items-center gap-1.5 text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
        <span className="text-[10px] uppercase tracking-widest font-semibold">{label}</span>
      </div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="font-display text-2xl leading-none text-foreground">{value}</span>
        <span className="text-[11px] text-muted-foreground">{unit}</span>
      </div>
      {sub && <p className="text-[10px] text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );
}

export function AlvosDiarios() {
  const profile = useProfile();
  const t = calcTargets(profile);
  const isManualMode = profile.goal === "manter" && profile.manualTargetsEnabled;
  const [editing, setEditing] = useState(false);
  const [kcalInput, setKcalInput] = useState(String(profile.manualKcal ?? t.kcal));
  const [protInput, setProtInput] = useState(String(profile.manualProt ?? t.prot));
  const [waterInput, setWaterInput] = useState(String(profile.manualWater ?? t.water));

  // Sync inputs when profile changes externally
  useEffect(() => {
    if (!editing) {
      setKcalInput(String(profile.manualKcal ?? t.kcal));
      setProtInput(String(profile.manualProt ?? t.prot));
      setWaterInput(String(profile.manualWater ?? t.water));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, editing]);

  const enableManual = () => {
    saveProfile({
      ...profile,
      manualTargetsEnabled: true,
      manualKcal: t.kcal,
      manualProt: t.prot,
      manualWater: t.water,
    });
    setKcalInput(String(t.kcal));
    setProtInput(String(t.prot));
    setWaterInput(String(t.water));
    setEditing(true);
  };

  const disableManual = () => {
    saveProfile({
      ...profile,
      manualTargetsEnabled: false,
      manualKcal: undefined,
      manualProt: undefined,
      manualWater: undefined,
    });
    setEditing(false);
  };

  const saveManual = () => {
    saveProfile({
      ...profile,
      manualTargetsEnabled: true,
      manualKcal: parseInt(kcalInput) || t.kcal,
      manualProt: parseInt(protInput) || t.prot,
      manualWater: parseInt(waterInput) || t.water,
    });
    setEditing(false);
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember shadow-ember">
          <Sparkles className="h-5 w-5 text-primary-foreground" />
        </span>
        <div className="flex-1">
          <h2 className="font-display text-2xl leading-none">Alvos diários</h2>
          <p className="text-[11px] text-muted-foreground mt-1">
            {isManualMode
              ? "Modo manual ativo."
              : `Calculados automaticamente. TDEE ${t.tdee} kcal.`}
          </p>
        </div>
        {/* Botão de modo manual — só aparece para goal=manter */}
        {profile.goal === "manter" &&
          !editing &&
          (isManualMode ? (
            <div className="flex gap-1">
              <button
                onClick={() => setEditing(true)}
                className="flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1.5 text-[10px] font-semibold text-primary"
              >
                <Pencil className="h-3 w-3" />
                Editar
              </button>
              <button
                onClick={disableManual}
                title="Voltar ao cálculo automático"
                className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1.5 text-[10px] text-muted-foreground"
              >
                <RotateCcw className="h-3 w-3" />
                Auto
              </button>
            </div>
          ) : (
            <button
              onClick={enableManual}
              className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1.5 text-[10px] text-muted-foreground"
            >
              <Pencil className="h-3 w-3" />
              Manual
            </button>
          ))}
      </header>

      {editing ? (
        <div className="space-y-3">
          <p className="text-[11px] text-muted-foreground">
            Defina seus alvos diários manualmente. Deixe em branco para usar o automático.
          </p>
          <div className="grid grid-cols-3 gap-2">
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Calorias (kcal)
              <input
                type="number"
                inputMode="numeric"
                value={kcalInput}
                onChange={(e) => setKcalInput(e.target.value)}
                className="mt-1 w-full rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
              />
              <span className="text-[9px] text-muted-foreground/60">auto: {t.tdee} kcal</span>
            </label>
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Proteína (g)
              <input
                type="number"
                inputMode="numeric"
                value={protInput}
                onChange={(e) => setProtInput(e.target.value)}
                className="mt-1 w-full rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
              />
              <span className="text-[9px] text-muted-foreground/60">
                auto: {calcTargets({ ...profile, manualTargetsEnabled: false }).prot}g
              </span>
            </label>
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Água (ml)
              <input
                type="number"
                inputMode="numeric"
                value={waterInput}
                onChange={(e) => setWaterInput(e.target.value)}
                className="mt-1 w-full rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
              />
              <span className="text-[9px] text-muted-foreground/60">
                auto: {Math.round(profile.weight * 35)}ml
              </span>
            </label>
          </div>
          <div className="flex gap-2 pt-1">
            <button
              onClick={saveManual}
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
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <TargetTile
              icon={Flame}
              label="Calorias"
              value={t.kcal.toString()}
              unit="kcal/dia"
              highlight={isManualMode}
            />
            <TargetTile
              icon={Beef}
              label="Proteína"
              value={t.prot.toString()}
              unit="g/dia"
              highlight={isManualMode}
            />
            <TargetTile
              icon={Droplet}
              label="Água"
              value={(t.water / 1000).toFixed(1).replace(".", ",")}
              unit="L/dia"
              sub={`${t.water} ml`}
              highlight={isManualMode}
            />
            <TargetTile
              icon={Pill}
              label="Creatina"
              value={t.creatine.toString().replace(".", ",")}
              unit="g/dia"
            />
          </div>

          <p className="mt-3 text-[10px] text-muted-foreground leading-relaxed">
            {isManualMode
              ? "Alvos definidos manualmente. Toque em ‘Auto’ para voltar ao cálculo automático."
              : `BMR Mifflin-St Jeor · proteína ${(t.prot / profile.weight).toFixed(1)}g/kg · água 35 ml/kg · creatina 5 g/dia.`}
          </p>
        </>
      )}
    </section>
  );
}
