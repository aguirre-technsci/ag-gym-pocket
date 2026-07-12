# AG Pocket — Fundamentação Científica e Modelos Matemáticos

> Este documento descreve os modelos fisiológicos, estatísticos e comportamentais utilizados no AG Pocket. Para lacunas científicas identificadas e roadmap de implementação, ver `SCIENCE-AUDIT.md`.

---

## 1. Introdução

O AG Pocket utiliza modelos fisioógicos, estatísticos e comportamentais para estimar tendências relacionadas a composição corporal, gasto energético, recuperação, desempenho, fadiga e adesão comportamental.

O sistema prioriza modelos cientificamente consolidados e heurísticas contemporâneas utilizadas em fisiologia do exercício e nutrição esportiva. A proposta não é diagnóstico clínico, mas suporte contextual à tomada de decisão.

---

## 2. Energia e Metabolismo

### Taxa Metabólica Basal — Mifflin-St Jeor (1990)

A equação mais validada para estimativa de BMR em populações não-atléticas:

**Homens:** `BMR = 10W + 6.25H − 5A + 5`  
**Mulheres:** `BMR = 10W + 6.25H − 5A − 161`

Onde W = peso (kg), H = altura (cm), A = idade (anos).

Aplicações: estimativa energética inicial, cálculo de TDEE, projeções fisiológicas.

### TDEE Adaptativo

O TDEE observado é calculado via regressão peso × ingestão calórica ao longo do tempo (`src/domain/physiology/adaptiveTDEE.ts`). Isso permite individualização — o TDEE declarado é um ponto de partida; o TDEE real emerge do comportamento observado.

### Disponibilidade Energética (EA) — RED-S / IOC 2023

```
EA = (EI − EEE) / FFM
```

Onde EI = ingestão energética, EEE = exercício, FFM = massa livre de gordura.

Faixas (Loucks 2003, IOC Consensus 2023):

- EA ≥ 45 kcal/kg LBM/dia — adequada
- EA 30–45 — subótima
- EA < 30 — comprometimento funcional (RED-S)
- EA < 25 — crítica

O app alerta quando EA < 30 e bloqueia progressão quando EA < 25. Ver `src/domain/physiology/redS.ts`.

---

## 3. Composição Corporal

### Massa Livre de Gordura — Equação de Boer

**Homens:** `LBM = 0.407W + 0.267H − 19.2`  
**Mulheres:** `LBM = 0.252W + 0.473H − 48.3`

Aplicações: estimativa de composição, cálculo proteico, modelagem energética.

### Estimativa de % Gordura — Método Navy (Hodgdon 1984)

Correlação r=0.90 com DEXA em populações de fitness.

```
%BF_M = 86.01 × log10(cintura − pescoço) − 70.04 × log10(altura) + 36.76
%BF_F = 163.205 × log10(cintura + quadril − pescoço) − 97.684 × log10(altura) − 78.387
```

Ver `src/domain/composition/navyMethod.ts`.

### Risco Cardiometabólico — WHR e WHtR

WHtR > 0.5 é preditor independente de risco cardiovascular (Browning 2010, meta-análise n>300k).

Thresholds:

- < 0.4 — muito magro
- 0.4–0.5 — saudável
- > 0.5 — risco elevado
- > 0.6 — risco muito elevado

### Classificação de Fase Corporal

O `phaseClassifier` classifica fase corporal (cut / manter / bulk / recomp) baseado em tendência de peso + ingestão. Recomposição corporal — perda de gordura + ganho de músculo simultâneos — é detectada cruzando peso + circunferências (Barakat 2020).

### FFMI

Índice de Massa Livre de Gordura. Limite natural: ~25 para homens (Kouri 1995). Acima de FFMI 22, o superávit agressivo produz principalmente gordura — o app reduz o ajuste calórico automaticamente.

---

## 4. Tendência de Peso

### EWMA — Exponential Weighted Moving Average

```
S_t = α × X_t + (1 − α) × S_{t−1}
```

Onde X_t = peso observado, S_t = tendência suavizada, α = fator de suavização.

Objetivos: detectar retenção hídrica, reduzir variabilidade diária, melhorar projeções.

Ver `src/domain/statistics/index.ts`.

---

## 5. Treinamento

### e1RM — Epley

```
e1RM = W × (1 + R/30)
```

Onde W = carga utilizada, R = repetições executadas.

O app também suporta Brzycki e Lombardi como alternativas. Ver `src/domain/training/index.ts`.

### Confiança do e1RM

`e1rmConfidence.ts` calcula a confiança da estimativa baseado em amostras e variância histórica. Estimativas com poucas séries ou alta variância recebem confiança reduzida.

### Landmarks de Volume — MEV / MAV / MRV

Baseados na literatura de hipertrofia (Israetel/Helms):

| Métrica | Significado               |
| ------- | ------------------------- |
| MEV     | Mínimo Volume Efetivo     |
| MAV     | Volume Adaptativo Máximo  |
| MRV     | Máximo Volume Recuperável |

### MRV Dinâmico

O `dynamicMRV` ajusta o MRV por recuperação, histórico, fase corporal e disponibilidade energética. Não é threshold fixo — é individualizado. Ver `src/domain/training/dynamicMRV.ts`.

### ERS — Effective Reps Score

Quantifica o estímulo efetivo de cada série com base no RIR (Reps in Reserve). Séries com RIR alto penalizam o score. Ver `src/domain/training/effectiveReps.ts`.

### SFR — Stimulus:Fatigue Ratio

Relação estímulo/fadiga por sessão. Exibido ao finalizar o treino em `LiveSession.tsx`.

### sRPE — Session RPE (Foster 1998, 2001)

```
sRPE = RPE_médio_sessão × duração_minutos
```

Indicador de Carga Interna mais robusto que Volume Load para monitoramento de fadiga. Validado com r=0.89 vs medidas fisiológicas (Foster 2001, JSCR).

**Estado v1.0.20:** calculado em `LiveSession.tsx` e salvo em `DailyActivity.sRPE`. Exibido no resumo pós-treino. Ainda não consumido por `fatigue/index.ts` nem `recovery/adaptiveRecoveryScore.ts` — ver `SCIENCE-AUDIT.md` item 2.4.

### Intensidade — RPE e RIR

O sistema usa o modelo de Helms et al. (2018) de periodização baseada em RPE. RIR é coletado por série e convertido para RPE quando necessário.

### Carga Efetiva em Exercícios de Peso Corporal

**Adicionado v1.0.59.** Exercícios de peso corporal (barra fixa, paralelas, flexões) não movimentam um peso "zero" — movimentam uma fração (ou a totalidade) da massa corporal do usuário. Tratar `carga = 0` para esses exercícios subestima sistematicamente volume, e1RM e progressão de força.

```
effectiveLoad = bodyWeight × bodyWeightFactor + offset
```

Onde `offset` é o peso extra (positivo, ex: colete/cinto/halter) ou a assistência (negativo, ex: elástico/máquina assistida) digitado pelo usuário. `bodyWeightFactor` aproxima a fração do peso corporal de fato sustentada pela articulação principal — nem todo exercício "sem peso" move 100% da massa: numa flexão parte do peso é sustentada pelos pés, numa barra fixa/paralelas o corpo todo é suspenso (Lockie et al. 2017; tabelas ExRx.net de equivalência de exercícios de peso corporal).

| Exercício                                                       | Fator | Observação                                                  |
| --------------------------------------------------------------- | ----- | ----------------------------------------------------------- |
| Barra fixa, Paralelas                                           | 1.00  | Corpo todo suspenso                                         |
| Flexão (padrão, diamante, palmas, fechada, lateral, unilateral) | 0.64  | ~36% do peso sustentado pelos pés                           |
| Flexão declinado                                                | 0.70  | Pés elevados deslocam mais peso para os braços (Ebben 2011) |
| Flexão de joelhos                                               | 0.49  | Variação assistida por natureza — menor braço de momento    |

**Implementação:** `effectiveLoad`/`offsetFromLoad` em `src/domain/training/bodyweightLoad.ts`. A conversão acontece uma única vez, na captura do dado (UI de série), **não** dentro do domínio derivado: `carga` salva em `PlannedExercise`/`SessionEntry`/`SerieLog` é sempre a carga efetiva já resolvida — ACWR, e1RM, volume e kcal continuam consumindo `carga` exatamente como antes, sem precisar saber que o exercício é de peso corporal. A UI deriva o offset/peso extra de volta a partir da carga efetiva salva (`offsetFromLoad`) para exibição e edição — não há campo de schema duplicado para isso.

Catálogo: `Exercise.usesBodyWeight`, `Exercise.bodyWeightFactor`, `Exercise.supportsAddedWeight`, `Exercise.supportsAssistance` em `today-store-types.ts`. Hoje aplicado a `e8`, `e27`, `e75`, `e77`, `e80`, `e83`, `e85`, `e87`, `e92`, `e97`. Exercícios de core/isométricos com `equipment: "Peso corporal"` (abdominais, prancha, elevação de pernas) **não** receberam os flags — não há peso extra padrão para esses no app hoje, então o comportamento deles não muda.

**Limitação conhecida:** os fatores de 0.64/0.70/0.49 são aproximações da literatura geral, não medidos individualmente — variam com proporção de membros, ângulo do tronco e técnica. Tratá-los como ponto de partida razoável, não como medida biomecânica precisa por usuário.

---

## 6. Recuperação

### Recovery Score

Composição heurística multivariada baseada em sono, estresse, dor, percepção subjetiva, fadiga acumulada e tendência de desempenho.

O sistema usa **blend 45% relativo / 55% absoluto** — não voltar para `normalizeByBaseline` puro (invariante).

### Readiness Score

Pesos: recovery/força/ACWR = 70/20/10. Calculado via `adaptiveReadinessScore` com propagação de confiança.

### ACWR — Acute:Chronic Workload Ratio (Gabbett 2016)

```
ACWR = Carga_Aguda_EWMA_7d / Carga_Crônica_EWMA_28d
```

Zona segura: 0.8–1.3. Razões > 1.5 aumentam risco de lesão em ~2× (Hulin 2016).

Ver `src/domain/fatigue/acwr.ts`. Flageia `insufficientHistory` quando < 21 dias.

### HRV (planejado)

HRV RMSSD é o indicador autonômico mais validado para recuperação de treino (Plews 2013, Kiviniemi 2010). O app suporta apenas RHR por enquanto — integração com Health Connect está no roadmap. Ver `SCIENCE-AUDIT.md` item 2.8.

---

## 7. Nutrição

### Proteína Dinâmica por Objetivo

Faixas base (Morton 2018, BJSM meta-análise):

- Cut: 2.3–2.6 g/kg LBM
- Manutenção: 1.6–2.0 g/kg LBM
- Bulk: 1.8–2.2 g/kg LBM

O alvo ajusta com volume semanal de treino (+0.1 g/kg em MEV-MAV, +0.2 g/kg em MAV-MRV) e com Recovery Score < 60 (+0.2 g/kg LBM por maior catabolismo em estado de fadiga).

### Distribuição de Proteína ao Longo do Dia

Areta 2013 (J Physiol): distribuir proteína em 4 doses de ~20g maximiza síntese proteica muscular. Threshold por refeição: 0.4 g/kg de peso corporal.

O `proteinDistributionScore()` está implementado em `domain/nutrition/index.ts` e exibido em `SugestaoNutricional.tsx`.

---

## 8. Sono

Sono coletado via `sleepHours` + `sleepQuality` (1–5) e integrado no RecoveryScore.

Sleep Score proposto (Chaput 2020, Watson 2017):

- 40% × (horas/8)
- 30% × qualidade
- 20% × regularidade
- 10% × consistência de horário

Atletas precisam de 8–9h (Watson 2017). Memória motora consolida durante sono (Walker 2017).

---

## 9. Considerações estatísticas

O projeto evita decisões binárias baseadas em medidas isoladas. As análises priorizam séries temporais, tendência, contexto longitudinal, interpretação probabilística e mitigação de ruído fisiológico.

---

## 10. Referências

- Ainsworth BE et al. (2011). Compendium of Physical Activities. Med Sci Sports Exerc.
- Altini M et al. (2021). Heart Rate Variability and Performance. Front Physiol.
- Areta JL et al. (2013). Protein distribution optimizes MPS. J Physiol.
- Barakat CI et al. (2020). Body recomposition. JSCR.
- Bellenger CR et al. (2016). HRV and performance. Sports Med.
- Browning LM et al. (2010). WHtR as screening tool. Obes Rev.
- Chaput JP et al. (2020). Sleep regularity and health. Sleep Med Rev.
- Forbes GB. (1987). Lean body mass–body fat interrelationships. Nutr Rev.
- Foster C. (1998, 2001). Monitoring training in athletes. Med Sci Sports Exerc / JSCR.
- Frankenfield D. (2005). Comparison of predictive BMR equations. JADA.
- Gabbett TJ. (2016). Training-injury prevention paradox. BJSM.
- Hall KD et al. (2011). Dynamics of human body weight change. Lancet.
- Helms ER et al. (2014–2024). Dietary protein recommendations for bodybuilders. JISSN.
- Helms ER et al. (2018). RPE-based periodization. JSCR.
- Hodgdon JA, Beckett MB. (1984). Prediction of body fat by circumference. USN.
- Hulin BT et al. (2016). Spikes in workload and injury risk. BJSM.
- IOC Consensus Statement. (2023). RED-S. Mountjoy ML et al. BJSM.
- Israetel M, Hoffman J, Case C. (2015). Scientific Principles of Strength Training.
- Kellmann M et al. (2018). Recovery and Performance in Sport. Human Kinetics.
- Kiviniemi AM et al. (2010). HRV-guided aerobic training. EJAP.
- Kouri EM et al. (1995). Fat-free mass index in users/nonusers of anabolic steroids. Clin J Sport Med.
- Loucks AB. (2003). Energy availability and amenorrhea. Annu Rev Nutr.
- Mifflin MD et al. (1990). A new predictive equation for resting energy expenditure. JADA.
- Morton RW et al. (2018). A systematic review and meta-analysis of protein supplementation. BJSM.
- Mountjoy M et al. (2023). IOC consensus on RED-S. BJSM.
- Phillips SM, Van Loon LJC. (2011). Dietary protein for athletes. J Sports Sci.
- Plews DJ et al. (2013). HRV and training status. Int J Sports Physiol Perform.
- Ralston GW et al. (2017). Weekly training frequency effects on strength and hypertrophy. Sports Med.
- Schoenfeld BJ. (2010). The mechanisms of muscle hypertrophy. JSCR.
- Schoenfeld BJ, Grgic J. (2018). Protein timing and distribution. JISSN.
- Schoenfeld BJ et al. (2016). Rest interval length effects on hypertrophy. JSCR.
- Stokes T et al. (2018). Recent perspectives on dietary protein with exercise. Nutrients.
- Watson AM. (2017). Sleep and athletic performance. Curr Sports Med Rep.
- Willardson JM. (2008). Rest interval length and training program design. JSCR.
- Witard OC et al. (2014). Myofibrillar muscle protein synthesis with whey protein. Am J Clin Nutr.
- Woolcott OOB, Bergman RN. (2018). Relative fat mass as estimator of whole-body fat percentage. Sci Rep.
