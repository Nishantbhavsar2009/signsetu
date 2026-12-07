// Practice-game rules, kept free of DOM so they can be unit-tested.

export interface GameState {
  pool: string[];
  current: string;
  score: number;
  streak: number;
  bestStreak: number;
  correct: number;
  skipped: number;
  hintUsed: boolean;
}

export const POINTS = { plain: 2, hint: 1 } as const;

export function newGame(pool: string[], rnd: () => number = Math.random): GameState {
  if (pool.length === 0) throw new Error("empty pool");
  return { pool, current: pick(pool, null, rnd), score: 0, streak: 0, bestStreak: 0, correct: 0, skipped: 0, hintUsed: false };
}

/** Random letter from the pool, never the same twice in a row (when the pool allows). */
export function pick(pool: string[], prev: string | null, rnd: () => number = Math.random): string {
  const options = pool.length > 1 && prev ? pool.filter((c) => c !== prev) : pool;
  return options[Math.floor(rnd() * options.length) % options.length];
}

export function hit(s: GameState, rnd: () => number = Math.random): GameState {
  const streak = s.streak + 1;
  return {
    ...s,
    score: s.score + (s.hintUsed ? POINTS.hint : POINTS.plain),
    streak,
    bestStreak: Math.max(s.bestStreak, streak),
    correct: s.correct + 1,
    hintUsed: false,
    current: pick(s.pool, s.current, rnd),
  };
}

export function skip(s: GameState, rnd: () => number = Math.random): GameState {
  return { ...s, streak: 0, skipped: s.skipped + 1, hintUsed: false, current: pick(s.pool, s.current, rnd) };
}

export function useHint(s: GameState): GameState {
  return { ...s, hintUsed: true };
}
