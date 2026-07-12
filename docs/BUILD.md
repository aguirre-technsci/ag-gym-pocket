# AG Pocket — Build, Empacotamento e Operação

---

## 1. Arquitetura de deploy

| Camada              | Estratégia         |
| ------------------- | ------------------ |
| Frontend            | SPA estática       |
| Runtime Android     | Capacitor 8        |
| Persistência        | IndexedDB (Dexie)  |
| Assets              | empacotados no APK |
| Backend obrigatório | inexistente        |

O app opera integralmente offline. HTML, CSS, JavaScript e persistência são todos locais — sem dependência operacional de servidor externo. Ver `ANDROID-BUILD.md` (raiz) para o guia completo de arquitetura offline e transição do modelo SSR anterior.

---

## 2. Pré-requisitos

- Bun (runtime principal)
- Node.js 20+ (algumas ferramentas)
- Android Studio + JDK 17
- SDK Android (`%LOCALAPPDATA%\Android\Sdk` no Windows)
- Gradle (incluído no Android Studio)

---

## 3. Processo de build (manual)

```bash
# Instalação de dependências
bun install

# Build web (output → dist/)
bun run build

# Sincronização Capacitor (copia dist/ para android/app/src/main/assets/public)
npx cap sync android

# Build APK
cd android
./gradlew assembleDebug
```

### Estrutura esperada após build

```text
dist/
  index.html    ← obrigatório para o Capacitor inicializar
```

Se `dist/index.html` não existir após o build, o script de build automático
tenta encontrá-lo em subpastas (excluindo rotas removidas: `/comida`, `/eu`,
`/metas`) e copiá-lo para o local correto.

---

## 4. Injeção de versão

O `vite.config.ts` injeta `import.meta.env.VITE_APP_VERSION` a partir do
`package.json` em tempo de build. Não é necessário arquivo `.env` manual —
atualizar `"version"` no `package.json` é suficiente.

O `DebugConsole` exibe a versão atual do app em tempo de execução.

---

## 5. Fluxo automatizado — `build-android.ps1` (Windows/PowerShell)

Script localizado em: `build-android.ps1` (raiz do projeto ou pasta de build).

### Estrutura de pastas esperada

```
C:\ag-gym-app\
  build\          ← projeto extraído (limpo e reextraído no full build)
  versions\       ← ZIPs de sessão ativos
    _old\         ← ZIPs anteriores arquivados automaticamente
  apk\            ← APK final com nome do ZIP de origem
    _old\         ← APKs anteriores arquivados automaticamente
```

### Modos de execução

O script pergunta no início:

| Opção | Modo           | O que faz                                                                                    |
| ----- | -------------- | -------------------------------------------------------------------------------------------- |
| `1`   | **Fast build** | Usa o `build\` existente — pula extração, só roda npm install + build + Gradle               |
| `2`   | **Full build** | Busca o `.zip` mais recente em `Downloads\`, move para `versions\`, limpa e reextra `build\` |

### Fluxo completo (modo 2)

1. **Busca o ZIP** — procura em `Downloads\` por arquivos `ag-pocket*.zip` ou `ag-gym*.zip`, ordena por data, pega o mais recente. Se não encontrar, usa o último ZIP já em `versions\`.
2. **Arquiva versão anterior** — move o ZIP anterior para `versions\_old\`.
3. **Limpa `build\`** — remove todo o conteúdo. Se a pasta não existir, cria.
4. **Extrai o ZIP** — `Expand-Archive` para `build\`.
5. **Flatten automático** — se o ZIP tiver uma pasta raiz única com `package.json` dentro, move o conteúdo para cima e remove a pasta aninhada.
6. **Configura JAVA e SDK** — seta `JAVA_HOME` (`C:\Program Files\Android\Android Studio\jbr`) e `ANDROID_HOME` (`%LOCALAPPDATA%\Android\Sdk`) na sessão.
7. **`npm install`** — instala dependências.
8. **`npm run build`** — Vite production build.
9. **Valida `dist\index.html`** — busca e copia automaticamente se ausente.
10. **`cap add android`** — só se a pasta `android\` não existir.
11. **Gera `local.properties`** — escreve `sdk.dir` com o caminho do SDK Android.
12. **`cap sync android`** — copia `dist\` para `android\app\src\main\assets\public`.
13. **Gera ícones inline** — substitui todos os ícones do launcher a partir de `assets\icon-only.png`:
    - Apaga os recursos gerados pelo Capacitor (`mipmap-*`, `drawable`, `drawable-v24`, `mipmap-anydpi-v26`)
    - Cria `drawable-v24\ic_launcher_foreground.png` (432×432, padding 20%, fundo transparente) para adaptive icon (Android 8+)
    - Cria `mipmap-anydpi-v26\ic_launcher.xml` e `ic_launcher_round.xml`
    - Define `ic_launcher_background` como `#0A0A0A` em `values\colors.xml`
    - Gera PNGs legados: mdpi (48px), hdpi (72px), xhdpi (96px), xxhdpi (144px), xxxhdpi (192px) — quadrado e circular, fundo `#0A0A0A`
14. **`gradlew assembleDebug`** — compila o APK.
15. **Nomeia e arquiva o APK** — copia `app-debug.apk` para `apk\` com o nome `<nome-do-zip>.apk`. APK anterior vai para `apk\_old\`.
16. **Abre `apk\` no Explorer**.

### Variáveis configuráveis no topo do script

```powershell
$downloadsPath = "$HOME\Downloads"
$projectRoot   = "C:\ag-gym-app"
$androidSdk    = "$HOME\AppData\Local\Android\Sdk"
$javaHome      = "C:\Program Files\Android\Android Studio\jbr"
```

Se o Android Studio estiver instalado em outro caminho, ajustar `$javaHome`.

### Comportamento em erro

- `$ErrorActionPreference = "Stop"` — qualquer exceção para o script.
- Erros de subprocessos (`npm`, `cap`, `gradlew`) são detectados via `$LASTEXITCODE`.
- Em falha, o script imprime o passo que falhou, exibe o código de saída, **mantém o terminal aberto** (`Read-Host "Pressione ENTER"`) e sai com código 1.

---

## 6. Scripts de ícones e assets (Node.js)

Usados no fluxo manual ou como alternativa ao PowerShell:

```bash
# Gerar ícones Android a partir de assets/icon-only.png
node scripts/generate-android-icons.mjs

# Garantir dist/index.html no lugar certo
node scripts/prepare-android.mjs

# Patch no AndroidManifest (permissões/flags)
node scripts/patch-android-manifest.mjs
```

O script PowerShell faz a geração de ícones inline com `System.Drawing` — não
chama `generate-android-icons.mjs`. Ambos produzem o mesmo resultado.

---

## 7. Diretrizes de engenharia de build

- Terminal nunca fecha em erro (scripts com tratamento adequado)
- Build reproduzível entre máquinas
- Rollback simples: APKs anteriores preservados em `apk\_old\`
- Versionamento local de ZIPs em `versions\`

---

## 8. Nota sobre o chunk principal

O bundle JS principal está acima de 500kB (aviso do Vite). O gzip real é **242kB**. Em APK Capacitor (JS lido do storage local, sem download), o custo é parse+execução (~80–120ms em dispositivos médios). Não é um problema real percebido.

Maior fonte: `today-store.ts` (64kB, 103 exports, 88 importadores). A natureza de store global com efeitos colaterais impede tree-shaking pelo Vite. Dividir exigiria atualizar ~88 arquivos. Não priorizado.

`DebugConsole` é lazy-loaded (`React.lazy` + `Suspense`): `syntheticGenerator` (~34kB) e `reportGenerator` (~13kB) carregam só após autenticação no console de debug, fora do bundle principal.

---

## 9. Limitações atuais

- Sem CI/CD completo
- Sem sincronização cloud
- Sem assinatura automática de release
- Sem testes instrumentados mobile
- Script PowerShell usa `npm` (não `bun`) para install e build — comportamento idêntico, mas mais lento que `bun install` direto

---

## 10. Expansões futuras

- Pipeline automatizado com GitHub Actions
- Release assinado automaticamente
- Builds incrementais
- Distribuição interna automatizada
- Migrar script PowerShell de `npm` para `bun` para consistency com o runtime principal
