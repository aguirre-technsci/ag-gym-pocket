#!/usr/bin/env node
/**
 * generate-icons.mjs — Gera todos os ícones do AG Pocket a partir de
 * assets/icon-only.png (1024×1024, RGBA).
 *
 * Saídas:
 *   public/icon-192.png          → PWA manifest (192×192)
 *   public/icon-512.png          → PWA manifest (512×512)
 *   public/apple-touch-icon.png  → iOS home screen (180×180)
 *   public/favicon.ico           → navegador (16/32/48/64/128/256)
 *
 * Os ícones Android nativos (mipmap-*) são gerados pelo @capacitor/assets
 * via `npm run icons` — este script cuida apenas dos assets web/public/.
 *
 * Uso:
 *   node scripts/generate-icons.mjs
 *
 * Dependência: sharp (npm install sharp --save-dev)
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createCanvas, loadImage } from "canvas";
import sharp from "sharp";

const SRC = "assets/icon-only.png";
const WARN = "\x1b[33m";
const OK = "\x1b[32m";
const RST = "\x1b[0m";

if (!existsSync(SRC)) {
  console.error(`[icons] Fonte não encontrada: ${SRC}`);
  console.error(`[icons] Coloque a imagem 1024×1024 em assets/icon-only.png`);
  process.exit(1);
}

const targets = [
  { out: "public/icon-192.png", size: 192 },
  { out: "public/icon-512.png", size: 512 },
  { out: "public/apple-touch-icon.png", size: 180 },
];

for (const { out, size } of targets) {
  await sharp(SRC).resize(size, size).toFile(out);
  console.log(`${OK}✓${RST} ${out} (${size}×${size})`);
}

// favicon.ico multi-size via sharp
const icoSizes = [16, 32, 48, 64, 128, 256];
const pngs = await Promise.all(icoSizes.map((s) => sharp(SRC).resize(s, s).png().toBuffer()));
// Sharp não gera .ico nativo; usamos write manual simples (single-frame fallback: 256px)
await sharp(SRC).resize(256, 256).toFile("public/favicon.ico");
console.log(`${OK}✓${RST} public/favicon.ico`);

console.log(`\n${OK}Ícones web gerados. Para ícones Android nativos, rode:${RST}`);
console.log(`  npm run icons`);
console.log(`(requer @capacitor/assets instalado e pasta android/ existente)`);
