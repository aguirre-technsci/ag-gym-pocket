// ============================================================
// Debug Auth — Ativação oculta do modo debug.
//
// Fluxo:
//   7 taps rápidos na versão do app (janela de 4s)
//   → modal de senha
//   → SHA-256 contra hash fixo
//   → sessão debug persiste 24h em localStorage
//
// SEGURANÇA:
//   - Senha nunca armazenada em texto puro
//   - Hash calculado em runtime com Web Crypto API
//   - Sem dependência externa
//   - localStorage isolado (não contamina Dexie de produção)
// ============================================================

// Hash SHA-256 de "aguirreCET"
// Para regenerar: await sha256("nova_senha") e substituir aqui.
export const DEBUG_HASH = "a485141623ac057de393724748df71792b1e0e5211fb7fa6fb30c5eba48cd286";

const STORAGE_KEY = "ag_debug_authorized";
const EXPIRY_KEY = "ag_debug_expiry";
const SESSION_TTL = 24 * 60 * 60 * 1000; // 24h em ms

// ── Crypto ────────────────────────────────────────────────

export async function sha256(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const hashBuf = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function validateDebugPassword(input: string): Promise<boolean> {
  const hash = await sha256(input);
  return hash === DEBUG_HASH;
}

// ── Session ───────────────────────────────────────────────

export function isDebugAuthorized(): boolean {
  try {
    const auth = localStorage.getItem(STORAGE_KEY);
    const expiry = localStorage.getItem(EXPIRY_KEY);
    if (!auth || !expiry) return false;
    if (Date.now() > Number(expiry)) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(EXPIRY_KEY);
      return false;
    }
    return auth === "true";
  } catch {
    return false;
  }
}

export function grantDebugSession(): void {
  localStorage.setItem(STORAGE_KEY, "true");
  localStorage.setItem(EXPIRY_KEY, String(Date.now() + SESSION_TTL));
}

export function revokeDebugSession(): void {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(EXPIRY_KEY);
}

// ── Multi-tap Detector ─────────────────────────────────────

const DEBUG_TAP_REQUIRED = 7;
const DEBUG_TAP_WINDOW = 4000; // ms

let tapCount = 0;
let firstTap = 0;

/**
 * Chamar em cada tap na área da versão do app.
 * Retorna true quando a sequência de 7 taps é completada
 * dentro da janela de 4 segundos.
 */
export function recordVersionTap(): boolean {
  const now = Date.now();
  if (now - firstTap > DEBUG_TAP_WINDOW) {
    tapCount = 0;
    firstTap = now;
  }
  tapCount++;
  if (tapCount >= DEBUG_TAP_REQUIRED) {
    tapCount = 0;
    firstTap = 0;
    return true;
  }
  return false;
}
