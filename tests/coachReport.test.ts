import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db, type GameRecord, type MistakeCard } from '@/db/dojoDb';
import { analyzeGame, type GameAnalysis } from '@/engine/gameAnalyzer';
import { adaptiveForDay, buildCoachReport } from '@/lib/coachReport';
import { blockTarget } from '@/lib/plan';
import { planFor, sessionsDone, sessionStore, setActiveAdaptive, startDayPlan, startSession } from '@/lib/session';
import { normalizeSessionMode } from '@/lib/settings';
import { newCard } from '@/lib/srs';
import { buildThematicScenarios } from '@/lib/thematicPlay';

const EMPTY_BADGES = { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, book: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 };

function makeAnalysedGame(id: string, opts: { openingAcc: number; middleAcc: number; endAcc: number; blunders: number; outcome: 'win' | 'loss' | 'draw'; opening: string }): GameRecord {
  const sideStats = {
    accuracy: (opts.openingAcc + opts.middleAcc + opts.endAcc) / 3,
    acpl: 45,
    estimatedElo: 1200,
    badges: { ...EMPTY_BADGES, blunder: opts.blunders },
    phases: {
      opening: { accuracy: opts.openingAcc, moves: 10 },
      middlegame: { accuracy: opts.middleAcc, moves: 16 },
      endgame: { accuracy: opts.endAcc, moves: 12 },
    },
  };
  const analysis: GameAnalysis = {
    version: 1,
    at: Date.now(),
    depth: 12,
    startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    finalFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    white: sideStats,
    black: sideStats,
    moves: [],
    critical: [],
    opening: { eco: 'C50', ar: opts.opening, variation: '', en: opts.opening },
  };
  return {
    id,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    source: 'import',
    site: 'chesscom',
    white: 'MOX',
    black: 'Rival',
    playerColor: 'w',
    timeControl: '600+5',
    sans: Array(32).fill('e4'),
    moveTimes: [],
    result: opts.outcome === 'win' ? '1-0' : opts.outcome === 'loss' ? '0-1' : '1/2-1/2',
    outcome: opts.outcome,
    termination: 'checkmate',
    pgn: '',
    reviewStatus: 'done',
    analysis,
  };
}

function makeCard(id: string, motif: MistakeCard['motif']): MistakeCard {
  const now = Date.now();
  return {
    id,
    createdAt: now,
    gameId: 'g1',
    ply: 14,
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    playedUci: 'd1h5',
    playedSan: 'Qh5',
    bestUci: 'g1f3',
    bestSan: 'Nf3',
    alsoGood: [],
    pv: ['g1f3'],
    kind: 'blunder',
    winLoss: 25,
    motif,
    explanation: '',
    hint: '',
    srs: newCard(now),
    updatedAt: now,
  };
}

describe('personal Chess.com coach report and adaptive 30/60/90 plans', () => {
  it('diagnoses distinct weakness and strength from analysed Chess.com games', () => {
    const games = [
      makeAnalysedGame('g1', { openingAcc: 89, middleAcc: 74, endAcc: 58, blunders: 1, outcome: 'win', opening: 'الافتتاح الإيطالي' }),
      makeAnalysedGame('g2', { openingAcc: 86, middleAcc: 72, endAcc: 55, blunders: 1, outcome: 'win', opening: 'الافتتاح الإيطالي' }),
      makeAnalysedGame('g3', { openingAcc: 88, middleAcc: 71, endAcc: 57, blunders: 1, outcome: 'draw', opening: 'الافتتاح الإيطالي' }),
      makeAnalysedGame('g4', { openingAcc: 60, middleAcc: 68, endAcc: 52, blunders: 2, outcome: 'loss', opening: 'الدفاع الصقلي' }),
    ];
    const cards = [makeCard('c1', 'fork'), makeCard('c2', 'fork'), makeCard('c3', 'fork')];
    const report = buildCoachReport({
      profile: { rating: 1150, tacticsRating: 1200 },
      games,
      cards,
      progress: [],
      endgames: new Map(),
      openings: new Map(),
      now: new Date(2026, 11, 26, 12).getTime(), // Saturday -> weakness day
    });

    expect(report.analysedGames).toBe(4);
    expect(report.onlineGames).toBe(4);
    expect(report.weakness).not.toBeNull();
    expect(report.strength).not.toBeNull();
    expect(report.weakness?.skillId).not.toBe(report.strength?.skillId);
    expect(report.bestOpening?.name).toBe('الافتتاح الإيطالي');
    expect(report.adaptive.tacticMotif).toBe('fork');
    expect(report.weekSchedule).toHaveLength(7);
    expect(report.weekSchedule.filter((d) => d.today)).toHaveLength(1);
  });

  it('routes hanging-piece blunders to the vision hanging scanner', () => {
    const games = [
      makeAnalysedGame('g1', { openingAcc: 80, middleAcc: 70, endAcc: 72, blunders: 5, outcome: 'loss', opening: 'الافتتاح الإيطالي' }),
      makeAnalysedGame('g2', { openingAcc: 82, middleAcc: 71, endAcc: 74, blunders: 4, outcome: 'loss', opening: 'الافتتاح الإيطالي' }),
      makeAnalysedGame('g3', { openingAcc: 79, middleAcc: 69, endAcc: 70, blunders: 5, outcome: 'loss', opening: 'الافتتاح الإيطالي' }),
    ];
    const cards = [makeCard('h1', 'hangingPiece'), makeCard('h2', 'hangingPiece'), makeCard('h3', 'hangingPiece')];
    const report = buildCoachReport({
      profile: { rating: 1050, tacticsRating: 1100 },
      games,
      cards,
      progress: [],
      endgames: new Map(),
      openings: new Map(),
    });
    expect(report.adaptive.hangingAlert).toBe(true);
    expect(report.weakness?.route).toBe('/vision?tab=hanging');
  });

  it('refreshes an unstarted placeholder log with adaptive coach blocks and shares active adaptive hints', async () => {
    const adaptive = { focusKind: 'strategy' as const, extraKind: 'calculation' as const, tacticMotif: 'fork' as const, hangingAlert: false, reason: 'focus strategy' };
    sessionStore.set({
      log: {
        id: new Date().toLocaleDateString('en-CA'),
        mode: 60,
        blocks: planFor(60, false, 1200),
        current: 0,
        totalSec: 120,
        completed: false,
        gameIds: ['free1'],
        updatedAt: Date.now(),
      },
      running: false,
    });
    const started = await startSession(60, adaptive);
    expect(started.blocks.some((b) => b.kind === 'strategy')).toBe(true);
    expect(started.totalSec).toBe(120);
    expect(started.gameIds).toEqual(['free1']);

    setActiveAdaptive(adaptive);
    const v = await blockTarget('vision');
    expect(v.route).toBe('/vision?tab=hanging');
    setActiveAdaptive(undefined);
  });

  it('adapts 30, 60, and 90m plans with exact minute totals and zero duplicate blocks', () => {
    const adaptive = { focusKind: 'strategy' as const, extraKind: 'calculation' as const, hangingAlert: false, reason: 'test' };
    for (const mode of [30, 60, 90] as const) {
      const blocks = planFor(mode, false, 1200, adaptive);
      expect(blocks.reduce((s, b) => s + b.targetSec, 0)).toBe(mode * 60);
      expect(new Set(blocks.map((b) => b.kind)).size).toBe(blocks.length);
      expect(blocks.some((b) => b.kind === 'strategy')).toBe(true);
    }
    expect(normalizeSessionMode(180)).toBe(90);
    expect(normalizeSessionMode(30)).toBe(30);
    expect(normalizeSessionMode(60)).toBe(60);
    expect(normalizeSessionMode(90)).toBe(90);
  });

  it('resolves concrete routes and preview boards for strategy, calculation, and masters blocks', async () => {
    const s = await blockTarget('strategy');
    expect(s.route).toMatch(/^\/strategy\//);
    expect(s.board?.fen).toBeTruthy();

    const c = await blockTarget('calculation');
    expect(c.route).toBe('/calculation');

    const m = await blockTarget('masters');
    expect(m.route).toMatch(/^\/masters\//);
    expect(m.board?.fen).toBeTruthy();

    const p = await blockTarget('play');
    expect(p.route).toBe('/play?mode=thematic');
    expect(p.board?.fen).toBeTruthy();
  });

  it('builds rich Thematic Sparring scenarios (opening, strategy, Chess.com revenge, endgame) and supports previous-day replay', async () => {
    await db.mistakeCards.clear();
    await db.games.clear();
    const g = makeAnalysedGame('chesscom1', { openingAcc: 80, middleAcc: 64, endAcc: 70, blunders: 2, outcome: 'loss', opening: 'الافتتاح الإيطالي' });
    await db.games.put(g);
    await db.mistakeCards.put({ ...makeCard('revenge1', 'fork'), gameId: 'chesscom1' });

    const scenarios = await buildThematicScenarios({ focusKind: 'strategy', extraKind: 'openings', hangingAlert: false, reason: 'strategy day' });
    expect(scenarios.map((s) => s.kind)).toEqual(['strategy', 'opening', 'mistake', 'endgame']);
    expect(scenarios[0].startFen).toBeTruthy();
    expect(scenarios[1].sans?.length).toBeGreaterThan(0);
    expect(scenarios[2].badge).toContain('Chess.com');
    expect(scenarios.every((s) => s.goals.length > 0)).toBe(true);

    // Previous-day navigation & Round-1 replay preserve today's completed session count & training time
    sessionStore.set({
      log: {
        id: new Date().toLocaleDateString('en-CA'),
        mode: 60,
        blocks: planFor(60, false, 1150),
        current: 4,
        totalSec: 1800,
        completed: true,
        round: 1,
        gameIds: ['g1'],
        updatedAt: Date.now(),
      },
      running: false,
    });
    const report = buildCoachReport({
      profile: { rating: 1150, tacticsRating: 1150 },
      games: [g],
      cards: [],
      progress: [],
      endgames: new Map(),
      openings: new Map(),
      now: new Date(2026, 11, 23, 12).getTime(), // Wednesday = dayIndex 4
    });
    const yesterday = adaptiveForDay(report, 3); // Tuesday
    expect(yesterday.reason).toContain('الثلاثاء');
    const replayed = await startDayPlan(60, yesterday);
    expect(replayed.blocks.reduce((s, b) => s + b.targetSec, 0)).toBe(3600);
    expect(replayed.blocks).toHaveLength(5);
    expect(replayed.totalSec).toBe(1800);
    expect(sessionsDone(replayed)).toBe(1);
  });

  it('classifies custom-FEN middlegame thematic games as middlegame (not opening)', async () => {
    const stubEngine = {
      search: async () => ({
        bestMove: 'e4e5',
        stopped: false,
        lines: [{ rank: 1, depth: 10, cp: 30, mate: null, pv: ['e4e5'] }],
      }),
    };
    // Move 18 middlegame position with full queens & rooks
    const middlegameFen = 'r2q1rk1/ppp2ppp/2np1n2/2b1p3/2B1P1b1/2PP1N2/PP3PPP/RNBQR1K1 w - - 2 18';
    const res = await analyzeGame(
      stubEngine as never,
      { startFen: middlegameFen, sans: ['h3', 'Bh5'], playerColor: 'w' },
      { depth: 10 },
    );
    expect(res).not.toBeNull();
    expect(res!.moves).toHaveLength(2);
    expect(res!.moves[0].phase).toBe('middlegame');
    expect(res!.moves[1].phase).toBe('middlegame');
    expect(res!.opening).toBeNull();
  });
});
