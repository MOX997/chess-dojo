/**
 * Smart Time-Control & Time-Scramble Awareness:
 * Prevents 1-minute Bullet and 3-minute Blitz time-scramble flags from distorting
 * the Coach Report, Skills Radar, Mistake Bank, and Roadmap gates — while still
 * allowing manual review of every single game.
 */
import type { GameRecord } from '@/db/dojoDb';
import { START_FEN, turnOf } from './chessUtils';

export type GamePace = 'bullet' | 'blitz' | 'rapid';

export const PACE_LABEL: Record<GamePace, string> = {
  bullet: 'بولت',
  blitz: 'بليتز',
  rapid: 'رابيد',
};

/** Parses "180+0" or "600+5" into seconds. Returns null for untimed / daily / unknown formats. */
export function parseTimeControl(tc: string | undefined): { base: number; inc: number } | null {
  if (!tc) return null;
  const clean = tc.trim();
  if (!clean || clean === '-') return null;
  // Daily/correspondence controls like "1/86400" are slow games (treated as untimed/rapid).
  if (clean.includes('/')) return null;
  const [rawBase, rawInc] = clean.split('+').map(Number);
  if (!Number.isFinite(rawBase) || rawBase <= 0) return null;
  return { base: rawBase, inc: Number.isFinite(rawInc) && rawInc > 0 ? rawInc : 0 };
}

/**
 * Classifies a game's pace by estimated 40-move duration (base + 40 * inc):
 *  - < 180s  → bullet (1+0, 1+1, 2+1)
 *  - < 480s  → blitz  (3+0, 3+2, 5+0, 5+3)
 *  - >= 480s or untimed → rapid (8+0, 10+0, 10+5, 15+10, 30+0, untimed training)
 */
export function gamePace(tc: string | undefined): GamePace {
  const parsed = parseTimeControl(tc);
  if (!parsed) return 'rapid';
  const est = parsed.base + parsed.inc * 40;
  if (est < 180) return 'bullet';
  if (est < 480) return 'blitz';
  return 'rapid';
}

export const isSeriousPace = (tc: string | undefined): boolean => gamePace(tc) === 'rapid';

/**
 * Reconstructs seconds remaining on the mover's clock *before* 1-based `ply`.
 * Returns null if the game is untimed or has no per-move clock timestamps.
 */
export function remainingClockSec(
  game: Pick<GameRecord, 'timeControl' | 'moveTimes' | 'playerColor' | 'startFen'>,
  ply: number,
): number | null {
  const parsed = parseTimeControl(game.timeControl);
  if (!parsed || !game.moveTimes.length || ply < 1 || ply > game.moveTimes.length) return null;
  const first = turnOf(game.startFen ?? START_FEN);
  const targetColor = (ply - 1) % 2 === 0 ? first : first === 'w' ? 'b' : 'w';
  let left = parsed.base;
  for (let i = 0; i < ply - 1; i++) {
    const side = i % 2 === 0 ? first : first === 'w' ? 'b' : 'w';
    if (side !== targetColor) continue;
    const spentSec = Math.max(0, (game.moveTimes[i] ?? 0) / 1000);
    left = Math.max(0, left - spentSec + parsed.inc);
  }
  return left;
}

/**
 * True when a blunder at 1-based `ply` happened under acute clock scramble rather than
 * calm chess misunderstanding (so it shouldn't pollute the Mistake Bank or Coach weakness).
 */
export function isTimeScramble(
  game: Pick<GameRecord, 'timeControl' | 'moveTimes' | 'playerColor' | 'startFen'>,
  ply: number,
): boolean {
  const pace = gamePace(game.timeControl);
  if (pace === 'bullet') return true;
  const parsed = parseTimeControl(game.timeControl);
  const left = remainingClockSec(game, ply);
  if (left !== null && parsed) {
    // Under 15s left in blitz, or under 20s left in rapid with small increment = time scramble.
    const threshold = pace === 'blitz' ? 15 : parsed.inc >= 5 ? 12 : 20;
    if (left < threshold) return true;
    // Extremely fast premove/instant impulse (< 1s) in blitz after move 15 is typically a flag scramble.
    const spentMs = game.moveTimes[ply - 1] ?? 0;
    if (pace === 'blitz' && ply > 30 && left < 30 && spentMs <= 1200) return true;
    return false;
  }
  // Without clock data on a 3–5 min blitz game, late-game moves (after move 28) are prone to flag scrambles.
  return pace === 'blitz' && ply > 56;
}

export type DiagnosticPaceMode = 'rapid_only' | 'none';

export interface DiagnosticSelection {
  /** Serious Rapid/Classical/untimed games selected to power Skills, Coach Report, Insights, and Roadmap. */
  games: GameRecord[];
  /** Selected game IDs for fast mistake-card filtering. */
  gameIds: Set<string>;
  /** Always 'rapid_only' when rapid games exist, else 'none'. */
  mode: DiagnosticPaceMode;
  /** Number of Blitz (3–5 min) + Bullet (< 3 min) games excluded so fast scrambles NEVER distort diagnosis. */
  excludedFastCount: number;
  /** Always 0: Blitz games are strictly kept out of Coach diagnosis. */
  blitzCount: number;
  /** Number of serious Rapid / untimed games in the selection. */
  rapidCount: number;
}

/**
 * Strictly selects serious Rapid/Classical (>= 8 min) and calm untimed training games for
 * coaching diagnosis. 3-minute Blitz and 1-minute Bullet games are ALWAYS excluded so clock
 * scrambles and premove flags never give false Coach Report / Skills / Roadmap results.
 */
export function selectDiagnosticGames(
  all: readonly GameRecord[],
  opts: { minPlies?: number; includeEndgames?: boolean } = {},
): DiagnosticSelection {
  const minPlies = opts.minPlies ?? 10;
  const eligible = all
    .filter((g) => !g.deletedAt && g.analysis && (opts.includeEndgames || g.source !== 'endgame') && g.sans.length >= minPlies)
    .sort((a, b) => b.createdAt - a.createdAt);

  const rapid: GameRecord[] = [];
  let excludedFastCount = 0;

  for (const g of eligible) {
    if (gamePace(g.timeControl) === 'rapid') rapid.push(g);
    else excludedFastCount++;
  }

  return {
    games: rapid,
    gameIds: new Set(rapid.map((g) => g.id)),
    mode: rapid.length > 0 ? 'rapid_only' : 'none',
    excludedFastCount,
    blitzCount: 0,
    rapidCount: rapid.length,
  };
}
