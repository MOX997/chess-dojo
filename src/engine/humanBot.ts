import { Chess, type Move } from 'chess.js';
import {
  attackersOf,
  hangingPieces,
  moveUci,
  other,
  parseBoard,
  phaseOf,
  PIECE_VALUE,
  see,
  squareIndex,
  toUci,
} from '@/lib/chessUtils';
import { winPct } from './evaluation';
import { pickBookMove } from './openingBook';
import type { EngineLine, UciEngine } from './uci';

/* ------------------------------------------------------------------ */
/* Contract                                                            */
/* ------------------------------------------------------------------ */

export interface BotContext {
  fen: string;
  /** Position the game started from, and the moves since, so repetitions are visible. */
  startFen: string;
  history: string[];
  elo: number;
  /** Bot's remaining clock, or null in an untimed game. */
  remainingMs: number | null;
  signal?: AbortSignal;
}

export interface BotMove {
  uci: string;
  /** How long the bot should appear to think. */
  thinkMs: number;
  source: 'book' | 'human' | 'engine';
  /** Evaluation from the bot's side when the engine produced one. */
  cp: number | null;
  mate: number | null;
}

/**
 * Every opponent implements this. A Maia (ONNX) network can be added later as another
 * class without touching the game screen.
 */
export interface BotEngineInterface {
  readonly id: string;
  readonly minElo: number;
  readonly maxElo: number;
  chooseMove(context: BotContext): Promise<BotMove | null>;
}

export const BOT_MIN_ELO = 500;
export const BOT_MAX_ELO = 2500;
/** Up to this rating the Human Move Selector plays; above it Stockfish limits itself. */
export const HUMAN_SELECTOR_MAX = 1600;

/* ------------------------------------------------------------------ */
/* Human Move Selector: strength table                                 */
/* ------------------------------------------------------------------ */

export interface HumanProfile {
  /** Search depth behind the MultiPV=5 candidate list. */
  depth: number;
  /** Softmax temperature in win-percent points: higher means less picky. */
  temperature: number;
  /** Chance of playing a natural-looking move without checking the reply. */
  oversight: number;
  /** Chance that an unchecked move may hang the moved piece at once. */
  careless: number;
  /** Book moves are followed up to this ply. */
  bookPlies: number;
}

type ProfileRow = [elo: number, profile: HumanProfile];

/**
 * Measured anchors: each row is a parameter set and the rating it scored in engine matches
 * (see docs/bot-calibration.md). Ratings in between are interpolated.
 */
const PROFILES: ProfileRow[] = [
  [285, { depth: 1, temperature: 28, oversight: 0.8, careless: 0.9, bookPlies: 0 }],
  [505, { depth: 2, temperature: 19, oversight: 0.62, careless: 0.7, bookPlies: 2 }],
  [690, { depth: 3, temperature: 13, oversight: 0.45, careless: 0.55, bookPlies: 3 }],
  [910, { depth: 4, temperature: 9, oversight: 0.3, careless: 0.4, bookPlies: 5 }],
  [1190, { depth: 5, temperature: 7, oversight: 0.2, careless: 0.25, bookPlies: 7 }],
  [1780, { depth: 7, temperature: 4, oversight: 0.09, careless: 0.1, bookPlies: 10 }],
];

export function humanProfile(elo: number, rows: ProfileRow[] = PROFILES): HumanProfile {
  if (elo <= rows[0][0]) return rows[0][1];
  for (let i = 1; i < rows.length; i++) {
    const [e1, b] = rows[i];
    if (elo > e1) continue;
    const [e0, a] = rows[i - 1];
    const t = (elo - e0) / (e1 - e0);
    const mix = (x: number, y: number) => x + (y - x) * t;
    return {
      depth: Math.round(mix(a.depth, b.depth)),
      temperature: mix(a.temperature, b.temperature),
      oversight: mix(a.oversight, b.oversight),
      careless: mix(a.careless, b.careless),
      bookPlies: Math.round(mix(a.bookPlies, b.bookPlies)),
    };
  }
  return rows[rows.length - 1][1];
}

/* ------------------------------------------------------------------ */
/* Above 1600: Stockfish's own limiter on a measured scale             */
/* ------------------------------------------------------------------ */

/**
 * The lite network does not follow UCI_Elo evenly: two hundred points of the setting are worth
 * about ninety near 2200 and three hundred near 2700. Each row is a setting and the rating it
 * really has, fitted to all measured matches together and anchored at 1700 (docs/bot-calibration.md).
 */
const UCI_SCALE: readonly [measured: number, uciElo: number][] = [
  [1526, 1500],
  [1700, 1700],
  [1841, 1900],
  [1944, 2100],
  [2037, 2300],
  [2204, 2500],
  [2325, 2600],
  [2546, 2750],
  [2852, 2900],
];

export function uciEloFor(rating: number): number {
  if (rating <= UCI_SCALE[0][0]) return UCI_SCALE[0][1];
  for (let i = 1; i < UCI_SCALE.length; i++) {
    const [r1, u1] = UCI_SCALE[i];
    if (rating > r1) continue;
    const [r0, u0] = UCI_SCALE[i - 1];
    return Math.round(u0 + ((rating - r0) / (r1 - r0)) * (u1 - u0));
  }
  return UCI_SCALE[UCI_SCALE.length - 1][1];
}

/** How inviting a move looks to a club player before any calculation. */
function naturalness(move: Move, ply: number, lastTo: string | null): number {
  let score = 0;
  if (move.captured) {
    score += 0.9 + (PIECE_VALUE[move.captured] - Math.min(PIECE_VALUE[move.piece], 900)) / 500;
    if (move.to === lastTo) score += 1.2; // recapturing is almost automatic
  }
  if (move.san.includes('+')) score += 0.7;
  if (move.promotion) score += move.promotion === 'q' ? 3 : -4;
  if (move.isKingsideCastle() || move.isQueensideCastle()) score += 1.6;
  const home = move.color === 'w' ? '1' : '8';
  const opening = ply < 20;
  if (opening && (move.piece === 'n' || move.piece === 'b') && move.from[1] === home) score += 1.1;
  if (opening && move.piece === 'p' && /[de]/.test(move.from[0])) score += 0.6;
  if (opening && move.piece === 'p' && /[ah]/.test(move.from[0])) score -= 0.6;
  if (move.piece === 'k' && !move.san.startsWith('O') && ply < 50) score -= 1.6;
  // People look forward: retreats are the moves most often overlooked.
  const step = (Number(move.to[1]) - Number(move.from[1])) * (move.color === 'w' ? 1 : -1);
  if (step < 0 && !move.captured) score -= 0.7;
  else if (step > 0) score += 0.15;
  return score;
}

function pickWeighted<T>(items: readonly T[], weight: (item: T) => number, random: () => number): T {
  const weights = items.map(weight);
  let roll = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return items[i];
  }
  return items[items.length - 1];
}

/** A move chosen on looks alone, the way real oversights happen. */
function uncheckedMove(chess: Chess, profile: HumanProfile, lastTo: string | null, ply: number, random: () => number): Move | null {
  const board = parseBoard(chess.fen());
  const side = chess.turn();
  const inDanger = new Set(hangingPieces(chess.fen(), side, 200).map((l) => l.square));
  const moves = chess.moves({ verbose: true }).filter((m) => {
    const after = board.slice();
    after[squareIndex(m.to)] = { type: m.promotion ?? m.piece, color: side };
    after[squareIndex(m.from)] = null;
    const to = squareIndex(m.to);
    const hangs = attackersOf(after, to, other(side)).some((a) => see(after, a, to) >= 200 - (m.captured ? PIECE_VALUE[m.captured] : 0));
    return !hangs || random() < profile.careless;
  });
  if (!moves.length) return null;
  return pickWeighted(
    moves,
    (m) => Math.exp(naturalness(m, ply, lastTo) * 1.1 + (inDanger.has(m.from) ? 1.2 : 0)),
    random,
  );
}

/** Probabilistic choice from the engine's five best lines, bent towards human habits. */
function softmaxChoice(chess: Chess, lines: EngineLine[], profile: HumanProfile, lastTo: string | null, ply: number, random: () => number): EngineLine {
  const best = winPct(lines[0]);
  const moves = new Map(chess.moves({ verbose: true }).map((m) => [toUci(m), m]));
  return pickWeighted(
    lines,
    (line) => {
      const move = moves.get(line.pv[0]);
      const loss = Math.max(0, best - winPct(line));
      const habit = move ? Math.max(-1.5, Math.min(2, naturalness(move, ply, lastTo))) : 0;
      return Math.exp(-loss / profile.temperature + habit * 0.35);
    },
    random,
  );
}

export interface HumanChoice {
  uci: string;
  source: 'book' | 'human';
  line: EngineLine | null;
}

export async function chooseHumanMove(
  engine: UciEngine,
  context: Pick<BotContext, 'fen' | 'startFen' | 'history' | 'elo' | 'signal'>,
  random: () => number = Math.random,
  override?: HumanProfile,
): Promise<HumanChoice | null> {
  const { fen, startFen, history, signal } = context;
  const profile = override ?? humanProfile(context.elo);
  const chess = new Chess(fen);
  const ply = history.length;
  const lastTo = history.length ? history[history.length - 1].slice(2, 4) : null;

  if (ply < profile.bookPlies) {
    const book = pickBookMove(fen, random);
    if (book) return { uci: book, source: 'book', line: null };
  }

  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return null;
  if (legal.length === 1) return { uci: toUci(legal[0]), source: 'human', line: null };

  // Mating a king that stands in front of you is the one thing nobody overlooks for long.
  const mates = legal.filter((m) => m.san.endsWith('#'));
  if (mates.length && random() > profile.oversight) return { uci: toUci(mates[0]), source: 'human', line: null };

  const quietEnding = phaseOf(fen, ply) === 'endgame' && legal.length < 12;
  if (!chess.inCheck() && !quietEnding && random() < profile.oversight) {
    const slip = uncheckedMove(chess, profile, lastTo, ply, random);
    if (slip) return { uci: toUci(slip), source: 'human', line: null };
  }

  const result = await engine.search({ fen: startFen, moves: history, depth: profile.depth, multiPV: 5, fresh: true, signal });
  if (!result.lines.length) return result.bestMove ? { uci: result.bestMove, source: 'human', line: null } : null;
  const line = softmaxChoice(chess, result.lines, profile, lastTo, ply, random);
  return { uci: line.pv[0], source: 'human', line };
}

/* ------------------------------------------------------------------ */
/* Thinking time                                                       */
/* ------------------------------------------------------------------ */

export const THINK_MIN_MS = 600;
export const THINK_MAX_MS = 3000;

/** 0.6–3 seconds: quick recaptures and book moves, slower when the choice is hard. */
export function thinkingDelay(
  chess: Chess,
  uci: string,
  source: BotMove['source'],
  remainingMs: number | null,
  random: () => number = Math.random,
): number {
  const legal = chess.moves({ verbose: true });
  const move = legal.find((m) => toUci(m) === uci);
  const last = chess.history({ verbose: true }).at(-1);
  let base = 1500;
  if (source === 'book') base = 800;
  else if (legal.length <= 3) base = 750;
  else if (move?.captured && last && move.to === last.to) base = 850;
  else if (legal.length > 34) base = 2000;
  const spread = 0.65 + random() * 0.95;
  let delay = Math.min(THINK_MAX_MS, Math.max(THINK_MIN_MS, base * spread));
  // In a scramble the bot moves as fast as its clock demands.
  if (remainingMs !== null && remainingMs < 40_000) delay = Math.max(180, Math.min(delay, remainingMs / 28));
  return Math.round(delay);
}

/* ------------------------------------------------------------------ */
/* The bot                                                             */
/* ------------------------------------------------------------------ */

export class StockfishHumanBot implements BotEngineInterface {
  readonly id = 'stockfish-human';
  readonly minElo = BOT_MIN_ELO;
  readonly maxElo = BOT_MAX_ELO;

  constructor(
    private readonly engine: UciEngine,
    private readonly random: () => number = Math.random,
  ) {}

  async chooseMove(context: BotContext): Promise<BotMove | null> {
    const chess = new Chess(context.startFen);
    for (const uci of context.history) if (!moveUci(chess, uci)) break;

    let uci: string | null = null;
    let source: BotMove['source'] = 'engine';
    let line: EngineLine | null = null;

    if (context.elo <= HUMAN_SELECTOR_MAX) {
      const choice = await chooseHumanMove(this.engine, context, this.random);
      if (choice) ({ uci, source, line } = choice);
    } else {
      const bookPlies = 8 + Math.round((context.elo - HUMAN_SELECTOR_MAX) / 150);
      const book = context.history.length < bookPlies ? pickBookMove(context.fen, this.random) : null;
      if (book) {
        uci = book;
        source = 'book';
      } else {
        const result = await this.engine.search({
          fen: context.startFen,
          moves: context.history,
          depth: 14,
          movetime: 2200,
          limitElo: uciEloFor(context.elo),
          fresh: true,
          signal: context.signal,
        });
        uci = result.bestMove;
        line = result.lines.find((l) => l.pv[0] === uci) ?? result.lines[0] ?? null;
      }
    }
    if (!uci || context.signal?.aborted) return null;
    return {
      uci,
      source,
      thinkMs: thinkingDelay(chess, uci, source, context.remainingMs, this.random),
      cp: line?.cp ?? null,
      mate: line?.mate ?? null,
    };
  }
}

/** Unrestricted Stockfish, for the endgame lab and "play from here". */
export class FullStrengthBot implements BotEngineInterface {
  readonly id = 'stockfish-full';
  readonly minElo = 3000;
  readonly maxElo = 3600;

  constructor(private readonly engine: UciEngine) {}

  async chooseMove(context: BotContext): Promise<BotMove | null> {
    const fast = context.remainingMs !== null && context.remainingMs < 40_000;
    const result = await this.engine.search({
      fen: context.startFen,
      moves: context.history,
      depth: 20,
      movetime: fast ? 150 : 500,
      signal: context.signal,
    });
    if (!result.bestMove || context.signal?.aborted) return null;
    return {
      uci: result.bestMove,
      source: 'engine',
      thinkMs: fast ? 250 : 650,
      cp: result.lines[0]?.cp ?? null,
      mate: result.lines[0]?.mate ?? null,
    };
  }
}
