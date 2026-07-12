import { useState, useMemo } from "react";
import {
  useAllExercises,
  useCustomExercises,
  addCustomExercise,
  removeCustomExercise,
  updateExercise,
  resetExerciseOverride,
  linkExerciseVariation,
  unlinkExerciseVariation,
  getVariationGroup,
  GROUP_MET,
} from "@/lib/today-store";
import type {
  Exercise,
  ExerciseCategory,
  ExerciseType,
  ExerciseEquipment,
  ExercisePosition,
} from "@/lib/today-store";
import {
  Plus,
  X,
  Dumbbell,
  Search,
  ChevronDown,
  ChevronUp,
  Trash2,
  Star,
  Layers,
  Zap,
  Pencil,
  Save,
  RotateCcw,
  Link2,
  Link2Off,
  StickyNote,
} from "lucide-react";

const GROUPS = Object.keys(GROUP_MET);

const CATEGORIES: ExerciseCategory[] = [
  "Musculação",
  "Calistenia",
  "Cardio",
  "Mobilidade",
  "Esporte",
];

const EQUIPMENT_LIST: ExerciseEquipment[] = [
  "Barra",
  "Halteres",
  "Máquina",
  "Cabo",
  "Peso corporal",
  "Kettlebell",
  "Elástico",
  "Smith",
  "Outro",
];

const EXERCISE_TYPES: ExerciseType[] = ["Composto", "Isolado"];

const POSITIONS: ExercisePosition[] = [
  "Em pé",
  "Sentado",
  "Deitado",
  "Inclinado",
  "Encostado na polia",
  "Encostado na parede",
  "Ajoelhado",
];

const SECONDARY_GROUPS = [...GROUPS];

// ── Badge helpers ────────────────────────────────────────────────────────────
function Badge({
  label,
  variant = "default",
}: {
  label: string;
  variant?: "default" | "primary" | "secondary" | "warning";
}) {
  const cls = {
    default: "bg-secondary/50 text-muted-foreground",
    primary: "bg-ember/15 text-ember border border-ember/30",
    secondary: "bg-primary/10 text-primary border border-primary/20",
    warning: "bg-state-warn/15 text-state-warn border border-state-warn/30",
  }[variant];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${cls}`}
    >
      {label}
    </span>
  );
}

// ── Formulário de novo exercício ─────────────────────────────────────────────
function NovoExercicioForm({ onClose }: { onClose: () => void }) {
  const all = useAllExercises();
  const [name, setName] = useState("");
  const [group, setGroup] = useState(GROUPS[0]);
  const [secondaryGroups, setSecondaryGroups] = useState<string[]>([]);
  const [category, setCategory] = useState<ExerciseCategory>("Musculação");
  const [exerciseType, setExerciseType] = useState<ExerciseType>("Composto");
  const [equipment, setEquipment] = useState<ExerciseEquipment>("Barra");
  const [position, setPosition] = useState<ExercisePosition | "">("");
  const [unilateral, setUnilateral] = useState(false);
  const [variationIds, setVariationIds] = useState<string[]>([]);
  const [variationSearch, setVariationSearch] = useState("");
  const [showVariationPicker, setShowVariationPicker] = useState(false);

  // next ID preview so user knows what to name the gif
  const nextNum = all.length + 1;
  const previewId = `e${nextNum}`;

  const toggleSecondary = (g: string) => {
    setSecondaryGroups((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));
  };

  const linkedVariations = all.filter((e) => variationIds.includes(e.id));
  const variationCandidates = useMemo(() => {
    const q = variationSearch.toLowerCase().trim();
    return all
      .filter((e) => !variationIds.includes(e.id))
      .filter((e) => !q || e.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [all, variationSearch, variationIds]);

  const submit = () => {
    const n = name.trim();
    if (!n) return;
    const ex = addCustomExercise(n, group, {
      secondaryGroups: secondaryGroups.length ? secondaryGroups : undefined,
      category,
      exerciseType,
      equipment,
      position: position || undefined,
      unilateral,
      variationIds: variationIds.length ? variationIds : undefined,
    });
    // link bidirectionally
    for (const vid of variationIds) {
      linkExerciseVariation(ex.id, vid);
    }
    onClose();
  };

  return (
    <div className="rounded-2xl border border-primary/40 bg-card p-4 space-y-3 shadow-card">
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase tracking-widest font-semibold text-primary flex items-center gap-1.5">
          <Plus className="h-3.5 w-3.5" /> Novo exercício
        </p>
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Nome */}
      <div className="space-y-1">
        <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
          Nome
        </label>
        <input
          autoFocus
          placeholder="Ex: Supino reto com halteres"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          className="w-full rounded-xl bg-secondary/40 border border-border px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </div>

      {/* Grupo principal */}
      <div className="space-y-1">
        <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
          Grupo principal
        </label>
        <select
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          className="w-full rounded-xl bg-secondary/40 border border-border px-3 py-2 text-sm"
        >
          {GROUPS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </div>

      {/* Grupos secundários */}
      <div className="space-y-1">
        <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
          Grupos secundários
        </label>
        <div className="flex flex-wrap gap-1.5">
          {SECONDARY_GROUPS.filter((g) => g !== group).map((g) => (
            <button
              key={g}
              onClick={() => toggleSecondary(g)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-semibold border transition-colors ${
                secondaryGroups.includes(g)
                  ? "bg-primary text-primary-foreground border-transparent"
                  : "bg-secondary/30 text-muted-foreground border-border"
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Tipo e Categoria */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
            Tipo
          </label>
          <select
            value={exerciseType}
            onChange={(e) => setExerciseType(e.target.value as ExerciseType)}
            className="w-full rounded-xl bg-secondary/40 border border-border px-2 py-2 text-xs"
          >
            {EXERCISE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
            Categoria
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ExerciseCategory)}
            className="w-full rounded-xl bg-secondary/40 border border-border px-2 py-2 text-xs"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Equipamento e Posição */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
            Equipamento
          </label>
          <select
            value={equipment}
            onChange={(e) => setEquipment(e.target.value as ExerciseEquipment)}
            className="w-full rounded-xl bg-secondary/40 border border-border px-3 py-2 text-sm"
          >
            {EQUIPMENT_LIST.map((eq) => (
              <option key={eq} value={eq}>
                {eq}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
            Posição
          </label>
          <select
            value={position}
            onChange={(e) => setPosition(e.target.value as ExercisePosition | "")}
            className="w-full rounded-xl bg-secondary/40 border border-border px-3 py-2 text-sm"
          >
            <option value="">—</option>
            {POSITIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Unilateral toggle */}
      <label className="flex items-center gap-2 cursor-pointer">
        <div
          onClick={() => setUnilateral((v) => !v)}
          className={`relative w-8 h-4.5 rounded-full transition-colors ${unilateral ? "bg-ember" : "bg-secondary"}`}
          style={{ height: "18px" }}
        >
          <div
            className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${unilateral ? "translate-x-4" : "translate-x-0.5"}`}
          />
        </div>
        <span className="text-xs text-muted-foreground">Unilateral</span>
      </label>

      {/* Dica do GIF */}
      <p className="text-[10px] text-muted-foreground/70 leading-snug">
        Nomeie o arquivo GIF como <span className="font-mono">{previewId}.gif</span> e coloque em{" "}
        <span className="font-mono">/public/exercises/</span>.
      </p>

      {/* Variações */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold flex items-center gap-1">
            <Link2 className="h-3 w-3" /> Variações vinculadas
          </label>
          <button
            onClick={() => setShowVariationPicker((s) => !s)}
            className="text-[10px] font-semibold text-primary flex items-center gap-1"
          >
            <Plus className="h-3 w-3" /> Vincular
          </button>
        </div>
        {linkedVariations.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {linkedVariations.map((v) => (
              <span
                key={v.id}
                className="inline-flex items-center gap-1 rounded-full bg-secondary/40 border border-border px-2 py-1 text-[10px]"
              >
                {v.name}
                <button
                  onClick={() => setVariationIds((prev) => prev.filter((x) => x !== v.id))}
                  className="text-destructive"
                >
                  <Link2Off className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-[10px] text-muted-foreground">Nenhuma variação vinculada.</p>
        )}
        {showVariationPicker && (
          <div className="rounded-xl border border-border bg-card p-2 space-y-1.5">
            <input
              autoFocus
              placeholder="Buscar exercício para vincular..."
              value={variationSearch}
              onChange={(e) => setVariationSearch(e.target.value)}
              className="w-full rounded-lg bg-secondary/40 border border-border px-2.5 py-1.5 text-xs"
            />
            <div className="max-h-40 overflow-y-auto space-y-1">
              {variationCandidates.length === 0 ? (
                <p className="text-[10px] text-muted-foreground px-1 py-1">
                  Nenhum exercício encontrado
                </p>
              ) : (
                variationCandidates.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setVariationIds((prev) => [...prev, c.id]);
                      setVariationSearch("");
                    }}
                    className="w-full flex items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-secondary/40"
                  >
                    <span className="truncate">{c.name}</span>
                    <span className="text-[9px] text-muted-foreground shrink-0">
                      {c.id} · {c.group}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex gap-2 pt-1">
        <button
          onClick={submit}
          className="flex-1 rounded-xl bg-ember px-4 py-2 text-xs font-semibold text-primary-foreground shadow-ember active:scale-95"
        >
          Criar exercício
        </button>
        <button
          onClick={onClose}
          className="rounded-xl border border-border px-4 py-2 text-xs text-muted-foreground"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

// ── Formulário de edição (vale para exercícios base E customizados) ──────────
function EditExercicioForm({
  ex,
  allExercises,
  onClose,
}: {
  ex: Exercise;
  allExercises: Exercise[];
  onClose: () => void;
}) {
  const [name, setName] = useState(ex.name);
  const [group, setGroup] = useState(ex.group);
  const [secondaryGroups, setSecondaryGroups] = useState<string[]>(ex.secondaryGroups ?? []);
  const [category, setCategory] = useState<ExerciseCategory>(ex.category ?? "Musculação");
  const [exerciseType, setExerciseType] = useState<ExerciseType>(ex.exerciseType ?? "Composto");
  const [equipment, setEquipment] = useState<ExerciseEquipment | "">(ex.equipment ?? "");
  const [position, setPosition] = useState<ExercisePosition | "">(ex.position ?? "");
  const [unilateral, setUnilateral] = useState(!!ex.unilateral);
  const [note, setNote] = useState(ex.note ?? "");
  const [variationSearch, setVariationSearch] = useState("");
  const [showVariationPicker, setShowVariationPicker] = useState(false);

  const toggleSecondary = (g: string) => {
    setSecondaryGroups((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));
  };

  const linkedVariations = getVariationGroup(ex.id).filter((v) => v.id !== ex.id);

  const variationCandidates = useMemo(() => {
    // linkedIds recalculado aqui dentro, a partir de ex.id (não do array
    // linkedVariations, que é uma referência nova a cada render e por
    // isso quebrava a memoização mesmo com o Set movido pra dentro).
    const linkedIds = new Set(getVariationGroup(ex.id).map((v) => v.id));
    const q = variationSearch.toLowerCase().trim();
    return allExercises
      .filter((e) => e.id !== ex.id && !linkedIds.has(e.id))
      .filter((e) => !q || e.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [allExercises, variationSearch, ex.id]);

  const submit = () => {
    const n = name.trim();
    if (!n) return;
    updateExercise(ex.id, {
      name: n,
      group,
      secondaryGroups: secondaryGroups.length ? secondaryGroups : undefined,
      category,
      exerciseType,
      equipment: equipment || undefined,
      position: position || undefined,
      unilateral,
      note: note.trim() || undefined,
    });
    onClose();
  };

  const hasOverride = !ex.custom; // restaurar padrão só faz sentido pra base com override aplicado

  return (
    <div className="border-t border-border/50 px-3 py-3 space-y-3 bg-secondary/10">
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase tracking-widest font-semibold text-ember flex items-center gap-1.5">
          <Pencil className="h-3.5 w-3.5" /> Editando exercício
        </p>
        <button onClick={onClose} className="text-muted-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Nome */}
      <div className="space-y-1">
        <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
          Nome
        </label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-xl bg-secondary/40 border border-border px-3 py-2 text-sm"
        />
      </div>

      {/* Grupo principal */}
      <div className="space-y-1">
        <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
          Grupo principal
        </label>
        <select
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          className="w-full rounded-xl bg-secondary/40 border border-border px-3 py-2 text-sm"
        >
          {GROUPS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </div>

      {/* Grupos secundários */}
      <div className="space-y-1">
        <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
          Grupos secundários
        </label>
        <div className="flex flex-wrap gap-1.5">
          {SECONDARY_GROUPS.filter((g) => g !== group).map((g) => (
            <button
              key={g}
              onClick={() => toggleSecondary(g)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-semibold border transition-colors ${
                secondaryGroups.includes(g)
                  ? "bg-primary text-primary-foreground border-transparent"
                  : "bg-secondary/30 text-muted-foreground border-border"
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Tipo e Categoria */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
            Tipo
          </label>
          <select
            value={exerciseType}
            onChange={(e) => setExerciseType(e.target.value as ExerciseType)}
            className="w-full rounded-xl bg-secondary/40 border border-border px-2 py-2 text-xs"
          >
            {EXERCISE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
            Categoria
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ExerciseCategory)}
            className="w-full rounded-xl bg-secondary/40 border border-border px-2 py-2 text-xs"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Equipamento e Posição */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
            Equipamento
          </label>
          <select
            value={equipment}
            onChange={(e) => setEquipment(e.target.value as ExerciseEquipment)}
            className="w-full rounded-xl bg-secondary/40 border border-border px-3 py-2 text-sm"
          >
            <option value="">—</option>
            {EQUIPMENT_LIST.map((eq) => (
              <option key={eq} value={eq}>
                {eq}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
            Posição
          </label>
          <select
            value={position}
            onChange={(e) => setPosition(e.target.value as ExercisePosition | "")}
            className="w-full rounded-xl bg-secondary/40 border border-border px-3 py-2 text-sm"
          >
            <option value="">—</option>
            {POSITIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Unilateral toggle */}
      <label className="flex items-center gap-2 cursor-pointer">
        <div
          onClick={() => setUnilateral((v) => !v)}
          className={`relative w-8 h-4.5 rounded-full transition-colors ${unilateral ? "bg-ember" : "bg-secondary"}`}
          style={{ height: "18px" }}
        >
          <div
            className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${unilateral ? "translate-x-4" : "translate-x-0.5"}`}
          />
        </div>
        <span className="text-xs text-muted-foreground">Unilateral</span>
      </label>

      {/* Observação */}
      <div className="space-y-1">
        <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold flex items-center gap-1">
          <StickyNote className="h-3 w-3" /> Observação (lembrete ao abrir o exercício)
        </label>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex: cotovelo encostado no banco, pegada mais fechada que o normal..."
          rows={2}
          className="w-full rounded-xl bg-secondary/40 border border-border px-3 py-2 text-xs resize-none"
        />
      </div>

      {/* Variações */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold flex items-center gap-1">
            <Link2 className="h-3 w-3" /> Variações vinculadas
          </label>
          <button
            onClick={() => setShowVariationPicker((s) => !s)}
            className="text-[10px] font-semibold text-primary flex items-center gap-1"
          >
            <Plus className="h-3 w-3" /> Vincular
          </button>
        </div>
        {linkedVariations.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {linkedVariations.map((v) => (
              <span
                key={v.id}
                className="inline-flex items-center gap-1 rounded-full bg-secondary/40 border border-border px-2 py-1 text-[10px]"
              >
                {v.name}
                <button
                  onClick={() => unlinkExerciseVariation(ex.id, v.id)}
                  className="text-destructive"
                >
                  <Link2Off className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-[10px] text-muted-foreground">Nenhuma variação vinculada ainda.</p>
        )}
        {showVariationPicker && (
          <div className="rounded-xl border border-border bg-card p-2 space-y-1.5">
            <input
              autoFocus
              placeholder="Buscar exercício para vincular..."
              value={variationSearch}
              onChange={(e) => setVariationSearch(e.target.value)}
              className="w-full rounded-lg bg-secondary/40 border border-border px-2.5 py-1.5 text-xs"
            />
            <div className="max-h-40 overflow-y-auto space-y-1">
              {variationCandidates.length === 0 ? (
                <p className="text-[10px] text-muted-foreground px-1 py-1">
                  Nenhum exercício encontrado
                </p>
              ) : (
                variationCandidates.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      linkExerciseVariation(ex.id, c.id);
                      setVariationSearch("");
                    }}
                    className="w-full flex items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-secondary/40"
                  >
                    <span className="truncate">{c.name}</span>
                    <span className="text-[9px] text-muted-foreground shrink-0">{c.group}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
        <p className="text-[9px] text-muted-foreground">
          Exercícios vinculados podem ser alternados com um swipe durante o treino (LiveSession).
        </p>
      </div>

      <div className="flex gap-2 pt-1">
        <button
          onClick={submit}
          className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-ember px-4 py-2 text-xs font-semibold text-primary-foreground shadow-ember active:scale-95"
        >
          <Save className="h-3.5 w-3.5" /> Salvar alterações
        </button>
        {hasOverride && (
          <button
            onClick={() => {
              resetExerciseOverride(ex.id);
              onClose();
            }}
            className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs text-muted-foreground"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Padrão
          </button>
        )}
      </div>
    </div>
  );
}

// ── Card de exercício ─────────────────────────────────────────────────────────
function ExerciseCard({ ex, allExercises }: { ex: Exercise; allExercises: Exercise[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const custom = useCustomExercises();
  const isCustom = custom.some((c) => c.id === ex.id);
  const variations = getVariationGroup(ex.id).filter((v) => v.id !== ex.id);

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <button
        className="w-full flex items-center gap-3 px-3 py-2.5 text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Dumbbell className="h-3.5 w-3.5 text-primary" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="text-xs font-semibold truncate">{ex.name}</p>
            {isCustom && <Star className="h-3 w-3 text-amber-400 shrink-0" />}
            {ex.note && <StickyNote className="h-3 w-3 text-amber-400 shrink-0" />}
            {variations.length > 0 && <Link2 className="h-3 w-3 text-primary shrink-0" />}
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="text-[10px] text-muted-foreground">{ex.group}</span>
            {ex.secondaryGroups?.length ? (
              <span className="text-[10px] text-muted-foreground">
                +{ex.secondaryGroups.join(", ")}
              </span>
            ) : null}
            {ex.position && (
              <span className="text-[10px] text-muted-foreground">· {ex.position}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {ex.exerciseType && (
            <Badge
              label={ex.exerciseType}
              variant={ex.exerciseType === "Composto" ? "primary" : "secondary"}
            />
          )}
          {open ? (
            <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          )}
        </div>
      </button>

      {open && editing && (
        <EditExercicioForm ex={ex} allExercises={allExercises} onClose={() => setEditing(false)} />
      )}

      {open && !editing && (
        <div className="border-t border-border/50 px-3 py-3 space-y-2.5 bg-secondary/10">
          {/* Observação */}
          {ex.note && (
            <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-2.5 py-2 flex items-start gap-1.5">
              <StickyNote className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
              <p className="text-[11px] text-amber-200/90 leading-snug">{ex.note}</p>
            </div>
          )}

          {/* Metadata grid */}
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            {ex.category && (
              <div>
                <p className="text-muted-foreground uppercase tracking-wide text-[9px] font-semibold mb-0.5">
                  Categoria
                </p>
                <p className="font-medium">{ex.category}</p>
              </div>
            )}
            {ex.equipment && (
              <div>
                <p className="text-muted-foreground uppercase tracking-wide text-[9px] font-semibold mb-0.5">
                  Equipamento
                </p>
                <p className="font-medium">{ex.equipment}</p>
              </div>
            )}
            {ex.position && (
              <div>
                <p className="text-muted-foreground uppercase tracking-wide text-[9px] font-semibold mb-0.5">
                  Posição
                </p>
                <p className="font-medium">{ex.position}</p>
              </div>
            )}
            {ex.unilateral !== undefined && (
              <div>
                <p className="text-muted-foreground uppercase tracking-wide text-[9px] font-semibold mb-0.5">
                  Unilateral
                </p>
                <p className="font-medium">{ex.unilateral ? "Sim" : "Não"}</p>
              </div>
            )}
          </div>

          {/* Músculos primário e secundários */}
          <div className="flex flex-wrap gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-ember/15 border border-ember/30 px-2.5 py-1 text-[10px] font-semibold text-ember">
              <Layers className="h-3 w-3" /> {ex.group}
            </span>
            {ex.secondaryGroups?.map((g) => (
              <span
                key={g}
                className="inline-flex items-center rounded-full bg-primary/10 border border-primary/20 px-2.5 py-1 text-[10px] font-semibold text-primary"
              >
                {g}
              </span>
            ))}
          </div>

          {/* Variações */}
          {variations.length > 0 && (
            <div>
              <p className="text-muted-foreground uppercase tracking-wide text-[9px] font-semibold mb-1.5 flex items-center gap-1">
                <Link2 className="h-3 w-3" /> Variações
              </p>
              <div className="flex flex-wrap gap-1.5">
                {variations.map((v) => (
                  <span
                    key={v.id}
                    className="rounded-full bg-secondary/40 border border-border px-2 py-1 text-[10px]"
                  >
                    {v.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Ações */}
          <div className="flex items-center gap-3 pt-1">
            <button
              onClick={() => setEditing(true)}
              className="flex items-center gap-1.5 text-primary text-[11px] font-semibold"
            >
              <Pencil className="h-3.5 w-3.5" /> Editar exercício
            </button>
            {isCustom && (
              <button
                onClick={() => removeCustomExercise(ex.id)}
                className="flex items-center gap-1.5 text-destructive text-[11px] font-semibold"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remover
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Componente principal ─────────────────────────────────────────────────────
export function BibliotecaExercicios() {
  const all = useAllExercises();
  const [showNew, setShowNew] = useState(false);
  const [search, setSearch] = useState("");
  const [filterGroup, setFilterGroup] = useState("Todos");
  const [filterType, setFilterType] = useState<"Todos" | ExerciseType | "Customizados">("Todos");

  const custom = useCustomExercises();

  const filtered = useMemo(() => {
    return all.filter((ex) => {
      if (filterGroup !== "Todos" && ex.group !== filterGroup) return false;
      if (filterType === "Customizados" && !ex.custom) return false;
      if (filterType === "Composto" && ex.exerciseType !== "Composto") return false;
      if (filterType === "Isolado" && ex.exerciseType !== "Isolado") return false;
      if (
        search &&
        !ex.name.toLowerCase().includes(search.toLowerCase()) &&
        !ex.group.toLowerCase().includes(search.toLowerCase())
      )
        return false;
      return true;
    });
  }, [all, filterGroup, filterType, search]);

  // Group by primary muscle
  const grouped = useMemo(() => {
    const map = new Map<string, Exercise[]>();
    for (const ex of filtered) {
      const g = ex.group;
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(ex);
    }
    return map;
  }, [filtered]);

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10">
              <Zap className="h-4 w-4 text-primary" />
            </span>
            <div>
              <p className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
                Biblioteca
              </p>
              <p className="text-sm font-semibold">
                {all.length} exercícios · {custom.length} customizados
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowNew((v) => !v)}
            className="flex items-center gap-1.5 rounded-full bg-ember px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-ember"
          >
            <Plus className="h-3.5 w-3.5" /> Criar
          </button>
        </div>

        {/* Search */}
        <div className="relative mb-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <input
            placeholder="Buscar exercício..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl bg-secondary/40 border border-border pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        {/* Filters */}
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
          {["Todos", ...GROUPS].map((g) => (
            <button
              key={g}
              onClick={() => setFilterGroup(g)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                filterGroup === g
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary/40 text-muted-foreground"
              }`}
            >
              {g}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5 mt-1.5">
          {(["Todos", "Composto", "Isolado", "Customizados"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setFilterType(t)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold border transition-colors ${
                filterType === t
                  ? "bg-ember/20 border-ember/50 text-ember"
                  : "border-border text-muted-foreground"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Formulário novo exercício */}
      {showNew && <NovoExercicioForm onClose={() => setShowNew(false)} />}

      {/* Lista agrupada */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
          Nenhum exercício encontrado
        </div>
      ) : (
        [...grouped.entries()].map(([group, exs]) => (
          <div key={group} className="space-y-1.5">
            <p className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground px-1">
              {group} ({exs.length})
            </p>
            {exs.map((ex) => (
              <ExerciseCard key={ex.id} ex={ex} allExercises={all} />
            ))}
          </div>
        ))
      )}
    </div>
  );
}
