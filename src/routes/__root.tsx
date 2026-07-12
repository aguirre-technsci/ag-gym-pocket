import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { useBootstrapStore, useIsFirstRun } from "@/lib/today-store";
// Onboarding só aparece na primeira abertura — lazy para manter fora do
// caminho crítico de inicialização e reduzir o bundle principal (~25kB).
const Onboarding = lazy(() =>
  import("@/components/onboarding/Onboarding").then((m) => ({ default: m.Onboarding })),
);
import {
  Home,
  Dumbbell,
  Apple,
  Heart,
  TrendingUp,
  Plus,
  Droplet,
  Utensils,
  Scale,
  Moon,
  Activity,
  Footprints,
  X,
  Flame,
  UserCircle2,
} from "lucide-react";
import {
  addWater,
  addWeightLog,
  saveProfile,
  useProfile,
  useWaterToday,
  waterTargetFor,
  useDailyActivity,
  setDailyActivity,
} from "@/lib/today-store";
import { ProfileDrawer } from "@/components/ProfileDrawer";
import { consumeTopBackHandler, useBackHandler } from "@/lib/back-stack";
import { swipeSubTab } from "@/lib/subtab-edge";
import { recordVersionTap, isDebugAuthorized } from "@/lib/debug/debugAuth";
import { useDebugStore } from "@/lib/debug/debugStore";
import { DebugPasswordModal } from "@/components/debug/DebugPasswordModal";
// Lazy: ambos são modais globais (FAB), abertos sob demanda em qualquer tela.
// BioimpedanciaQuickAdd sozinho puxa o recharts inteiro (~34% do bundle
// principal) — sem lazy, todo carregamento do app pagava esse custo.
const TreinoQuickAdd = lazy(() =>
  import("@/components/treino/TreinoQuickAdd").then((m) => ({ default: m.TreinoQuickAdd })),
);
const BioimpedanciaQuickAdd = lazy(() =>
  import("@/components/corpo/BioimpedanciaQuickAdd").then((m) => ({
    default: m.BioimpedanciaQuickAdd,
  })),
);
// Lazy: DebugConsole puxa syntheticGenerator (~34kB) + reportGenerator (~13kB).
// Só é necessário após autenticação do console de debug — nunca no boot normal.
const DebugConsole = lazy(() =>
  import("@/components/debug/DebugConsole").then((m) => ({ default: m.DebugConsole })),
);

// ─── Android back button ──────────────────────────────────────────────────────
//
// Usa @capacitor/app (API tipada) com deviceready para garantir que
// o bridge nativo está pronto antes de registrar o listener.
//
// Prioridade:
//   1. Handler local na pilha (overlay, FAB, drawer, sub-aba) → executa
//   2. Pathname ≠ "/" → navega para "/"
//   3. Pathname === "/" → double-back-to-exit (2× para sair)

// Módulo-singleton: compartilhado entre renders, nunca recriado.
// Garante que armedForExit não fica em closure stale.
let _armedForExit = false;
let _armTimer: ReturnType<typeof setTimeout> | null = null;

// Log de depuração do handler de "voltar" do Android — área historicamente
// delicada (várias invariantes documentadas em STATE.md sobre back-stack).
// Guardado por DEV pra não poluir o console do WebView em produção.
const backLog = (...args: unknown[]) => {
  if (import.meta.env.DEV) console.log(...args);
};

function useAndroidDoubleBackExit(getPathname: () => string, navigateHome: () => void) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Toast "pressione novamente para sair"
    const snack = document.createElement("div");
    snack.textContent = "Pressione voltar novamente para sair";
    snack.style.cssText = [
      "position:fixed",
      "bottom:6.5rem",
      "left:50%",
      "transform:translateX(-50%) translateY(16px)",
      "background:rgba(18,18,18,0.95)",
      "color:#fff",
      "font-size:13px",
      "font-family:Inter,sans-serif",
      "padding:10px 22px",
      "border-radius:24px",
      "z-index:99999",
      "pointer-events:none",
      "opacity:0",
      "transition:opacity 0.18s ease,transform 0.18s ease",
      "white-space:nowrap",
      "box-shadow:0 4px 20px rgba(0,0,0,0.45)",
    ].join(";");
    document.body.appendChild(snack);

    const showSnack = () => {
      snack.style.opacity = "1";
      snack.style.transform = "translateX(-50%) translateY(0)";
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        snack.style.opacity = "0";
        snack.style.transform = "translateX(-50%) translateY(16px)";
      }, 2000);
    };

    // Estado de exit usa variáveis de módulo (_armedForExit, _armTimer)
    // para evitar stale closure e duplicação entre listeners.
    const resetExit = () => {
      _armedForExit = false;
      if (_armTimer) {
        clearTimeout(_armTimer);
        _armTimer = null;
      }
      snack.style.opacity = "0";
      snack.style.transform = "translateX(-50%) translateY(16px)";
    };

    const handleBack = () => {
      backLog("[BACK] EVENT —", {
        pathname: getPathname(),
        armedForExit: _armedForExit,
      });

      // ── Prioridade 1: handler local (overlay / sub-aba / FAB) ──
      if (consumeTopBackHandler()) {
        backLog("[BACK] → handler local — resetExit");
        resetExit();
        return;
      }

      // ── Prioridade 2: não está no HOJE → navega para / ─────────
      // Navegar NÃO conta como "primeiro back de exit".
      // resetExit() garante que o próximo back no HOJE começa do zero.
      const path = getPathname();
      if (path !== "/") {
        backLog("[BACK] → navigateHome — resetExit");
        resetExit();
        navigateHome();
        return;
      }

      // ── Prioridade 3: já no HOJE → double-back-to-exit ─────────
      // Só arma depois que o usuário pressiona back NO HOJE.
      // Navegar para o HOJE não arma — resetExit() foi chamado antes.
      if (_armedForExit) {
        backLog("[BACK] → exitApp (armado)");
        resetExit();
        import("@capacitor/app").then(({ App }) => App.exitApp()).catch(() => {});
        return;
      }

      // Primeiro back no HOJE: arma e mostra toast
      backLog("[BACK] → arming exit, showSnack");
      _armedForExit = true;
      showSnack();
      // Desarma automaticamente após 2.5s se não vier segundo back
      _armTimer = setTimeout(() => {
        _armedForExit = false;
        _armTimer = null;
      }, 2500);
    };

    // Registra UMA ÚNICA VEZ via @capacitor/app.
    // Sem deviceready (herança Cordova — desnecessário no Capacitor moderno).
    // Sem fallback duplo — cada addListener cria um novo listener.
    let listenerHandle: { remove: () => void } | null = null;

    import("@capacitor/app")
      .then(({ App }) => App.addListener("backButton", handleBack))
      .then((handle) => {
        listenerHandle = handle;
        backLog("[BACK] listener registered OK");
      })
      .catch((e) => console.warn("[BACK] failed:", e));

    return () => {
      listenerHandle?.remove();
      if (timerRef.current) clearTimeout(timerRef.current);
      snack.remove();
    };
    // Deliberado: getPathname já é ref-estabilizado pelo caller (pathnameRef
    // em __root), e navigateHome não fecha sobre nenhum estado por-render —
    // não há o que "envelhecer" na closure. Listar como dep reinstalaria o
    // listener do Capacitor a cada render, o oposto do que este efeito existe
    // pra evitar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // sem dependências — nunca reinstala
}

// ─── Bottom Tabs ──────────────────────────────────────────────────────────────
const TABS = [
  { to: "/", label: "Hoje", icon: Home, exact: true },
  { to: "/treino", label: "Treino", icon: Dumbbell, exact: false },
  { to: "/nutricao", label: "Nutrição", icon: Apple, exact: false },
  { to: "/corpo", label: "Corpo", icon: Heart, exact: false },
  { to: "/tendencias", label: "Tendências", icon: TrendingUp, exact: false },
] as const;

function BottomTabs({ pathname }: { pathname: string }) {
  const isActive = (path: string, exact: boolean) =>
    exact ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);

  return (
    <nav
      className="fixed bottom-0 inset-x-0 z-40 border-t border-border bg-background/95 backdrop-blur-xl"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      {/*
        O indicador laranja DEVE ficar dentro deste div h-14, nunca
        no padding safe-area abaixo dele. Por isso usamos `relative`
        aqui e o span tem bottom-0 relativo a este contêiner, não ao nav.
      */}
      <div className="relative flex items-stretch h-14 max-w-lg mx-auto">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = isActive(tab.to, tab.exact);
          return (
            <Link
              key={tab.to}
              to={tab.to}
              replace
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? "text-primary" : "text-muted-foreground/60"
              }`}
            >
              <Icon className={`h-5 w-5 transition-transform ${active ? "scale-110" : ""}`} />
              <span
                className={`text-[9px] font-semibold tracking-wide uppercase ${
                  active ? "text-primary" : ""
                }`}
              >
                {tab.label}
              </span>
              {/*
                Indicador posicionado com bottom-0 relativo ao <Link> (que é
                relative), dentro do h-14 — nunca invade o safe-area-inset.
              */}
              {active && (
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 h-0.5 w-8 rounded-full bg-primary" />
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

// ─── FAB Quick Log ────────────────────────────────────────────────────────────
function QuickLogFAB({ profileOpen = false }: { profileOpen?: boolean }) {
  const [open, setOpen] = useState(false);
  const [treinoOpen, setTreinoOpen] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);
  const profile = useProfile();
  const water = useWaterToday();
  const act = useDailyActivity();
  const waterTarget = waterTargetFor(profile, act);
  const [showWeight, setShowWeight] = useState(false);
  const [showWater, setShowWater] = useState(false);
  const [waterDelta, setWaterDelta] = useState(250);
  const [w, setW] = useState(profile.weight);

  const WATER_PRESETS = [100, 250, 500, 750];

  const [showSteps, setShowSteps] = useState(false);
  const [stepsInput, setStepsInput] = useState(act.steps ?? 0);

  // Trava scroll do body enquanto o FAB está aberto
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
      document.body.style.touchAction = "none";
    } else {
      document.body.style.overflow = "";
      document.body.style.touchAction = "";
    }
    return () => {
      document.body.style.overflow = "";
      document.body.style.touchAction = "";
    };
  }, [open]);

  const closeAll = () => {
    setOpen(false);
    setShowWater(false);
    setShowWeight(false);
    setShowSteps(false);
  };

  // Botão Voltar do Android: fecha FAB / modais antes de qualquer navegação
  useBackHandler(open, closeAll);
  useBackHandler(treinoOpen, () => setTreinoOpen(false));
  useBackHandler(bioOpen, () => setBioOpen(false));

  const actions = [
    {
      icon: Droplet,
      label: "Água",
      color: "text-sky-400 bg-sky-400/10 border-sky-400/30",
      onTap: () => {
        setShowWater(true);
        setShowWeight(false);
        setShowSteps(false);
      },
    },
    {
      icon: Utensils,
      label: "Refeição",
      color: "text-emerald-400 bg-emerald-400/10 border-emerald-400/30",
      href: "/nutricao",
    },
    {
      icon: Dumbbell,
      label: "Treino",
      color: "text-primary bg-primary/10 border-primary/30",
      href: "/treino",
    },
    {
      icon: Scale,
      label: "Peso",
      color: "text-amber-400 bg-amber-400/10 border-amber-400/30",
      onTap: () => {
        setShowWeight(true);
        setShowWater(false);
        setShowSteps(false);
      },
    },
    {
      icon: Footprints,
      label: "Passos",
      color: "text-orange-400 bg-orange-400/10 border-orange-400/30",
      onTap: () => {
        setShowSteps(true);
        setShowWater(false);
        setShowWeight(false);
      },
    },
    {
      icon: Moon,
      label: "Sono",
      color: "text-indigo-400 bg-indigo-400/10 border-indigo-400/30",
      href: "/corpo?tab=Bem-estar",
    },
  ];

  return (
    <>
      {/* Backdrop — z-50, cobre tudo incluindo o FAB */}
      {open && (
        <div className="fixed inset-0 z-50 bg-background/60 backdrop-blur-sm" onClick={closeAll} />
      )}

      {/* Sheet — z-60, acima do backdrop */}
      {open && (
        <div
          className="fixed inset-x-0 z-[60] px-4"
          style={{
            bottom: `calc(max(env(safe-area-inset-bottom), 0px) + 5rem)`,
            maxHeight: "70dvh",
            overflowY: "auto",
          }}
        >
          <div className="mx-auto max-w-sm rounded-2xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
                {showWater
                  ? "Registrar água"
                  : showWeight
                    ? "Registrar peso"
                    : showSteps
                      ? "Registrar passos"
                      : "Registrar"}
              </span>
              <button
                onClick={() => {
                  if (showWater) {
                    setShowWater(false);
                    return;
                  }
                  if (showWeight) {
                    setShowWeight(false);
                    return;
                  }
                  if (showSteps) {
                    setShowSteps(false);
                    return;
                  }
                  closeAll();
                }}
                className="text-muted-foreground p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Painel de água inline */}
            {showWater ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Hoje: <span className="text-sky-400 font-semibold">{water} ml</span>
                  </span>
                  <span>Meta: {waterTarget} ml</span>
                </div>
                <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                  <div
                    className="h-full rounded-full bg-sky-400 transition-all"
                    style={{ width: `${Math.min(100, (water / waterTarget) * 100)}%` }}
                  />
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {WATER_PRESETS.map((ml) => (
                    <button
                      key={ml}
                      onClick={() => setWaterDelta(ml)}
                      className={`rounded-lg border py-2 text-xs font-semibold transition ${
                        waterDelta === ml
                          ? "bg-sky-400/20 border-sky-400/60 text-sky-400"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {ml >= 1000 ? `${ml / 1000}L` : `${ml}ml`}
                    </button>
                  ))}
                </div>
                <div className="space-y-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    value={waterDelta}
                    onChange={(e) => setWaterDelta(parseInt(e.target.value) || 0)}
                    className="w-full rounded-lg bg-secondary border border-border px-3 py-2 text-sm"
                    placeholder="ml"
                  />
                  <button
                    onClick={() => {
                      if (waterDelta > 0) {
                        addWater(waterDelta);
                        closeAll();
                      }
                    }}
                    className="w-full rounded-lg bg-sky-500 py-2.5 text-sm font-semibold text-white active:scale-95"
                  >
                    +{waterDelta} ml
                  </button>
                </div>
              </div>
            ) : showWeight ? (
              /* Painel de peso inline */
              <div className="space-y-2">
                <input
                  type="number"
                  step="0.1"
                  value={w}
                  onChange={(e) => setW(parseFloat(e.target.value) || 0)}
                  className="w-full rounded-lg bg-secondary border border-border px-3 py-2 text-sm"
                  placeholder="kg"
                  autoFocus
                />
                <button
                  onClick={() => {
                    if (w > 0) {
                      addWeightLog(w);
                      // Sincroniza o perfil com o peso mais recente — sem isso,
                      // o "peso atual" usado em metas/TDEE/projeções ficava
                      // travado no último valor editado manualmente em
                      // "Sobre mim", ignorando pesagens lançadas por aqui.
                      saveProfile({ ...profile, weight: w });
                      closeAll();
                    }
                  }}
                  className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground active:scale-95"
                >
                  Salvar {w > 0 ? `${w} kg` : ""}
                </button>
              </div>
            ) : showSteps ? (
              /* Painel de passos inline */
              <div className="space-y-3">
                {act.steps != null && (
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Registrado hoje:{" "}
                      <span className="text-orange-400 font-semibold">
                        {act.steps.toLocaleString("pt-BR")} passos
                      </span>
                    </span>
                    <span>≈ {Math.round(act.steps * 0.04)} kcal</span>
                  </div>
                )}
                <div className="grid grid-cols-4 gap-1.5">
                  {[2000, 5000, 8000, 10000].map((s) => (
                    <button
                      key={s}
                      onClick={() => setStepsInput(s)}
                      className={`rounded-lg border py-2 text-xs font-semibold transition ${
                        stepsInput === s
                          ? "bg-orange-400/20 border-orange-400/60 text-orange-400"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {s >= 1000 ? `${s / 1000}k` : s}
                    </button>
                  ))}
                </div>
                <div className="space-y-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    value={stepsInput || ""}
                    onChange={(e) => setStepsInput(parseInt(e.target.value) || 0)}
                    className="w-full rounded-lg bg-secondary border border-border px-3 py-2 text-sm"
                    placeholder="passos"
                    autoFocus
                  />
                  <button
                    onClick={() => {
                      if (stepsInput > 0) {
                        setDailyActivity({ steps: stepsInput });
                        closeAll();
                      }
                    }}
                    className="w-full rounded-lg bg-orange-500 py-2.5 text-sm font-semibold text-white active:scale-95"
                  >
                    Salvar {stepsInput > 0 ? `${stepsInput.toLocaleString("pt-BR")} passos` : ""}
                  </button>
                </div>
                <p className="text-[10px] text-muted-foreground text-center">
                  ~{Math.round((stepsInput || 0) * 0.04)} kcal estimados · NEAT (Tudor-Locke 2011)
                </p>
              </div>
            ) : (
              /* Grid de ações principal */
              <div className="grid grid-cols-3 gap-2">
                {actions.map((a) => {
                  const Icon = a.icon;
                  const inner = (
                    <div
                      className={`flex flex-col items-center gap-2 rounded-xl border p-3 ${a.color} active:scale-95 transition-transform`}
                    >
                      <Icon className="h-6 w-6" />
                      <span className="text-[10px] font-semibold uppercase tracking-wide">
                        {a.label}
                      </span>
                    </div>
                  );
                  if (a.href) {
                    return (
                      <Link key={a.label} to={a.href} onClick={() => setOpen(false)}>
                        {inner}
                      </Link>
                    );
                  }
                  return (
                    <button key={a.label} onClick={a.onTap}>
                      {inner}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bioimpedância modal */}
      {bioOpen && (
        <>
          <div
            className="fixed inset-0 z-50 bg-background/60 backdrop-blur-sm"
            onClick={() => setBioOpen(false)}
          />
          <div
            className="fixed inset-x-0 z-50 px-4"
            style={{
              bottom: `calc(env(safe-area-inset-bottom, 0px) + 5rem)`,
              maxHeight: "85dvh",
              overflowY: "auto",
            }}
          >
            <div className="mx-auto max-w-sm">
              <Suspense fallback={null}>
                <BioimpedanciaQuickAdd onClose={() => setBioOpen(false)} />
              </Suspense>
            </div>
          </div>
        </>
      )}

      {/* Treino Quick Add modal */}
      {treinoOpen && (
        <>
          <div
            className="fixed inset-0 z-50 bg-background/60 backdrop-blur-sm"
            onClick={() => setTreinoOpen(false)}
          />
          <div
            className="fixed inset-x-0 z-50 px-4"
            style={{
              bottom: `calc(env(safe-area-inset-bottom, 0px) + 5rem)`,
              maxHeight: "80dvh",
              overflowY: "auto",
            }}
          >
            <div className="mx-auto max-w-sm">
              <Suspense fallback={null}>
                <TreinoQuickAdd onClose={() => setTreinoOpen(false)} />
              </Suspense>
            </div>
          </div>
        </>
      )}

      {/* FAB Button — oculto quando qualquer modal/sheet está aberto */}
      <button
        onClick={() => {
          setOpen((s) => !s);
          setShowWeight(false);
          setShowWater(false);
          setShowSteps(false);
        }}
        className="fixed flex h-14 w-14 items-center justify-center rounded-full bg-ember shadow-ember active:scale-95 transition-transform"
        style={{
          bottom: `calc(max(env(safe-area-inset-bottom), 0px) + 4rem)`,
          right: "1.25rem",
          zIndex: open || treinoOpen || bioOpen || profileOpen ? 45 : 70,
          pointerEvents: treinoOpen || bioOpen || profileOpen ? "none" : "auto",
          opacity: treinoOpen || bioOpen || profileOpen ? 0 : 1,
          transition: "opacity 0.15s, z-index 0s",
        }}
        aria-label="Registrar"
      >
        <Plus
          className={`h-7 w-7 text-primary-foreground transition-transform duration-200 ${open ? "rotate-45" : ""}`}
        />
      </button>
    </>
  );
}

// ─── Top Header ───────────────────────────────────────────────────────────────
const ROUTE_LABELS: Record<string, string> = {
  "/": "AG POCKET",
  "/treino": "TREINO",
  "/nutricao": "NUTRIÇÃO",
  "/corpo": "CORPO",
  "/tendencias": "TENDÊNCIAS",
  "/trajetoria": "TRAJETÓRIA",
  "/insights": "INSIGHTS",
};

function TopHeader({ pathname, onProfileOpen }: { pathname: string; onProfileOpen: () => void }) {
  const label = ROUTE_LABELS[pathname] ?? "AG POCKET";
  const { enabled: debugEnabled } = useDebugStore();
  const [showPassModal, setShowPassModal] = useState(false);
  const [showDebugConsole, setShowDebugConsole] = useState(false);

  useBackHandler(showDebugConsole, () => setShowDebugConsole(false));

  function handleLogoTap() {
    if (isDebugAuthorized()) {
      setShowDebugConsole(true);
      return;
    }
    if (recordVersionTap()) setShowPassModal(true);
  }

  return (
    <>
      <header
        className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-background/90 backdrop-blur-xl"
        style={{
          paddingTop: "max(env(safe-area-inset-top), 0.75rem)",
          paddingBottom: "0.5rem",
          paddingLeft: "max(env(safe-area-inset-left), 1rem)",
          paddingRight: "max(env(safe-area-inset-right), 1rem)",
        }}
      >
        <div
          className="flex items-center gap-2 active:opacity-70 transition-opacity"
          onClick={handleLogoTap}
        >
          <div
            className={`flex h-7 w-7 items-center justify-center rounded-lg shadow-ember ${debugEnabled ? "bg-amber-500/80" : "bg-ember"}`}
          >
            <Flame className="h-4 w-4 text-primary-foreground" />
          </div>
          <span className="font-display text-sm tracking-[0.22em] text-muted-foreground">
            {label}
          </span>
          {debugEnabled && (
            <span className="text-[9px] font-semibold text-amber-400 bg-amber-400/10 border border-amber-400/30 rounded px-1 py-px tracking-wide">
              ⚗ DEBUG
            </span>
          )}
        </div>
        <button
          onClick={onProfileOpen}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-secondary/50 text-muted-foreground active:scale-95 transition-transform"
          aria-label="Perfil"
        >
          <UserCircle2 className="h-5 w-5" />
        </button>
      </header>

      {showPassModal && (
        <DebugPasswordModal
          onClose={() => setShowPassModal(false)}
          onSuccess={() => {
            setShowPassModal(false);
            setShowDebugConsole(true);
          }}
        />
      )}
      {showDebugConsole && (
        <Suspense fallback={null}>
          <DebugConsole onClose={() => setShowDebugConsole(false)} />
        </Suspense>
      )}
    </>
  );
}

// ─── NotFound / Error ─────────────────────────────────────────────────────────
function NotFoundComponent() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <Link
          to="/"
          className="mt-6 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Voltar
        </Link>
      </div>
    </div>
  );
}
function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  console.error(error);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-md space-y-4">
        <h1 className="text-xl font-semibold text-foreground">Algo deu errado</h1>

        {/* Mensagem do erro */}
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3">
          <p className="text-[12px] font-semibold text-destructive mb-1">
            {error?.name ?? "Error"}
          </p>
          <p className="text-[11px] text-destructive/80 break-all leading-relaxed">
            {error?.message ?? "Erro desconhecido"}
          </p>
        </div>

        {/* Stack trace completo */}
        {error?.stack && (
          <details className="rounded-xl border border-border bg-secondary/20 p-3">
            <summary className="text-[11px] text-muted-foreground cursor-pointer">
              Stack trace (toque para expandir)
            </summary>
            <pre className="mt-2 text-[9px] text-muted-foreground overflow-auto whitespace-pre-wrap break-all leading-relaxed max-h-64">
              {error.stack}
            </pre>
          </details>
        )}

        {/* Botão copiar */}
        <button
          onClick={() => {
            const text = `${error?.name}: ${error?.message}\n\n${error?.stack ?? ""}`;
            if (navigator.clipboard) {
              navigator.clipboard.writeText(text);
            }
          }}
          className="w-full rounded-xl border border-border bg-secondary/30 py-2.5 text-[12px] font-medium text-foreground active:scale-[0.98] transition"
        >
          Copiar erro
        </button>

        <button
          onClick={() => {
            router.invalidate();
            reset();
          }}
          className="w-full rounded-xl bg-primary py-2.5 text-[12px] font-medium text-primary-foreground active:scale-[0.98] transition"
        >
          Tentar novamente
        </button>
      </div>
    </div>
  );
}

// ─── Route Definition ─────────────────────────────────────────────────────────
export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover",
      },
      { name: "theme-color", content: "#0a0a0a" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "AG Pocket" },
      { title: "AG Pocket" },
      { name: "description", content: "AG Pocket — sistema fisiológico pessoal" },
      { property: "og:title", content: "AG Pocket" },
      { property: "og:description", content: "AG Pocket — sistema fisiológico pessoal" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Inter:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  // No modo SPA (Capacitor), o index.html fornece o shell HTML completo.
  // HeadContent e Scripts são no-ops no client-side rendering.
  // RootShell renderiza apenas o fragment para que o Outlet funcione.
  return <>{children}</>;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const ready = useBootstrapStore();
  const isFirstRun = useIsFirstRun();
  const routerState = useRouterState();
  const pathname = routerState.location.pathname;
  const router = useRouter();
  const [profileOpen, setProfileOpen] = useState(false);

  // Swipe horizontal para navegar entre abas principais
  const TAB_PATHS = TABS.map((t) => t.to);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const currentTabIdx = TAB_PATHS.findIndex((p) =>
    p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(p + "/"),
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    // Não inicia rastreamento de swipe se o toque começou dentro de um gráfico
    // ou outro elemento marcado com data-no-swipe (ex: Recharts com tooltip).
    let el: HTMLElement | null = e.target as HTMLElement;
    while (el && el !== e.currentTarget) {
      if (el.dataset.noSwipe !== undefined) return;
      el = el.parentElement;
    }
    swipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!swipeRef.current || currentTabIdx < 0) return;
    const dx = e.changedTouches[0].clientX - swipeRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeRef.current.y;
    swipeRef.current = null;
    // Só conta como swipe horizontal se dx > 60px e maior que dy (não scroll)
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

    // Aborta se o gesto começou dentro de um elemento com scroll horizontal
    // (ex: barra de botões de gráfico com overflow-x:auto). Percorre o DOM
    // a partir do target até o <main> para detectar qualquer ancestral scrollável.
    const target = e.target as HTMLElement;
    let el: HTMLElement | null = target;
    while (el && el !== e.currentTarget) {
      const style = window.getComputedStyle(el);
      const overflowX = style.overflowX;
      if ((overflowX === "auto" || overflowX === "scroll") && el.scrollWidth > el.clientWidth) {
        return; // deixa o scroll interno consumir o gesto
      }
      el = el.parentElement;
    }

    // dx < 0 (swipe p/ esquerda) → avança (dir=1) | dx > 0 (p/ direita) → volta (dir=-1)
    const dir: 1 | -1 = dx < 0 ? 1 : -1;

    // Primeiro tenta avançar a sub-aba da rota atual.
    // Só troca de rota principal se já estava na borda das sub-abas.
    const advancedSubTab = swipeSubTab(dir);
    if (advancedSubTab) return;

    // Navegação circular: avançando do último volta ao primeiro (e vice-versa)
    const nextIdx =
      dx < 0
        ? (currentTabIdx + 1) % TAB_PATHS.length
        : (currentTabIdx - 1 + TAB_PATHS.length) % TAB_PATHS.length;
    if (nextIdx !== currentTabIdx) {
      const nextPath = TAB_PATHS[nextIdx];
      // Rotas sem sub-abas (Hoje, Tendências) não usam o param entry.
      const hasSubTabs =
        nextPath === "/treino" || nextPath === "/nutricao" || nextPath === "/corpo";
      router.navigate({
        to: nextPath,
        replace: true,
        search: dir === -1 && hasSubTabs ? { entry: "last" } : undefined,
      });
    }
  };

  // Duplo toque no botão voltar do Android para sair
  // getPathname usa ref para evitar reinstalar o listener
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  useAndroidDoubleBackExit(
    () => pathnameRef.current,
    () => router.navigate({ to: "/" }),
  );

  // ProfileDrawer: registra na pilha enquanto aberto
  useBackHandler(profileOpen, () => setProfileOpen(false));

  return (
    <QueryClientProvider client={queryClient}>
      {ready ? (
        <>
          {/* Onboarding — só na primeira abertura. Lazy: fora do bundle crítico. */}
          {isFirstRun && (
            <Suspense fallback={null}>
              <Onboarding onDone={() => {}} />
            </Suspense>
          )}

          <div className="flex flex-col min-h-dvh w-full bg-background">
            <TopHeader pathname={pathname} onProfileOpen={() => setProfileOpen(true)} />
            <main
              className="flex-1 pb-28"
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              <Outlet />
            </main>
            <BottomTabs pathname={pathname} />
            {!isFirstRun && <QuickLogFAB profileOpen={profileOpen} />}
            <ProfileDrawer open={profileOpen} onClose={() => setProfileOpen(false)} />
          </div>
        </>
      ) : (
        <div className="flex min-h-dvh items-center justify-center bg-background">
          <div className="flex flex-col items-center gap-3 text-muted-foreground">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <p className="text-xs uppercase tracking-[0.25em]">Iniciando…</p>
          </div>
        </div>
      )}
    </QueryClientProvider>
  );
}
