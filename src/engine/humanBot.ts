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
export const HUMAN_SELECTOR_MAX = 1650;

/* ------------------------------------------------------------------ */
/* Human Move Selector: strength table                                 */
/* ------------------------------------------------------------------ */

export interface HumanProfile {
  /** Search depth behind the MultiPV=5 candidate list. */
  depth: number;
  /** Softmax temperature in win-percent points: higher means less picky. */
  temperature: number;
  /** Max win-percent drop from the best line allowed in MultiPV selection. */
  maxDrop: number;
  /** Chance of playing a natural-looking move without engine search (only in quiet, non-tactical spots). */
  oversight: number;
  /** Chance that an unchecked move may hang the moved piece at once. */
  careless: number;
  /** Book moves are followed up to this ply. */
  bookPlies: number;
}

type ProfileRow = [elo: number, profile: HumanProfile];

/**
 * The number on a bot means a Chess.com rating in ten-minute games. The row for 1200 was fitted to
 * real games between players of 1150 to 1260: the same average loss per move, the same number of big
 * mistakes and of pieces left hanging (docs/bot-calibration.md). The other rows keep the measured
 * distances between the bots around it.
 */
const PROFILES: ProfileRow[] = [
  [500, { depth: 3, temperature: 15.5, maxDrop: 51, oversight: 0.32, careless: 0.34, bookPlies: 2 }],
  [700, { depth: 3, temperature: 11.3, maxDrop: 39, oversight: 0.205, careless: 0.245, bookPlies: 3 }],
  [900, { depth: 4, temperature: 9.8, maxDrop: 35, oversight: 0.165, careless: 0.198, bookPlies: 4 }],
  [1050, { depth: 4, temperature: 8.25, maxDrop: 30, oversight: 0.126, careless: 0.16, bookPlies: 5 }],
  [1200, { depth: 4, temperature: 6.4, maxDrop: 24, oversight: 0.082, careless: 0.108, bookPlies: 6 }],
  [1400, { depth: 5, temperature: 5.0, maxDrop: 20, oversight: 0.05, careless: 0.06, bookPlies: 7 }],
  [1650, { depth: 6, temperature: 3.4, maxDrop: 14, oversight: 0.025, careless: 0.02, bookPlies: 8 }],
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
      maxDrop: mix(a.maxDrop, b.maxDrop),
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

/**
 * Stockfish's scale comes from engine matches, where club players score lower than on Chess.com:
 * 1200 there plays like about 1625 here. Nobody was measured above 1260, so the gap closes gradually.
 */
const ONLINE_SCALE: readonly [online: number, engine: number][] = [
  [1650, 2130],
  [2000, 2350],
  [2500, 2700],
];

function along(rows: readonly (readonly [number, number])[], x: number): number {
  if (x <= rows[0][0]) return rows[0][1];
  for (let i = 1; i < rows.length; i++) {
    const [x1, y1] = rows[i];
    if (x > x1) continue;
    const [x0, y0] = rows[i - 1];
    return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return rows[rows.length - 1][1];
}

export const uciEloFor = (rating: number): number => Math.round(along(UCI_SCALE, along(ONLINE_SCALE, rating)));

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

/** Checks whether playing `move` hands the opponent an immediate checkmate in one. */
function allowsMateInOne(chess: Chess, move: Move): boolean {
  const probe = new Chess(chess.fen());
  probe.move(move.san);
  return probe.moves({ verbose: true }).some((r) => r.san.endsWith('#'));
}

/** True when obvious material is hanging or an immediate major recapture is on the board. */
function hasObviousTactics(chess: Chess, lastTo: string | null, elo: number): boolean {
  if (elo < 850) return false;
  const fen = chess.fen();
  const side = chess.turn();
  const threshold = elo >= 1050 ? 250 : 450;
  if (hangingPieces(fen, side, threshold).length > 0) return true;
  if (hangingPieces(fen, other(side), threshold).length > 0) return true;
  if (lastTo && chess.moves({ verbose: true }).some((m) => m.to === lastTo && m.captured && PIECE_VALUE[m.captured] >= 300)) return true;
  return false;
}

/** A move chosen on looks alone, used sparingly in quiet positions without allowing mate-in-1. */
function uncheckedMove(chess: Chess, profile: HumanProfile, lastTo: string | null, ply: number, elo: number, random: () => number): Move | null {
  const board = parseBoard(chess.fen());
  const side = chess.turn();
  const inDanger = new Set(hangingPieces(chess.fen(), side, 200).map((l) => l.square));
  const moves = chess.moves({ verbose: true }).filter((m) => {
    const after = board.slice();
    after[squareIndex(m.to)] = { type: m.promotion ?? m.piece, color: side };
    after[squareIndex(m.from)] = null;
    const to = squareIndex(m.to);
    const hangs = attackersOf(after, to, other(side)).some((a) => see(after, a, to) >= 200 - (m.captured ? PIECE_VALUE[m.captured] : 0));
    if (hangs && random() >= profile.careless) return false;
    if (elo >= 750 && allowsMateInOne(chess, m)) return false;
    return true;
  });
  if (!moves.length) return null;
  return pickWeighted(
    moves,
    (m) => Math.exp(naturalness(m, ply, lastTo) * 1.1 + (inDanger.has(m.from) ? 1.2 : 0)),
    random,
  );
}

/** Probabilistic choice from the engine's best lines, bounded by maxDrop so obvious blunders are rejected. */
function softmaxChoice(chess: Chess, lines: EngineLine[], profile: HumanProfile, lastTo: string | null, ply: number, elo: number, random: () => number): EngineLine {
  const top = lines[0];
  // Never pass up an obvious forced mate in 1–2 at 1000+.
  if (elo >= 1000 && top.mate !== null && top.mate > 0 && top.mate <= 2) return top;
  const best = winPct(top);
  const eligible = lines.filter((line, idx) => idx === 0 || best - winPct(line) <= profile.maxDrop);
  const moves = new Map(chess.moves({ verbose: true }).map((m) => [toUci(m), m]));
  const habitWeight = elo >= 1200 ? 0.2 : 0.3;
  return pickWeighted(
    eligible,
    (line) => {
      const move = moves.get(line.pv[0]);
      const loss = Math.max(0, best - winPct(line));
      const habit = move ? Math.max(-1.5, Math.min(2, naturalness(move, ply, lastTo))) : 0;
      return Math.exp(-loss / profile.temperature + habit * habitWeight);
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
    if (book && moveUci(new Chess(fen), book)) return { uci: book, source: 'book', line: null };
  }

  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return null;
  if (legal.length === 1) return { uci: toUci(legal[0]), source: 'human', line: null };

  // Mating a king that stands in front of you is always spotted from 900 upward.
  const mates = legal.filter((m) => m.san.endsWith('#'));
  if (mates.length && (context.elo >= 900 || random() > profile.oversight)) return { uci: toUci(mates[0]), source: 'human', line: null };

  const quietEnding = phaseOf(fen, ply) === 'endgame' && legal.length < 12;
  if (!chess.inCheck() && !quietEnding && !hasObviousTactics(chess, lastTo, context.elo) && random() < profile.oversight) {
    const slip = uncheckedMove(chess, profile, lastTo, ply, context.elo, random);
    if (slip) return { uci: toUci(slip), source: 'human', line: null };
  }

  const result = await engine.search({ fen: startFen, moves: history, depth: profile.depth, movetime: 2500, multiPV: 5, fresh: true, signal });
  const validLines = result.lines.filter((l) => Boolean(l.pv[0]));
  if (!validLines.length) return result.bestMove ? { uci: result.bestMove, source: 'human', line: null } : null;
  const line = softmaxChoice(chess, validLines, profile, lastTo, ply, context.elo, random);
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
      const rawBook = context.history.length < bookPlies ? pickBookMove(context.fen, this.random) : null;
      const book = rawBook && moveUci(new Chess(context.fen), rawBook) ? rawBook : null;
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
