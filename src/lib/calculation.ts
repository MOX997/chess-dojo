import { Chess } from 'chess.js';
import { dayId, db } from '@/db/dojoDb';
import { fenAfter, hangingPieces, moveUci, toUci, turnOf, type Color } from './chessUtils';
import { carry } from './carry';
import { activePlayer, scoped } from './players';
import { loadPuzzles, pickPuzzle, seeded, type Puzzle } from './puzzles';
import { startOfDay } from './srs';

/* ------------------------------------------------------------------ */
/* Blind-Ahead Visualization (calculate 1-2 moves without moving pieces) */
/* ------------------------------------------------------------------ */

export interface VisualizationTask {
  puzzle: Puzzle;
  /** The static position shown on the board (after opponent's setup move). */
  shownFen: string;
  /** Moves the player must visualize in their head (2 plies: player's first move + opponent's reply). */
  visualMoves: { uci: string; san: string; from: string; to: string }[];
  /** The true position after the visualized moves. */
  targetFen: string;
  /** Side to move at targetFen (same as solver side). */
  side: Color;
  /** Exact UCI answer required at targetFen. */
  answerUci: string;
  answerSan: string;
  /** All positions along the full sequence for post-answer playback. */
  fens: string[];
  /** Four plausible legal choices from targetFen (including the correct one) for optional choice-mode. */
  choices: { uci: string; san: string }[];
}

/**
 * Turns any multi-move puzzle (at least 4 plies: setup + solver1 + reply1 + solver2)
 * into a pure visualization drill: the board stays frozen at the start while the player
 * mentally visualizes 2 plies (or 4 plies at higher depth) and finds the follow-up move!
 */
export function buildVisualizationTask(puzzle: Puzzle, depthPlies: 2 | 4 = 2): VisualizationTask | null {
  const needed = 1 + depthPlies + 1;
  if (puzzle.moves.length < needed) return null;

  const chess = new Chess(puzzle.fen);
  const setup = moveUci(chess, puzzle.moves[0]);
  if (!setup) return null;
  const shownFen = chess.fen();
  const fens = [shownFen];

  const visualMoves: VisualizationTask['visualMoves'] = [];
  for (let i = 1; i <= depthPlies; i++) {
    const m = moveUci(chess, puzzle.moves[i]);
    if (!m) return null;
    visualMoves.push({ uci: puzzle.moves[i], san: m.san, from: m.from, to: m.to });
    fens.push(chess.fen());
  }

  const targetFen = chess.fen();
  const side = turnOf(targetFen);
  const answerUci = puzzle.moves[1 + depthPlies];
  const legal = chess.moves({ verbose: true });
  const answerMove = legal.find((m) => toUci(m) === answerUci);
  if (!answerMove) return null;

  const afterAns = new Chess(targetFen);
  if (!moveUci(afterAns, answerUci)) return null;
  fens.push(afterAns.fen());

  // Build 3 tempting distractors (checks/captures first, then other legal moves) for optional quick-pick.
  // A second mate is as good as the first, so it is never offered as a wrong choice.
  const distractors = legal
    .filter((m) => toUci(m) !== answerUci && !m.san.includes('#'))
    .sort((a, b) => {
      const score = (x: typeof a) => (x.san.includes('+') ? 3 : x.captured ? 2 : 1);
      return score(b) - score(a);
    })
    .slice(0, 3)
    .map((m) => ({ uci: toUci(m), san: m.san }));

  // Stable deterministic shuffle based on puzzle id
  const choices = [{ uci: answerUci, san: answerMove.san }, ...distractors].sort((a, b) =>
    hashStr(puzzle.id + a.uci) - hashStr(puzzle.id + b.uci),
  );

  return {
    puzzle,
    shownFen,
    visualMoves,
    targetFen,
    side,
    answerUci,
    answerSan: answerMove.san,
    fens,
    choices,
  };
}

/** The move of the solution, or another move that mates just as well. */
export function solvesVisualization(task: Pick<VisualizationTask, 'targetFen' | 'answerUci' | 'answerSan'>, uci: string): boolean {
  if (uci.slice(0, 4) === task.answerUci.slice(0, 4)) return true;
  if (!task.answerSan.includes('#')) return false;
  const chess = new Chess(task.targetFen);
  return Boolean(moveUci(chess, uci.length === 4 ? withPromotion(chess, uci) : uci)) && chess.isCheckmate();
}

/** Two taps on the board name no piece for a promotion; it is a queen. */
const withPromotion = (chess: Chess, uci: string): string => {
  const needs = chess.moves({ verbose: true }).some((m) => m.promotion && toUci(m).startsWith(uci));
  return needs ? `${uci}q` : uci;
};

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function pickVisualizationTask(
  puzzles: readonly Puzzle[],
  targetRating: number,
  exclude: ReadonlySet<string>,
  depthPlies: 2 | 4 = 2,
  random?: () => number,
): VisualizationTask | null {
  const minMoves = 1 + depthPlies + 1;
  const eligible = puzzles.filter((p) => p.moves.length >= minMoves);
  const picked = pickPuzzle(eligible, { target: targetRating, exclude, weights: {} }, random);
  return picked ? buildVisualizationTask(picked, depthPlies) : null;
}

export const calculationDepth = (rating: number): 2 | 4 => (rating >= 1800 ? 4 : 2);

/** The exercise that waits now, so the home page shows the very position that opens. */
export async function visualizationInWaiting(rating: number, tacticsRating: number, now = Date.now()): Promise<VisualizationTask | null> {
  const [list, rows] = await Promise.all([loadPuzzles(), db.progressRecords.where('kind').equals('calculation').toArray()]);
  const today = rows.filter((r) => r.at >= startOfDay(now)).length;
  const seen = new Set(rows.sort((a, b) => b.at - a.at).slice(0, 250).map((r) => r.ref ?? ''));
  return pickVisualizationTask(list, tacticsRating, seen, calculationDepth(rating), seeded(`calculation:${dayId(now)}:${today}`));
}

/* ------------------------------------------------------------------ */
/* Candidate moves                                                     */
/* ------------------------------------------------------------------ */

/** The position the player has to solve, when one of their own pieces is under attack in it. */
export function underAttack(puzzle: Puzzle): string | null {
  const fen = fenAfter(puzzle.fen, puzzle.moves[0]);
  return fen && hangingPieces(fen, turnOf(fen), 200).length ? fen : null;
}

/** A position that needs a full calculation. With `threatened`, one of the player's own pieces is attacked in it. */
export function pickCandidatePuzzle(puzzles: readonly Puzzle[], target: number, seen: ReadonlySet<string>, threatened: boolean, random: () => number = Math.random): Puzzle | null {
  const long = puzzles.filter((p) => p.moves.length >= 4);
  const exclude = new Set(seen);
  // About every third position fits, so a few looks are enough and nothing has to be prepared.
  for (let i = 0; i < 40; i++) {
    const puzzle = pickPuzzle(long, { target, exclude, weights: {} }, random);
    if (!puzzle || !threatened || underAttack(puzzle)) return puzzle;
    exclude.add(puzzle.id);
  }
  return pickPuzzle(long, { target, exclude: seen, weights: {} }, random);
}

/** What waits today for a player who answers threats badly: the same position on the home page and in the drill. */
export async function threatInWaiting(tacticsRating: number, now = Date.now()): Promise<{ puzzle: Puzzle; fen: string } | null> {
  const [list, rows] = await Promise.all([loadPuzzles(), db.progressRecords.where('kind').equals('calculation').toArray()]);
  const seen = new Set(rows.sort((a, b) => b.at - a.at).slice(0, 250).map((r) => r.ref ?? ''));
  const today = rows.filter((r) => r.at >= startOfDay(now)).length;
  const puzzle = pickCandidatePuzzle(list, tacticsRating + 40, seen, true, seeded(`threat:${dayId(now)}:${today}`));
  const fen = puzzle && underAttack(puzzle);
  return puzzle && fen ? { puzzle, fen } : null;
}

/* ------------------------------------------------------------------ */
/* Woodpecker Method: fixed puzzle set repeated across faster cycles   */
/* ------------------------------------------------------------------ */

export interface WoodpeckerCycleStat {
  cycle: number;
  correct: number;
  total: number;
  durationSec: number;
  finishedAt: number;
}

export interface WoodpeckerState {
  id: string;
  createdAt: number;
  targetRating: number;
  puzzleIds: string[];
  cycle: number;
  index: number;
  correctInCycle: number;
  /** The puzzle at `index` is solved and counted, and the player has not moved on yet. */
  answered?: boolean;
  elapsedSec: number;
  history: WoodpeckerCycleStat[];
}

const wpKey = () => scoped('woodpecker-set', activePlayer());

export function readWoodpecker(): WoodpeckerState | null {
  try {
    const raw = localStorage.getItem(wpKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WoodpeckerState;
    if (!Array.isArray(parsed.puzzleIds) || parsed.puzzleIds.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** The clock alone is not worth sending to the other devices; a new puzzle, cycle or set is. */
let carriedAt: string | null = null;

export function saveWoodpecker(state: WoodpeckerState | null): void {
  try {
    if (!state) localStorage.removeItem(wpKey());
    else localStorage.setItem(wpKey(), JSON.stringify(state));
  } catch {
    /* Storage full or unavailable. */
  }
  const place = state ? `${state.id}:${state.cycle}:${state.index}:${state.answered ?? ''}` : '';
  if (place === carriedAt) return;
  carriedAt = place;
  void carry('woodpecker-set', state).catch(() => undefined);
}

/** Moves to the next puzzle, or closes the cycle after the last one and opens the following cycle. */
export function advanceWoodpecker(state: WoodpeckerState, elapsedSec: number, now = Date.now()): { state: WoodpeckerState; finished: WoodpeckerCycleStat | null } {
  if (state.index + 1 < state.puzzleIds.length) return { state: { ...state, index: state.index + 1, answered: false, elapsedSec }, finished: null };
  const finished = { cycle: state.cycle, correct: state.correctInCycle, total: state.puzzleIds.length, durationSec: elapsedSec, finishedAt: now };
  return {
    state: { ...state, cycle: state.cycle + 1, index: 0, correctInCycle: 0, answered: false, elapsedSec: 0, history: [...state.history, finished] },
    finished,
  };
}

/** Drops puzzles that left the collection since the set was made, and keeps the player's place in it. */
export function withKnownPuzzles(state: WoodpeckerState | null, puzzles: readonly Pick<Puzzle, 'id'>[]): WoodpeckerState | null {
  if (!state) return null;
  const known = new Set(puzzles.map((p) => p.id));
  const puzzleIds = state.puzzleIds.filter((id) => known.has(id));
  if (puzzleIds.length === state.puzzleIds.length && state.index < puzzleIds.length) return state;
  if (!puzzleIds.length) return null;
  const index = state.puzzleIds.slice(0, state.index).filter((id) => known.has(id)).length;
  const here = known.has(state.puzzleIds[state.index]);
  return { ...state, puzzleIds, index: Math.min(index, puzzleIds.length - 1), correctInCycle: Math.min(state.correctInCycle, index), answered: here && state.answered };
}

/** Builds a fresh Woodpecker set of `size` puzzles slightly below to slightly above player's rating. */
export function createWoodpeckerSet(puzzles: readonly Puzzle[], targetRating: number, size: 12 | 20 | 30 = 20): WoodpeckerState {
  // Ideal Woodpecker difficulty: around player's rating - 150 to + 100 for deep pattern imprinting.
  const center = Math.max(550, targetRating - 50);
  const sorted = [...puzzles]
    .sort((a, b) => Math.abs(a.rating - center) - Math.abs(b.rating - center))
    .slice(0, Math.min(puzzles.length, size * 3));

  // Spread across motifs cleanly
  const chosen: Puzzle[] = [];
  const used = new Set<string>();
  let pass = 0;
  while (chosen.length < size && chosen.length < sorted.length) {
    const byMotif = new Set<string>();
    for (const p of sorted) {
      if (used.has(p.id)) continue;
      const m = p.motifs[0] ?? 'other';
      if (pass === 0 && byMotif.has(m)) continue;
      byMotif.add(m);
      used.add(p.id);
      chosen.push(p);
      if (chosen.length >= size) break;
    }
    pass++;
  }
  chosen.sort((a, b) => a.rating - b.rating);

  const state: WoodpeckerState = {
    id: `wp-${Date.now().toString(36)}`,
    createdAt: Date.now(),
    targetRating,
    puzzleIds: chosen.map((p) => p.id),
    cycle: 1,
    index: 0,
    correctInCycle: 0,
    elapsedSec: 0,
    history: [],
  };
  saveWoodpecker(state);
  return state;
}
