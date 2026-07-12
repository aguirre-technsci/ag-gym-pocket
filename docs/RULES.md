# AG Pocket — Regras de Engenharia

> Checklist a seguir em **toda atualização**, independente do tamanho. Estas regras existem porque violações foram corrigidas nas versões anteriores — cada item aqui evita uma regressão já vista.

---

## 1. Antes de começar qualquer mudança

- Ler `AGENTS.md` (raiz do projeto) para saber o modo de trabalho ativo — o plugin **ponytail** está ativo por padrão (full mode: solução mais simples que funciona)
- Ler `STATE.md` para entender o estado atual
- Verificar a lista de componentes e rotas **removidos** (não recriar)
- Verificar as **invariantes** da seção 9 do `STATE.md`
- Para mudanças científicas, consultar `SCIENCE.md` e `SCIENCE-AUDIT.md`

---

## 2. Separação de camadas (obrigatório)

**O domínio não importa store, React nem Dexie — nunca.**

```typescript
// ❌ Errado — domínio importando diretamente da store
import { findExercise } from '../../lib/today-store'

// ✅ Correto — resolver injetado como parâmetro
type ExerciseResolver = (id: string) => { group?, name? } | undefined
function calcFatigue(sessions: Session[], resolver: ExerciseResolver) { ... }
```

Referência: `src/domain/shared/layers.ts` — os 4 níveis e suas regras de dependência.

---

## 3. Propagação de confiança (obrigatório)

Toda estimativa do modelo deve propagar confiança — não retornar valor fixo.

```typescript
// ❌ Errado — confiança fixa ignora qualidade dos dados
return { forecast: x, confidence: 0.6 };

// ✅ Correto — produto multiplicativo das confianças dos inputs
const confidence = propagateConfidence(fatigueConf, sleepConf, aerobicConf);
return { forecast: x, confidence };
```

Modelos experimentais precisam de `confidenceSource` e `disclaimer` na UI.

---

## 4. Scores damped vs brutos (obrigatório)

Usar `dampedRecoveryScore` e `dampedReadinessScore` (expostos por `useDecisionEngine`) — não os scores brutos — em:

- `SystemicState`
- `TreinoStatusHeader`
- `TrainingStrategySelector`

O dampening por `overtTrainingRisk` é uma invariante do sistema.

---

## 5. Telas fullscreen — safe-area (obrigatório)

Ver `UX.md` seção 5 para o padrão completo. Resumo:

```
Container fixed inset-0:
  paddingTop: max(env(safe-area-inset-top), Xrem)   ← sim
  paddingBottom: NUNCA no container                  ← não

FAB / barra fixa no fundo:
  paddingBottom: max(env(safe-area-inset-bottom), Xrem)

Área de scroll:
  paddingBottom: calc(max(env(safe-area-inset-bottom), Xrem) + altura_rodapé)
```

---

## 6. Cores — usar tokens (obrigatório)

```typescript
// ❌ Errado
className = "text-red-500 bg-emerald-500";

// ✅ Correto
className = "text-[var(--state-alert)] bg-[var(--state-good-bg)]";
// ou via utilitário Tailwind mapeado para o token
```

Tokens disponíveis: `--state-good`, `--state-warn`, `--state-alert`, `--state-info`, com variantes `-bg` e `-bd`.

---

## 7. Exercícios — sistema de override (obrigatório)

O catálogo base (`EXERCISES` em `today-store.ts`) nunca é mutado. Modificações de exercícios base ficam em `exerciseOverrides` (tabela Dexie). `findExercise()` aplica os overrides automaticamente.

```typescript
// Para modificar exercício base:
updateExercise(id, payload); // → grava em exerciseOverrides

// Para restaurar:
resetExerciseOverride(id);

// Para exercício custom:
updateExercise(id, payload); // → muta o registro direto em customExercises
```

---

## 8. Debug — isolamento total (obrigatório)

```typescript
// Mutators de log fisiológico devem ter guard
if (!debugInjected) {
  await db.sessions.add(session);
}

// injectDebugDataset → override in-memory, nunca escreve no Dexie real
// clearDebugDataset → restaura state.profile sincronamente
```

`DebugConsole` deve permanecer lazy-loaded. Não reverter para import estático.

---

## 9. `addWeightLog` — replicar em todo novo ponto de registro

Os 3 pontos existentes de `addWeightLog` também chamam `saveProfile({...profile, weight: w})`. Qualquer 4º ponto de registro de peso deve fazer o mesmo.

---

## 10. Após cada mudança

- Rodar `tsc --noEmit` — sem erros TypeScript
- Rodar `vite build` — sem erros de build (o aviso de chunk >500kB é pré-existente e esperado)
- Atualizar a versão em `package.json`
- Adicionar entrada no `docs/CHANGELOG.md`
- Atualizar `STATE.md` se algo foi adicionado, removido ou se há nova invariante

---

## 11. O que não fazer

- Não criar rotas, componentes ou configs que estão na lista de removidos em `STATE.md`
- Não fundir `volumeLoadTrainingKcal` com `estimateTrainingKcal` — são cálculos diferentes
- Não tornar `seriesDetail` obrigatório (histórico sem esse campo deve continuar funcionando)
- Não alterar `sessionBuffer` para acumular por série sem revisar todos os consumidores de `SessionEntry`
- Não remover o guard `started` de `streakFromFlags`
- Não remover o guard `mountedRef` de `SubTabBar`
- Não fazer `subtab-edge` um Context — deve permanecer singleton module-level
