// ============================================================
// Captura subjetiva de recuperação. Base do Recovery Score.
// Sem wearable: 5 sliders 1-5 + sono em horas + RHR opcional.
// ============================================================

export type WellnessLevel = 1 | 2 | 3 | 4 | 5;

export type DailyWellness = {
  date: string;
  /** Horas totais de sono. */
  sleepHours: number;
  /** Qualidade subjetiva do sono (1 ruim → 5 ótima). */
  sleepQuality: WellnessLevel;
  /** Estresse percebido (1 baixo → 5 alto). */
  stress: WellnessLevel;
  /** Dor muscular (1 nenhuma → 5 severa). */
  soreness: WellnessLevel;
  /** Energia / disposição (1 baixa → 5 alta). */
  energy: WellnessLevel;
  /** Humor (1 ruim → 5 ótimo). Opcional. */
  mood?: WellnessLevel;
  /**
   * Motivação para treinar (1 nenhuma → 5 alta).
   * Sinal indireto de overreaching — queda persistente de motivação é
   * um dos marcadores mais precoces de sobrecarga sistêmica.
   * Ref: Kreher & Schwartz 2012 (overtraining syndrome review).
   */
  motivation?: WellnessLevel;
  /**
   * Apetite (1 sem fome → 5 muito faminto).
   * Redução de apetite é associada a supressão de grelina por fadiga
   * crônica e déficit energético prolongado. Ref: Mountjoy 2023 (RED-S).
   */
  appetite?: WellnessLevel;
  /** Frequência cardíaca de repouso (bpm). Opcional. */
  restingHR?: number;
  /**
   * HRV — RMSSD matinal em ms. Opcional.
   * Fonte: wearable (Garmin, Polar, Samsung Health, Apple Health via Health Connect).
   * Plews 2013 (BJSM): RMSSD é o indicador autonômico mais validado para
   * recuperação de treino. Combinar com RHR para maior robustez (Altini 2021).
   */
  hrv_ms?: number;
};

export const WELLNESS_LABELS = {
  sleepQuality: ["Ruim", "Fraca", "Ok", "Boa", "Ótima"],
  stress: ["Mínimo", "Baixo", "Médio", "Alto", "Severo"],
  soreness: ["Nenhuma", "Leve", "Média", "Forte", "Severa"],
  energy: ["Esgotado", "Baixa", "Ok", "Alta", "Pico"],
  mood: ["Péssimo", "Mau", "Neutro", "Bom", "Ótimo"],
  motivation: ["Nenhuma", "Baixa", "Ok", "Alta", "Máxima"],
  appetite: ["Sem fome", "Pouca", "Normal", "Boa", "Muita fome"],
} as const;
