// ============================================================
// Estatística — funções puras para séries temporais de peso.
//
// Refs:
// - Hutchinson D. "Hacker's Diet" (1995): médias suavizadas para
//   filtrar ruído diário (hidratação, glicogênio, intestino).
// - EWMA (Exponentially Weighted Moving Average): RiskMetrics 1996.
//   α=0.1 ≈ janela efetiva de ~19 dias; α=0.25 ≈ ~7 dias.
// - Volatilidade: desvio-padrão dos resíduos (peso − ewma).
// - Retenção hídrica: salto >2σ em ≤72h sugere água, não gordura
//   (Hall 2011, apêndice).
//
// Puro — sem React, sem storage, testável.
// ============================================================

import type { WeightLog } from "@/lib/today-store-types";

// ---------- Tipos ----------

export type TimePoint = { x: number; y: number; date?: string };

export type EwmaPoint = TimePoint & { ewma: number; residual: number };

export type WeightTrendResult = {
  /** kg/semana, slope da série EWMA (não da bruta) */
  kgPerWeek: number;
  /** desvio-padrão dos resíduos (kg) */
  volatility: number;
  /** R² da regressão sobre EWMA (0-1) */
  r2: number;
  /** confiança 0-1 */
  confidence: number;
  confidenceLabel: "baixa" | "média" | "alta";
  n: number;
  windowDays: number;
};

export type WaterRetentionFlag = {
  date: string;
  delta: number;
  zScore: number;
  likelyWater: boolean;
  reason: string;
};

// ---------- Helpers ----------

const DAY_MS = 86_400_000;

function toTimePoints(logs: WeightLog[], lastNDays?: number): TimePoint[] {
  const cutoff = lastNDays ? Date.now() - lastNDays * DAY_MS : 0;
  const recent = logs
    .map((l) => ({
      t: new Date(l.date + "T00:00:00").getTime(),
      y: l.weight,
      date: l.date,
    }))
    .filter((p) => p.t >= cutoff)
    .sort((a, b) => a.t - b.t);
  if (recent.length === 0) return [];
  const t0 = recent[0].t;
  return recent.map((p) => ({ x: (p.t - t0) / DAY_MS, y: p.y, date: p.date }));
}

// ---------- EWMA ----------

/** EWMA sobre série ordenada por tempo. α típico: 0.1–0.3. */
export function ewmaSeries(points: TimePoint[], alpha = 0.1): EwmaPoint[] {
  if (points.length === 0) return [];
  const out: EwmaPoint[] = [];
  let s = points[0].y;
  for (const p of points) {
    s = alpha * p.y + (1 - alpha) * s;
    out.push({ ...p, ewma: s, residual: p.y - s });
  }
  return out;
}

// ---------- Regressão linear ----------

/** Regressão linear simples (mínimos quadrados). x em dias, y na unidade da série. */
export function linearSlope(points: { x: number; y: number }[]): {
  slope: number;
  intercept: number;
} {
  if (points.length < 2) return { slope: 0, intercept: points[0]?.y ?? 0 };
  const n = points.length;
  const sx = points.reduce((a, p) => a + p.x, 0);
  const sy = points.reduce((a, p) => a + p.y, 0);
  const sxx = points.reduce((a, p) => a + p.x * p.x, 0);
  const sxy = points.reduce((a, p) => a + p.x * p.y, 0);
  const denom = n * sxx - sx * sx;
  if (denom === 0) return { slope: 0, intercept: sy / n };
  const slope = (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  return { slope, intercept };
}

function rSquared(points: { x: number; y: number }[], slope: number, intercept: number): number {
  if (points.length < 2) return 0;
  const mean = points.reduce((a, p) => a + p.y, 0) / points.length;
  let ssRes = 0;
  let ssTot = 0;
  for (const p of points) {
    const yhat = slope * p.x + intercept;
    ssRes += (p.y - yhat) ** 2;
    ssTot += (p.y - mean) ** 2;
  }
  if (ssTot === 0) return 0;
  return Math.max(0, Math.min(1, 1 - ssRes / ssTot));
}

// ---------- Volatilidade ----------

export function stdev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, v) => a + v, 0) / values.length;
  const v = values.reduce((a, x) => a + (x - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(v);
}

/** Volatilidade = stdev dos resíduos (peso − ewma), em kg. */
export function volatilityScore(ewma: EwmaPoint[]): number {
  if (ewma.length < 3) return 0;
  return stdev(ewma.map((p) => p.residual));
}

// ---------- Confiança ----------

export function confidenceScore(opts: { n: number; volatility: number; r2: number }): {
  score: number;
  label: "baixa" | "média" | "alta";
} {
  const nScore = Math.min(1, opts.n / 14);
  const volScore = Math.max(0, Math.min(1, 1 - (opts.volatility - 0.3) / 1.2));
  const r2Score = Math.max(0, Math.min(1, opts.r2));
  const score = nScore * 0.3 + volScore * 0.4 + r2Score * 0.3;
  const label = score >= 0.7 ? "alta" : score >= 0.4 ? "média" : "baixa";
  return { score: Math.round(score * 100) / 100, label };
}

// ---------- Tendência robusta ----------

export function weightTrend(logs: WeightLog[], windowDays = 21, alpha = 0.1): WeightTrendResult {
  const pts = toTimePoints(logs, windowDays);
  if (pts.length < 2) {
    return {
      kgPerWeek: 0,
      volatility: 0,
      r2: 0,
      confidence: 0,
      confidenceLabel: "baixa",
      n: pts.length,
      windowDays,
    };
  }
  const ewma = ewmaSeries(pts, alpha);
  const ewmaPts = ewma.map((p) => ({ x: p.x, y: p.ewma }));
  const { slope, intercept } = linearSlope(ewmaPts);
  const r2 = rSquared(ewmaPts, slope, intercept);
  const vol = volatilityScore(ewma);
  const { score, label } = confidenceScore({ n: pts.length, volatility: vol, r2 });
  return {
    kgPerWeek: Math.round(slope * 7 * 100) / 100,
    volatility: Math.round(vol * 100) / 100,
    r2: Math.round(r2 * 100) / 100,
    confidence: score,
    confidenceLabel: label,
    n: pts.length,
    windowDays,
  };
}

// ---------- Banda de confiança ----------

export function confidenceBand(
  ewma: EwmaPoint[],
  k = 1,
): { x: number; date?: string; lower: number; upper: number; mid: number }[] {
  const vol = volatilityScore(ewma);
  return ewma.map((p) => ({
    x: p.x,
    date: p.date,
    mid: p.ewma,
    lower: p.ewma - k * vol,
    upper: p.ewma + k * vol,
  }));
}

// ---------- Detecção de retenção hídrica ----------

export function detectWaterRetention(logs: WeightLog[], windowDays = 28): WaterRetentionFlag[] {
  const pts = toTimePoints(logs, windowDays);
  if (pts.length < 5) return [];
  const ewma = ewmaSeries(pts, 0.1);
  const vol = volatilityScore(ewma);
  if (vol === 0) return [];

  const flags: WaterRetentionFlag[] = [];
  for (let i = 1; i < pts.length; i++) {
    const dt = pts[i].x - pts[i - 1].x;
    if (dt <= 0 || dt > 3) continue;
    const delta = pts[i].y - pts[i - 1].y;
    const z = delta / vol;
    if (Math.abs(z) >= 2 && Math.abs(delta) >= 0.5) {
      flags.push({
        date: pts[i].date ?? "",
        delta: Math.round(delta * 100) / 100,
        zScore: Math.round(z * 100) / 100,
        likelyWater: true,
        reason:
          Math.abs(delta) < 1.2
            ? "Salto > 2σ em <72h — provável variação hídrica."
            : "Salto > 2σ e > 1.2 kg em <72h — fortemente sugestivo de retenção (sal, carbo, ciclo).",
      });
    }
  }
  return flags;
}

// ---------- Conveniência ----------

export function ewmaFromLogs(logs: WeightLog[], windowDays = 90, alpha = 0.1): EwmaPoint[] {
  return ewmaSeries(toTimePoints(logs, windowDays), alpha);
}
