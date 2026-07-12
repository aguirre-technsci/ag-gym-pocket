// ============================================================
// ExercisePicker — Seletor fullscreen de exercício.
//
// UI estilo "Escolha um exercício":
//   • Busca por nome
//   • Filtro por Grupo Muscular (primário + secundários)
//   • Filtro por Equipamento
//   • Grid 2 colunas com card 360×360 (pronto para GIF)
//   • FAB "+ Criar Exercício"
// ============================================================

import { useState, useMemo, useEffect, useDeferredValue } from "react";
import { useBackHandler } from "@/lib/back-stack";
import {
  useAllExercises,
  addCustomExercise,
  linkExerciseVariation,
  GROUP_MET,
} from "@/lib/today-store";
import type {
  Exercise,
  ExercisePosition,
  ExerciseCategory,
  ExerciseType,
  ExerciseEquipment,
} from "@/lib/today-store-types";
import { X, Search, Plus, ChevronDown, Star, CheckCircle2, Link2, Link2Off } from "lucide-react";

const ALL_GROUPS = Object.keys(GROUP_MET).sort();

const ALL_EQUIPMENT = [
  "Barra",
  "Halteres",
  "Haltere",
  "Cabo",
  "Polia",
  "Máquina",
  "Peso corporal",
  "Kettlebell",
  "Elástico",
  "Smith",
  "Outro",
];

const ALL_POSITIONS: ExercisePosition[] = [
  "Em pé",
  "Sentado",
  "Deitado",
  "Inclinado",
  "Encostado na polia",
  "Encostado na parede",
  "Ajoelhado",
];

// Mesmas constantes do formulário "Novo exercício" da Biblioteca
// (BibliotecaExercicios.tsx → NovoExercicioForm) — mantidas em paridade
// explícita para os dois formulários de criação nunca divergirem de novo.
const CREATE_SECONDARY_GROUPS = [...ALL_GROUPS];

const CREATE_CATEGORIES: ExerciseCategory[] = [
  "Musculação",
  "Calistenia",
  "Cardio",
  "Mobilidade",
  "Esporte",
];

const CREATE_EQUIPMENT_LIST: ExerciseEquipment[] = [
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

const CREATE_EXERCISE_TYPES: ExerciseType[] = ["Composto", "Isolado"];

// ─── Chip de filtro ───────────────────────────────────────────────────────────
function FilterChip({
  label,
  active,
  count,
  onClick,
}: {
  label: string;
  active: boolean;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex-shrink-0 flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
        active
          ? "border-primary/60 bg-primary/15 text-primary"
          : "border-border bg-card text-muted-foreground"
      }`}
    >
      {label}
      {count != null && count > 0 && (
        <span
          className={`flex h-4 min-w-[1rem] items-center justify-center rounded-full px-0.5 text-[9px] font-bold ${
            active ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}

// ─── Card de exercício no grid ────────────────────────────────────────────────
function ExerciseCard({
  ex,
  selected,
  onSelect,
}: {
  ex: Exercise;
  selected: boolean;
  onSelect: () => void;
}) {
  const [gifLoaded, setGifLoaded] = useState(false);
  return (
    <button
      onClick={onSelect}
      className={`relative flex flex-col items-center rounded-2xl border overflow-hidden text-center active:scale-[0.97] transition-all ${
        selected
          ? "border-primary bg-primary/10 shadow-[0_0_0_2px_hsl(var(--primary)/0.4)]"
          : "border-border bg-card"
      }`}
    >
      {/* Espaço 360×360 para GIF (ocupa a largura do card, proporção 1:1) */}
      <div className="w-full aspect-square bg-secondary/30 relative flex items-center justify-center">
        <img
          src={`/exercises/${ex.id}.gif`}
          alt={ex.name}
          className="h-full w-full object-cover"
          onLoad={() => setGifLoaded(true)}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = "none";
          }}
        />
        {/* Fallback só aparece quando GIF não carregou */}
        {!gifLoaded && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-3xl font-display text-muted-foreground/30 select-none">
              {ex.group.slice(0, 3).toUpperCase()}
            </span>
          </div>
        )}
        {ex.custom && (
          <span className="absolute top-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500/20 border border-amber-500/40">
            <Star className="h-2.5 w-2.5 text-amber-400" />
          </span>
        )}
        {selected && (
          <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary shadow-ember">
            <CheckCircle2 className="h-3 w-3 text-primary-foreground" />
          </span>
        )}
      </div>
      {/* Nome */}
      <div className="w-full px-2 py-2">
        <p className="text-[11px] font-medium leading-snug line-clamp-2">{ex.name}</p>
        <p className="text-[9px] text-muted-foreground mt-0.5 truncate">
          {[ex.group, ...(ex.secondaryGroups ?? [])].join(" + ")}
        </p>
        {ex.position && (
          <p className="text-[9px] text-muted-foreground/70 mt-0.5 truncate">{ex.position}</p>
        )}
      </div>
    </button>
  );
}

// ─── Painel de criar exercício ────────────────────────────────────────────────
// Espelho exato do NovoExercicioForm da BibliotecaExercicios.
// Mesmo estado, mesma lógica, mesmo addCustomExercise — só o wrapper difere
// (bottom-sheet fixo aqui vs card inline na Biblioteca).
function CreateExercisePanel({ onClose }: { onClose: () => void }) {
  const all = useAllExercises();
  const [name, setName] = useState("");
  const [group, setGroup] = useState(ALL_GROUPS[0]);
  const [secondaryGroups, setSecondaryGroups] = useState<string[]>([]);
  const [category, setCategory] = useState<ExerciseCategory>("Musculação");
  const [exerciseType, setExerciseType] = useState<ExerciseType>("Composto");
  const [equipment, setEquipment] = useState<ExerciseEquipment>("Barra");
  const [position, setPosition] = useState<ExercisePosition | "">("");
  const [unilateral, setUnilateral] = useState(false);
  const [variationIds, setVariationIds] = useState<string[]>([]);
  const [variationSearch, setVariationSearch] = useState("");
  const [showVariationPicker, setShowVariationPicker] = useState(false);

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
      .filter((e) => !q || e.name.toLowerCase().includes(q) || e.id.toLowerCase() === q)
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
    for (const vid of variationIds) {
      linkExerciseVariation(ex.id, vid);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end bg-background/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-h-[88vh] overflow-y-auto rounded-t-3xl border-t border-border bg-card p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1.25rem)" }}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-xl">Criar exercício</h3>
          <button onClick={onClose} className="text-muted-foreground active:scale-90">
            <X className="h-5 w-5" />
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
            className="w-full rounded-xl bg-background border border-border px-4 py-3 text-sm"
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
            className="w-full rounded-xl bg-background border border-border px-4 py-3 text-sm"
          >
            {ALL_GROUPS.map((g) => (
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
            {CREATE_SECONDARY_GROUPS.filter((g) => g !== group).map((g) => (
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
              className="w-full rounded-xl bg-background border border-border px-3 py-2 text-sm"
            >
              {CREATE_EXERCISE_TYPES.map((t) => (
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
              className="w-full rounded-xl bg-background border border-border px-3 py-2 text-sm"
            >
              {CREATE_CATEGORIES.map((c) => (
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
              className="w-full rounded-xl bg-background border border-border px-3 py-2 text-sm"
            >
              {CREATE_EQUIPMENT_LIST.map((eq) => (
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
              className="w-full rounded-xl bg-background border border-border px-3 py-2 text-sm"
            >
              <option value="">—</option>
              {ALL_POSITIONS.map((p) => (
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
            className={`relative rounded-full transition-colors ${unilateral ? "bg-ember" : "bg-secondary"}`}
            style={{ width: "32px", height: "18px" }}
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

        {/* Variações vinculadas */}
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
            <div className="rounded-xl border border-border bg-background p-2 space-y-1.5">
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

        <button
          onClick={submit}
          disabled={!name.trim()}
          className="w-full rounded-full bg-ember py-3.5 text-sm font-semibold text-primary-foreground shadow-ember disabled:opacity-40 active:scale-[0.98]"
        >
          Criar exercício
        </button>
      </div>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────
export function ExercisePicker({
  onSelect,
  onClose,
  selectedId,
  hidden = false,
  initialGroupFilter,
  onFilteredChange,
}: {
  onSelect: (ex: Exercise) => void;
  onClose: () => void;
  selectedId?: string;
  hidden?: boolean;
  initialGroupFilter?: string;
  onFilteredChange?: (list: Exercise[]) => void;
}) {
  const allExercises = useAllExercises();
  const [query, setQuery] = useState("");
  const [groupFilters, setGroupFilters] = useState<string[]>(
    initialGroupFilter ? [initialGroupFilter] : [],
  );
  const [equipFilter, setEquipFilter] = useState<string | null>(null);
  const [positionFilter, setPositionFilter] = useState<ExercisePosition | null>(null);
  const [showGroupPanel, setShowGroupPanel] = useState(false);
  const [showEquipPanel, setShowEquipPanel] = useState(false);
  const [showPositionPanel, setShowPositionPanel] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [sortBy, setSortBy] = useState<"relevancia" | "az" | "grupo" | "compostos">("relevancia");
  const [gridCols] = useState<2>(2);

  useBackHandler(showCreate, () => setShowCreate(false));
  useBackHandler(!showCreate, onClose);

  // Valores diferidos: a UI (chips, painéis) atualiza imediatamente;
  // o grid só recalcula depois que o browser termina de pintar os chips —
  // eliminando o flash de estado intermediário.
  const deferredQuery = useDeferredValue(query);
  const deferredGroupFilters = useDeferredValue(groupFilters);
  const deferredEquipFilter = useDeferredValue(equipFilter);
  const deferredPositionFilter = useDeferredValue(positionFilter);
  const deferredSortBy = useDeferredValue(sortBy);

  const toggleGroup = (g: string) =>
    setGroupFilters((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));

  const filtered = useMemo(() => {
    const q = deferredQuery.toLowerCase().trim();
    const base = allExercises.filter((ex) => {
      if (q && !ex.name.toLowerCase().includes(q) && ex.id.toLowerCase() !== q) return false;
      if (deferredGroupFilters.length > 0) {
        const exGroups = [ex.group, ...(ex.secondaryGroups ?? [])];
        if (!deferredGroupFilters.every((g) => exGroups.includes(g))) return false;
      }
      if (deferredEquipFilter && ex.equipment !== deferredEquipFilter) return false;
      if (deferredPositionFilter && ex.position !== deferredPositionFilter) return false;
      return true;
    });

    const isUnfiltered =
      !q && deferredGroupFilters.length === 0 && !deferredEquipFilter && !deferredPositionFilter;

    return base.slice().sort((a, b) => {
      if (deferredSortBy === "relevancia" && isUnfiltered) {
        return parseInt(a.id.slice(1), 10) - parseInt(b.id.slice(1), 10);
      }
      if (deferredSortBy === "az") return a.name.localeCompare(b.name, "pt-BR");
      if (deferredSortBy === "grupo") {
        const cmp = a.group.localeCompare(b.group, "pt-BR");
        return cmp !== 0 ? cmp : a.name.localeCompare(b.name, "pt-BR");
      }
      if (deferredSortBy === "compostos") {
        const aComp = a.exerciseType === "Composto" ? 0 : 1;
        const bComp = b.exerciseType === "Composto" ? 0 : 1;
        return aComp !== bComp ? aComp - bComp : a.name.localeCompare(b.name, "pt-BR");
      }
      // relevancia: compostos primeiro, depois por grupo, depois por nome
      const aComp = a.exerciseType === "Composto" ? 0 : 1;
      const bComp = b.exerciseType === "Composto" ? 0 : 1;
      if (aComp !== bComp) return aComp - bComp;
      const cmp = a.group.localeCompare(b.group, "pt-BR");
      return cmp !== 0 ? cmp : a.name.localeCompare(b.name, "pt-BR");
    });
  }, [
    allExercises,
    deferredQuery,
    deferredGroupFilters,
    deferredEquipFilter,
    deferredPositionFilter,
    deferredSortBy,
  ]);

  // Repassa a lista filtrada ao pai (usado para navegação por swipe no ConfigPanel).
  useEffect(() => {
    onFilteredChange?.(filtered);
  }, [filtered, onFilteredChange]);

  // ─── Opções disponíveis por dimensão ────────────────────────────────────────
  // Para cada dimensão (grupo, equipamento, posição), calcula quais valores
  // têm pelo menos 1 exercício dado os filtros das *outras* dimensões.
  // Isso garante que ao selecionar "Antebraço", nunca aparecerá "Panturrilha"
  // como opção de grupo, porque não existe exercício que seja Antebraço E Panturrilha.
  const { availableGroups, groupCount, availableEquipment, availablePositions } = useMemo(() => {
    const q = deferredQuery.toLowerCase().trim();

    // Predicado de grupo: exercício pertence a TODOS os grupos selecionados?
    const matchesAllGroups = (ex: (typeof allExercises)[0], groups: string[]) => {
      if (groups.length === 0) return true;
      const exGroups = [ex.group, ...(ex.secondaryGroups ?? [])];
      return groups.every((g) => exGroups.includes(g));
    };

    const agSet = new Set<string>();
    const agCount: Record<string, number> = {};
    const eqSet = new Set<string>();
    const posSet = new Set<ExercisePosition>();

    for (const ex of allExercises) {
      if (q && !ex.name.toLowerCase().includes(q) && ex.id.toLowerCase() !== q) continue;

      const passesEquip = !deferredEquipFilter || ex.equipment === deferredEquipFilter;
      const passesPos = !deferredPositionFilter || ex.position === deferredPositionFilter;
      const passesGroup = matchesAllGroups(ex, deferredGroupFilters);

      // Grupos disponíveis: passa em equip + posição (ignora filtro de grupo
      // para não esconder opções que ampliariam a seleção atual)
      if (passesEquip && passesPos) {
        const alreadySelected = deferredGroupFilters.length > 0;
        const wouldAdd = (g: string) => {
          if (!alreadySelected) return true;
          const hasG = ex.group === g || (ex.secondaryGroups ?? []).includes(g);
          if (!hasG) return false;
          // O exercício pertence a g E a todos os grupos já selecionados?
          return matchesAllGroups(ex, deferredGroupFilters);
        };

        const allGroups = [ex.group, ...(ex.secondaryGroups ?? [])];
        for (const g of allGroups) {
          if (wouldAdd(g)) {
            agSet.add(g);
            agCount[g] = (agCount[g] ?? 0) + 1;
          }
        }
        // Grupos selecionados sempre permanecem contados (para mostrar badge)
        if (passesGroup) {
          for (const g of allGroups) {
            if (deferredGroupFilters.includes(g)) {
              agSet.add(g);
            }
          }
        }
      }

      // Equipamentos disponíveis: passa em grupo + posição
      if (passesGroup && passesPos && ex.equipment) {
        eqSet.add(ex.equipment);
      }

      // Posições disponíveis: passa em grupo + equipamento
      if (passesGroup && passesEquip && ex.position) {
        posSet.add(ex.position as ExercisePosition);
      }
    }

    // Grupos selecionados ficam sempre visíveis (para poder desfazer)
    for (const g of deferredGroupFilters) agSet.add(g);
    // Equip/posição ativos ficam sempre visíveis
    if (deferredEquipFilter) eqSet.add(deferredEquipFilter);
    if (deferredPositionFilter) posSet.add(deferredPositionFilter);

    return {
      availableGroups: agSet,
      groupCount: agCount,
      availableEquipment: eqSet,
      availablePositions: posSet,
    };
  }, [
    allExercises,
    deferredQuery,
    deferredGroupFilters,
    deferredEquipFilter,
    deferredPositionFilter,
  ]);

  return (
    <>
      <div
        data-no-swipe
        className="fixed inset-0 z-[80] flex flex-col bg-background"
        style={{
          paddingTop: "max(env(safe-area-inset-top), 0.75rem)",
          display: hidden ? "none" : undefined,
        }}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-4 pb-2">
          <button
            onClick={onClose}
            aria-label="Voltar"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-foreground active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
          <h1 className="font-display text-xl flex-1">Escolha um exercício</h1>
        </div>

        {/* Busca */}
        <div className="px-4 pb-2">
          <div className="flex items-center gap-2 rounded-xl bg-secondary/60 border border-border px-3 py-2.5">
            <Search className="h-4 w-4 text-muted-foreground flex-shrink-0" />
            <input
              placeholder="Pesquisar"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                className="text-muted-foreground active:scale-90"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Filtros: Todos | Grupos Musculares | Equipamento | Posição */}
        <div className="px-4 pb-2 flex gap-2 overflow-x-auto scrollbar-none">
          <FilterChip
            label="Todos"
            active={groupFilters.length === 0 && !equipFilter && !positionFilter}
            onClick={() => {
              setGroupFilters([]);
              setEquipFilter(null);
              setPositionFilter(null);
              setShowGroupPanel(false);
              setShowEquipPanel(false);
              setShowPositionPanel(false);
            }}
          />
          <FilterChip
            label="Grupos Musculares"
            active={groupFilters.length > 0 || showGroupPanel}
            count={groupFilters.length}
            onClick={() => {
              setShowGroupPanel((s) => !s);
              setShowEquipPanel(false);
              setShowPositionPanel(false);
            }}
          />
          <FilterChip
            label="Equipamento"
            active={!!equipFilter || showEquipPanel}
            onClick={() => {
              setShowEquipPanel((s) => !s);
              setShowGroupPanel(false);
              setShowPositionPanel(false);
            }}
          />
          <FilterChip
            label="Posição"
            active={!!positionFilter || showPositionPanel}
            onClick={() => {
              setShowPositionPanel((s) => !s);
              setShowGroupPanel(false);
              setShowEquipPanel(false);
            }}
          />
        </div>

        {/* Sub-filtro de grupos musculares */}
        {showGroupPanel && (
          <div className="px-4 pb-2 flex gap-1.5 overflow-x-auto scrollbar-none">
            {ALL_GROUPS.filter((g) => availableGroups.has(g)).map((g) => (
              <FilterChip
                key={g}
                label={g}
                active={groupFilters.includes(g)}
                count={groupCount[g]}
                onClick={() => toggleGroup(g)}
              />
            ))}
          </div>
        )}

        {/* Sub-filtro de equipamento */}
        {showEquipPanel && (
          <div className="px-4 pb-2 flex gap-1.5 overflow-x-auto scrollbar-none">
            {ALL_EQUIPMENT.filter((eq) => availableEquipment.has(eq) || equipFilter === eq).map(
              (eq) => (
                <FilterChip
                  key={eq}
                  label={eq}
                  active={equipFilter === eq}
                  onClick={() => setEquipFilter(equipFilter === eq ? null : eq)}
                />
              ),
            )}
          </div>
        )}

        {/* Sub-filtro de posição */}
        {showPositionPanel && (
          <div className="px-4 pb-2 flex gap-1.5 overflow-x-auto scrollbar-none">
            {ALL_POSITIONS.filter((p) => availablePositions.has(p) || positionFilter === p).map(
              (p) => (
                <FilterChip
                  key={p}
                  label={p}
                  active={positionFilter === p}
                  onClick={() => setPositionFilter(positionFilter === p ? null : p)}
                />
              ),
            )}
          </div>
        )}

        {/* Ordenação / contagem */}
        <div className="px-4 pb-2 flex items-center justify-between relative">
          <button
            onClick={() => setShowSortMenu((s) => !s)}
            className="flex items-center gap-1 text-xs text-muted-foreground active:scale-95"
          >
            {sortBy === "az"
              ? "A–Z"
              : sortBy === "grupo"
                ? "Por grupo"
                : sortBy === "compostos"
                  ? "Compostos primeiro"
                  : "Relevância"}
            <ChevronDown
              className={`h-3 w-3 transition-transform ${showSortMenu ? "rotate-180" : ""}`}
            />
          </button>
          <span className="text-[10px] text-muted-foreground">
            {filtered.length} exercício{filtered.length !== 1 ? "s" : ""}
          </span>

          {/* Dropdown menu */}
          {showSortMenu && (
            <>
              <div className="fixed inset-0 z-[85]" onClick={() => setShowSortMenu(false)} />
              <div className="absolute left-4 top-7 z-[86] rounded-xl border border-border bg-card shadow-lg overflow-hidden min-w-[180px]">
                {(["relevancia", "az", "grupo", "compostos"] as const).map((opt) => {
                  const labels = {
                    relevancia: "Relevância",
                    az: "A–Z",
                    grupo: "Por grupo",
                    compostos: "Compostos primeiro",
                  };
                  return (
                    <button
                      key={opt}
                      onClick={() => {
                        setSortBy(opt);
                        setShowSortMenu(false);
                      }}
                      className={`w-full px-4 py-2.5 text-left text-sm flex items-center justify-between ${
                        sortBy === opt
                          ? "text-primary font-semibold bg-primary/10"
                          : "text-foreground"
                      }`}
                    >
                      {labels[opt]}
                      {sortBy === opt && <span className="text-primary text-xs">✓</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Grid */}
        <div
          className="flex-1 overflow-y-auto px-4"
          style={{ paddingBottom: "calc(max(env(safe-area-inset-bottom), 1.25rem) + 5rem)" }}
        >
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40 text-muted-foreground">
              <p className="text-sm">Nenhum exercício encontrado</p>
              <p className="text-[11px] mt-1">Tente outros filtros ou crie um novo</p>
            </div>
          ) : (
            <div className={`grid gap-3 ${gridCols === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
              {filtered.map((ex) => (
                <ExerciseCard
                  key={ex.id}
                  ex={ex}
                  selected={selectedId === ex.id}
                  onSelect={() => onSelect(ex)}
                />
              ))}
            </div>
          )}
        </div>

        {/* FAB Criar Exercício */}
        <div
          className="absolute bottom-0 inset-x-0 flex justify-end px-4"
          style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1.25rem)" }}
        >
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 rounded-full bg-ember px-5 py-3 text-sm font-semibold text-primary-foreground shadow-ember active:scale-95"
          >
            <Plus className="h-4 w-4" /> Criar Exercício
          </button>
        </div>
      </div>

      {showCreate && <CreateExercisePanel onClose={() => setShowCreate(false)} />}
    </>
  );
}
