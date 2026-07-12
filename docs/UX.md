# AG Pocket — UX e Arquitetura Visual

> Padrões de interface, componentes-base, tokens semânticos e estrutura por tela. Última atualização: v1.0.33.

---

## 1. Filosofia de UX

O AG Pocket é uma **plataforma fisiológica inteligente e integrada**, não um agregado de telas fitness. A UI obedece a três princípios:

1. **Narrativa antes de números.** Cada tela abre com uma frase que resume o estado dominante (Hero/Narrative). Os números entram em seguida como _evidência_, não como conteúdo principal.

2. **Métrica → Interpretação → Decisão.** Toda recomendação segue esse contrato causal (`ConfidenceDot` + `SignalChip` inline em cada recomendação).

3. **Confiança é cidadã de primeira classe.** Toda recomendação ou leitura do modelo carrega um `ConfidenceDot` (alta / média / baixa). O usuário vê o contexto epistêmico da estimativa.

---

## 2. Componentes-base de UI

Localização: `src/components/ui/`

| Componente      | Função                                               |
| --------------- | ---------------------------------------------------- |
| `SignalChip`    | Etiqueta semântica (good/warn/alert/info/neutral)    |
| `ConfidenceDot` | Ponto colorido representando confiança da inferência |
| `MetricBlock`   | Bloco padrão de métrica (label/valor/sub)            |
| `SectionCard`   | Container de seção com título                        |
| `SubTabBar`     | Barra de sub-navegação entre abas de rota            |
| `ChartTooltip`  | Tooltip padrão para gráficos Recharts                |

**Design system efetivamente usado:** `SectionCard`, `MetricBlock`, `ConfidenceDot`, `SignalChip`, `SubTabBar`, `ChartTooltip`. Shadcn real no bundle: só `button`, `dialog`, `input`. O resto das ~50 primitivas shadcn está no projeto mas o Vite faz tree-shake corretamente.

---

## 3. Tokens semânticos de estado

Definidos em `src/styles.css` (`:root`):

| Token           | Cor      | Significado                    |
| --------------- | -------- | ------------------------------ |
| `--state-good`  | verde    | tudo ok / objetivo no plano    |
| `--state-warn`  | âmbar    | atenção / monitorar            |
| `--state-alert` | vermelho | ação necessária                |
| `--state-info`  | azul     | informativo / aguardando dados |

Cada token tem variante `*-bg` (fundo) e `*-bd` (borda).

**Regra obrigatória:** Nunca usar cores brutas (`text-red-500`, `bg-emerald-500`) em componentes — sempre referenciar tokens via `var(--state-*)` ou utilitários Tailwind mapeados para os tokens.

---

## 4. Arquitetura por tela

> Desde v1.0.33, parte do que está listado abaixo é condicional a `profile.experienceLevel` (`useExperienceLevel()`, default `"iniciante"`). Itens marcados **[interm+]** só aparecem em intermediário/avançado; **[avançado]** só em avançado. O que não tem marcação é visível em todos os níveis. Ver tabela completa de mapeamento em `CHANGELOG.md` (v1.0.33).

### `/` — Hoje (Command Center)

Ordem dos blocos (top → bottom):

1. `HeroStatus` — narrativa do estado dominante
2. `TreinoCheckDia` / `TreinoHoje` — ação pendente de treino
3. `Faltam` — check de alimentação (piso/meta/alta)
4. `SugestaoNutricional` — como atingir a proteína do dia
5. `SystemicState` — Readiness + Recovery + Fadiga lado a lado **[interm+]**
6. `CardioStatusCard` — proteção cardiovascular sistêmica **[interm+]**
7. `DecisionPanel` — decisões priorizadas pelo orquestrador **[interm+]**
8. `OvertTrainingRiskCard` **[avançado]**
9. `QualidadeAlimentar` — recap qualitativo
10. `StreakMini` — adesão/motivação

### `/treino` — Operacional

- `TreinoStatusHeader`: sugestão do orquestrador + readiness + fadiga
- Abas (`ALL_TABS`): Hoje, Plano, Volume, Protocolos, Biblioteca, Histórico — a UI filtra essa lista por nível (`useExperienceLevel()`), não reordena
- Iniciante vê só `Hoje, Plano, Biblioteca`; intermediário vê `Hoje, Plano, Volume, Biblioteca, Histórico` **[interm+]**; avançado vê todas, incluindo Protocolos **[avançado]**
- Aba Protocolos nem entra na lista de abas fora do avançado — não é só conteúdo escondido, a aba some

### `/corpo` — Composição e Bem-estar

- Abas (`ALL_CORPO_TABS`): Métricas → Cardio → Bem-estar
- Iniciante perde a aba Cardio (`["Métricas", "Bem-estar"]`) — intermediário e avançado veem as 3
- Métricas: composição, projeções; `RecompositionProbabilityPanel` **[interm+]**; `GraficoAdaptativo` (EWMA) **[avançado]**
- Cardio: `CardioStatusCard`
- Bem-estar: `RecoveryCapacityPanel`

### `/nutricao` — Nutrição

- `ComidaStatusHeader`: delta calórico + proteína + EA (RED-S)
- Sem gating por nível — toda a tela é visível em qualquer experiência

### `/tendencias` — Tendências

Ordem real dos cards (top → bottom):

1. `InsightsBody` ("Insights") **[interm+]**
2. `Alinhamento` ("Sintonia") **[interm+]**
3. `ProjecaoComposicao` ("Composição corporal") **[interm+]**
4. `GraficoAdaptativo` ("Gráficos de Tendências", EWMA) **[avançado]**
5. `AjusteSemanal` ("Ajuste calórico") **[interm+]**
6. `QualityScore` ("Qualidade nutricional") — todos
7. `Consistencia` ("Sequência e aderência") — todos

### `/insights` — Narrativa, não dashboard

- `InsightsNarrative`: leitura unificada do modelo (fase, recomp, deload)
- Cards técnicos abaixo agrupados por domínio
- Rota sem gating por nível (não usa `useExperienceLevel()`) — diferente do card "Insights" dentro de `/tendencias`, que é `!isIniciante`

### `/trajetoria` — Linha do tempo do organismo

- `TrajetoriaTimeline`: Início → Hoje → Meta com progresso e ETA
- Projeções de composição (90d, 180d)
- Rota sem gating por nível

---

## 5. Padrões de telas fullscreen

Telas `fixed inset-0` precisam de dois cuidados distintos:

1. **Cabeçalho** — `paddingTop: max(env(safe-area-inset-top), Xrem)` para respeitar notch/Dynamic Island
2. **Rodapé** — o elemento que toca o fundo (FAB ou barra) aplica `paddingBottom: max(env(safe-area-inset-bottom), Xrem)`; a área de scroll precisa de `paddingBottom` calculado dinamicamente para o conteúdo nunca ficar sob o FAB

**Padrão correto (aplicar em toda nova tela fullscreen):**

- Container `fixed inset-0`: só `paddingTop` — nunca `paddingBottom`
- Barra/FAB fixo no fundo: aplica `paddingBottom: max(env(safe-area-inset-bottom), Xrem)` nesse elemento
- Área de scroll: `paddingBottom: calc(max(env(safe-area-inset-bottom), Xrem) + altura_do_rodapé)` para o último item ser sempre acessível

**Erro clássico a evitar:** `paddingBottom` duplicado — container pai E elemento filho do rodapé ambos aplicando `safe-area-inset-bottom`, dobrando o offset em dispositivos com home bar (iPhone X+, Android gesture nav).

---

## 6. Microinterações

- `animate-fade-in` nos blocos principais ao montar cada rota
- `animate-scale-in` em `DecisionPanel` quando há mudança de recomendação
- Skeletons (`animate-pulse`) em blocos dependentes de dados longitudinais

---

## 7. Acessibilidade

- Botões icon-only têm `aria-label` (Profile, Plus, Remove, etc.)
- Contraste validado nos modos light/dark via tokens semânticos
- Foco visível mantido (sem `outline: none` sem substituição)

---

## 8. Fora do escopo deste documento

- Mudanças no Decision Engine, orquestrador, modelos científicos
- Refactor de `today-store`
- Build Android / Capacitor
