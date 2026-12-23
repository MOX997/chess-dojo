/** The five round numbers behind every scale in the app: the first screen, the bots and the road map. */
export const LEVELS = [500, 1000, 1500, 2000, 2500] as const;

export const nearestLevel = (rating: number): (typeof LEVELS)[number] => LEVELS.reduce((best, n) => (Math.abs(n - rating) < Math.abs(best - rating) ? n : best));

/** Learning the names and colours of the squares is a first step. Past it, the minutes go to chess itself. */
export const needsBoardDrill = (rating: number): boolean => rating <= 600;

/** Elo arithmetic for games against bots and for puzzles. */
export const expectedScore = (mine: number, theirs: number): number => 1 / (1 + 10 ** ((theirs - mine) / 400));

/** What any rating in the app stays within. */
export const RATING_MIN = 300;
export const RATING_MAX = 2800;

export function nextRating(mine: number, theirs: number, score: number, k: number): number {
  const next = mine + k * (score - expectedScore(mine, theirs));
  return Math.round(Math.min(RATING_MAX, Math.max(RATING_MIN, next)));
}

/** New players settle quickly, then the rating steadies. */
export const gameK = (gamesPlayed: number): number => (gamesPlayed < 15 ? 40 : 20);
export const PUZZLE_K = 24;
