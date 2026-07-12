# AG Gym Pocket

App de fitness pessoal offline para Android. Acompanha treino, nutrição, composição corporal e recuperação, e usa um motor de decisão fisiológico baseado em evidência para interpretar tendências — não só registrar números.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## O que é

AG Pocket combina estatística, modelagem e análise de treinamento para interpretar o que os dados registrados significam para o treino, a dieta e a recuperação do dia — não só para exibi-los.

Todo o app roda localmente. Sem backend, sem conta, sem sincronização em nuvem: os dados ficam no dispositivo, em IndexedDB via Dexie, e o APK carrega tudo empacotado.

> Projeto pessoal de uso próprio, publicado como referência de arquitetura. — Issues e forks são bem-vindos.

## Funcionalidades

- **Treino** — planejamento semanal, sessões ao vivo com timer, volume por grupo muscular, MRV dinâmico, e1RM com confiança, catálogo de 98+ exercícios com suporte a GIFs demonstrativos.
- **Nutrição** — TDEE adaptativo, metas calóricas ajustadas por ritmo de mudança de peso, qualidade alimentar.
- **Corpo** — composição corporal (Navy Method), projeções de recomposição, registro de bioimpedância.
- **Recuperação** — readiness e recovery score amortecidos por risco de overtraining, ACWR, deload multi-marcador, RED-S (IOC 2023), tracking opcional de ciclo menstrual.
- **Tendências e insights** — explicabilidade de ajustes, platôs e picos de peso; alinhamento comportamento-objetivo.
- **Motor de decisão** — 20 módulos de domínio puros (sem I/O, sem React) que alimentam um orquestrador central com propagação de confiança e detecção de conflito entre sinais.

Detalhes de cada módulo em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) e os modelos científicos em [`docs/SCIENCE.md`](docs/SCIENCE.md).

## Stack

| Categoria         | Tecnologia                           |
| ----------------- | ------------------------------------ |
| UI                | React 19 + TypeScript 5              |
| Roteamento        | TanStack Router v1 (file-based)      |
| Cache de servidor | TanStack Query v5                    |
| Banco local       | Dexie 4 (IndexedDB)                  |
| Build             | Vite 8                               |
| Mobile            | Capacitor 8 (Android)                |
| Estilização       | Tailwind CSS v4 + shadcn/ui (Radix)  |
| Gráficos          | Recharts                             |

## Como rodar

Pré-requisitos: Node.js 20+ (ou Bun).

```bash
npm install
npm run dev
```

O app sobe em modo dev via Vite. Para gerar o build web:

```bash
npm run build
```

O output vai para `dist/`. Para o build completo do APK Android, veja [`ANDROID-BUILD.md`](ANDROID-BUILD.md) e [`docs/BUILD.md`](docs/BUILD.md).

### Scripts disponíveis

| Comando                 | O que faz                                                 |
| ----------------------- | --------------------------------------------------------- |
| `npm run dev`           | Servidor de desenvolvimento (Vite)                        |
| `npm run build`         | Build de produção em `dist/`                              |
| `npm run build:android` | Build web + preparação + sync + patch do manifest Android |
| `npm run preview`       | Preview local do build de produção                        |
| `npm run lint`          | ESLint                                                    |
| `npm run format`        | Prettier (write)                                          |

## Estrutura do projeto

```
src/
  domain/       20 módulos de regras científicas — puros, sem I/O, sem React
  lib/          store (Dexie), motor de decisão, utilitários
  components/   UI por área (treino, nutrição, corpo, cardio, insights...)
  routes/       telas (file-based routing)
public/
  exercises/    GIFs demonstrativos do catálogo de exercícios
scripts/        automação do build Android (ícones, manifest, preparo)
docs/           documentação técnica detalhada (ver abaixo)
```

## Documentação

| Arquivo                                           | Conteúdo                                                                         |
| ------------------------------------------------- | -------------------------------------------------------------------------------  |
| [`docs/STATE.md`](docs/STATE.md)                  | Estado atual: versão, rotas, componentes removidos, invariantes                  |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)    | Stack, camadas, schema Dexie, os 20 módulos de domínio                           |
| [`docs/SCIENCE.md`](docs/SCIENCE.md)              | Modelos matemáticos e fisiológicos implementados, com referências                |
| [`docs/SCIENCE-AUDIT.md`](docs/SCIENCE-AUDIT.md)  | Gaps científicos identificados e roadmap                                         |
| [`docs/UX.md`](docs/UX.md)                        | Filosofia de UX, tokens semânticos, padrões de tela                              |
| [`docs/BUILD.md`](docs/BUILD.md)                  | Build Android, Capacitor, scripts, pré-requisitos                                |
| [`docs/RULES.md`](docs/RULES.md)                  | Checklist de engenharia para toda atualização                                    |
| [`docs/CHANGELOG.md`](docs/CHANGELOG.md)          | Histórico de versões                                                             |
| [`ANDROID-BUILD.md`](ANDROID-BUILD.md)            | Arquitetura offline e guia manual de build Android                               |

## Licença

MIT — ver [`LICENSE`](LICENSE).
