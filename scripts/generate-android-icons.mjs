#!/usr/bin/env node
/**
 * generate-android-icons.mjs
 *
 * Gera os ícones nativos Android (mipmap-*) a partir de assets/icon-only.png
 * e os copia direto para android/app/src/main/res/ — sem depender de
 * @capacitor/assets nem de nenhuma ferramenta externa além do Node.js.
 *
 * Roda automaticamente como parte de `npm run build:android`, antes do
 * `cap sync android`. Se a pasta android/ não existir ainda (primeiro build),
 * o script avisa e continua sem erro.
 *
 * Dependência: sharp  (já listado em devDependencies)
 *   npm install   →  instala tudo automaticamente
 */

import sharp from "sharp";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const SRC = "assets/icon-only.png";
const ANDROID_RES = "android/app/src/main/res";

const SIZES = [
  { folder: "mipmap-mdpi", size: 48 },
  { folder: "mipmap-hdpi", size: 72 },
  { folder: "mipmap-xhdpi", size: 96 },
  { folder: "mipmap-xxhdpi", size: 144 },
  { folder: "mipmap-xxxhdpi", size: 192 },
];

// ── checks ────────────────────────────────────────────────────────────────────
if (!existsSync(SRC)) {
  console.error(`[icons] ✗ Fonte não encontrada: ${SRC}`);
  console.error(`[icons]   Coloque o ícone 1024×1024 em assets/icon-only.png`);
  process.exit(1);
}

if (!existsSync(ANDROID_RES)) {
  console.warn(`[icons] ⚠ Pasta android/ não encontrada — pulando ícones nativos.`);
  console.warn(`[icons]   Rode "npx cap add android" e depois "npm run build:android" de novo.`);
  process.exit(0); // não falha o build, só avisa
}

// ── gerar ────────────────────────────────────────────────────────────────────
let ok = 0;

for (const { folder, size } of SIZES) {
  const dir = join(ANDROID_RES, folder);
  mkdirSync(dir, { recursive: true });

  // ic_launcher.png — quadrado, fundo preto (#0a0a0a) para transparência
  const flat = sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 10, g: 10, b: 10, alpha: 1 },
    },
  }).png();

  await flat
    .composite([{ input: await sharp(SRC).resize(size, size).toBuffer() }])
    .toFile(join(dir, "ic_launcher.png"));

  // ic_launcher_round.png — máscara circular
  const circle = Buffer.from(
    `<svg><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`,
  );
  await sharp(SRC)
    .resize(size, size)
    .composite([{ input: circle, blend: "dest-in" }])
    .flatten({ background: { r: 10, g: 10, b: 10 } })
    .toFile(join(dir, "ic_launcher_round.png"));

  console.log(`[icons] ✓ ${folder}/ic_launcher*.png  (${size}×${size})`);
  ok++;
}

console.log(`[icons] ${ok}/${SIZES.length} pastas atualizadas — ícones Android prontos.`);
