import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { explainMistake } from '@/coach/offlineCoach';
import { db, type GameRecord, type MistakeCard } from '@/db/dojoDb';
import type { AnalyzedMove, GameAnalysis, SideSummary } from '@/engine/gameAnalyzer';
import { pickCandidatePuzzle, underAttack } from '@/lib/calculation';
import { buildCoachReport } from '@/lib/coachReport';
import { compareSides, leakOf, motifOfCard, withLeaks, worstLeak, type Leaks } from '@/lib/leaks';
import { followOnlineLevel, onlineLevel } from '@/lib/level';
import { blockTarget } from '@/lib/plan';
import { loadPuzzles } from '@/lib/puzzles';
import { getProfile, updateProfile } from '@/lib/settings';
import { computeSkills, strongestSkill, weakestSkill } from '@/lib/skills';

const BADGES = { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, book: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 1 };
const side = (opening: number, middlegame: number, endgame: number, leaks?: Leaks, held = 50): SideSummary => ({
  accuracy: 75,
  acpl: 60,
  estimatedElo: 1200,
  badges: BADGES,
  phases: { opening: { accuracy: opening, moves: 10 }, middlegame: { accuracy: middlegame, moves: 18 }, endgame: { accuracy: endgame, moves: 10 } },
  ...(leaks ? { leaks, held } : {}),
});
const game = (id: number, me: SideSummary, them: SideSummary, over: Partial<GameRecord> = {}): GameRecord =>
  ({
    id: `g${id}`,
    createdAt: 1_000 + id,
    updatedAt: 1,
    source: 'import',
    site: 'chesscom',
    white: 'me',
    black: 'them',
    playerColor: 'w',
    playerElo: 1200 + id,
    opponentElo: 1190 + id * 2,
    timeControl: '600+0',
    sans: Array(60).fill('e4'),
    moveTimes: [],
    result: '0-1',
    outcome: 'loss',
    termination: 'import',
    pgn: '',
    reviewStatus: 'done',
    analysis: { version: 1, depth: 12, at: 1, startFen: '', finalFen: '', moves: [], white: me, black: them, opening: null, critical: [] } as GameAnalysis,
    ...over,
  }) as GameRecord;
const report = (games: GameRecord[], cards: MistakeCard[] = []) =>
  buildCoachReport({ profile: { rating: 1200, tacticsRating: 1200 }, games, cards, logs: [], progress: [], endgames: new Map(), openings: new Map() });

/** A white move that lost, with what the engine wanted and Black's answer. */
const move = (fen: string, uci: string, best: string, reply: string, over: Partial<AnalyzedMove> = {}): AnalyzedMove =>
  ({ ply: 30, color: 'w', fen, uci, bestUci: best, lines: [{ cp: 50, mate: null, pv: [best] }], reply: { cp: 400, mate: null, pv: [reply] }, badge: 'blunder', loss: 40, winAfter: 20, ...over }) as AnalyzedMove;

describe('the habit behind a mistake', () => {
  // The knight on e4 is attacked by the d5 pawn.
  const ATTACKED = '4k3/8/8/3p4/4N3/8/PP3PPP/4K3 w - - 0 30';
  it('tells a wrong answer to a threat from a piece that was simply left there', () => {
    expect(leakOf(move(ATTACKED, 'a2a3', 'e4c5', 'd5e4'))).toBe('threat');
    // The rook walks to a square that the bishop covers.
    expect(leakOf(move('4k3/8/8/6b1/8/8/PP3PPP/R3K3 w Q - 0 30', 'a1c1', 'a1d1', 'g5c1'))).toBe('hanging');
    // A free rook on d5, and the king strolls.
    expect(leakOf(move('4k3/8/8/3r4/8/8/PP1Q1PPP/4K3 w - - 0 30', 'a2a3', 'd2d5', 'd5d2'))).not.toBe('plan');
  });
  it('does not call a piece hanging that was not taken', () => {
    // The queen is attacked, goes to a worse square, and nothing hangs afterwards.
    const why = explainMistake({ fen: '4k3/8/5n2/8/6Q1/8/PP3PPP/4K3 w - - 0 30', playedUci: 'g4h4', best: { cp: 300, mate: null, pv: ['g4c8', 'e8e7'] }, reply: { cp: -100, mate: null, pv: ['f6d5'] }, ply: 60 });
    expect(why.motif).not.toBe('hangingPiece');
    const card = { motif: 'hangingPiece' as const, fen: ATTACKED, bestUci: 'e4c5' };
    expect(motifOfCard({ ...card, playedUci: 'a2a3' })).toBe('hangingPiece'); // still there to be taken
    expect(motifOfCard({ ...card, playedUci: 'e4g3' })).toBe('threat'); // moved away, but wrongly
    expect(motifOfCard({ ...card, motif: 'fork', playedUci: 'e4g3' })).toBe('fork');
  });
  it('keeps the habits when a game is tidied away', () => {
    const raw = { ...game(1, side(80, 80, 80), side(80, 80, 80)).analysis!, moves: [move(ATTACKED, 'a2a3', 'e4c5', 'd5e4', { winAfter: 81, ply: 31 })] };
    const a = withLeaks(raw, game(1, side(1, 1, 1), side(1, 1, 1)));
    expect(a.white.leaks).toEqual({ threat: { count: 1, cost: 40 } });
    expect(a.white.held).toBe(81);
    expect(a.black.leaks).toEqual({});
  });
});

describe('the coach report on real games', () => {
  const threat = (n: number) => ({ threat: { count: n, cost: n * 30 } });
  const games = Array.from({ length: 12 }, (_, i) =>
    game(i, side(86, 74, 88, { ...threat(2), plan: { count: 1, cost: 40 } }, i % 2 ? 90 : 40), side(80, 76, 89, { ...threat(1), plan: { count: 2, cost: 80 } }), i === 1 ? { outcome: 'win' } : {}),
  );
  it('names the habit that costs more than it costs the opponents, and trains exactly that', () => {
    const r = report(games);
    expect(r.weakness?.title).toBe('الرد على التهديد');
    expect(r.weakness?.detail).toContain('24 مرة');
    expect(r.weakness?.detail).toContain('12 مرة فقط');
    expect(r.strength?.title).toContain('الافتتاح');
    expect(r.cycleSchedule[0].kind).toBe('calculation');
    expect(r.adaptive.threatFocus).toBe(true);
    expect([r.compared.winning, r.compared.converted]).toEqual([6, 1]);
  });
  it('lists the same habits with the same numbers as the coach names, that one on top', () => {
    const r = report(games);
    const [first] = r.habits;
    expect(r.weakness!.title.startsWith(first.title)).toBe(true);
    expect(first.route).toBe(r.weakness!.route);
    expect(first.mine).toBe(compareSides(games).mine.threat!.count);
    expect(report(games.slice(0, 5)).habits).toEqual([]);
  });
  it('does not call endgames weak because no endgame drill was done yet', () => {
    const plain = Array.from({ length: 6 }, (_, i) => game(i, side(80, 72, 82), side(80, 72, 82)));
    const skills = computeSkills({ profile: { rating: 1200, tacticsRating: 1200 }, games: plain, progress: [], endgames: new Map(), openings: new Map() });
    const value = (id: string) => skills.find((s) => s.id === id)!.value;
    expect(value('endgames')).toBeGreaterThan(value('middlegame'));
    expect(weakestSkill(skills)?.id).not.toBe('endgames');
  });
  it('waits for enough games before it names a habit', () => {
    expect(worstLeak(compareSides(games.slice(0, 5)))).toBeNull();
    expect(worstLeak(compareSides(games))).toBe('threat');
  });
  it('praises the clock only when nothing about chess is known', () => {
    const skill = (id: string, value: number) => ({ id, name: id, value, measured: true, link: '' }) as never;
    expect(strongestSkill([skill('time', 99), skill('openings', 60), skill('endgames', 30)])?.id).toBe('openings');
  });
});

describe('the level follows Chess.com', () => {
  beforeEach(async () => {
    await db.games.clear();
    await updateProfile({ rating: 800, tacticsRating: 800, ratedGames: 0, peakRating: 800, settings: { ...getProfile().settings, levelAt: 0 } });
  });
  const games = Array.from({ length: 20 }, (_, i) => game(i, side(80, 80, 80), side(80, 80, 80)));
  it('takes the newest rating and the middle opponent of the last fifteen ten-minute games', () => {
    expect(onlineLevel(games)).toEqual({ games: 15, mine: 1219, theirs: 1214, at: 1_019 });
    expect(onlineLevel(games.map((g) => ({ ...g, timeControl: '180+0' })))).toBeNull();
    expect(onlineLevel(games.map((g) => ({ ...g, site: 'lichess' as const })))).toBeNull();
  });
  it('is set once per new game, so games against the bots keep counting', async () => {
    await db.games.bulkPut(games);
    await followOnlineLevel();
    expect(getProfile()).toMatchObject({ rating: 1219, peakRating: 1219, tacticsRating: 1119 });
    await updateProfile({ rating: 1240 });
    await followOnlineLevel();
    expect(getProfile().rating).toBe(1240);
    await followOnlineLevel(true); // the button
    expect(getProfile().rating).toBe(1219);
  });
});

it('serves positions in which a piece of the player is attacked, the same at home and in the drill', async () => {
  const puzzles = await loadPuzzles();
  for (const target of [500, 1200, 2000]) {
    const p = pickCandidatePuzzle(puzzles, target, new Set(), true)!;
    expect(underAttack(p)).toBeTruthy();
    expect(Math.abs(p.rating - target)).toBeLessThan(500);
  }
  const r = await blockTarget('calculation', { focusKind: 'calculation', extraKind: 'strategy', hangingAlert: false, threatFocus: true, reason: '' });
  expect(r.route).toContain('focus=threat');
  const id = decodeURIComponent(r.route.split('puzzle=')[1]);
  expect(underAttack(puzzles.find((p) => p.id === id)!)).toBe(r.board!.fen);
});
