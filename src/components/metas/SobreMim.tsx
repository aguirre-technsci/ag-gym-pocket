import { useState } from "react";
import {
  Activity,
  DEFAULT_PROFILE,
  Profile,
  Sex,
  ExperienceLevel,
  saveProfile,
  useProfile,
} from "@/lib/today-store";
import { optionCardClass } from "@/lib/utils";
import { UserCircle2 } from "lucide-react";
import { MeusTreinos } from "@/components/metas/MeusTreinos";

const ACTIVITY_OPTS: { v: Activity; label: string }[] = [
  { v: "sed", label: "Sedentário" },
  { v: "leve", label: "Leve (1-3x/sem)" },
  { v: "mod", label: "Moderado (3-5x/sem)" },
  { v: "alto", label: "Alto (6-7x/sem)" },
  { v: "atleta", label: "Atleta (2x/dia)" },
];

const ACTIVITY_LABEL: Record<Activity, string> = {
  sed: "Sedentário",
  leve: "Leve",
  mod: "Moderado",
  alto: "Alto",
  atleta: "Atleta",
};

const EXPERIENCE_OPTS: { v: ExperienceLevel; label: string; sub: string }[] = [
  { v: "iniciante", label: "Iniciante", sub: "Interface simplificada, foco no essencial" },
  { v: "intermediario", label: "Intermediário", sub: "Volume, protocolos e tendências" },
  { v: "avancado", label: "Avançado", sub: "Acesso completo a todos os dados" },
];

const EXPERIENCE_LABEL: Record<ExperienceLevel, string> = {
  iniciante: "Iniciante",
  intermediario: "Intermediário",
  avancado: "Avançado",
};

function Form({ value, onChange }: { value: Profile; onChange: (p: Profile) => void }) {
  const upd = <K extends keyof Profile>(k: K, v: Profile[K]) => onChange({ ...value, [k]: v });

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Peso (kg)
          <input
            type="number"
            inputMode="decimal"
            value={value.weight}
            min={30}
            max={300}
            onChange={(e) => upd("weight", parseFloat(e.target.value) || 0)}
            className="mt-1 w-full rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
          />
        </label>
        <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Altura (cm)
          <input
            type="number"
            inputMode="numeric"
            value={value.height}
            min={120}
            max={230}
            onChange={(e) => upd("height", parseFloat(e.target.value) || 0)}
            className="mt-1 w-full rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
          />
        </label>
        <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Idade
          <input
            type="number"
            inputMode="numeric"
            value={value.age}
            min={10}
            max={100}
            onChange={(e) => upd("age", parseInt(e.target.value) || 0)}
            className="mt-1 w-full rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
          />
        </label>
      </div>

      <div>
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Sexo</p>
        <div className="grid grid-cols-2 gap-2">
          {(["m", "f"] as Sex[]).map((s) => (
            <button
              key={s}
              onClick={() => upd("sex", s)}
              className={`rounded-lg border px-3 py-2 text-sm transition ${optionCardClass(value.sex === s)}`}
            >
              {s === "m" ? "Masculino" : "Feminino"}
            </button>
          ))}
        </div>
      </div>

      <label className="block">
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Nível de atividade
        </span>
        <select
          value={value.activity}
          onChange={(e) => upd("activity", e.target.value as Activity)}
          className="mt-1 w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground"
        >
          {ACTIVITY_OPTS.map((o) => (
            <option key={o.v} value={o.v}>
              {o.label}
            </option>
          ))}
        </select>
      </label>

      <div>
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5">
          Nível de experiência
        </p>
        <div className="space-y-1.5">
          {EXPERIENCE_OPTS.map((o) => (
            <button
              key={o.v}
              onClick={() => upd("experienceLevel", o.v)}
              className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition active:scale-[0.98] ${optionCardClass((value.experienceLevel ?? "iniciante") === o.v)}`}
            >
              <div className="font-semibold">{o.label}</div>
              <div
                className={`text-[10px] mt-0.5 ${(value.experienceLevel ?? "iniciante") === o.v ? "opacity-75" : "text-muted-foreground"}`}
              >
                {o.sub}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-secondary/30 p-2.5 min-w-0">
      <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-semibold truncate">
        {label}
      </p>
      <p className="font-display text-lg leading-none mt-1 text-foreground truncate">{value}</p>
    </div>
  );
}

export function SobreMim() {
  const profile = useProfile();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Profile>(profile);
  const isDefault = profile === DEFAULT_PROFILE;

  const startEditing = () => {
    setDraft(profile);
    setEditing(true);
  };

  const save = () => {
    saveProfile(draft);
    setEditing(false);
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember shadow-ember">
          <UserCircle2 className="h-5 w-5 text-primary-foreground" />
        </span>
        <div className="flex-1">
          <h2 className="font-display text-2xl leading-none">Sobre mim</h2>
          <p className="text-[11px] text-muted-foreground mt-1">
            Dados pessoais que alimentam os cálculos.
          </p>
        </div>
        {!editing && (
          <button
            onClick={startEditing}
            className="rounded-full border border-border bg-secondary px-3 py-1.5 text-xs"
          >
            Editar
          </button>
        )}
      </header>

      {!editing ? (
        <>
          {/*
            grid-cols-4 funciona bem em ≥ 360px (cards de ~70px cada).
            Em telas < 360px, os valores curtos (63kg, 163, 24a, M) ainda cabem.
            Usamos min-w-0 para garantir que o texto trunca e não empurra o layout.
          */}
          <div className="grid grid-cols-4 gap-1.5">
            <Stat label="Peso" value={`${profile.weight}kg`} />
            <Stat label="Altura" value={`${profile.height}`} />
            <Stat label="Idade" value={`${profile.age}a`} />
            <Stat label="Sexo" value={profile.sex === "m" ? "M" : "F"} />
          </div>
          <div className="mt-2 rounded-xl border border-border bg-secondary/30 p-3">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
              Atividade
            </p>
            <p className="text-sm mt-1 text-foreground">{ACTIVITY_LABEL[profile.activity]}</p>
          </div>
          <div className="mt-2 rounded-xl border border-border bg-secondary/30 p-3">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
              Nível de experiência
            </p>
            <p className="text-sm mt-1 text-foreground">
              {EXPERIENCE_LABEL[profile.experienceLevel ?? "iniciante"]}
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              {EXPERIENCE_OPTS.find((o) => o.v === (profile.experienceLevel ?? "iniciante"))?.sub}
            </p>
          </div>

          {isDefault && (
            <button
              onClick={startEditing}
              className="mt-3 w-full rounded-lg border border-dashed border-primary/40 px-3 py-2 text-xs text-primary"
            >
              Ajustar com seus dados →
            </button>
          )}
        </>
      ) : (
        <Form value={draft} onChange={setDraft} />
      )}

      {/* Meus Treinos faz parte do mesmo ajuste de "Sobre mim" — fora do
          modo de edição só é possível navegar entre os dias para ver
          como cada um está configurado (readOnly). Dentro da edição,
          os toques em grupo/cardio entram no rascunho e só são
          persistidos quando o usuário clica em Salvar, junto com o
          resto dos dados pessoais. */}
      <div className="mt-2">
        <MeusTreinos
          value={editing ? draft.weeklySchedule : profile.weeklySchedule}
          onChange={(weeklySchedule) => setDraft((d) => ({ ...d, weeklySchedule }))}
          readOnly={!editing}
        />
      </div>

      {editing && (
        <div className="mt-3 flex gap-2">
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
      )}
    </section>
  );
}
