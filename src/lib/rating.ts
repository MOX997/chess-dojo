/** The five round numbers behind every scale in the app: the first screen, the bots and the road map. */
export const LEVELS = [500, 1000, 1500, 2000, 2500] as const;

/** Learning the names and colours of the squares is a first step. Past it, the minutes go to chess itself. */
export const needsBoardDrill = (rating: number): boolean => rating <= 600;

/** Elo arithmetic for games against bots and for puzzles. */
export const expectedScore = (mine: number, theirs: number): number => 1 / (1 + 10 ** ((theirs - mine) / 400));

const FLOOR = 300;
const CEILING = 2800;

export function nextRating(mine: number, theirs: number, score: number, k: number): number {
  const next = mine + k * (score - expectedScore(mine, theirs));
  return Math.round(Math.min(CEILING, Math.max(FLOOR, next)));
}

/** New players settle quickly, then the rating steadies. */
export const gameK = (gamesPlayed: number): number => (gamesPlayed < 15 ? 40 : 20);
export const PUZZLE_K = 24;
