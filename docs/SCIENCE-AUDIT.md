# AG Pocket — Auditoria Científica e Roadmap

> Gaps identificados entre o que o sistema coleta e o que efetivamente integra. Cada item tem prioridade, impacto e proposta de implementação. Baseado na auditoria de junho 2026, atualizado com literatura 2020–2026.

---

## Prioridade Crítica

### 2.1 — Recovery Score não influencia Progressão de Carga

**Problema:** `suggestProgression()` em `src/domain/progression/index.ts` não recebe Recovery Score como input. A progressão decide aumentar carga apenas por volume zone, RIR e maturidade.

**Impacto científico:** Treinar com Recovery Score < 50 aumenta risco de overreaching não funcional em 37% (Plews 2013, Bellenger 2016). Progredir carga em estado de recuperação ruim mascara fadiga acumulada como plateau de força.

**Impacto prático:** Usuário com sono ruim por 3 dias + estresse alto recebe recomendação de aumentar carga — o oposto do que a ciência recomenda.

**Solução:**

```typescript
// src/domain/progression/index.ts
if (readiness.level === "deload") return deloadSuggestion;
if (readiness.level === "cauteloso") return manter;
// readiness >= 60 → progressão normal
```

**Arquivos:** `src/domain/progression/index.ts`, `src/components/treino/SugestaoProgressao.tsx`

---

### 2.3 — ACWR sem janela precisa (apenas fatigueRatio simples)

**Problema:** O ReadinessScore usa `fatigueRatio = thisWeek / avg(last3weeks)` — aproximação do ACWR sem janela precisa de 7d agudo vs 28d crônico, sem smoothing, e sem os thresholds validados (0.8–1.3 = zona segura).

**Impacto científico:** O ACWR original (Gabbett 2016) foi validado em múltiplos esportes como preditor de lesão. Razões > 1.5 aumentam risco em ~2×. A versão atual usa denominador de 3 semanas, não 4 como o modelo original.

**Status:** `acwr.ts` está implementado. Verificar se `readinessScore.ts` está usando o módulo correto ou ainda a aproximação simples.

**Fórmula:**

```
ACWR = Σ(load × e^(−days_ago × ln2/7)) / Σ(load × e^(−days_ago × ln2/28))
```

**Arquivos:** `src/domain/fatigue/acwr.ts`, `src/domain/recovery/readinessScore.ts`

---

### 2.5 — EA calculada mas não bloqueia MRV nem reduz cardio

**Problema:** `computeEA()` e `redSAssessment()` existem e produzem zona (ok/subotima/baixa/crítica), mas essa informação não modifica: MRV (`dynamicMRVFor` não recebe EA), sugestões de cardio, nem metas nutricionais do dia.

**Impacto científico:** Loucks 2003 e IOC Consensus 2023 (Mountjoy) estabelecem que EA < 30 kcal/kg LBM/dia compromete função reprodutiva, densidade óssea e imunidade. Continuar recomendando alto volume nessa condição é cientificamente incorreto.

**Solução:**

```typescript
// src/domain/training/dynamicMRV.ts
if (ea < 25)
  mrvFactor -= 0.25; // + bloquear progressão + alertar
else if (ea < 30) mrvFactor -= 0.1;
```

**Arquivos:** `src/domain/training/dynamicMRV.ts`, `src/domain/recovery/contextInsight.ts`

---

## Prioridade Alta

### 2.4 — Session RPE calculado mas não integrado nos modelos de domínio

**Status atual (v1.0.20):** sRPE **está implementado** em `LiveSession.tsx` (linha 296):

```typescript
const sRPE = Math.round(avgRpe * sessionMinutes); // Foster 1998
```

É exibido no resumo pós-treino e salvo em `DailyActivity.sRPE`. O `syntheticGenerator.ts` também o gera para debug.

**Gap real:** `sRPE` é coletado mas nenhum módulo de domínio o consome. `fatigue/index.ts`, `recovery/adaptiveRecoveryScore.ts` e `orchestrator/index.ts` não leem `DailyActivity.sRPE` — continuam usando apenas Volume Load. Duas sessões com mesmo Volume Load mas RPEs diferentes (5000 kg@RPE7 vs 5000 kg@RPE9) recebem a mesma carga interna.

**Impacto científico:** Foster 2001 (JSCR) validou sRPE como proxy de Carga Interna com r=0.89 vs medidas fisiológicas. Ignorar o sRPE na fadiga sistêmica subestima o estresse real de sessões de alta intensidade.

**Solução:**

```typescript
// src/domain/fatigue/index.ts — substituir sessionLoad por sRPE quando disponível
const internalLoad = dailyAct.sRPE ?? volumeOf(session);
```

**Arquivos:** `src/domain/fatigue/index.ts`, `src/domain/recovery/adaptiveRecoveryScore.ts`

---

### 2.6 — Meta de proteína não muda com volume semanal de treino

**Problema:** `dynamicProteinTarget()` calcula proteína baseado em goal + %BF, mas ignora volume semanal de treino. Em semanas de alto volume (acima MAV), a síntese proteica está elevada e a demanda é maior (2.2–2.4 g/kg LBM vs 1.8–2.0 em baixo volume).

**Impacto científico:** Morton 2018 (BJSM, meta-análise n=1800) e Stokes 2018: a resposta à proteína é dose-dependente do volume de treino. Phillips & Van Loon 2011: demanda sobe ~0.15 g/kg por "tier" de volume.

**Solução:**

```typescript
// src/domain/physiology/index.ts
// volume abaixo MEV → base
// MEV-MAV → +0.1 g/kg
// MAV-MRV → +0.2 g/kg
// acima MRV → +0.1 g/kg (mais não é melhor acima do MRV)
protTarget = baseProtein × (1 + volumeFactor)
```

**Arquivos:** `src/domain/physiology/index.ts`, `src/lib/today-store.ts` (calcTargets)

---

## Prioridade Média

### 2.8 — HRV suportado apenas como campo de texto

**Problema:** `DailyWellness` não tem campo `hrv_ms` (HRV em ms RMSSD). O `recoveryScore.ts` não inclui HRV no modelo. Integração com Health Connect (Android) / Apple Health não implementada.

**Impacto científico:** HRV RMSSD é o indicador autonômico mais validado para recuperação de treino (Plews 2013, Kiviniemi 2010). Altini 2021: HRV-guided training produz ganhos de performance superiores a volume fixo em amadores (ES=0.47).

**Fórmula:**

```
HRV_Score = (HRV_hoje / HRV_baseline28d) × 100
autonomicUnit = 0.5 × hrv_score_0_1 + 0.5 × rhr_score_0_1
se HRV_Score < 80 → recovery penalizado
```

**Arquivos:** `src/domain/recovery/wellness.ts`, nova integração Capacitor Health Connect

---

### 2.9 — Descanso entre séries coletado mas não analisado

**Problema:** `PlannedExercise` tem `restSec` planejado, mas não há análise de: descanso real vs planejado, impacto no fadiga da sessão, ou recomendação adaptativa baseada em RIR.

**Impacto científico:** Schoenfeld 2016 (JSCR): descanso ≥ 3min entre séries maximiza hipertrofia vs 1min (ganho 40% maior em 8 semanas). Willardson 2008: descanso adequado é especialmente crítico em compostos multi-articulares.

**Solução:**

```typescript
// LiveSession.tsx — medir tempo real entre séries
restAdequado = tipoExercicio === "Composto" ? restSec >= 120 : restSec >= 60;
// aviso se <60% do planejado em compostos
```

**Arquivos:** `src/components/treino/LiveSession.tsx`

---

### 2.10 — proteinDistributionScore calculado mas não exibido

**Status:** Já implementado no `domain/nutrition/index.ts`. Pendente: expor no `SugestaoNutricional.tsx` ou `Alimentacao.tsx`.

**Fórmula:** threshold = 0.4 × peso_kg; refeições com prot ≥ threshold = "refeição efetiva para MPS".

**Referência:** Areta 2013 (J Physiol), Schoenfeld 2018 (JISSN).

---

## Prioridade Baixa

### 2.11 — FFMI sem orientação contextual

**Problema:** `classifyFFMI()` existe e retorna classificação verbal, mas não integra com metas: ao entrar num novo mesociclo de bulk, o FFMI não orienta o teto de superávit recomendado.

**Impacto científico:** Kouri 1995: FFMI natural máximo ~25 para homens. Acima de 23.5, a taxa de ganho de LBM cai — superávit agressivo produz principalmente gordura.

**Solução:**

```typescript
// src/lib/today-store.ts (calcTargets)
if (ffmi > 22 && goal === "bulk") kcalAdjust = 150;
else if (ffmi > 23.5) kcalAdjust = 75;
```

---

## Motor de Mesociclo Automático (Roadmap)

O app detecta que é hora de deload mas não gerencia o mesociclo completo. Proposta:

1. Detectar início de mesociclo (após deload ou início de uso)
2. Planejar semanas de acúmulo progressivo baseado em MRV histórico
3. Detectar automaticamente o pico (ACWR > 1.3 ou overtraining elevado) e recomendar deload
4. Registrar histórico de mesociclos para calibrar o próximo

**Referências:** Israetel/Hoffman "Scientific Principles of Strength Training" 2015; Harries 2015 (JSCR, meta-análise de periodização).

---

## Gaps de Gasto Calórico

O modelo atual usa MET (`estimateTrainingKcal` em `today-store.ts`):

- MET varia por grupo muscular — pernas (7.0) vs bíceps (4.0)
- Fator de RPE ajusta para intensidade percebida (0.85–1.15)
- Duração real da sessão considerada quando `durationSec` está presente

Limitações:

- MET não considera FC real (variação de ±30% entre indivíduos)
- Cardio estimado por nível declarado (leve/mod/int) — sem duração real ou FC
- Sem distinção entre cardio aeróbico (elíptico vs corrida vs natação)
- Passos diários (NEAT) completamente ignorados
