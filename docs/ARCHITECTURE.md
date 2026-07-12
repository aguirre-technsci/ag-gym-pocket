# AG Pocket — Arquitetura

> v1.0.20. Para o estado atual do projeto (o que existe, o que foi removido, invariantes), ver `STATE.md`.

---

## 1. Objetivo do projeto

AG Pocket é uma plataforma offline de monitoramento de composição corporal, nutrição, treinamento resistido e recuperação fisiológica baseada em evidências científicas.

O sistema opera como um mecanismo de suporte à decisão fisiológica, combinando inferência estatística, modelagem energética, análise longitudinal, heurísticas de treinamento resistido e persistência local offline-first.

O foco não é apenas registrar dados, mas interpretar tendências fisiológicas e comportamentais de forma contextualizada, auditável e explicável.

---

## 2. Stack tecnológica

| Categoria         | Tecnologia                          |
| ----------------- | ----------------------------------- |
| Framework UI      | React 19 + TypeScript 5             |
| Roteamento        | TanStack Router v1 (file-based)     |
| Cache de servidor | TanStack Query v5                   |
| Banco local       | Dexie 4 (IndexedDB)                 |
| Build             | Vite 8 + @vitejs/plugin-react       |
| Runtime           | Bun                                 |
| Mobile            | Capacitor 8 (Android)               |
| Estilização       | Tailwind CSS v4 + shadcn/ui (Radix) |
| Gráficos          | Recharts                            |

O `vite.config.ts` injeta `import.meta.env.VITE_APP_VERSION` a partir do `package.json` em tempo de build — nenhum `.env` manual necessário. O output vai para `dist/`, que o `npx cap sync android` copia para `android/app/src/main/assets/public`.

O app roda inteiramente offline. O bloco `server` está ausente do `capacitor.config.ts` — tudo carrega via `file://` → `https://localhost` (scheme do Capacitor).

---

## 3. Separação de responsabilidades

| Camada         | Localização                        | Responsabilidade                                                   |
| -------------- | ---------------------------------- | ------------------------------------------------------------------ |
| Dados e tipos  | `src/lib/today-store-types.ts`     | Tipos de dados que circulam entre store, domínio e UI              |
| Persistência   | `src/lib/db.ts` + `today-store.ts` | Dexie, hooks reativos, catálogo de exercícios e alimentos          |
| Domínio        | `src/domain/`                      | Regras científicas e modelos matemáticos — zero I/O, zero React    |
| Hub de decisão | `src/lib/useDecisionEngine.ts`     | Lê store, monta inputs, chama orchestrate(), expõe resultado único |
| Componentes    | `src/components/`                  | UI reutilizável                                                    |
| Rotas          | `src/routes/`                      | Composição de telas                                                |
| Estilos        | `src/styles.css`                   | Tokens e sistema visual                                            |

As regras de domínio permanecem desacopladas da interface e do armazenamento.

---

## 4. Arquitetura em camadas (4 níveis)

Documentada formalmente em `src/domain/shared/layers.ts`:

```
1. Raw Signals       → dados brutos (today-store-types.ts)
2. Derived Metrics   → cálculos puros (src/domain/*)
3. Decision Layer    → orquestração (orchestrator/ + useDecisionEngine.ts)
4. UX Interpretation → texto para o usuário (coachEngine + componentes)
```

Regra: nenhuma camada interna depende de camada externa. O domínio não conhece a store; a store não conhece o orchestrator.

---

## 5. Boot sequence

```
index.html
  src/main.tsx
       ↓
  initDebugStore()          → verifica sessão debug em localStorage
       ↓
  getRouter(queryClient)    → monta TanStack Router com routeTree.gen.ts
       ↓
  <RouterProvider>
            ↓
      <QueryClientProvider>
                 ↓
           __root.tsx        → layout global
                      ↓
                 useBootstrapStore()   → hidrata cache + roda migrações
                 useIsFirstRun()       → decide se mostra Onboarding
                 <Outlet />            → renderiza rota ativa
```

`useBootstrapStore()` executa na ordem:

1. `clearLegacyStorageOnce()` — remove chaves antigas de localStorage (guard: só executa se nem `firstRunDone` nem `onboardingDone` estão gravados no Dexie)
2. `runMigrations()` — aplica migrações de schema pendentes
3. Hydrate: lê todas as tabelas do Dexie e preenche o cache in-memory
4. Notifica subscribers (`useSyncExternalStore`)

---

## 6. Persistência — PhysioDB (Dexie)

**Arquivo:** `src/lib/db.ts` | Schema versão 11.

| Tabela              | Tipo de chave          | Conteúdo                                             |
| ------------------- | ---------------------- | ---------------------------------------------------- |
| `events`            | `++id` (autoincrement) | Log append-only de toda mutação                      |
| `profile`           | `key` (KV)             | Perfil do usuário (único registro)                   |
| `meals`             | `id, date, meal`       | Refeições registradas                                |
| `sessions`          | `id, date, exerciseId` | Sessões de treino                                    |
| `weightLogs`        | `id, date`             | Pesagens                                             |
| `checks`            | `id, date`             | Checklist diário                                     |
| `customFoods`       | `id`                   | Alimentos criados pelo usuário                       |
| `foodOverrides`     | `key`                  | Sobreposições de macros de alimentos base            |
| `water`             | `key`                  | Ingestão de água por data (KV)                       |
| `plan`              | `key`                  | Plano semanal (WeekdayPlan)                          |
| `meta`              | `key`                  | Metadados internos (`schemaVersion`, `firstRunDone`) |
| `dailyAct`          | `date`                 | Atividade diária (treinou, cardio, creatina, passos) |
| `measurements`      | `id, date, key`        | Medidas corporais em cm                              |
| `wellness`          | `date`                 | Bem-estar diário (sono, HRV, estresse, humor)        |
| `customExercises`   | `id`                   | Exercícios criados pelo usuário                      |
| `exerciseOverrides` | `key`                  | Sobreposições de atributos de exercícios base        |
| `bodyFatRegions`    | `id, date, region`     | % de gordura por região corporal                     |
| `cardioSessions`    | `id, date, zone, goal` | Sessões de cardio detalhadas                         |

**Bancos separados para debug:**

- `ag-pocket-db-debug` — dados sintéticos injetados temporariamente
- `ag-pocket-db-debug-snapshots` — snapshots exportáveis de cenários

Nunca compartilham dados com `PhysioDB`.

**Event log:** toda mutação em `today-store.ts` chama `appendEvent(type, payload)` de `lib/events.ts`. Grava na tabela `events` como audit trail — as tabelas materializadas (meals, sessions, etc.) são a fonte de verdade para leitura.

---

## 7. Today Store — a fachada central

**Arquivo:** `src/lib/today-store.ts` (~3443 linhas — número histórico desta doc era pré-formatação; ARCHITECTURE.md em geral é referência de arquitetura, não espelho exato do estado atual, ver STATE.md para números correntes)

Singleton in-memory com padrão `useSyncExternalStore`. Não usa Zustand nem Context.

```
                  today-store.ts

  cache: {
    profile, meals, sessions, weightLogs,
    water, wellness, dailyAct, measurements,
    customFoods, customExercises,
    foodOverrides, exerciseOverrides,
    bodyFatRegions, cardioSessions, plan, checks
  }

  Leitura: useSyncExternalStore → hook síncrono
  Escrita: mutation → cache → notify() → Dexie
```

**Hooks de leitura disponíveis:**

```typescript
useProfile(); // Profile
useExperienceLevel(); // ExperienceLevel ("iniciante" default | "intermediario" | "avancado")
useMeals(); // MealEntry[]
useSessions(); // SessionEntry[]
useWeightLogs(); // WeightLog[]
useWellness(); // DailyWellness[]
useDailyActivity(); // DailyActivity (hoje)
useAllDailyActivity(); // Record<string, DailyActivity>
useMeasurements(); // MeasurementEntry[]
useCardioSessions(); // CardioSession[]
useWaterToday(); // number (ml)
useWaterMap(); // Record<string, number>
useIsFirstRun(); // boolean
useBootstrapStore(); // void — usado no __root para hidratação
```

**Funções utilitárias puras exportadas:**

```typescript
calcTargets(profile)           // kcal, prot, carb, gord, water alvo
sumMacros(meals)               // soma macros de um array de refeições
todayStr()                     // data de hoje YYYY-MM-DD
lastNDates(n)                  // array de datas dos últimos N dias
avgDailyKcal(meals, n)         // média de kcal por dia nos últimos N dias
waterTargetFor(profile, act)   // alvo de água ajustado por atividade
findExercise(id)               // Exercise | undefined (catálogo + custom)
volumeOf(session)              // sets × reps × carga
estimateTrainingKcal(...)      // kcal estimado por MET × peso × tempo
getVariationGroup(exerciseId)  // exercícios variações do mesmo grupo
```

**Catálogo de exercícios:** 70 exercícios base definidos como array em `today-store.ts` (não em banco). Exercícios custom ficam em `customExercises` do Dexie e se mesclam via `findExercise()`.

**Catálogo de alimentos:** ~50 alimentos base + suporte a custom foods + overrides por ID.

---

## 8. Tipos do sistema

**Arquivo:** `src/lib/today-store-types.ts`

Todos os tipos de dados que circulam entre store, domínio e UI estão aqui — importados por `db.ts` e re-exportados por `today-store.ts`. Isso evita ciclo de importação entre `db.ts` e `today-store.ts`.

Tipos principais:

- `Profile` — dados do usuário (peso, altura, idade, sexo, atividade, objetivo, `experienceLevel?`)
- `ExperienceLevel` — `"iniciante" | "intermediario" | "avancado"`; controla gating de UI por nível (ver `UX.md` §4 e `CHANGELOG.md` v1.0.33)
- `Exercise` — exercício com metadados científicos (`muscleContributions`, `exerciseType`, `gifCode`)
- `SessionEntry` — sessão de treino com `seriesDetail?: SerieDetailEntry[]`
- `SerieDetailEntry` — série individual (carga, reps, RIR, tipo, segundos, failed, edited)
- `MealEntry` — refeição com snapshot de macros
- `Food` — alimento com macros + micros + `kind?: "shake" | "prato"`
- `DailyActivity` — atividade do dia (treinou, cardio, creatina, passos, sRPE)
- `CardioSession` — sessão de cardio estruturada (zona 1–5, objetivo, HR, RPE)
- `PlannedExercise` — exercício planejado com `perSeriePlan` e modo (`reps_carga | tempo | reps | carga`)
- `WeekdayPlan` — plano semanal `Record<number, PlannedExercise[]>`

---

## 9. Módulos de domínio — mapa detalhado

**`shared/`**

- `layers.ts` — tipos de camada (documentação de arquitetura)
- `dataMaturity.ts` — gate de suficiência de dados; `calcMaturityLevel(counts)` retorna `sem_dados | insuficiente | minimo | moderado | maduro`

**`physiology/`**

- `index.ts` — Forbes fat share, BMR Mifflin-St Jeor, TDEE, proteína dinâmica por objetivo
- `adaptiveTDEE.ts` — TDEE observado via regressão peso × ingestão
- `redS.ts` — cálculo de Disponibilidade Energética (EA kcal/kg LBM); alerta RED-S quando EA < 30
- `cyclePhase.ts` — fase do ciclo menstrual a partir de dias marcados manualmente (opt-in); alimenta o modificador de irregularidade do RED-S, uma dica informativa de kcal na fase lútea e um insight textual de percepção de esforço — nunca prescreve carga/volume de treino

**`training/`**

- `index.ts` — RPE↔RIR, e1RM (Epley, Brzycki, Lombardi), hard sets, volume por grupo
- `effectiveReps.ts` — ERS (Effective Reps Score) por série; penaliza séries com RIR alto
- `strengthIndex.ts` — índice de força relativa por grupo muscular
- `dynamicMRV.ts` — MRV dinâmico ajustado por recuperação e histórico
- `e1rmConfidence.ts` — confiança do e1RM baseada em amostras e variância
- `volumeDistribution.ts` — distribuição de volume por grupo ao longo da semana

**`fatigue/`**

- `acwr.ts` — ACWR por EWMA (Gabbett 2016 + Hulin 2016); flageia `insufficientHistory` quando < 21 dias
- `index.ts` — fadiga sistêmica semanal; ExerciseResolver injetado como parâmetro
- `deloadMulti.ts` — detecção de necessidade de deload; combina ACWR + fadiga sistêmica + e1RM
- `overtTrainingRisk.ts` — risco de overtraining; produz `todayIntent` e `trainingAdjustment` para UI
- `systemicFatigueLongitudinal.ts` — fadiga acumulada longitudinal com EWMA

**`recovery/`**

- `wellness.ts` — tipos `DailyWellness` (sono, HRV, RHR, estresse, humor, energia)
- `readinessScore.ts` — score estático de prontidão (sem histórico)
- `adaptiveRecoveryScore.ts` — score adaptativo com baseline pessoal (últimos 28 dias); expõe `confidence`, `deltas`, `trendAlert`
- `adaptiveReadinessScore.ts` — readiness adaptativo com propagação de confiança
- `recoveryCapacity.ts` — capacidade de recuperação estrutural (sono, cardio, nutrição)
- `recoveryScore.ts` — score de recuperação simples (fallback)
- `contextInsight.ts` — insights contextuais de recuperação em linguagem natural
- `coachEngine.ts` — traduz scores em mensagens de coaching (Camada 4 UX)

**`composition/`**

- `navyMethod.ts` — estimativa de % gordura pelo método Navy (perímetros)
- `phaseClassifier.ts` — classifica fase corporal (cut / manter / bulk / recomp)
- `compositionInference.ts` — inferência de composição com confiança
- `recompositionProbability.ts` — probabilidade de recomposição simultânea (Barakat 2020)

**`cardio/`**

- `index.ts` — score de capacidade aeróbica, balanço cardio-recuperação, bloqueio de HIIT por fadiga

**`statistics/`**

- `index.ts` — EWMA, regressão linear, `weightTrend(logs, n)` → `{ kgPerWeek, confidence }`

**`adherence/`**

- `index.ts` — `buildDailyFlags()`, `categoryStreaks()` — streaks por categoria

**`confidence/`**

- `index.ts` — propagação de confiança entre sinais; `propagateConfidence(a, b)` retorna o sinal mais fraco

**`alignment/`**

- `index.ts` — alinhamento entre objetivo (cut/bulk/manter) e comportamento real

**`progression/`**

- `index.ts` — sugestão de progressão de carga; usa e1RM + ERS + histórico do exercício

**`projections/`**

- `index.ts` — projeções de peso e composição (Hall model simplificado)

**`nutrition/`**

- `index.ts` — análise nutricional, distribuição de proteína ao longo do dia

**`quality/`**

- `index.ts` — qualidade alimentar baseada em densidade nutricional

**`training-strategy/`**

- `index.ts` — estratégias de treino (Standard, Myo-reps, Cluster, Rest-pause, High Frequency)

---

## 10. Estratégia mobile

| Elemento            | Estratégia                          |
| ------------------- | ----------------------------------- |
| Runtime             | WebView local                       |
| Assets              | empacotados no APK                  |
| Dependência de rede | inexistente para operação principal |
| Persistência        | IndexedDB local                     |

---

## 11. Considerações futuras

- Sincronização criptografada opcional
- Modelos probabilísticos bayesianos
- Inferência adaptativa baseada em séries temporais
- Integração com wearables
- Modelos de fadiga multivariados
- Motor de mesociclo automático (ver `SCIENCE-AUDIT.md`)
