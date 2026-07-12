import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Capacitor — modo OFFLINE / APK 100% empacotado.
 *
 * Não usa `server.url`: o app carrega `index.html` e os assets diretamente
 * do bundle Android (file:// → https://localhost via Capacitor scheme).
 *
 * Fluxo de build:
 *   npm run build:android      # roda vite build + prepare-android
 *   npx cap sync android       # copia dist/ para android/app/src/main/assets/public
 *   npx cap open android       # abre Android Studio → Build APK
 *
 * IndexedDB/Dexie, câmera (getUserMedia), getDisplayMedia, localStorage
 * funcionam normalmente sob o scheme https://localhost do Capacitor.
 *
 * Nota: webDir alterado de dist/client → dist após remoção do build SSR
 * (o plugin de config Vite anterior gerava em dist/client/).
 * O build SPA puro (vite build) gera direto em dist/.
 */
const config: CapacitorConfig = {
  appId: "com.agpocket.app",
  appName: "AG Pocket",
  webDir: "dist",
  android: {
    allowMixedContent: false,
    backgroundColor: "#0a0a0a",
  },
  // SEM bloco `server`: tudo offline.
};

export default config;
