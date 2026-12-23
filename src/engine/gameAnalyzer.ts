import type { Leaks } from '@/lib/leaks';
import { Chess } from 'chess.js';
import {
  hangingPieces,
  moveUci,
  naturalEnd,
  other,
  parseUci,
  phaseOf,
  PIECE_VALUE,
  START_FEN,
  startMoveNumber,
  toUci,
  turnOf,
  uciToSan,
  type Color,
  type Phase,
} from '@/lib/chessUtils';
import { clampCp, moveAccuracy, toWhite, winPct, type PositionEval, type Score } from './evaluation';
import { loadOpeningNames, lookupOpening, type OpeningName } from './openingBook';
import type { EngineLine, UciEngine } from './uci';

export type MoveBadge =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface StoredLine extends Score {
  pv: string[];
}

export interface AnalyzedMove {
  /** 1 for the first move of the game. */
  ply: number;
  color: Color;
  san: string;
  uci: string;
  /** Position before the move. */
  fen: string;
  /** Up to three engine lines from the position before the move, scored for the mover. */
  lines: StoredLine[];
  /** The opponent's best answer, scored for the opponent. */
  reply: StoredLine | null;
  bestUci: string;
  bestSan: string;
  /** White's view. */
  evalBefore: PositionEval;
  evalAfter: PositionEval;
  /** Mover's winning chances, 0–100. */
  winBefore: number;
  winAfter: number;
  /** Winning chances given away. */
  loss: number;
  cpl: number;
  accuracy: number;
  badge: MoveBadge;
  phase: Phase;
}

export interface SideSummary {
  accuracy: number;
  acpl: number;
  estimatedElo: number;
  badges: Record<MoveBadge, number>;
  phases: Partial<Record<Phase, { accuracy: number; moves: number }>>;
  /** Serious mistakes by habit, and the best winning chance this side held. Added by lib/leaks.ts. */
  leaks?: Leaks;
  held?: number;
}

export interface GameAnalysis {
  version: 1;
  depth: number;
  at: number;
  startFen: string;
  finalFen: string;
  moves: AnalyzedMove[];
  white: SideSummary;
  black: SideSummary;
  opening: OpeningName | null;
  /** Plies of the player's two or three most expensive decisions. */
  critical: number[];
}

/* ------------------------------------------------------------------ */
/* Pure arithmetic (unit-tested)                                       */
/* ------------------------------------------------------------------ */

const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function deviation(xs: readonly number[]): number {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
}

/** How sharp the game was around each move. `wins` is White's win chance for every position. */
export function moveWeights(wins: readonly number[]): number[] {
  const count = wins.length - 1;
  if (count < 1) return [];
  const size = Math.max(2, Math.min(8, Math.floor(count / 10)));
  const windows: number[][] = [];
  for (let i = 0; i < Math.min(size, wins.length) - 2; i++) windows.push(wins.slice(0, size));
  for (let i = 0; i + size <= wins.length; i++) windows.push(wins.slice(i, i + size));
  const weights = windows.map((w) => Math.max(0.5, Math.min(12, deviation(w))));
  return Array.from({ length: count }, (_, i) => weights[Math.min(i, weights.length - 1)]);
}

/**
 * Accuracy of a set of moves: volatile stretches weigh more, and the harmonic mean keeps one
 * terrible move from hiding behind many easy ones.
 */
export function accuracyOf(rows: readonly { accuracy: number; weight: number }[]): number {
  if (!rows.length) return 0;
  const total = rows.reduce((s, r) => s + r.weight, 0);
  const weighted = rows.reduce((s, r) => s + r.accuracy * r.weight, 0) / total;
  const harmonic = rows.length / rows.reduce((s, r) => s + 1 / Math.max(1, r.accuracy), 0);
  return (weighted + harmonic) / 2;
}

/** Accuracy per side straight from the win chances, starting with the initial position. */
export function gameAccuracy(wins: readonly number[], firstColor: Color): Record<Color, number> {
  const weights = moveWeights(wins);
  const bySide: Record<Color, { accuracy: number; weight: number }[]> = { w: [], b: [] };
  weights.forEach((weight, i) => {
    const color: Color = i % 2 === 0 ? firstColor : other(firstColor);
    const before = color === 'w' ? wins[i] : 100 - wins[i];
    const after = color === 'w' ? wins[i + 1] : 100 - wins[i + 1];
    bySide[color].push({ accuracy: moveAccuracy(before, after), weight });
  });
  return { w: accuracyOf(bySide.w), b: accuracyOf(bySide.b) };
}

/** Rough performance estimate from average centipawn loss, steadied in short games. */
export function estimateElo(acpl: number, moves: number, opponentElo?: number, score?: number): number {
  const fromLoss = 3100 * Math.exp(-0.01 * Math.max(5, acpl));
  let estimate = fromLoss;
  if (opponentElo !== undefined && score !== undefined) estimate = fromLoss * 0.75 + (opponentElo + (score - 0.5) * 400) * 0.25;
  const trust = Math.min(1, moves / 20);
  const anchor = opponentElo ?? 1400;
  return Math.round(Math.max(400, Math.min(2850, anchor + (estimate - anchor) * trust)) / 10) * 10;
}

interface BadgeInput {
  isBook: boolean;
  isBest: boolean;
  onlyLegal: boolean;
  loss: number;
  winBefore: number;
  winAfter: number;
  /** Win chance of the second-best line, or null when there is only one. */
  secondWin: number | null;
  sacrifice: boolean;
  recapture: boolean;
  /** Win chance the opponent just handed over with their last move. */
  gift: number;
  missedMate: boolean;
}

export function classify(i: BadgeInput): MoveBadge {
  if (i.isBook && i.loss < 8) return 'book';
  if (i.onlyLegal) return 'best';
  const nearBest = i.isBest || i.loss < 1;
  if (nearBest) {
    if (i.sacrifice && i.winAfter >= 50 && (i.secondWin ?? 0) < 97) return 'brilliant';
    const gap = i.secondWin === null ? 0 : i.winBefore - i.secondWin;
    if (i.isBest && gap >= 12 && !i.recapture && i.winAfter >= 35 && i.winBefore < 99) return 'great';
    if (i.isBest) return 'best';
  }
  if (i.loss < 2) return 'excellent';
  if (i.loss < 5) return 'good';
  // A gift from the opponent that was not collected, while the game is still playable.
  const missedGift = i.gift >= 10 && i.loss >= 10 && i.winAfter >= 35;
  if (missedGift || (i.missedMate && i.winAfter >= 50 && i.loss >= 5)) return 'miss';
  if (i.loss < 10) return 'inaccuracy';
  if (i.loss < 20) return 'mistake';
  return 'blunder';
}

/** A move that offers at least a minor piece's worth of material on purpose. */
function isSacrifice(fen: string, fenAfter: string, uci: string): boolean {
  const mover = turnOf(fen);
  const chess = new Chess(fen);
  const move = moveUci(chess, uci);
  if (!move || move.promotion) return false;
  const won = move.captured ? PIECE_VALUE[move.captured] : 0;
  const offered = hangingPieces(fenAfter, mover, 200).filter((l) => l.type !== 'p');
  if (!offered.length) return false;
  const already = new Set(hangingPieces(fen, mover, 200).map((l) => l.square));
  return offered.some((l) => (l.square === move.to || !already.has(l.square)) && l.loss - won >= 200);
}

/** The two or three most expensive moves of one side, never two from the same sequence. */
export function criticalPlies(moves: readonly Pick<AnalyzedMove, 'ply' | 'color' | 'loss' | 'badge'>[], player: Color, max = 3): number[] {
  const mine = moves.filter((m) => m.color === player && m.badge !== 'book').sort((a, b) => b.loss - a.loss);
  const picked: number[] = [];
  for (const m of mine) {
    if (picked.length >= max) break;
    if (m.loss < (picked.length < 2 ? 5 : 10)) break;
    if (picked.some((p) => Math.abs(p - m.ply) <= 2)) continue;
    picked.push(m.ply);
  }
  return picked.sort((a, b) => a - b);
}

/* ------------------------------------------------------------------ */
/* Analysis                                                            */
/* ------------------------------------------------------------------ */

export interface AnalyzeInput {
  startFen?: string;
  sans: readonly string[];
  playerColor: Color;
  opponentElo?: number;
  /** Player's score, 1 / 0.5 / 0, when known. */
  playerScore?: number;
  /** Plies that were set up before the player took over. */
  presetPlies?: number;
}

export interface AnalyzeOptions {
  depth: number;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
  /** Positions that were searched before an interruption. Filled in as the analysis goes. */
  found?: StoredLine[][];
}

const trim = (line: EngineLine): StoredLine => ({ cp: line.cp, mate: line.mate, pv: line.pv.slice(0, 10) });

export async function analyzeGame(engine: UciEngine, input: AnalyzeInput, options: AnalyzeOptions): Promise<GameAnalysis | null> {
  const startFen = input.startFen ?? START_FEN;
  const { signal, depth } = options;
  const chess = new Chess(startFen);
  const fens = [startFen];
  const ucis: string[] = [];
  const sans: string[] = [];
  for (const san of input.sans) {
    const move = chess.move(san);
    ucis.push(toUci(move));
    sans.push(move.san);
    fens.push(chess.fen());
  }

  const names = await loadOpeningNames().catch(() => null);
  const total = fens.length;
  const evals: PositionEval[] = [];
  const lines: StoredLine[][] = [];

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) return null;
    const position = new Chess(fens[i]);
    const end = naturalEnd(position);
    if (end) {
      const turn = position.turn();
      evals.push(end === 'checkmate' ? { cp: null, mate: turn === 'w' ? -1 : 1, over: 'mate' } : { cp: 0, mate: null, over: 'draw' });
      lines.push([]);
    } else {
      let list = options.found?.[i];
      if (!list) {
        const result = await engine.search({ fen: startFen, moves: ucis.slice(0, i), depth, movetime: 4000, multiPV: 3, signal });
        if (signal?.aborted || (result.stopped && !result.lines.length)) return null;
        list = result.lines.map(trim);
        if (options.found) options.found[i] = list;
      }
      lines.push(list);
      evals.push(list[0] ? toWhite({ cp: list[0].cp, mate: list[0].mate }, turnOf(fens[i])) : (evals[i - 1] ?? { cp: 0, mate: null }));
    }
    options.onProgress?.(i + 1, total);
  }

  let opening: OpeningName | null = null;
  let inBook = startFen === START_FEN;
  const startPly = (startMoveNumber(startFen) - 1) * 2 + (turnOf(startFen) === 'b' ? 1 : 0);
  const moves: AnalyzedMove[] = [];
  const whiteWins = evals.map((e) => (e.over === 'draw' ? 50 : winPct(e)));

  for (let i = 0; i < ucis.length; i++) {
    const fen = fens[i];
    const color = turnOf(fen);
    const winBefore = color === 'w' ? whiteWins[i] : 100 - whiteWins[i];
    const winAfterRaw = color === 'w' ? whiteWins[i + 1] : 100 - whiteWins[i + 1];
    const best = lines[i][0];
    const isBest = best?.pv[0] === ucis[i];
    // Two searches of the same line can disagree by a hair; the best move never costs anything.
    const winAfter = isBest ? Math.max(winAfterRaw, winBefore - 0.5) : winAfterRaw;
    const loss = Math.max(0, winBefore - winAfter);

    const named = names && inBook ? lookupOpening(names, fens[i + 1]) : null;
    if (named) opening = named;
    else inBook = false;

    const sign = color === 'w' ? 1 : -1;
    const cpl = isBest ? 0 : Math.max(0, sign * (clampCp(evals[i]) - clampCp(evals[i + 1])));
    const second = lines[i][1] ? winPct(lines[i][1]) : null;
    const previous = moves[i - 1];
    const legalCount = new Chess(fen).moves().length;
    const badge = classify({
      isBook: Boolean(named),
      isBest,
      onlyLegal: legalCount === 1,
      loss,
      winBefore,
      winAfter,
      secondWin: second,
      sacrifice: (isBest || loss < 1) && isSacrifice(fen, fens[i + 1], ucis[i]),
      recapture: Boolean(previous?.san.includes('x') && ucis[i].slice(2, 4) === previous.uci.slice(2, 4)),
      gift: previous?.loss ?? 0,
      missedMate: (best?.mate ?? 0) > 0 && !(evals[i + 1].mate !== null && sign * evals[i + 1].mate! > 0),
    });

    moves.push({
      ply: i + 1,
      color,
      san: sans[i],
      uci: ucis[i],
      fen,
      lines: lines[i],
      reply: lines[i + 1][0] ?? null,
      bestUci: best?.pv[0] ?? ucis[i],
      bestSan: best?.pv[0] ? uciToSan(fen, best.pv[0]) : sans[i],
      evalBefore: evals[i],
      evalAfter: evals[i + 1],
      winBefore,
      winAfter,
      loss,
      cpl,
      accuracy: moveAccuracy(winBefore, winAfter),
      badge,
      phase: phaseOf(fen, startPly + i + 1),
    });
  }

  const weights = moveWeights(whiteWins);
  const rate = (rows: AnalyzedMove[]): number => accuracyOf(rows.map((m) => ({ accuracy: m.accuracy, weight: weights[m.ply - 1] })));
  const summarise = (color: Color): SideSummary => {
    const skip = input.presetPlies ?? 0;
    const own = moves.filter((m) => m.color === color && m.ply > skip);
    const badges = Object.fromEntries(
      (['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'] as MoveBadge[]).map((b) => [
        b,
        own.filter((m) => m.badge === b).length,
      ]),
    ) as Record<MoveBadge, number>;
    const phases: SideSummary['phases'] = {};
    for (const phase of ['opening', 'middlegame', 'endgame'] as const) {
      const rows = own.filter((m) => m.phase === phase);
      if (rows.length) phases[phase] = { accuracy: rate(rows), moves: rows.length };
    }
    const acpl = mean(own.map((m) => m.cpl));
    const isPlayer = color === input.playerColor;
    return {
      accuracy: rate(own),
      acpl,
      estimatedElo: estimateElo(acpl, own.length, isPlayer ? input.opponentElo : undefined, isPlayer ? input.playerScore : undefined),
      badges,
      phases,
    };
  };

  return {
    version: 1,
    depth,
    at: Date.now(),
    startFen,
    finalFen: fens[fens.length - 1],
    moves,
    white: summarise('w'),
    black: summarise('b'),
    opening,
    critical: criticalPlies(
      moves.filter((m) => m.ply > (input.presetPlies ?? 0)),
      input.playerColor,
    ),
  };
}

/** Engine moves within three win-percent points of the best one also count as correct answers. */
export function acceptableMoves(move: Pick<AnalyzedMove, 'lines'>, tolerance = 3): string[] {
  if (!move.lines.length) return [];
  const top = winPct(move.lines[0]);
  const bestMate = move.lines[0].mate;
  return move.lines
    .filter((l) => top - winPct(l) <= tolerance && !(bestMate !== null && bestMate > 0 && bestMate <= 3 && !(l.mate !== null && l.mate > 0)))
    .map((l) => l.pv[0])
    .filter(Boolean);
}

export const destinationOf = (uci: string): string => parseUci(uci).to;
