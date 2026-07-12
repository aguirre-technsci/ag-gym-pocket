// Sistema de consistência — streaks por categoria.
//
// Cada categoria devolve quantos dias consecutivos (a partir de hoje,
// retrocedendo) o usuário cumpriu o requisito. Tolerância: dias sem
// dados não quebram o streak se for hoje (em construção).

export type CategoryStreaks = {
  protein: number;
  training: number;
  meals: number;
  water: number;
};

export type DailyFlag = {
  date: string;
  protein: boolean;
  training: boolean;
  meals: boolean;
  water: boolean;
};

function isoDaysBack(n: number): string[] {
  const out: string[] = [];
  const d = new Date();
  for (let i = 0; i < n; i++) {
    out.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    );
    d.setDate(d.getDate() - 1);
  }
  return out;
}

function streakFromFlags(flags: DailyFlag[], key: keyof Omit<DailyFlag, "date">): number {
  // flags em ordem do mais recente p/ mais antigo.
  // Para "training": dias de descanso (false) não quebram o streak —
  // só uma sequência de 3+ dias sem treino interrompe a consistência.
  // IMPORTANTE: a tolerância só vale DENTRO de um streak que já
  // começou (pelo menos 1 dia com flags[i][key]=true visto até aqui).
  // Sem o guard `started`, dias de descanso eram contados como streak
  // mesmo sem nenhum treino real — um usuário/perfil que nunca treinou
  // mostrava "2 dias de sequência" só pela tolerância rodar a vazio.
  const maxRestTolerance = key === "training" ? 2 : 0;
  let streak = 0;
  let restRun = 0;
  let started = false;
  for (let i = 0; i < flags.length; i++) {
    if (flags[i][key]) {
      streak++;
      restRun = 0;
      started = true;
    } else if (i === 0) {
      continue; // hoje pode estar em construção
    } else if (started) {
      restRun++;
      if (restRun > maxRestTolerance) break;
      // Dia de descanso dentro da tolerância, mas só conta como parte
      // do streak se já existe um streak real em andamento.
      streak++;
    } else {
      // Nunca treinou até agora — não há streak pra tolerar descanso.
      break;
    }
  }
  return streak;
}

export function buildDailyFlags(opts: {
  protByDate: Record<string, number>;
  proteinTarget: number;
  trainedDates: Set<string>;
  mealsByDate: Record<string, number>; // nº de refeições registradas
  waterByDate: Record<string, number>;
  waterTarget: number;
  days?: number;
}): DailyFlag[] {
  const dates = isoDaysBack(opts.days ?? 90);
  return dates.map((d) => ({
    date: d,
    protein: (opts.protByDate[d] ?? 0) >= opts.proteinTarget * 0.9,
    training: opts.trainedDates.has(d),
    meals: (opts.mealsByDate[d] ?? 0) >= 3,
    water: (opts.waterByDate[d] ?? 0) >= opts.waterTarget * 0.9,
  }));
}

export function categoryStreaks(flags: DailyFlag[]): CategoryStreaks {
  return {
    protein: streakFromFlags(flags, "protein"),
    training: streakFromFlags(flags, "training"),
    meals: streakFromFlags(flags, "meals"),
    water: streakFromFlags(flags, "water"),
  };
}
