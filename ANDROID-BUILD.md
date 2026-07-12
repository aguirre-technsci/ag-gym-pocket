# Build do APK Android OFFLINE (Capacitor)

Este projeto agora gera um **APK 100% offline**: todos os assets (HTML, JS,
CSS, ícones) são empacotados dentro do APK. Não há mais dependência de uma URL
publicada externamente — o app abre direto do dispositivo, mesmo em modo avião.

IndexedDB (Dexie), câmera, GIF/zip exports e todo o resto
continuam funcionando porque rodam no client.

---

## 1. Arquitetura

| Camada              | Antes (wrapper URL)      | Agora (offline)              |
| ------------------- | ------------------------ | ---------------------------- |
| Build               | SSR no Cloudflare Worker | SPA estático (`dist/client`) |
| Runtime no celular  | WebView → URL remota     | WebView → bundle local       |
| `capacitor.config`  | `server.url = ...`       | sem `server`                 |
| Plugin `cloudflare` | ativo                    | desligado em build           |

O editor online usado anteriormente continua rodando em modo SSR (preview e
publish) — a flag `spa.enabled` só afeta `vite build`, não o dev server.

---

## 2. Pré-requisitos (no seu computador)

- Node.js 20+ ou Bun
- [Android Studio](https://developer.android.com/studio) + JDK 17
- Conta Google Play Console (opcional, US$ 25 único, só para publicar)

---

## 3. Passo a passo

### 3.1 Clone o repositório

Conecte o projeto ao GitHub (botão `+` no topo direito → GitHub →
Connect project), depois:

```bash
git clone <url-do-seu-repo>
cd <seu-repo>
bun install
```

### 3.2 Adicione a plataforma Android (só na primeira vez)

```bash
bunx cap add android
```

Isso cria a pasta `android/`. Commit dela é opcional — você pode regerar.

### 3.3 Build estático + sync

```bash
bun run build:android
```

Esse script faz três coisas:

1. `vite build` → produz `dist/client/` com shell SPA + rotas prerenderizadas.
2. `node scripts/prepare-android.mjs` → garante `dist/client/index.html`.
3. `cap sync android` → copia `dist/client/` para `android/app/src/main/assets/public`.

### 3.4 Abra no Android Studio

```bash
bun run android:open
```

### 3.5 Gere o APK (debug)

No Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

Saída: `android/app/build/outputs/apk/debug/app-debug.apk`.

Transfira por USB / Drive / link e instale no celular (ative "Fontes
desconhecidas" se pedir).

### 3.6 Gere o AAB assinado (para Play Store)

**Build → Generate Signed Bundle / APK → Android App Bundle**, crie uma
keystore (guarde com **muito** cuidado — perdê-la = nunca mais atualizar o
app), e suba o `.aab` no [Play Console](https://play.google.com/console).

---

## 4. Plugins nativos opcionais

Quando precisar de funcionalidade nativa, instale o plugin Capacitor e rode
`cap sync` de novo:

```bash
bun add @capacitor/camera          # câmera nativa (não só getUserMedia)
bun add @capacitor/filesystem      # ler/escrever arquivos no storage
bun add @capacitor/preferences     # KV nativo (alternativa ao localStorage)
bun add @capacitor/local-notifications
bun add @capacitor/push-notifications
bun add @capacitor/geolocation
bunx cap sync android
```

Uso no React:

```ts
import { Camera, CameraResultType } from "@capacitor/camera";
const photo = await Camera.getPhoto({ resultType: CameraResultType.Uri });
```

O app atualmente não usa câmera. O `@capacitor/camera` é útil se alguma
feature futura precisar da UX nativa do Android (galeria do sistema, etc.) —
para uso simples de `getUserMedia` da WebView, nenhum plugin é necessário.

---

## 5. Limitações conhecidas

1. **Sem hot reload** — qualquer mudança no React exige rodar
   `bun run build:android` + reinstalar APK. Para iteração rápida, use o
   preview no navegador do celular.
2. **Sem server functions / API routes** — o projeto não usava nenhuma, então
   nada quebra. Se um dia adicionar, deixarão de funcionar no APK offline
   (mas continuam ok na versão web).
3. **Deep links via URL externa** — abrir `https://seu-app/eu` no Chrome do
   celular não abre o APK automaticamente (precisaria de Android App Links
   configurados — fora do escopo).
4. **Atualizações** — para enviar novas versões aos usuários, é preciso
   gerar APK/AAB novo e publicar. Não dá pra "hot-pushar" como na versão
   wrapper de URL.
5. **Tamanho** — APK fica ~5–8 MB (bundle React + ícones). Normal.
6. **iOS** — esta config cobre Android. Para iOS é só `bunx cap add ios` +
   Xcode, mesma estrutura. Precisa de Mac.

---

## 6. Troubleshooting

**Tela branca ao abrir o APK** → verifique se `dist/client/index.html`
existe após o build. Se não, o `prepare-android.mjs` avisa qual passo falhou.

**Console do WebView** → conecte o celular via USB, abra
`chrome://inspect` no Chrome desktop, e inspecione a WebView do app como se
fosse uma aba normal.

**Erro de IndexedDB** → o Capacitor usa o scheme `https://localhost` por
padrão no Android, o que faz IndexedDB funcionar normalmente. Se mudar para
`file://`, alguns navegadores bloqueiam — não mexa em `androidScheme`.
