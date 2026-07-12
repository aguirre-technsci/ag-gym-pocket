import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8"));

export default defineConfig({
  plugins: [
    TanStackRouterVite({ autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
  ],

  // Injeta a versão do package.json como constante global em tempo de build.
  // Acesso em qualquer arquivo TS/TSX: import.meta.env.VITE_APP_VERSION
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(pkg.version),
  },

  build: {
    // Compatível com WebView Android moderno (Capacitor 8+)
    target: "es2020",
    // Output direto em dist/ — cap sync lê daqui via capacitor.config.ts
    outDir: "dist",
    emptyOutDir: true,
  },

  // Resolve explícito para evitar conflito entre CJS e ESM em dev
  resolve: {
    alias: {},
  },
});
