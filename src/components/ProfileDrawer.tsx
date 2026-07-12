import { X, FlaskConical } from "lucide-react";
import { SobreMim } from "@/components/metas/SobreMim";
import { AlvosDiarios } from "@/components/metas/AlvosDiarios";
import { MetasObjetivo } from "@/components/metas/MetasObjetivo";
import { Projecoes } from "@/components/metas/Projecoes";
import { useBackHandler } from "@/lib/back-stack";
import { useIsDebugDataInjected } from "@/lib/today-store";

export function ProfileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  useBackHandler(open, onClose);
  const debugActive = useIsDebugDataInjected();
  if (!open) return null;

  return (
    <>
      {/* Backdrop — toque fora fecha */}
      <div className="fixed inset-0 z-50 bg-background/60 backdrop-blur-sm" onClick={onClose} />

      {/*
        Drawer: ocupa 100% da largura em mobile (< 640px).
        Em telas maiores fica fixo em 400px à direita.
        safe-area-inset garante que não fique atrás de notch/barra de navegação.
      */}
      <div
        className="fixed inset-y-0 right-0 z-50 flex flex-col bg-card border-l border-border
                   w-full sm:w-[400px] overflow-hidden"
        style={{
          paddingTop: "env(safe-area-inset-top, 0px)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
          paddingLeft: "env(safe-area-inset-left, 0px)",
          paddingRight: "env(safe-area-inset-right, 0px)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header fixo */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-border shrink-0">
          <div>
            <p className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground">
              Configurações
            </p>
            <h2 className="font-display text-3xl leading-none mt-0.5">Perfil</h2>
          </div>
          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-secondary/50 text-muted-foreground active:scale-95 transition-transform"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Aviso: identidade simulada do Debug Mode ativa.
            Tudo abaixo (Sobre mim, metas, alvos, projeções) reflete a
            pessoa sintética do cenário/seed atual, não os dados reais
            do Ag — eles voltam automaticamente ao desativar o debug. */}
        {debugActive && (
          <div className="flex items-center gap-2 px-4 py-2 bg-state-warn/10 border-b border-state-warn/30 shrink-0">
            <FlaskConical className="h-3.5 w-3.5 text-state-warn shrink-0" />
            <p className="text-[10px] font-semibold text-state-warn uppercase tracking-wider">
              Perfil simulado (Debug Mode) — dados reais voltam ao desativar
            </p>
          </div>
        )}

        {/* Conteúdo scrollável */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-4">
          <MetasObjetivo />
          <SobreMim />
          <AlvosDiarios />
          <Projecoes />
        </div>
      </div>
    </>
  );
}
