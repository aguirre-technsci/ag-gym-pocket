// src/main.tsx — Entry point SPA (Capacitor Android)
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { getRouter } from "./router";
import { initDebugStore } from "./lib/debug/debugStore";
import "./styles.css";

const router = getRouter(queryClient);

// Inicializa debug store antes do render (verifica sessão em localStorage)
initDebugStore();

// Última linha de defesa: qualquer Promise rejeitada que escape sem catch
// (não só Dexie) cai aqui em vez de sumir muda. A correção de fundo das
// escritas do today-store.ts é o safeDbWrite() em si — ver lá.
window.addEventListener("unhandledrejection", (event) => {
  console.error("[unhandled]", event.reason);
});

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Root element #root not found in index.html");

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
