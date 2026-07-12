#!/usr/bin/env node
// Aplica patches críticos no AndroidManifest.xml gerado pelo Capacitor.
// Execute após `cap add android` ou `cap sync android`.
// Roda automaticamente via `bun run build:android`.

import { readFileSync, writeFileSync, existsSync } from "fs";
import { resolve } from "path";

const MANIFEST = resolve(process.cwd(), "android/app/src/main/AndroidManifest.xml");

if (!existsSync(MANIFEST)) {
  console.warn("[patch-manifest] AndroidManifest.xml não encontrado — skipping.");
  console.warn("[patch-manifest] Execute `bunx cap add android` primeiro.");
  process.exit(0);
}

let content = readFileSync(MANIFEST, "utf-8");
let changed = false;

// ── Patch 1: enableOnBackInvokedCallback ─────────────────────────────────────
// OBRIGATÓRIO para Android 13/14/15 Predictive Back.
// Sem isso o Android usa fallback legacy e pode finalizar a Activity
// antes do JavaScript conseguir interceptar o gesto de voltar.
if (!content.includes("enableOnBackInvokedCallback")) {
  content = content.replace(
    /<application\b/,
    `<application\n        android:enableOnBackInvokedCallback="true"`,
  );
  changed = true;
  console.log('[patch-manifest] ✓ android:enableOnBackInvokedCallback="true" adicionado');
} else {
  console.log("[patch-manifest] · enableOnBackInvokedCallback já presente");
}

// ── Patch 2: windowSoftInputMode ─────────────────────────────────────────────
if (!content.includes("windowSoftInputMode")) {
  content = content.replace(
    /android:name="MainActivity"([^>]*)(\/?>)/s,
    (_, attrs, close) =>
      `android:name="MainActivity"${attrs}\n            android:windowSoftInputMode="adjustResize"${close === "/>" ? " />" : ">"}`,
  );
  changed = true;
  console.log('[patch-manifest] ✓ android:windowSoftInputMode="adjustResize" adicionado');
} else {
  console.log("[patch-manifest] · windowSoftInputMode já presente");
}

if (changed) {
  writeFileSync(MANIFEST, content, "utf-8");
  console.log("[patch-manifest] AndroidManifest.xml atualizado.");
} else {
  console.log("[patch-manifest] Nenhuma alteração necessária.");
}
