// Modal de senha — aparece após 7 taps na versão do app.
// Invisível e sem texto de "debug" exposto ao usuário comum.

import { useState, useRef, useEffect } from "react";
import { validateDebugPassword, grantDebugSession } from "@/lib/debug/debugAuth";
import { debugInit } from "@/lib/debug/debugStore";
import { useBackHandler } from "@/lib/back-stack";

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
      <line x1="2" x2="22" y1="2" y2="22" />
    </svg>
  );
}

type Props = {
  onClose: () => void;
  onSuccess: () => void;
};

export function DebugPasswordModal({ onClose, onSuccess }: Props) {
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useBackHandler(true, onClose);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function handleSubmit() {
    if (!value.trim()) return;
    setLoading(true);
    setError(false);
    const ok = await validateDebugPassword(value.trim());
    setLoading(false);
    if (ok) {
      grantDebugSession();
      debugInit();
      onSuccess();
    } else {
      setError(true);
      setValue("");
    }
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === "Enter") handleSubmit();
    if (e.key === "Escape") onClose();
  }

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-background/90 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mx-4 w-full max-w-[280px] rounded-2xl border border-border bg-card p-5 space-y-4 shadow-2xl">
        <p className="text-sm font-semibold text-foreground text-center">Acesso Restrito</p>

        <div
          className={`relative flex w-full items-center overflow-hidden rounded-xl border bg-background transition-colors ${
            error ? "border-destructive/60" : "border-border focus-within:border-primary"
          }`}
        >
          <input
            ref={inputRef}
            type={showPass ? "text" : "password"}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(false);
            }}
            onKeyDown={handleKey}
            placeholder="Senha"
            autoComplete="off"
            className="flex-1 min-w-0 bg-transparent pl-3 pr-10 py-2.5 text-sm text-foreground outline-none"
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              // Salva posição do cursor antes de trocar o type —
              // mudar type="password"↔"text" reseta o caret para o início.
              const el = inputRef.current;
              const start = el?.selectionStart ?? null;
              const end = el?.selectionEnd ?? null;
              setShowPass((v) => !v);
              // Restaura após o re-render (requestAnimationFrame garante
              // que o DOM já reflete o novo type antes de setar seleção).
              if (el !== null) {
                requestAnimationFrame(() => {
                  el.focus();
                  if (start !== null && end !== null) {
                    el.setSelectionRange(start, end);
                  }
                });
              }
            }}
            className="absolute right-0 flex h-full w-10 items-center justify-center text-muted-foreground active:scale-90 transition-transform"
            tabIndex={-1}
            aria-label={showPass ? "Ocultar senha" : "Mostrar senha"}
          >
            <EyeIcon open={showPass} />
          </button>
        </div>

        {error && <p className="text-[11px] text-destructive text-center -mt-2">Senha incorreta</p>}

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={onClose}
            className="rounded-xl border border-border px-3 py-2 text-sm text-muted-foreground active:scale-95"
          >
            Cancelar
          </button>
          <button
            onClick={handleSubmit}
            disabled={loading || !value.trim()}
            className="rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground active:scale-95 disabled:opacity-50"
          >
            {loading ? "…" : "Entrar"}
          </button>
        </div>
      </div>
    </div>
  );
}
