import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { dayId, db, type DailyLog, type GameRecord, type MistakeCard } from '@/db/dojoDb';
import type { GameAnalysis } from '@/engine/gameAnalyzer';
import { ENDGAMES, positionKeyOf } from '@/lib/endgames';
import { buildInsights, trainingCalendar } from '@/lib/insights';
import { backAction } from '@/lib/native';
import { branchPly, dueLines, findLine, knownLines, lineFens, lineStatus, movesText, nextLine, recommendedMoves, REPERTOIRE, summarise, type OpeningProgress } from '@/lib/openings';
import { blockTarget, enterSession, nextEndgame } from '@/lib/plan';
import { databaseName, readPlayers, scoped } from '@/lib/players';
import { rankFor, RANKS, trainingTime } from '@/lib/ranks';
import { openRatingFor, STAGES } from '@/lib/roadmap';
import { blockTitle, loadToday, nextBlock, planForRound, previewPlan, roundOf, sessionsDone, sessionStore, startSession } from '@/lib/session';
import { clampRating, contentRating, currentModels, DEFAULT_SETTINGS, keepOpened, knownNames, openContent, profileStore, splitNames } from '@/lib/settings';
import { newCard } from '@/lib/srs';
import { placePicture, resolveSurface } from '@/lib/wallpapers';

const kinds = (blocks: { kind: string }[]) => blocks.map((b) => b.kind);

describe('training goes on after the daily session', () => {
  beforeEach(async () => {
    await db.dailyLogs.clear();
    sessionStore.set({ log: null, running: false });
  });
  const finish = () => {
    while (nextBlock());
  };

  it('opens a new session with other material each time, and the time keeps adding up', async () => {
    const first = await startSession(60);
    expect(roundOf(first)).toBe(1);
    sessionStore.set({ log: { ...sessionStore.get().log!, totalSec: 3600, gameIds: ['a', 'b'] } });
    finish();
    expect(sessionStore.get()).toMatchObject({ running: false, log: { completed: true } });
    expect(sessionsDone(sessionStore.get().log)).toBe(1);

    const preview = await previewPlan(60);
    const second = await startSession(60);
    expect(kinds(second.blocks)).toEqual(kinds(preview));
    expect(kinds(second.blocks)).toEqual(['openings', 'endgames', 'play', 'review']); // what a 60-minute day leaves out
    expect(second).toMatchObject({ round: 2, completed: false, totalSec: 3600, gameIds: ['a', 'b'], gamesBefore: 2 });
    finish();
    const third = await startSession(60);
    expect(third.round).toBe(3);
    expect(sessionsDone(third)).toBe(2);
    expect(await db.dailyLogs.count()).toBe(1); // still one day in the calendar
  });

  it('survives closing the app in the middle of an extra session', async () => {
    await startSession(30);
    finish();
    await startSession(30);
    nextBlock();
    await new Promise((r) => setTimeout(r, 20));
    sessionStore.set({ log: null, running: false });
    await loadToday();
    expect(sessionStore.get().log).toMatchObject({ id: dayId(), round: 2, current: 1, completed: false });
    expect((await startSession(30)).round).toBe(2); // resumes, does not skip ahead
  });

  it('keeps the length the player asked for', () => {
    for (const mode of [30, 60, 90] as const)
      for (const round of [2, 3, 4, 5]) {
        const minutes = planForRound(mode, round, false, 1200).reduce((n, b) => n + b.targetSec, 0) / 60;
        expect(Math.abs(minutes - mode), `${mode}/${round}`).toBeLessThanOrEqual(2);
      }
    expect(kinds(planForRound(60, 5, false, 1200))).toEqual(kinds(planForRound(60, 2, false, 1200)));
  });

  it('names one game and two games correctly', () => {
    expect(blockTitle({ kind: 'play', games: 1 })).toMatch(/^مباراة /);
    expect(blockTitle({ kind: 'play', games: 2 })).toMatch(/^مباراتان /);
  });
});

describe('the plan names the exact next step', () => {
  it('starts endgames at the first unsolved basic one', () => {
    const none = new Map<string, { solved: boolean }>();
    expect(nextEndgame(none, 900)?.id).toBe(ENDGAMES.find((d) => d.tier === 1)!.id);
    const basics = new Map(ENDGAMES.filter((d) => d.tier === 1).flatMap((d) => d.positions.map((_, i) => [positionKeyOf(d, i), { solved: true }] as const)));
    expect(nextEndgame(basics, 900)?.tier).toBe(2); // a beginner who finished the basics goes on
    expect(nextEndgame(basics, 1600)?.tier).toBe(2);
    const all = new Map(ENDGAMES.flatMap((d) => d.positions.map((_, i) => [positionKeyOf(d, i), { solved: true }] as const)));
    expect(nextEndgame(all, 2400)).toBeNull();
  });
  it('sends the openings block to a real line', async () => {
    const { route, detail } = await blockTarget('openings');
    expect(findLine(route.replace('/openings/', ''))).not.toBeNull();
    expect(detail).toBeTruthy();
  });
  it('opens tactics directly without detouring into lessons, and lets enterSession start at any step', async () => {
    await db.dailyLogs.clear();
    sessionStore.set({ log: null, running: false });
    const target = await blockTarget('tactics');
    expect(target.route).toMatch(/^\/tactics\?daily=1/);
    const playRoute = await enterSession(30, undefined, false, 2);
    expect(playRoute).toBe('/play?mode=thematic');
    expect(sessionStore.get().log?.current).toBe(2);
    expect(sessionStore.get().running).toBe(true);
  });
});

describe('where each opening line stands', () => {
  const p = (patch: Partial<OpeningProgress>): OpeningProgress => ({ learned: false, runs: 0, best: 0, last: 0, passed: false, srs: null, ...patch });
  const due = { ...newCard(0), dueAt: 5 };

  it('climbs from new to mastered', () => {
    const line = { minRating: 0 };
    expect(lineStatus(line, p({}), 400)).toBe('new');
    expect(lineStatus(line, p({ learned: true }), 400)).toBe('learned');
    expect(lineStatus(line, p({ learned: true, runs: 1, best: 0.5 }), 400)).toBe('trying');
    expect(lineStatus(line, p({ runs: 2, best: 0.9, passed: true, srs: due }), 400)).toBe('passed');
    expect(lineStatus(line, p({ passed: true, srs: { ...due, intervalDays: 60, reps: 5 } }), 400)).toBe('mastered');
    expect(lineStatus({ minRating: 2000 }, p({}), 1200)).toBe('locked');
    expect(lineStatus({ minRating: 2000 }, p({}), 2000)).toBe('new');
  });

  it('finishes what was begun, then gives every opening its first line before going deeper', () => {
    const begun = REPERTOIRE[3].lines[1].id;
    expect(nextLine(new Map([[begun, p({ learned: true })]]), 1200)?.line.id).toBe(begun);
    const progress = new Map<string, OpeningProgress>();
    const order: string[] = [];
    for (let i = 0; i < REPERTOIRE.length; i++) {
      const next = nextLine(progress, 1200)!;
      order.push(next.opening.id);
      progress.set(next.line.id, p({ passed: true, best: 1, runs: 1 }));
    }
    expect(new Set(order).size).toBe(REPERTOIRE.length);
  });

  it('ends when everything open was passed, and opens deeper lines early on request', () => {
    const open = REPERTOIRE.flatMap((o) => o.lines).filter((l) => l.minRating === 0);
    const progress = new Map(open.map((l) => [l.id, p({ passed: true, best: 1, runs: 1, srs: due })]));
    expect(nextLine(progress, 1200)).toBeNull();
    const deeper = nextLine(progress, openRatingFor(STAGES[3]));
    expect(deeper?.line.minRating).toBe(2000);
    expect(summarise(REPERTOIRE[0], progress, 1200).passed).toBe(REPERTOIRE[0].lines.filter((l) => l.minRating === 0).length);
    expect(dueLines(progress, 10)).toHaveLength(open.length);
    expect(knownLines(progress)).toHaveLength(open.length);
  });

  it('knows every position and accepts the other good moves of the repertoire', () => {
    const { opening, line } = findLine('italian-main')!;
    expect(lineFens(line)).toHaveLength(line.moves.length + 1);
    expect([...recommendedMoves(lineFens(line)[0])]).toEqual(['e4']);
    // 3.Bc4 is the Italian; the Open Sicilian answers another first move, so the two never mix.
    expect([...recommendedMoves(lineFens(line)[4])]).toEqual(['Bc4']);
    expect(branchPly(opening, line)).toBeGreaterThan(4);
    expect(movesText(line, 4, 3)).toBe('3.Bc4 Bc5 4.c3');
  });
});

describe('ranks', () => {
  it('promote by time really trained', () => {
    expect(rankFor(0)).toMatchObject({ index: 0, progress: 0, rank: { name: 'بيدق' }, next: { name: 'حصان' } });
    expect(rankFor(3600)).toMatchObject({ index: 0, progress: 0.5, left: 3600 });
    expect(rankFor(2 * 3600).rank.name).toBe('حصان');
    expect(rankFor(1e9)).toMatchObject({ index: RANKS.length - 1, next: null, progress: 1 });
  });
  it('spell the time left in correct Arabic', () => {
    expect([60, 120, 600, 3600, 7200, 3 * 3600 + 20 * 60, 11 * 3600].map(trainingTime)).toEqual(['دقيقة', 'دقيقتان', '10 دقائق', 'ساعة', 'ساعتان', '3 ساعات و20 دقيقة', '11 ساعة']);
  });
});

describe('progress page', () => {
  const side = (accuracy: number, blunder: number) => ({ accuracy, badges: { blunder }, phases: { opening: { accuracy: 80, moves: 10 }, middlegame: { accuracy, moves: 20 } } });
  const game = (i: number, accuracy: number, patch: Partial<GameRecord> = {}): GameRecord =>
    ({ id: `g${i}`, createdAt: i, updatedAt: i, source: 'import', white: 'SampleHero', black: `rival${i}`, playerColor: 'w', timeControl: '', sans: Array(30).fill('e4'), moveTimes: [], result: '1-0', outcome: i % 2 ? 'win' : 'loss', termination: 'import', pgn: '', reviewStatus: 'done', analysis: { at: i, moves: [], critical: [], white: side(accuracy, i < 10 ? 4 : 1), black: side(50, 9), opening: { eco: 'C50', ar: 'الافتتاح الإيطالي' } } as unknown as GameAnalysis, ...patch }) as GameRecord;

  it('compares the last ten games with the ten before, archived ones included', () => {
    const games = Array.from({ length: 20 }, (_, i) => game(i, i < 10 ? 60 : 80, { archived: i < 10 }));
    const cards = [{ motif: 'fork' }, { motif: 'fork' }, { motif: 'hangingPiece' }, { motif: 'fork', deletedAt: 1 }] as MistakeCard[];
    const s = buildInsights(games, cards);
    expect(s).toMatchObject({ games: 20, score: 0.5, accuracy: { now: 80, before: 60 }, blunders: { now: 1, before: 4 } });
    expect(s.series.map((x) => x.at)).toEqual([...s.series.map((x) => x.at)].sort((a, b) => a - b)); // oldest first on the chart
    expect(s.motifs[0]).toEqual({ motif: 'fork', count: 2, trainable: true });
    expect(s.openings[0]).toMatchObject({ name: 'الافتتاح الإيطالي', games: 20, color: 'w' });
    expect(s.phases.map((x) => x.moves)).toEqual([200, 400, 0]);
  });
  it('is honest when there is not enough to compare', () => {
    expect(buildInsights([game(1, 70)], [])).toMatchObject({ games: 1, accuracy: { now: 70, before: null } });
    expect(buildInsights([], []).games).toBe(0);
  });
  it('draws full weeks from Saturday to Friday', () => {
    const now = new Date(2026, 11, 22, 20).getTime(); // a Tuesday
    const weeks = trainingCalendar([{ id: '2026-12-21', totalSec: 1800 } as DailyLog], 16, now);
    expect(weeks).toHaveLength(16);
    expect(new Date(`${weeks[15][0].id}T12:00`).getDay()).toBe(6);
    expect(weeks[15][2]).toEqual({ id: '2026-12-21', minutes: 30, future: false });
    expect(weeks[15].map((d) => d.future)).toEqual([false, false, false, false, true, true, true]);
  });
});

describe('an app for everyone', () => {
  it('starts without any personal name', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ chesscomUser: '', lichessUser: '', usernames: '', fetchCount: 3, tidyGames: true });
    expect(knownNames({ chesscomUser: 'a', lichessUser: '', usernames: 'c' })).toBe('a, c');
  });
  it('moves the old shared name box to the Chess.com box once', () => {
    expect(splitNames({ usernames: 'first، second' } as never)).toMatchObject({ chesscomUser: 'first', usernames: 'second' });
    expect(splitNames({ usernames: 'x', chesscomUser: '' } as never)).toMatchObject({ chesscomUser: '', usernames: 'x' });
  });
  it('replaces switched-off AI models but keeps a model the player typed', () => {
    const models = currentModels({ gemini: 'gemini-2.5-flash', openai: 'my-own-model', anthropic: '' });
    expect(models.gemini).toBe(DEFAULT_SETTINGS.llmModel.gemini);
    expect(models.openai).toBe('my-own-model');
    expect(models.anthropic).toBe(DEFAULT_SETTINGS.llmModel.anthropic);
  });
  it('covers 500 to 2500 and lets anyone open later content', async () => {
    expect([100, 500, 1234.4, 9000].map(clampRating)).toEqual([500, 500, 1234, 2500]);
    expect(contentRating({ rating: 700, settings: DEFAULT_SETTINGS })).toBe(700);
    await openContent(2000);
    await openContent(1500); // opening something easier later never closes anything
    expect(contentRating(profileStore.get().profile)).toBe(2000);
    expect([undefined, 0, 1499, 1800, 2099].map(keepOpened)).toEqual([0, 0, 1499, 2000, 2099]); // opened before the numbers were rounded
  });
  it('gives every player a separate database', () => {
    expect(databaseName('')).toBe('chess-dojo'); // the first player keeps the existing data
    expect(databaseName('p1')).toBe('chess-dojo-p1');
    expect([scoped('k', ''), scoped('k', 'p1')]).toEqual(['k', 'k:p1']);
    expect(readPlayers()).toEqual({ active: '', list: [{ id: '', name: '' }] });
  });
});

describe('background and glass', () => {
  const desktop = { w: 1304, h: 900 };
  const phone = { w: 393, h: 851 };
  const portrait = { w: 415, h: 737 };
  it('shows the whole picture instead of zooming into a corner of it', () => {
    const p = placePicture(portrait, desktop, 'whole');
    expect(p).toMatchObject({ cover: false, h: 900, fadeX: true, fadeY: false });
    if (!p.cover) expect(p.w / p.h).toBeCloseTo(portrait.w / portrait.h, 2);
    expect(placePicture(portrait, desktop, 'fill')).toEqual({ cover: true });
  });
  it('still fills the screen when that hides almost nothing', () => {
    expect(placePicture(portrait, phone, 'whole')).toEqual({ cover: true });
    expect(placePicture({ w: 1920, h: 1080 }, desktop, 'whole')).toEqual({ cover: true });
  });
  it('never blows a small picture up on a very large screen', () => {
    const p = placePicture({ w: 335, h: 597 }, { w: 3400, h: 2000 }, 'whole');
    expect(p).toMatchObject({ cover: false, w: 603, h: 1075, fadeX: true, fadeY: true });
  });
  it('is glass over a wallpaper, solid without one, and whatever the player picked otherwise', () => {
    expect([resolveSurface('auto', true), resolveSurface('auto', false), resolveSurface('glass', false), resolveSurface('solid', true), resolveSurface('clear', true)]).toEqual(['glass', 'solid', 'glass', 'solid', 'clear']);
  });
});

it('the Android back button closes a dialog, steps back, and only then leaves', () => {
  expect(backAction('/play', true, true)).toBe('close-dialog');
  expect(backAction('/play', false, true)).toBe('back');
  expect(backAction('/play', false, false)).toBe('home');
  expect(backAction('/', false, true)).toBe('leave');
});
