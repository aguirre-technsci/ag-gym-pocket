import { useState } from "react";
import {
  Activity,
  Goal,
  Sex,
  saveProfile,
  useProfile,
  DEFAULT_PROFILE,
  markFirstRunDone,
} from "@/lib/today-store";
import { optionCardClass } from "@/lib/utils";
import type { Profile, ExperienceLevel } from "@/lib/today-store";
import {
  ChevronRight,
  ChevronLeft,
  Check,
  X,
  UserCircle2,
  Target,
  Dumbbell,
  BarChart2,
  Droplet,
  HeartPulse,
  Footprints,
  Moon,
  Scale,
  Flame,
  ShieldCheck,
  Sparkles,
  Apple,
} from "lucide-react";

// ─── Tipos ────────────────────────────────────────────────────────────────────

type Step =
  | "boas_vindas"
  | "dados_pessoais"
  | "objetivo"
  | "bf_atual"
  | "nivel_atividade"
  | "experiencia"
  | "tour";

const STEPS: Step[] = [
  "boas_vindas",
  "dados_pessoais",
  "objetivo",
  "bf_atual",
  "nivel_atividade",
  "experiencia",
  "tour",
];

// ─── Sub-componentes ──────────────────────────────────────────────────────────

function Card({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-md w-full px-4 py-6 space-y-5">{children}</div>;
}

function Title({ children }: { children: React.ReactNode }) {
  return <h1 className="font-display text-4xl leading-tight">{children}</h1>;
}

function Sub({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground leading-relaxed">{children}</p>;
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-[11px] text-muted-foreground leading-relaxed">
      {children}
    </p>
  );
}

function NavButtons({
  onBack,
  onNext,
  nextLabel = "Continuar",
  disabled = false,
  isFirst = false,
}: {
  onBack: () => void;
  onNext: () => void;
  nextLabel?: string;
  disabled?: boolean;
  isFirst?: boolean;
}) {
  return (
    <div className="flex gap-3 pt-2">
      {!isFirst && (
        <button
          onClick={onBack}
          className="flex items-center gap-1 rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground active:scale-95"
        >
          <ChevronLeft className="h-4 w-4" /> Voltar
        </button>
      )}
      <button
        onClick={onNext}
        disabled={disabled}
        className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition active:scale-95 ${
          disabled
            ? "bg-secondary text-muted-foreground cursor-not-allowed"
            : "bg-ember text-primary-foreground shadow-ember"
        }`}
      >
        {nextLabel} <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

function ProgressDots({ current }: { current: number }) {
  // Não conta boas_vindas nem tour nos dots
  const dots = STEPS.slice(1, STEPS.length - 1);
  const dotIdx = current - 1;
  if (current === 0 || current === STEPS.length - 1) return null;
  return (
    <div className="flex justify-center gap-1.5">
      {dots.map((_, i) => (
        <div
          key={i}
          className={`rounded-full transition-all duration-300 ${
            i === dotIdx
              ? "w-5 h-1.5 bg-ember"
              : i < dotIdx
                ? "w-1.5 h-1.5 bg-ember/40"
                : "w-1.5 h-1.5 bg-border"
          }`}
        />
      ))}
    </div>
  );
}

// ─── Passo 1: Boas-vindas ─────────────────────────────────────────────────────

function StepBoasVindas({ onNext, onSkip }: { onNext: () => void; onSkip: () => void }) {
  return (
    <Card>
      <div className="flex justify-center pt-4">
        <span className="flex h-24 w-24 items-center justify-center rounded-3xl bg-ember shadow-ember">
          <Flame className="h-12 w-12 text-primary-foreground" />
        </span>
      </div>
      <div className="text-center space-y-2">
        <Title>Bem-vindo ao AG Pocket</Title>
        <Sub>
          Seu sistema pessoal de monitoramento fisiológico — treino, nutrição, composição corporal e
          recuperação integrados em um só lugar.
        </Sub>
      </div>
      <Sub>
        Vamos configurar seu perfil em menos de 2 minutos para que todos os cálculos funcionem com
        precisão para <strong className="text-foreground">você</strong>.
      </Sub>
      <button
        onClick={onNext}
        className="w-full rounded-xl bg-ember px-4 py-4 text-sm font-semibold text-primary-foreground shadow-ember active:scale-95"
      >
        Vamos começar →
      </button>
      <button
        onClick={onSkip}
        className="w-full text-center text-[11px] text-muted-foreground py-1 active:opacity-60"
      >
        Pular e configurar depois
      </button>
    </Card>
  );
}

// ─── Passo 2: Dados pessoais ──────────────────────────────────────────────────

function StepDadosPessoais({
  draft,
  upd,
  onNext,
  onBack,
}: {
  draft: Profile;
  upd: <K extends keyof Profile>(k: K, v: Profile[K]) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const valid = draft.weight > 0 && draft.height > 0 && draft.age > 0;

  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ember shadow-ember shrink-0">
          <UserCircle2 className="h-5 w-5 text-primary-foreground" />
        </span>
        <Title>Sobre você</Title>
      </div>
      <Sub>
        Esses dados calculam seu metabolismo basal (BMR) e gasto energético total (TDEE). Sem eles,
        nenhum número do app faz sentido.
      </Sub>

      {/* Sexo */}
      <div>
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-2">
          Sexo biológico
        </p>
        <div className="grid grid-cols-2 gap-2">
          {(["m", "f"] as Sex[]).map((s) => (
            <button
              key={s}
              onClick={() => upd("sex", s)}
              className={`rounded-xl border px-4 py-3 text-sm font-semibold transition active:scale-95 ${optionCardClass(draft.sex === s, "secondary")}`}
            >
              {s === "m" ? "Masculino" : "Feminino"}
            </button>
          ))}
        </div>
        <Hint>
          Usado no BMR (Mifflin-St Jeor) e no cálculo de % gordura pelo Método Navy — as fórmulas
          são diferentes para cada sexo.
        </Hint>
      </div>

      {/* Peso / Altura / Idade */}
      <div className="grid grid-cols-3 gap-2">
        <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Peso (kg)
          <input
            type="number"
            inputMode="decimal"
            min={30}
            max={300}
            value={draft.weight || ""}
            onChange={(e) => upd("weight", parseFloat(e.target.value) || 0)}
            className="mt-1.5 w-full rounded-lg bg-background border border-border px-2 py-2.5 text-sm text-foreground"
            placeholder="75"
          />
        </label>
        <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Altura (cm)
          <input
            type="number"
            inputMode="numeric"
            min={120}
            max={230}
            value={draft.height || ""}
            onChange={(e) => upd("height", parseFloat(e.target.value) || 0)}
            className="mt-1.5 w-full rounded-lg bg-background border border-border px-2 py-2.5 text-sm text-foreground"
            placeholder="175"
          />
        </label>
        <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Idade
          <input
            type="number"
            inputMode="numeric"
            min={10}
            max={100}
            value={draft.age || ""}
            onChange={(e) => upd("age", parseInt(e.target.value) || 0)}
            className="mt-1.5 w-full rounded-lg bg-background border border-border px-2 py-2.5 text-sm text-foreground"
            placeholder="28"
          />
        </label>
      </div>
      <Hint>
        Peso e altura também entram no cálculo de LBM (massa magra), IMC e na detecção de
        recomposição corporal ao longo do tempo.
      </Hint>

      <NavButtons onBack={onBack} onNext={onNext} disabled={!valid} />
    </Card>
  );
}

// ─── Passo 3: Objetivo ────────────────────────────────────────────────────────

function StepObjetivo({
  draft,
  upd,
  onNext,
  onBack,
}: {
  draft: Profile;
  upd: <K extends keyof Profile>(k: K, v: Profile[K]) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const GOALS: { v: Goal; label: string; desc: string; hint: string }[] = [
    {
      v: "cut",
      label: "Cutting",
      desc: "Perder gordura",
      hint: "Déficit calórico. O app protege sua massa magra com meta de proteína mais alta (2.3–2.6 g/kg LBM) e reduz o volume máximo de treino para preservar energia.",
    },
    {
      v: "manter",
      label: "Manter / Recomposição",
      desc: "Peso estável",
      hint: "Manutenção calórica. Ideal para recomposição: perder gordura e ganhar músculo ao mesmo tempo. O app detecta isso cruzando peso + circunferências.",
    },
    {
      v: "bulk",
      label: "Bulking",
      desc: "Ganhar massa muscular",
      hint: "Superávit calórico controlado (~300 kcal acima do TDEE). O app ajusta o superávit com base no seu FFMI para evitar ganho excessivo de gordura.",
    },
  ];

  const [sel, setSel] = useState<Goal>(draft.goal);

  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ember shadow-ember shrink-0">
          <Target className="h-5 w-5 text-primary-foreground" />
        </span>
        <Title>Seu objetivo</Title>
      </div>
      <Sub>
        Isso define metas calóricas, proteína, progressão de treino e velocidade esperada de mudança
        de composição corporal.
      </Sub>

      <div className="space-y-2">
        {GOALS.map((g) => (
          <button
            key={g.v}
            onClick={() => {
              upd("goal", g.v);
              setSel(g.v);
            }}
            className={`w-full rounded-xl border px-4 py-3 text-left transition active:scale-[0.98] ${optionCardClass(draft.goal === g.v, "secondary")}`}
          >
            <div className="font-semibold text-sm">{g.label}</div>
            <div
              className={`text-[11px] mt-0.5 ${draft.goal === g.v ? "opacity-80" : "text-muted-foreground"}`}
            >
              {g.desc}
            </div>
          </button>
        ))}
      </div>

      <Hint>{GOALS.find((g) => g.v === sel)?.hint ?? ""}</Hint>

      <NavButtons onBack={onBack} onNext={onNext} />
    </Card>
  );
}

// ─── Passo 4: % Gordura atual ─────────────────────────────────────────────────

function StepBFAtual({
  draft,
  upd,
  onNext,
  onBack,
}: {
  draft: Profile;
  upd: <K extends keyof Profile>(k: K, v: Profile[K]) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const BF_REFS: Record<Sex, { label: string; range: string; value: number }[]> = {
    m: [
      { label: "Muito magro", range: "6–9%", value: 8 },
      { label: "Atlético", range: "10–14%", value: 12 },
      { label: "Em forma", range: "15–19%", value: 17 },
      { label: "Médio", range: "20–24%", value: 22 },
      { label: "Acima da média", range: "25%+", value: 28 },
    ],
    f: [
      { label: "Muito magra", range: "14–17%", value: 16 },
      { label: "Atlética", range: "18–21%", value: 20 },
      { label: "Em forma", range: "22–25%", value: 24 },
      { label: "Média", range: "26–31%", value: 29 },
      { label: "Acima da média", range: "32%+", value: 35 },
    ],
  };

  const opts = BF_REFS[draft.sex ?? "m"];

  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ember shadow-ember shrink-0">
          <Scale className="h-5 w-5 text-primary-foreground" />
        </span>
        <Title>% Gordura atual</Title>
      </div>
      <Sub>
        Opcional, mas importante. Com o % de gordura, o app calcula sua massa magra (LBM) e
        personaliza proteína, disponibilidade energética e progressão de carga. Se não souber
        exatamente, escolha o que mais se parece com você.
      </Sub>

      <div className="space-y-1.5">
        {opts.map((o) => (
          <button
            key={o.value}
            onClick={() => upd("currentBodyFat", o.value)}
            className={`flex w-full items-center justify-between rounded-xl border px-4 py-2.5 text-sm transition active:scale-[0.98] ${optionCardClass(draft.currentBodyFat === o.value, "secondary")}`}
          >
            <span className="font-semibold">{o.label}</span>
            <span
              className={`text-[11px] ${draft.currentBodyFat === o.value ? "opacity-80" : "text-muted-foreground"}`}
            >
              {o.range}
            </span>
          </button>
        ))}
        <button
          onClick={() => upd("currentBodyFat", undefined)}
          className={`w-full rounded-xl border px-4 py-2.5 text-sm transition active:scale-[0.98] ${
            draft.currentBodyFat === undefined
              ? "border-primary/40 bg-secondary text-foreground"
              : "border-border bg-secondary/20 text-muted-foreground"
          }`}
        >
          Prefiro não informar agora
        </button>
      </div>

      <Hint>
        Você pode medir com bioimpedância ou calcular automaticamente pelo Método Navy em Corpo →
        Métricas → Circunferências, informando apenas pescoço, cintura e quadril.
      </Hint>

      <NavButtons onBack={onBack} onNext={onNext} />
    </Card>
  );
}

// ─── Passo 5: Nível de atividade ──────────────────────────────────────────────

function StepNivelAtividade({
  draft,
  upd,
  onNext,
  onBack,
}: {
  draft: Profile;
  upd: <K extends keyof Profile>(k: K, v: Profile[K]) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const OPTS: { v: Activity; label: string; desc: string; fator: string }[] = [
    {
      v: "sed",
      label: "Sedentário",
      desc: "Trabalho sentado, sem exercício regular",
      fator: "×1.2",
    },
    { v: "leve", label: "Levemente ativo", desc: "1–3 treinos por semana", fator: "×1.375" },
    { v: "mod", label: "Moderadamente ativo", desc: "3–5 treinos por semana", fator: "×1.55" },
    {
      v: "alto",
      label: "Muito ativo",
      desc: "6–7 treinos por semana ou trabalho físico",
      fator: "×1.725",
    },
    {
      v: "atleta",
      label: "Atleta",
      desc: "Treinos duplos ou esporte de alta performance",
      fator: "×1.9",
    },
  ];

  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ember shadow-ember shrink-0">
          <Dumbbell className="h-5 w-5 text-primary-foreground" />
        </span>
        <Title>Nível de atividade</Title>
      </div>
      <Sub>
        Esse fator multiplica seu metabolismo basal para estimar o TDEE — quantas calorias você
        gasta por dia. Escolha considerando sua rotina{" "}
        <strong className="text-foreground">fora</strong> do app.
      </Sub>

      <div className="space-y-1.5">
        {OPTS.map((o) => (
          <button
            key={o.v}
            onClick={() => upd("activity", o.v)}
            className={`flex w-full items-center justify-between rounded-xl border px-4 py-2.5 text-left transition active:scale-[0.98] ${optionCardClass(draft.activity === o.v, "secondary")}`}
          >
            <div>
              <div className="text-sm font-semibold">{o.label}</div>
              <div
                className={`text-[10px] mt-0.5 ${draft.activity === o.v ? "opacity-80" : "text-muted-foreground"}`}
              >
                {o.desc}
              </div>
            </div>
            <span
              className={`text-[11px] font-mono font-bold shrink-0 ml-3 ${draft.activity === o.v ? "opacity-80" : "text-muted-foreground"}`}
            >
              {o.fator}
            </span>
          </button>
        ))}
      </div>

      <Hint>
        Não precisa acertar agora — o app ajusta o TDEE automaticamente conforme você registra
        treinos, cardio e passos ao longo dos dias.
      </Hint>

      <NavButtons onBack={onBack} onNext={onNext} nextLabel="Finalizar perfil" />
    </Card>
  );
}

// ─── Passo 6: Nível de experiência ───────────────────────────────────────────

function StepExperiencia({
  draft,
  upd,
  onNext,
  onBack,
}: {
  draft: Profile;
  upd: <K extends keyof Profile>(k: K, v: Profile[K]) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const OPTS: { v: ExperienceLevel; label: string; desc: string; detail: string }[] = [
    {
      v: "iniciante",
      label: "Iniciante",
      desc: "Estou começando agora ou tenho menos de 1 ano de treino regular",
      detail:
        "Interface simplificada. O app foca no essencial: registrar treinos, comer bem e criar consistência. Sem números técnicos que distraem.",
    },
    {
      v: "intermediario",
      label: "Intermediário",
      desc: "Treino há 1–3 anos com consistência e já conheço o básico",
      detail:
        "Acesso a volume (MEV/MRV), protocolos de treino e tendências de composição corporal. Detalhes técnicos quando fazem diferença.",
    },
    {
      v: "avancado",
      label: "Avançado",
      desc: "Treino há 3+ anos e quero controle total sobre todos os dados",
      detail:
        "Tudo desbloqueado: ACWR, Insights fisiológicos, RED-S, probabilidade de recomposição, ajuste semanal fino. Plataforma completa.",
    },
  ];

  const sel = draft.experienceLevel ?? "iniciante";

  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ember shadow-ember shrink-0">
          <BarChart2 className="h-5 w-5 text-primary-foreground" />
        </span>
        <Title>Sua experiência</Title>
      </div>
      <Sub>
        Isso define quais ferramentas aparecem no app. Você pode mudar a qualquer momento em{" "}
        <strong className="text-foreground">Perfil → Sobre mim</strong>.
      </Sub>

      <div className="space-y-2">
        {OPTS.map((o) => (
          <button
            key={o.v}
            onClick={() => upd("experienceLevel", o.v)}
            className={`w-full rounded-xl border px-4 py-3 text-left transition active:scale-[0.98] ${optionCardClass(sel === o.v, "secondary")}`}
          >
            <div className="font-semibold text-sm">{o.label}</div>
            <div
              className={`text-[11px] mt-0.5 ${sel === o.v ? "opacity-80" : "text-muted-foreground"}`}
            >
              {o.desc}
            </div>
          </button>
        ))}
      </div>

      <Hint>{OPTS.find((o) => o.v === sel)?.detail ?? ""}</Hint>

      <NavButtons onBack={onBack} onNext={onNext} nextLabel="Ver o app" />
    </Card>
  );
}

// ─── Passo 7: Tour ────────────────────────────────────────────────────────────

const TOUR_ITEMS: {
  icon: React.ElementType;
  title: string;
  color: string;
  bg: string;
  desc: string;
}[] = [
  {
    icon: Flame,
    title: "Hoje",
    color: "text-ember",
    bg: "bg-ember/10 border-ember/30",
    desc: "Sua central de comando diária. Mostra o estado fisiológico, o treino planejado, o quanto falta comer e beber, e suas sequências de consistência.",
  },
  {
    icon: Dumbbell,
    title: "Treino",
    color: "text-primary",
    bg: "bg-primary/10 border-primary/30",
    desc: "Registre treinos ao vivo, gerencie seu plano semanal por grupos musculares, acompanhe volume (MEV/MAV/MRV) e veja sua evolução de força.",
  },
  {
    icon: Apple,
    title: "Nutrição",
    color: "text-emerald-400",
    bg: "bg-emerald-400/10 border-emerald-400/30",
    desc: "Registre refeições com catálogo de alimentos. O app calcula macros, qualidade da dieta e distribui proteína por refeição para maximizar a síntese muscular.",
  },
  {
    icon: HeartPulse,
    title: "Corpo",
    color: "text-rose-400",
    bg: "bg-rose-400/10 border-rose-400/30",
    desc: "Peso com tendência suavizada, circunferências com % gordura automático (Método Navy) e Recovery Score com base no bem-estar diário.",
  },
  {
    icon: BarChart2,
    title: "Tendências",
    color: "text-violet-400",
    bg: "bg-violet-400/10 border-violet-400/30",
    desc: "Alinhamento entre comportamento e objetivo, projeções de peso com modelo Hall 2011, fase corporal atual (corte real, recomp, hipertrofia) e gráficos históricos.",
  },
  {
    icon: Droplet,
    title: "Botão +",
    color: "text-sky-400",
    bg: "bg-sky-400/10 border-sky-400/30",
    desc: "Atalho rápido para registrar água, refeição, treino, peso, passos e sono sem navegar pelas abas. Toques rápidos do dia a dia.",
  },
  {
    icon: Moon,
    title: "Bem-estar diário",
    color: "text-indigo-400",
    bg: "bg-indigo-400/10 border-indigo-400/30",
    desc: "Em Corpo → Bem-estar, registre sono, estresse, dor muscular, energia e FC de repouso. O app gera um Recovery Score que protege sua progressão de carga.",
  },
  {
    icon: Footprints,
    title: "Passos e NEAT",
    color: "text-orange-400",
    bg: "bg-orange-400/10 border-orange-400/30",
    desc: "Registre seus passos pelo botão +. O app estima o gasto calórico não-estruturado (NEAT, ~0.04 kcal/passo) e soma à sua meta calórica do dia.",
  },
  {
    icon: ShieldCheck,
    title: "Tudo se conecta",
    color: "text-emerald-400",
    bg: "bg-emerald-400/10 border-emerald-400/30",
    desc: "Quanto mais você usa, mais preciso fica. Treino, nutrição, peso e bem-estar se integram para proteger sua progressão, detectar fadiga e projetar seu corpo.",
  },
];

function StepTour({ onFinish }: { onFinish: () => void }) {
  const [idx, setIdx] = useState(0);
  const item = TOUR_ITEMS[idx];
  const Icon = item.icon;
  const isLast = idx === TOUR_ITEMS.length - 1;

  return (
    // Layout flex-col fixo: header + card expansivo + dots + botões
    // Nunca ultrapassa a tela — overflow-hidden no pai garante isso
    <div className="flex flex-col h-full px-4 py-4 max-w-md mx-auto w-full gap-3">
      {/* Header */}
      <div className="shrink-0 flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-primary" />
        <span className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
          O que o AG Pocket oferece
        </span>
      </div>

      {/* Card do item — flex-1 preenche o espaço disponível sem estourar */}
      <div
        className={`flex-1 min-h-0 rounded-2xl border p-5 flex flex-col justify-between ${item.bg}`}
      >
        <div className="space-y-3">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-xl border ${item.bg}`}
          >
            <Icon className={`h-6 w-6 ${item.color}`} />
          </div>
          <h2 className="font-display text-2xl leading-tight">{item.title}</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">{item.desc}</p>
        </div>
        <p className="text-[9px] text-muted-foreground/50 mt-4">
          {idx + 1} / {TOUR_ITEMS.length}
        </p>
      </div>

      {/* Dots */}
      <div className="shrink-0 flex justify-center gap-1">
        {TOUR_ITEMS.map((_, i) => (
          <button
            key={i}
            onClick={() => setIdx(i)}
            className={`rounded-full transition-all duration-200 ${
              i === idx ? "w-4 h-1.5 bg-ember" : "w-1.5 h-1.5 bg-border"
            }`}
          />
        ))}
      </div>

      {/* Botões */}
      <div className="shrink-0 flex gap-3">
        {idx > 0 && (
          <button
            onClick={() => setIdx((i) => i - 1)}
            className="flex items-center gap-1 rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
        <button
          onClick={() => {
            if (isLast) onFinish();
            else setIdx((i) => i + 1);
          }}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-ember px-4 py-3 text-sm font-semibold text-primary-foreground shadow-ember active:scale-95"
        >
          {isLast ? (
            <>
              <Check className="h-4 w-4" /> Começar a usar
            </>
          ) : (
            <>
              Próximo <ChevronRight className="h-4 w-4" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────

export function Onboarding({ onDone }: { onDone: () => void }) {
  const existingProfile = useProfile();
  const [stepIdx, setStepIdx] = useState(0);
  const [draft, setDraft] = useState<Profile>({
    ...DEFAULT_PROFILE,
    ...existingProfile,
  });

  const upd = <K extends keyof Profile>(k: K, v: Profile[K]) => setDraft((s) => ({ ...s, [k]: v }));

  const step = STEPS[stepIdx];
  const goNext = () => setStepIdx((i) => Math.min(i + 1, STEPS.length - 1));
  const goBack = () => setStepIdx((i) => Math.max(i - 1, 0));

  const saveAndNext = () => {
    saveProfile(draft);
    goNext();
  };

  const finish = async () => {
    saveProfile(draft);
    await markFirstRunDone(); // atualiza state.isFirstRun → false → fecha o modal
    onDone();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-background overflow-hidden"
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      {/* Barra de progresso + botão fechar — só nos passos de dados */}
      {step !== "boas_vindas" && step !== "tour" && (
        <div className="shrink-0 bg-background/90 backdrop-blur-md border-b border-border/50 px-4 py-3">
          <div className="max-w-md mx-auto flex items-center gap-3">
            <div className="flex-1">
              <ProgressDots current={stepIdx} />
            </div>
            <button
              onClick={finish}
              className="shrink-0 flex h-7 w-7 items-center justify-center rounded-full border border-border text-muted-foreground active:scale-95"
              aria-label="Pular configuração"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Tour: layout fixo sem scroll. Dados: scroll interno. */}
      <div
        className={`flex-1 min-h-0 ${step === "tour" ? "overflow-hidden flex flex-col" : "overflow-y-auto"}`}
      >
        {step === "boas_vindas" && <StepBoasVindas onNext={goNext} onSkip={finish} />}
        {step === "dados_pessoais" && (
          <StepDadosPessoais draft={draft} upd={upd} onNext={saveAndNext} onBack={goBack} />
        )}
        {step === "objetivo" && (
          <StepObjetivo draft={draft} upd={upd} onNext={saveAndNext} onBack={goBack} />
        )}
        {step === "bf_atual" && (
          <StepBFAtual draft={draft} upd={upd} onNext={saveAndNext} onBack={goBack} />
        )}
        {step === "nivel_atividade" && (
          <StepNivelAtividade draft={draft} upd={upd} onNext={saveAndNext} onBack={goBack} />
        )}
        {step === "experiencia" && (
          <StepExperiencia draft={draft} upd={upd} onNext={saveAndNext} onBack={goBack} />
        )}
        {step === "tour" && <StepTour onFinish={finish} />}
      </div>
    </div>
  );
}
