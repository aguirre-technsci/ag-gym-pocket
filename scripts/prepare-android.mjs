#!/usr/bin/env node
// Pós-processamento do build estático para Capacitor.
//
// O Vite (modo SPA puro) emite `dist/index.html` diretamente.
// Este script valida que o output existe antes do `cap sync`,
// e loga um resumo dos assets gerados.
//
// Roda automaticamente via `npm run build:android`.

import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const DIST_DIR = "dist";
const INDEX = join(DIST_DIR, "index.html");

if (!existsSync(DIST_DIR)) {
  console.error(`[prepare-android] '${DIST_DIR}' não existe. Rode 'vite build' antes.`);
  process.exit(1);
}

if (!existsSync(INDEX)) {
  console.error(`[prepare-android] '${INDEX}' não encontrado.`);
  console.error(`Verifique vite.config.ts: build.outDir deve ser "dist".`);
  process.exit(1);
}

console.log(`[prepare-android] ✓ ${INDEX} encontrado.`);

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, acc);
    else acc.push(relative(DIST_DIR, p));
  }
  return acc;
}

const files = walk(DIST_DIR).sort();
const htmls = files.filter((f) => f.endsWith(".html"));
const js = files.filter((f) => f.endsWith(".js"));
const css = files.filter((f) => f.endsWith(".css"));

console.log(`[prepare-android] Build summary:`);
console.log(`  HTML:  ${htmls.length} arquivo(s)`);
console.log(`  JS:    ${js.length} arquivo(s)`);
console.log(`  CSS:   ${css.length} arquivo(s)`);
console.log(`  Total: ${files.length} arquivo(s)`);
console.log(`[prepare-android] Pronto. Rode: npx cap sync android`);
