# `src/domain/`

Pure scientific and business logic. **No React, no storage, no UI.**

Every module here takes plain inputs and returns plain outputs so they can
be unit-tested without a browser. Hooks and persistence stay in `src/lib/`
and `src/hooks/`.

## Layout (filled in across Phases 2-4)

- `statistics/` — EWMA, volatility, confidence scores, retention detection.
- `physiology/` — Hall + Forbes, Energy Availability, dynamic energy density.
- `nutrition/` — NOVA classification, ANVISA warnings, satiety, protein distribution, micros.
- `training/` — hard sets, RPE/RIR conversion, e1RM, volume metrics.
- `fatigue/` — systemic fatigue, contextual deload, adaptive volume landmarks.
- `projections/` — weight projections, explainability (`explainAdjustment`, etc.).
- `adherence/` — daily adherence score, streak.
- `events/` — typed event helpers built on top of `lib/events.ts`.
- `shared/` — small reusable utilities (date math, linear regression, etc.).
