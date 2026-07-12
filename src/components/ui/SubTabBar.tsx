import React, { useRef, useState, useEffect } from "react";

interface SubTabBarProps<T extends string> {
  tabs: readonly T[];
  active: T;
  onChange: (tab: T) => void;
}

export function SubTabBar<T extends string>({ tabs, active, onChange }: SubTabBarProps<T>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [atEnd, setAtEnd] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);

  // ── Detecta overflow e posição do scroll ───────────────
  const check = () => {
    const el = scrollRef.current;
    if (!el) return;
    setHasOverflow(el.scrollWidth > el.clientWidth + 2);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 8);
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const t1 = setTimeout(check, 30);
    const t2 = setTimeout(check, 200);
    el.addEventListener("scroll", check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      el.removeEventListener("scroll", check);
      ro.disconnect();
    };
  }, [tabs]);

  // ── Scroll para centralizar a aba ativa ────────────────
  // Roda sempre que `active` muda — cobre clique do usuário,
  // back do Android, swipe e navegação via entry=last/first.
  // Usa múltiplas tentativas porque logo após montar a rota
  // (ex: vindo de swipe) o layout pode não ter estabilizado
  // ainda no primeiro frame.
  const mountedRef = useRef(false);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    // Reseta o scroll da PÁGINA (não da barra de sub-abas) pro topo
    // sempre que a sub-aba troca DEPOIS do mount — trocar de sub-aba é
    // só estado local (setTab), não navegação de rota, então o
    // scrollRestoration do router não cobre isso. Sem este reset,
    // trocar de sub-aba (tap, swipe ou voltar do Android) mantém o
    // scrollY anterior, que o navegador clampa pro fim do conteúdo
    // novo se ele for mais curto — parecendo "abrir já no final".
    // Só age após o mount: no mount inicial da rota, quem decide a
    // posição de scroll é o scrollRestoration do TanStack Router (ex.:
    // restaurando a posição salva ao voltar pra essa rota).
    if (mountedRef.current) {
      const scroller = document.scrollingElement ?? document.documentElement;
      scroller.scrollTop = 0;
    } else {
      mountedRef.current = true;
    }

    let cancelled = false;
    const centerOnActive = () => {
      if (cancelled) return;
      const btn = btnRefs.current.get(active);
      if (!btn || container.clientWidth === 0) return false;
      const cW = container.clientWidth;
      const bLeft = btn.offsetLeft;
      const bW = btn.offsetWidth;
      const target = bLeft - cW / 2 + bW / 2;
      const maxScroll = container.scrollWidth - container.clientWidth;
      container.scrollTo({
        left: Math.max(0, Math.min(target, maxScroll)),
        behavior: "smooth",
      });
      return true;
    };

    // Tenta em múltiplos frames até o layout estar pronto —
    // cobre tanto a troca normal quanto a entrada fresca de rota.
    const delays = [0, 60, 150, 300];
    const timers = delays.map((d) =>
      setTimeout(() => {
        centerOnActive();
        if (d === delays[delays.length - 1]) setTimeout(check, 320);
      }, d),
    );

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [active, tabs]);

  const showArrow = hasOverflow && !atEnd;

  return (
    <React.Fragment>
      <style>{`
        .subtabbar-scroll {
          display: flex !important;
          flex-direction: row !important;
          overflow-x: scroll !important;
          overflow-y: hidden !important;
          -webkit-overflow-scrolling: touch !important;
          scrollbar-width: none !important;
          -ms-overflow-style: none !important;
          padding: 8px 12px !important;
          gap: 6px !important;
          width: 100% !important;
          box-sizing: border-box !important;
        }
        .subtabbar-scroll::-webkit-scrollbar { display: none !important; }
        .subtabbar-btn {
          flex-shrink: 0 !important;
          flex-grow: 0 !important;
          white-space: nowrap !important;
          min-width: max-content !important;
          border-radius: 8px !important;
          padding: 6px 16px !important;
          font-size: 11px !important;
          font-weight: 600 !important;
          letter-spacing: 0.08em !important;
          text-transform: uppercase !important;
          border: none !important;
          cursor: pointer !important;
          transition: background 0.15s ease, color 0.15s ease !important;
        }
      `}</style>

      <div
        className="sticky top-0 z-20 border-b border-border"
        style={{
          background: "oklch(0.13 0 0 / 0.95)",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
        }}
      >
        <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
          <div ref={scrollRef} className="subtabbar-scroll" style={{ flex: 1 }}>
            {tabs.map((t) => (
              <button
                key={t}
                ref={(el) => {
                  if (el) btnRefs.current.set(t, el);
                  else btnRefs.current.delete(t);
                }}
                onClick={() => onChange(t)}
                className="subtabbar-btn"
                style={{
                  background: t === active ? "oklch(0.18 0.004 20)" : "transparent",
                  color: t === active ? "oklch(0.97 0 0)" : "oklch(0.62 0.01 20)",
                  boxShadow: t === active ? "0 1px 4px oklch(0 0 0 / 0.4)" : "none",
                }}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Chevron — visível quando há conteúdo à direita */}
          <div
            style={{
              flexShrink: 0,
              width: showArrow ? "28px" : "0px",
              overflow: "hidden",
              transition: "width 0.2s ease",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              paddingRight: showArrow ? "6px" : "0px",
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              style={{ opacity: 0.5, flexShrink: 0 }}
            >
              <path
                d="M6 3l5 5-5 5"
                stroke="oklch(0.97 0 0)"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </div>
    </React.Fragment>
  );
}
