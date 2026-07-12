import { useEffect, useState } from "react";
import {
  Moon,
  Brain,
  Activity as ActivityIcon,
  Zap,
  HeartPulse,
  Flame,
  Apple,
  Check,
  X,
} from "lucide-react";
import { saveWellness, todayStr, useWellness, useWellnessToday } from "@/lib/today-store";
import {
  WELLNESS_LABELS,
  recoveryScore,
  restingHRBaseline,
  type DailyWellness,
  type WellnessLevel,
} from "@/domain/recovery";

// ─── Modal de informação ──────────────────────────────────────────────────────
function InfoModal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-4 bg-background/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-card space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-xl leading-none">{title}</h3>
          <button onClick={onClose} className="text-muted-foreground p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="text-[12px] text-muted-foreground leading-relaxed space-y-2">
          {children}
        </div>
      </div>
    </div>
  );
}

// ─── Botão ⓘ ─────────────────────────────────────────────────────────────────
function InfoButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-4 w-4 items-center justify-center rounded-full border border-muted-foreground/40 text-muted-foreground/60 text-[9px] font-bold leading-none active:scale-95 transition-transform"
      aria-label="Saiba mais"
    >
      i
    </button>
  );
}

const LVLS: WellnessLevel[] = [1, 2, 3, 4, 5];

type SliderRowProps = {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: WellnessLevel;
  labels: readonly string[];
  onChange: (v: WellnessLevel) => void;
  tone?: "good" | "bad";
};

function SliderRow({ icon: Icon, label, value, labels, onChange, tone = "good" }: SliderRowProps) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="flex items-center gap-1.5 text-xs font-medium">
          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
          {label}
        </span>
        <span className="text-[10px] text-muted-foreground">{labels[value - 1]}</span>
      </div>
      <div className="grid grid-cols-5 gap-1">
        {LVLS.map((lv) => {
          const active = lv === value;
          const toneCls = active
            ? tone === "bad"
              ? lv >= 4
                ? "bg-state-alert text-white border-state-alert"
                : "bg-primary text-primary-foreground border-primary"
              : lv >= 4
                ? "bg-state-good text-white border-state-good"
                : "bg-primary text-primary-foreground border-primary"
            : "bg-secondary/40 border-border text-muted-foreground hover:bg-secondary";
          return (
            <button
              key={lv}
              type="button"
              onClick={() => onChange(lv)}
              className={`h-9 rounded-lg border text-xs font-semibold transition ${toneCls}`}
            >
              {lv}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function WellnessDiario() {
  const today = useWellnessToday();
  const history = useWellness();
  const baseline = restingHRBaseline(history);

  const [draft, setDraft] = useState<DailyWellness>(() => ({
    date: todayStr(),
    sleepHours: 7.5,
    sleepQuality: 3,
    stress: 3,
    soreness: 3,
    energy: 3,
    mood: 3,
    restingHR: undefined,
  }));

  const [infoModal, setInfoModal] = useState<"fc" | "hrv" | null>(null);

  // Carrega valores do dia se já existirem.
  useEffect(() => {
    if (today) setDraft(today);
  }, [today]);

  const upd = <K extends keyof DailyWellness>(k: K, v: DailyWellness[K]) =>
    setDraft((s) => ({ ...s, [k]: v }));

  const last7 = history
    .filter((w) => {
      const t = new Date(w.date).getTime();
      return Date.now() - t <= 7 * 86400000;
    })
    .concat(today ? [] : [draft]); // preview do score se ainda não salvou
  // recoveryScore legado usado intencionalmente aqui para preview em tempo real
  // do formulário (antes do save). O score definitivo vem do useDecisionEngine.
  const recovery = recoveryScore(last7, baseline);

  const handleSave = () => {
    saveWellness({ ...draft, date: todayStr() });
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card space-y-4">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-[0.25em] text-primary font-semibold">
            Bem-estar de hoje
          </p>
          <h2 className="font-display text-xl mt-0.5">Como você está?</h2>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3">
        <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
          <span className="flex items-center gap-1.5 mb-1.5">
            <Moon className="h-3.5 w-3.5" />
            Sono (horas)
          </span>
          <input
            type="number"
            inputMode="decimal"
            step={0.25}
            min={0}
            max={14}
            value={draft.sleepHours}
            onChange={(e) => upd("sleepHours", parseFloat(e.target.value) || 0)}
            className="w-full rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
          />
        </label>
        <div className="flex flex-col">
          <span className="flex items-center gap-1.5 mb-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
            <HeartPulse className="h-3.5 w-3.5 shrink-0" />
            <span>FC repouso</span>
            <InfoButton onClick={() => setInfoModal("fc")} />
          </span>
          <input
            type="number"
            inputMode="numeric"
            min={30}
            max={140}
            placeholder={baseline ? `base ${baseline}` : "bpm"}
            value={draft.restingHR ?? ""}
            onChange={(e) => {
              const v = e.target.value;
              upd("restingHR", v ? parseInt(v, 10) : undefined);
            }}
            className="w-full rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
          />
        </div>
      </div>

      {/* HRV — campo separado, largura total */}
      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
          <ActivityIcon className="h-3.5 w-3.5 shrink-0" />
          <span>HRV — RMSSD (ms)</span>
          <InfoButton onClick={() => setInfoModal("hrv")} />
        </span>
        <input
          type="number"
          inputMode="numeric"
          min={10}
          max={200}
          placeholder="ex: 58"
          value={draft.hrv_ms ?? ""}
          onChange={(e) => {
            const v = e.target.value;
            upd("hrv_ms", v ? parseInt(v, 10) : undefined);
          }}
          className="w-full rounded-lg bg-background border border-border px-2 py-2 text-sm text-foreground"
        />
      </div>

      <div className="space-y-3">
        <SliderRow
          icon={Moon}
          label="Qualidade do sono"
          value={draft.sleepQuality}
          labels={WELLNESS_LABELS.sleepQuality}
          onChange={(v) => upd("sleepQuality", v)}
        />
        <SliderRow
          icon={Brain}
          label="Estresse"
          value={draft.stress}
          labels={WELLNESS_LABELS.stress}
          onChange={(v) => upd("stress", v)}
          tone="bad"
        />
        <SliderRow
          icon={ActivityIcon}
          label="Dor muscular"
          value={draft.soreness}
          labels={WELLNESS_LABELS.soreness}
          onChange={(v) => upd("soreness", v)}
          tone="bad"
        />
        <SliderRow
          icon={Zap}
          label="Energia"
          value={draft.energy}
          labels={WELLNESS_LABELS.energy}
          onChange={(v) => upd("energy", v)}
        />
        <SliderRow
          icon={Flame}
          label="Motivação para treinar"
          value={draft.motivation ?? 3}
          labels={WELLNESS_LABELS.motivation}
          onChange={(v) => upd("motivation", v)}
        />
        <SliderRow
          icon={Apple}
          label="Apetite"
          value={draft.appetite ?? 3}
          labels={WELLNESS_LABELS.appetite}
          onChange={(v) => upd("appetite", v)}
        />
      </div>

      <button
        type="button"
        onClick={handleSave}
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary text-primary-foreground py-2.5 text-sm font-semibold"
      >
        <Check className="h-4 w-4" />
        {today ? "Atualizar bem-estar" : "Registrar bem-estar"}
      </button>

      {!recovery.insufficient && (
        <p className="text-[10px] text-muted-foreground leading-relaxed">
          Score baseado em {recovery.samples} {recovery.samples === 1 ? "dia" : "dias"} · sono{" "}
          {recovery.sleep} · estresse {recovery.stressLoad} · vitalidade {recovery.vitality}
          {recovery.hasWearable ? ` · autonômico ${recovery.autonomic}` : ""}.
        </p>
      )}

      {/* Modal FC Repouso */}
      {infoModal === "fc" && (
        <InfoModal title="FC de Repouso" onClose={() => setInfoModal(null)}>
          <p>
            A <strong className="text-foreground">Frequência Cardíaca de Repouso</strong> (FC
            repouso) é o número de batimentos do seu coração por minuto quando você está
            completamente em repouso — idealmente medida logo ao acordar, antes de se levantar.
          </p>
          <p>
            Valores típicos em adultos ativos:{" "}
            <strong className="text-foreground">50–70 bpm</strong>. Quanto mais treinado, geralmente
            mais baixa.
          </p>
          <p>
            Uma FC repouso <strong className="text-foreground">mais alta que o habitual</strong>{" "}
            pode indicar recuperação incompleta, estresse acumulado ou início de doença. O app usa a
            variação em relação à sua média dos últimos 28 dias para calcular o Recovery Score.
          </p>
          <p className="text-muted-foreground/70">
            Fonte: Plews et al. 2013 · Kellmann et al. 2018
          </p>
        </InfoModal>
      )}

      {/* Modal HRV */}
      {infoModal === "hrv" && (
        <InfoModal title="HRV — RMSSD" onClose={() => setInfoModal(null)}>
          <p>
            <strong className="text-foreground">HRV</strong> (Heart Rate Variability) é a variação
            no tempo entre cada batimento cardíaco. Ao contrário do que parece, uma variabilidade{" "}
            <strong className="text-foreground">alta</strong> é sinal de boa recuperação — indica
            que o sistema nervoso autônomo está bem equilibrado.
          </p>
          <p>
            <strong className="text-foreground">RMSSD</strong> é a métrica mais usada em esportes:
            ela mede a variação entre batidas consecutivas em milissegundos (ms). É o valor que
            wearables como Garmin, Polar e Samsung Health exibem como "HRV".
          </p>
          <p>
            Valores comuns em adultos ativos: <strong className="text-foreground">30–80 ms</strong>.
            Quanto mais treinado e recuperado, maior tende a ser.
          </p>
          <p>
            Meça preferencialmente <strong className="text-foreground">ao acordar</strong>, antes de
            se levantar, sempre no mesmo momento para comparação confiável.
          </p>
          <p className="text-muted-foreground/70">Fonte: Altini 2021 · Plews et al. 2013 (BJSM)</p>
        </InfoModal>
      )}
    </section>
  );
}
