import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db, type DailyLog, type GameRecord, type MistakeCard } from '@/db/dojoDb';
import { analyzeGame, type GameAnalysis } from '@/engine/gameAnalyzer';
import { buildVisualizationTask } from '@/lib/calculation';
import { fenAfter } from '@/lib/chessUtils';
import { adaptiveForStep, buildCoachReport } from '@/lib/coachReport';
import { recordLesson } from '@/lib/lessons';
import { recommendedBotElo } from '@/lib/level';
import { cardsFromAnalysis } from '@/lib/mistakes';
import { blockTarget } from '@/lib/plan';
import { loadPuzzles } from '@/lib/puzzles';
import { weekActivity } from '@/lib/roadmap';
import { cycleCreditsOf, nextBlock, planFor, sessionsDone, sessionStore, setActiveAdaptive, startDayPlan, startSession } from '@/lib/session';
import { normalizeSessionMode } from '@/lib/settings';
import { timeScore } from '@/lib/skills';
import { newCard } from '@/lib/srs';
import { continuePreset } from '@/components/openings/parts';
import { REPERTOIRE } from '@/lib/openings';
import { buildThematicScenarios } from '@/lib/thematicPlay';
import { gamePace, isTimeScramble, remainingClockSec, selectDiagnosticGames } from '@/lib/timeControl';

const EMPTY_BADGES = { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, book: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 };

function makeAnalysedGame(
  id: string,
  opts: {
    openingAcc: number;
    middleAcc: number;
    endAcc: number;
    blunders: number;
    outcome: 'win' | 'loss' | 'draw';
    opening: string;
    timeControl?: string;
  },
): GameRecord {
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
    timeControl: opts.timeControl ?? '600+5',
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

function makeCard(id: string, motif: MistakeCard['motif'], gameId = 'g1'): MistakeCard {
  const now = Date.now();
  return {
    id,
    createdAt: now,
    gameId,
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

function makeLog(id: string, patch: Partial<DailyLog> = {}): DailyLog {
  return {
    id,
    mode: 60,
    blocks: [],
    current: 0,
    totalSec: 1200,
    completed: true,
    round: 1,
    gameIds: [],
    updatedAt: Date.now(),
    ...patch,
  };
}

describe('personal Chess.com coach report, 7-session cycle & 3-min blitz protection', () => {
  it('diagnoses distinct weakness and strength from analysed Rapid games and exposes a 7-session cycle', () => {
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
      logs: [],
      progress: [],
      endgames: new Map(),
      openings: new Map(),
    });

    expect(report.analysedGames).toBe(4);
    expect(report.onlineGames).toBe(4);
    expect(report.paceMode).toBe('rapid_only');
    expect(report.excludedFastGames).toBe(0);
    expect(report.weakness).not.toBeNull();
    expect(report.strength).not.toBeNull();
    expect(report.weakness?.skillId).not.toBe(report.strength?.skillId);
    expect(report.nextToLearn).not.toBeNull();
    expect(report.nextToLearn?.route).not.toBe(report.weakness?.route);
    expect(report.bestOpening?.name).toBe('الافتتاح الإيطالي');
    expect(report.adaptive.tacticMotif).toBe('fork');
    expect(report.cycleNumber).toBe(1);
    expect(report.currentStep).toBe(0);
    expect(report.cycleSchedule).toHaveLength(7);
    expect(report.cycleSchedule.filter((s) => s.current)).toHaveLength(1);
    expect(report.cycleSchedule[0].current).toBe(true);
  });

  it('advances the 7-session cycle ONLY when sessions are completed and rolls over to Cycle 2 after 7 sessions', async () => {
    const base = {
      profile: { rating: 1150, tacticsRating: 1150 },
      games: [],
      cards: [],
      progress: [],
      endgames: new Map(),
      openings: new Map(),
    };

    // 2 completed sessions -> stays on Step 2 (الجلسة 3) even if user skips days
    const r2 = buildCoachReport({ ...base, logs: [makeLog('2026-12-10', { cycleCredits: 1 }), makeLog('2026-12-15', { cycleCredits: 1 })] });
    expect(r2.cycleNumber).toBe(1);
    expect(r2.currentStep).toBe(2);
    expect(r2.cycleSchedule.filter((s) => s.done)).toHaveLength(2);
    expect(r2.cycleSchedule[2].current).toBe(true);

    // 7 completed sessions -> rolls over to Cycle 2, Step 0 (الجلسة 1)
    const r7 = buildCoachReport({ ...base, logs: [makeLog('2026-12-10', { cycleCredits: 4 }), makeLog('2026-12-15', { cycleCredits: 3 })] });
    expect(r7.cycleNumber).toBe(2);
    expect(r7.currentStep).toBe(0);
    expect(r7.cycleSchedule.every((s) => !s.done)).toBe(true);
    expect(r7.cycleSchedule[0].current).toBe(true);

    // Replaying an earlier step via startDayPlan(..., true) does NOT advance cycleCredits when finished
    sessionStore.set({
      log: makeLog(new Date().toLocaleDateString('en-CA'), { completed: true, round: 1, cycleCredits: 1 }),
      running: false,
    });
    const prev = adaptiveForStep(r2, 1);
    expect(prev.reason).toContain('جلسة 2');
    const replayed = await startDayPlan(60, prev, true);
    expect(replayed.isReplay).toBe(true);
    expect(cycleCreditsOf(replayed)).toBe(1);
    expect(sessionsDone(replayed)).toBe(1);
    while (nextBlock()) {
      /* finish every block of the replayed session */
    }
    expect(cycleCreditsOf(sessionStore.get().log)).toBe(1); // replay did NOT skip real next step!
  });

  it('gives every session the pillar it is named after', () => {
    for (const rating of [500, 1300]) {
      const report = buildCoachReport({ profile: { rating, tacticsRating: rating }, games: [], cards: [], progress: [], endgames: new Map(), openings: new Map() });
      for (const mode of [30, 60, 90] as const) {
        const plans = report.cycleSchedule.map((step) => {
          const plan = planFor(mode, false, rating, adaptiveForStep(report, step.stepIndex));
          expect(plan.map((b) => b.kind)).toContain(step.kind);
          expect(plan.reduce((sum, b) => sum + b.targetSec, 0)).toBe(mode * 60);
          return JSON.stringify(plan.map((b) => [b.kind, b.targetSec]));
        });
        expect(plans[1]).not.toBe(plans[0]); // two sessions in a row are never the same
      }
    }
    // Every step in the 7-session chain has a distinct Arabic mission title & goal,
    // and Session 2 (openings) pairs Openings directly with Middlegame Strategy in 60m & 90m (1000+).
    const rep = buildCoachReport({ profile: { rating: 1200, tacticsRating: 1200 }, games: [], cards: [], progress: [], endgames: new Map(), openings: new Map() });
    expect(rep.cycleSchedule.every((s) => s.title.length > 4 && s.goal.length > 15)).toBe(true);
    const step2 = adaptiveForStep(rep, 1);
    expect(planFor(60, false, 1200, step2).map((b) => b.kind)).toEqual(['openings', 'strategy', 'tactics', 'play', 'review']);
    expect(planFor(90, false, 1200, step2).map((b) => b.kind)).toContain('strategy');

    // Once 6+ opening lines are passed, Stage 1 nextToLearn promotes Middlegame Strategy over grinding more openings.
    const manyOpenings = new Map(REPERTOIRE[0].lines.map((l) => [l.id, { learned: true, runs: 1, best: 1, last: 1, passed: true, srs: null }]));
    const afterWhite = buildCoachReport({ profile: { rating: 1200, tacticsRating: 1200 }, games: [], cards: [], progress: [], endgames: new Map(), openings: manyOpenings });
    expect(afterWhite.nextToLearn?.route).toMatch(/^\/strategy\//);

    // Continuing any opening line vs bot keeps its middlegame plan card attached!
    const preset = continuePreset(REPERTOIRE[0], REPERTOIRE[0].lines[0], true);
    expect(preset.goalCard?.goals.length).toBeGreaterThanOrEqual(2);
  });

  it('starts the real next session while a replay is half done, so finishing it counts', async () => {
    sessionStore.set({ log: null, running: false });
    await db.dailyLogs.clear();
    await startDayPlan(60, undefined, true);
    nextBlock(); // one block of the replay is done, then the player goes home
    const log = await startSession(60);
    expect(log.isReplay).toBe(false);
    expect(log.blocks.every((b) => !b.done)).toBe(true);
    while (nextBlock()) {
      /* finish every block */
    }
    expect(cycleCreditsOf(sessionStore.get().log)).toBe(1);
  });

  it('protects Coach Report, Skills, Insights, and Mistake Bank from 3-min Blitz & 1-min Bullet distortion', () => {
    expect(gamePace('60+0')).toBe('bullet');
    expect(gamePace('120+1')).toBe('bullet');
    expect(gamePace('180+0')).toBe('blitz');
    expect(gamePace('180+2')).toBe('blitz');
    expect(gamePace('300+0')).toBe('blitz');
    expect(gamePace('600+0')).toBe('rapid');
    expect(gamePace('600+5')).toBe('rapid');
    expect(gamePace('')).toBe('rapid');

    // Time-scramble detection on a 3-min (180+0) game
    const moveTimes = Array(30).fill(11_500); // 15 white moves * 11.5s = 172.5s spent -> ~7.5s left before ply 31!
    const blitzGame = { timeControl: '180+0', moveTimes: [...moveTimes, 1000], playerColor: 'w' as const, startFen: undefined };
    expect(remainingClockSec(blitzGame, 1)).toBe(180);
    expect(remainingClockSec(blitzGame, 31)!).toBeLessThan(15);
    expect(isTimeScramble(blitzGame, 5)).toBe(false);
    expect(isTimeScramble(blitzGame, 31)).toBe(true);
    expect(timeScore({ ...blitzGame, termination: 'time', outcome: 'loss' })).toBeNull();

    // When 3+ Rapid games exist, 3-min Blitz & 1-min Bullet chaos are excluded from Coach Report
    const games = [
      makeAnalysedGame('r1', { openingAcc: 86, middleAcc: 82, endAcc: 58, blunders: 0, outcome: 'win', opening: 'الافتتاح الإيطالي', timeControl: '600+5' }),
      makeAnalysedGame('r2', { openingAcc: 85, middleAcc: 80, endAcc: 55, blunders: 1, outcome: 'win', opening: 'الافتتاح الإيطالي', timeControl: '600+0' }),
      makeAnalysedGame('r3', { openingAcc: 84, middleAcc: 79, endAcc: 56, blunders: 0, outcome: 'draw', opening: 'الافتتاح الإيطالي', timeControl: '900+10' }),
      // Chaotic 3-min & 1-min games full of blunders
      makeAnalysedGame('b1', { openingAcc: 40, middleAcc: 30, endAcc: 20, blunders: 9, outcome: 'loss', opening: 'الدفاع الصقلي', timeControl: '180+0' }),
      makeAnalysedGame('b2', { openingAcc: 35, middleAcc: 25, endAcc: 15, blunders: 11, outcome: 'loss', opening: 'الدفاع الصقلي', timeControl: '60+0' }),
    ];
    const cards = [
      makeCard('bc1', 'hangingPiece', 'b1'),
      makeCard('bc2', 'hangingPiece', 'b1'),
      makeCard('bc3', 'hangingPiece', 'b2'),
      makeCard('rc1', 'fork', 'r2'),
    ];
    const diag = selectDiagnosticGames(games);
    expect(diag.mode).toBe('rapid_only');
    expect(diag.excludedFastCount).toBe(2);
    expect(diag.games.map((g) => g.id).sort()).toEqual(['r1', 'r2', 'r3']); // made in the same instant, so in any order

    const report = buildCoachReport({
      profile: { rating: 1200, tacticsRating: 1200 },
      games,
      cards,
      progress: [],
      endgames: new Map(),
      openings: new Map(),
    });
    expect(report.paceMode).toBe('rapid_only');
    expect(report.excludedFastGames).toBe(2);
    expect(report.analysedGames).toBe(3);
    // Mistake cards from excluded blitz/bullet games must not hijack top motif!
    expect(report.insights.motifs.map((m) => m.motif)).toEqual(['fork']);
    expect(report.adaptive.hangingAlert).toBe(false);
  });

  it('skips bullet & time-scramble moves when creating mistake cards', () => {
    const fakeMove = (ply: number) => ({
      ply,
      color: 'w' as const,
      san: 'Qh5',
      uci: 'd1h5',
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1',
      lines: [{ cp: 50, mate: null, pv: ['g1f3'] }],
      reply: { cp: 400, mate: null, pv: ['g7g6'] },
      bestUci: 'g1f3',
      bestSan: 'Nf3',
      evalBefore: { cp: 50, mate: null },
      evalAfter: { cp: -400, mate: null },
      winBefore: 55,
      winAfter: 15,
      loss: 40,
      cpl: 450,
      accuracy: 20,
      badge: 'blunder' as const,
      phase: 'middlegame' as const,
    });
    const analysis = {
      version: 1 as const,
      depth: 12,
      at: Date.now(),
      startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      finalFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: [fakeMove(3), fakeMove(31)],
      white: {} as never,
      black: {} as never,
      opening: null,
      critical: [3, 31],
    };

    // Bullet and 3-min Blitz produce 0 mistake cards; Rapid skips acute time-scramble moves (<20s left)
    expect(cardsFromAnalysis({ id: 'bul', playerColor: 'w', timeControl: '60+0', moveTimes: [] }, analysis)).toHaveLength(0);
    expect(cardsFromAnalysis({ id: 'blz', playerColor: 'w', timeControl: '180+0', moveTimes: [] }, analysis)).toHaveLength(0);

    // Rapid 10+0 keeps calm early move (ply 3) and skips acute time-scramble move (ply 31, <20s left)
    const rapidTimes = [...Array(30).fill(39_500), 1000]; // 15 white moves * 39.5s = 592.5s -> 7.5s left before ply 31
    const cards = cardsFromAnalysis({ id: 'rap', playerColor: 'w', timeControl: '600+0', moveTimes: rapidTimes }, analysis);
    expect(cards.map((c) => c.ply)).toEqual([3]);
  });

  it('routes hanging-piece blunders to the vision hanging scanner and floors activity minutes cleanly', () => {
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

    // 580s (9m40s) must show 9 minutes (not 10 without a streak checkmark!)
    const activity = weekActivity([makeLog('2026-12-22', { totalSec: 580, completed: false })], ['2026-12-22']);
    expect(activity[0]).toEqual({ id: '2026-12-22', minutes: 9, counted: false });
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

    // The board on the home page is the very position that opens behind the button.
    const puzzles = await loadPuzzles();
    const c = await blockTarget('calculation');
    const id = new URLSearchParams(c.route.split('?')[1]).get('puzzle');
    expect(c.route).toMatch(/^\/calculation\?puzzle=/);
    expect(buildVisualizationTask(puzzles.find((x) => x.id === id)!, 2)?.shownFen).toBe(c.board?.fen);

    await db.mistakeCards.clear();
    await recordLesson('fork', 6); // today's lesson is done, so puzzles are next
    const t = await blockTarget('tactics', { focusKind: 'vision', extraKind: 'strategy', tacticMotif: 'fork', hangingAlert: false, reason: 'test' });
    const query = new URLSearchParams(t.route.split('?')[1]);
    const own = puzzles.find((x) => x.id === query.get('puzzle'))!;
    expect(query.get('motif')).toBe('fork');
    expect(own.motifs).toContain('fork');
    expect(fenAfter(own.fen, own.moves[0])).toBe(t.board?.fen);

    const m = await blockTarget('masters');
    expect(m.route).toMatch(/^\/masters\//);
    expect(m.board?.fen).toBeTruthy();

    const p = await blockTarget('play');
    expect(p.route).toBe('/play?mode=thematic');
    expect(p.board?.fen).toBeTruthy();
  });

  it('builds rich Thematic Sparring scenarios and classifies custom-FEN middlegames accurately', async () => {
    await db.mistakeCards.clear();
    await db.games.clear();
    const g = makeAnalysedGame('chesscom1', { openingAcc: 80, middleAcc: 64, endAcc: 70, blunders: 2, outcome: 'loss', opening: 'الافتتاح الإيطالي' });
    await db.games.put(g);
    await db.mistakeCards.put({ ...makeCard('revenge1', 'fork', 'chesscom1') });

    const scenarios = await buildThematicScenarios({ focusKind: 'strategy', extraKind: 'openings', hangingAlert: false, reason: 'strategy day' });
    expect(scenarios.map((s) => s.kind)).toEqual(['strategy', 'opening', 'mistake', 'endgame']);
    expect(scenarios[0].startFen).toBeTruthy();
    expect(scenarios[1].sans?.length).toBeGreaterThan(0);
    expect(scenarios[2].badge).toContain('Chess.com');
    expect(scenarios.every((s) => s.goals.length > 0)).toBe(true);

    // Endgame session leads with Endgame; Weakness session leads with Revenge Mistake!
    const endScenarios = await buildThematicScenarios({ focusKind: 'endgames', extraKind: 'strategy', hangingAlert: false, reason: 'endgame day' });
    expect(endScenarios[0].kind).toBe('endgame');
    const weakScenarios = await buildThematicScenarios({ focusKind: 'tactics', extraKind: 'strategy', hangingAlert: false, isWeaknessSession: true, reason: 'weakness day' });
    expect(weakScenarios[0].kind).toBe('mistake');

    // Recommended bot Elo follows scanned Chess.com rapid opponents when available
    const bot = recommendedBotElo([{ ...g, playerElo: 1180, opponentElo: 1215 }], 900);
    expect(bot.elo).toBe(1200);
    expect(bot.online?.theirs).toBe(1215);

    const stubEngine = {
      search: async () => ({
        bestMove: 'e4e5',
        stopped: false,
        lines: [{ rank: 1, depth: 10, cp: 30, mate: null, pv: ['e4e5'] }],
      }),
    };
    const middlegameFen = 'r2q1rk1/ppp2ppp/2np1n2/2b1p3/2B1P1b1/2PP1N2/PP3PPP/RNBQR1K1 w - - 2 18';
    const res = await analyzeGame(stubEngine as never, { startFen: middlegameFen, sans: ['h3', 'Bh5'], playerColor: 'w' }, { depth: 10 });
    expect(res).not.toBeNull();
    expect(res!.moves).toHaveLength(2);
    expect(res!.moves[0].phase).toBe('middlegame');
    expect(res!.moves[1].phase).toBe('middlegame');
    expect(res!.opening).toBeNull();
  });
});
