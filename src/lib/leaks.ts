/**
 * What kind of mistake costs the points? Every serious mistake of both sides is put into one of six
 * habits that can be trained. The opponents of the same games are the yardstick: they have the same
 * rating and the same clock, so a habit that costs the player more than it costs them is the one to fix.
 */
import type { AnalyzedMove, GameAnalysis, SideSummary } from '@/engine/gameAnalyzer';
import type { GameRecord, MistakeCard } from '@/db/dojoDb';
import { Chess } from 'chess.js';
import { hangingPieces, moveUci, other, turnOf, type Color, type Phase } from './chessUtils';
import { explainMove } from './mistakes';
import { isTimeScramble } from './timeControl';

export type Leak = 'threat' | 'hanging' | 'free' | 'tactic' | 'king' | 'plan';
export type Leaks = Partial<Record<Leak, { count: number; cost: number }>>;

/** Pawns come and go; a piece is what decides games at club level. */
const PIECE = 200;

export function leakOf(move: Pick<AnalyzedMove, 'fen' | 'uci' | 'color' | 'bestUci' | 'lines' | 'reply' | 'ply'>): Leak {
  const why = explainMove(move as AnalyzedMove).motif;
  if (why === 'kingSafety' || why === 'mate' || why === 'backRankMate') return 'king';
  // Something of mine was attacked already, so the task was to answer that.
  if (hangingPieces(move.fen, move.color, PIECE).length) return 'threat';
  const chess = new Chess(move.fen);
  if (!moveUci(chess, move.uci)) return 'plan';
  const target = move.reply?.pv[0]?.slice(2, 4);
  if (hangingPieces(chess.fen(), move.color, PIECE).some((h) => h.square === target)) return 'hanging';
  if (hangingPieces(move.fen, other(move.color), 100).some((h) => h.square === move.bestUci.slice(2, 4))) return 'free';
  return ['positional', 'development', 'threat', 'hangingPiece', 'earlyQueen', 'opposition', 'passedPawn'].includes(why) ? 'plan' : 'tactic';
}

type Clocked = Pick<GameRecord, 'timeControl' | 'moveTimes' | 'playerColor' | 'startFen' | 'presetPlies'>;

function sideLeaks(analysis: GameAnalysis, color: Color, game: Clocked): Pick<SideSummary, 'leaks' | 'held'> {
  const leaks: Leaks = {};
  let held = 0;
  for (const m of analysis.moves) {
    if (m.color !== color || m.ply <= (game.presetPlies ?? 0)) continue;
    // The best chance the player really had on the board after a move of their own.
    if (m.ply > 16) held = Math.max(held, m.winAfter);
    if ((m.badge !== 'blunder' && m.badge !== 'miss') || m.bestUci === m.uci || isTimeScramble(game, m.ply)) continue;
    const sum = (leaks[leakOf(m)] ??= { count: 0, cost: 0 });
    sum.count++;
    sum.cost += m.loss;
  }
  return { leaks, held: Math.round(held) };
}

/** Adds the habits to a fresh analysis. They stay when the game is tidied away and loses its moves. */
export const withLeaks = (analysis: GameAnalysis, game: Clocked): GameAnalysis => ({
  ...analysis,
  white: { ...analysis.white, ...sideLeaks(analysis, 'w', game) },
  black: { ...analysis.black, ...sideLeaks(analysis, 'b', game) },
});

export interface Compared {
  /** Games that both sides could be measured in. */
  games: number;
  mine: Leaks;
  theirs: Leaks;
  /** Accuracy in each phase, for phases with enough moves to mean something. */
  phases: { phase: Phase; mine: number; theirs: number }[];
  /** Games in which the player stood clearly better at some point, and how many of those were won. */
  winning: number;
  converted: number;
}

/** Fewer games than this tell more about those games than about the player. */
const ENOUGH = 10;
const WINNING = 75;
const PHASE_MOVES = 40;

type SideLeaksPair = { white: Pick<SideSummary, 'leaks' | 'held'>; black: Pick<SideSummary, 'leaks' | 'held'> };
const sideLeaksCache = new Map<string, SideLeaksPair>();
const MAX_LEAKS_CACHE = 200;

function cachedWithLeaks(analysis: GameAnalysis, game: GameRecord): GameAnalysis {
  const key = [
    game.id,
    game.updatedAt ?? 0,
    game.timeControl,
    game.presetPlies ?? 0,
    game.moveTimes.length,
    analysis.moves.length,
    analysis.moves[0]?.uci ?? '',
    analysis.moves[analysis.moves.length - 1]?.uci ?? '',
    analysis.white.accuracy,
    analysis.black.accuracy,
  ].join('|');
  let pair = sideLeaksCache.get(key);
  if (!pair) {
    pair = { white: sideLeaks(analysis, 'w', game), black: sideLeaks(analysis, 'b', game) };
    if (sideLeaksCache.size >= MAX_LEAKS_CACHE) {
      const oldest = sideLeaksCache.keys().next().value;
      if (oldest !== undefined) sideLeaksCache.delete(oldest);
    }
    sideLeaksCache.set(key, pair);
  }
  return {
    ...analysis,
    white: { ...analysis.white, ...pair.white },
    black: { ...analysis.black, ...pair.black },
  };
}

/** The player beside the opponents, over the same games. */
export function compareSides(games: readonly GameRecord[]): Compared {
  const out: Compared = { games: 0, mine: {}, theirs: {}, phases: [], winning: 0, converted: 0 };
  const sums = new Map<Phase, { mine: [number, number]; theirs: [number, number] }>();
  for (const game of games) {
    if (!game.analysis) continue;
    // Analyses from before 2.9 have no habits yet; with their moves still there, they are added here.
    const a = game.analysis.white.leaks ? game.analysis : game.analysis.moves.length ? cachedWithLeaks(game.analysis, game) : null;
    if (!a) continue;
    out.games++;
    const [me, them] = game.playerColor === 'w' ? [a.white, a.black] : [a.black, a.white];
    for (const [side, to] of [[me, out.mine], [them, out.theirs]] as const)
      for (const [leak, { count, cost }] of Object.entries(side.leaks ?? {}) as [Leak, { count: number; cost: number }][]) {
        const sum = (to[leak] ??= { count: 0, cost: 0 });
        sum.count += count;
        sum.cost += cost;
      }
    for (const phase of ['opening', 'middlegame', 'endgame'] as const) {
      const [p, q] = [me.phases[phase], them.phases[phase]];
      if (!p || !q) continue;
      const sum = sums.get(phase) ?? { mine: [0, 0], theirs: [0, 0] };
      sum.mine = [sum.mine[0] + p.accuracy * p.moves, sum.mine[1] + p.moves];
      sum.theirs = [sum.theirs[0] + q.accuracy * q.moves, sum.theirs[1] + q.moves];
      sums.set(phase, sum);
    }
    if ((me.held ?? 0) >= WINNING) {
      out.winning++;
      if (game.outcome === 'win') out.converted++;
    }
  }
  for (const [phase, { mine, theirs }] of sums) if (mine[1] >= PHASE_MOVES) out.phases.push({ phase, mine: mine[0] / mine[1], theirs: theirs[0] / theirs[1] });
  return out;
}

/**
 * How urgent a habit is: what it costs, and how much more than it costs the opponents. Quiet mistakes
 * are what is left when nothing more exact fits, so they only count where they exceed the opponents'.
 */
const urgency = (leak: Leak, c: Compared): number => {
  const mine = c.mine[leak]?.cost ?? 0;
  const more = mine - (c.theirs[leak]?.cost ?? 0);
  return leak === 'plan' ? more : mine + more;
};

/** The habit to fix first. A few games or a couple of mistakes are not enough to name one. */
export function worstLeak(c: Compared): Leak | null {
  if (c.games < ENOUGH) return null;
  const known = (Object.keys(c.mine) as Leak[]).filter((l) => c.mine[l]!.count >= 3 && urgency(l, c) > 0);
  return known.length ? known.reduce((a, b) => (urgency(b, c) > urgency(a, c) ? b : a)) : null;
}

/**
 * Every habit that cost something, the one to fix first on top. It is counted exactly like the habit
 * the coach names, so the list and the coach can never disagree. Empty as long as none can be named.
 */
export function rankLeaks(c: Compared): { leak: Leak; mine: number; theirs: number }[] {
  if (!worstLeak(c)) return [];
  return (Object.keys(c.mine) as Leak[])
    .sort((a, b) => Number(b === worstLeak(c)) - Number(a === worstLeak(c)) || urgency(b, c) - urgency(a, c))
    .map((leak) => ({ leak, mine: c.mine[leak]!.count, theirs: c.theirs[leak]?.count ?? 0 }));
}

/** The phase in which the player beats the opponents most clearly. */
export function bestPhaseOf(c: Compared): Compared['phases'][number] | null {
  if (c.games < ENOUGH) return null;
  const ahead = c.phases.filter((p) => p.mine - p.theirs >= 1);
  return ahead.length ? ahead.reduce((a, b) => (b.mine - b.theirs > a.mine - a.theirs ? b : a)) : null;
}

const motifCardCache = new Map<string, MistakeCard['motif']>();
const MAX_MOTIF_CACHE = 800;

/**
 * Before 2.9 a wrong answer to a threat was filed as a hanging piece, although nothing was left
 * hanging. The position is on the card, so its name can be put right without a new analysis.
 */
export function motifOfCard(card: Pick<MistakeCard, 'motif' | 'fen' | 'playedUci' | 'bestUci'>): MistakeCard['motif'] {
  if (card.motif !== 'hangingPiece') return card.motif;
  const key = `${card.fen}|${card.playedUci}|${card.bestUci}`;
  const hit = motifCardCache.get(key);
  if (hit !== undefined) return hit;
  let result: MistakeCard['motif'] = card.motif;
  try {
    const side = turnOf(card.fen);
    const chess = new Chess(card.fen);
    if (moveUci(chess, card.playedUci) && !hangingPieces(chess.fen(), side, 100).length) {
      if (!hangingPieces(card.fen, other(side), 100).some((h) => h.square === card.bestUci.slice(2, 4))) {
        if (hangingPieces(card.fen, side, 100).length) result = 'threat';
      }
    }
  } catch {
    result = card.motif;
  }
  if (motifCardCache.size >= MAX_MOTIF_CACHE) {
    const oldest = motifCardCache.keys().next().value;
    if (oldest !== undefined) motifCardCache.delete(oldest);
  }
  motifCardCache.set(key, result);
  return result;
}
