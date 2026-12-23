import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, type GameRecord } from '@/db/dojoDb';
import type { GameAnalysis } from '@/engine/gameAnalyzer';
import { analyseAndStore, queuedGames, queueGames, queuePlayed, engineIsNeeded, worthAnalysing } from '@/lib/analysisQueue';
import { engine } from '@/engine/stockfishService';
import { saveFinishedGame } from '@/lib/games';
import { hasFullAnalysis, KEEP_ANALYSED, needsAnalysis, setKeep, tidyGames, toArchive } from '@/lib/gameShelf';
import { checkNewGames } from '@/lib/newGames';
import { cleanUsername, deepScanOnline, fetchLatest, FetchGamesError, trimFetchedWaiting } from '@/lib/onlineGames';
import { blockTarget } from '@/lib/plan';
import { DEFAULT_SETTINGS, profileStore } from '@/lib/settings';

/** The shape of a real Chess.com answer, with invented players. */
const chessCom = (n: number, at: number, extra: Record<string, unknown> = {}) => ({
  url: `https://www.chess.com/game/live/${n}`,
  pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.20"]\n[Round "-"]\n[White "${n % 2 ? 'SampleHero' : `rival${n}`}"]\n[Black "${n % 2 ? `rival${n}` : 'SampleHero'}"]\n[Result "1-0"]\n[WhiteElo "1184"]\n[BlackElo "1210"]\n[TimeControl "180"]\n[UTCDate "2026.12.20"]\n[UTCTime "18:05:${String(n).padStart(2, '0')}"]\n[Link "https://www.chess.com/game/live/${n}"]\n\n1. e4 {[%clk 0:02:57.7]} 1... d5 {[%clk 0:02:59.1]} 2. exd5 {[%clk 0:02:55]} 2... Qxd5 {[%clk 0:02:58]} 1-0\n`,
  time_control: '180',
  end_time: at,
  rated: true,
  time_class: 'blitz',
  rules: 'chess',
  ...extra,
});

let asked: string[] = [];
const answer = (routes: Record<string, unknown>, status = 200) => {
  asked = [];
  vi.stubGlobal('fetch', async (input: string) => {
    asked.push(input);
    const hit = Object.entries(routes).find(([part]) => input.includes(part));
    if (!hit) return new Response('{}', { status: 404 });
    return new Response(typeof hit[1] === 'string' ? hit[1] : JSON.stringify(hit[1]), { status });
  });
};

beforeEach(async () => {
  await db.games.clear();
  profileStore.set({ profile: { ...profileStore.get().profile, settings: DEFAULT_SETTINGS } });
});
afterEach(() => vi.unstubAllGlobals());

describe('games from Chess.com', () => {
  const months = { archives: ['2026/10', '2026/11', '2026/12'].map((m) => `https://api.chess.com/pub/player/samplehero/games/${m}`) };

  it('brings the newest three across months, newest first, and queues them for analysis', async () => {
    answer({
      '/games/archives': months,
      '/games/2026/12': { games: [chessCom(4, 1_766_000_400), chessCom(5, 1_766_000_500)] },
      '/games/2026/11': { games: [chessCom(1, 1_763_000_100), chessCom(3, 1_763_000_300), chessCom(2, 1_763_000_200)] },
    });
    expect(await fetchLatest('chesscom', 'SampleHero', 3)).toEqual({ found: 3, added: 3 });
    expect(asked.map((u) => u.split('/games/')[1])).toEqual(['archives', '2026/12', '2026/11']); // October was not needed
    const queue = await queuedGames();
    expect(queue.map((g) => g.createdAt / 1000)).toEqual([1_766_000_500, 1_766_000_400, 1_763_000_300]);
    expect(queue[0]).toMatchObject({ site: 'chesscom', playerColor: 'w', outcome: 'win', opponentElo: 1210, timeControl: '180+0' });
    expect(queue[1]).toMatchObject({ playerColor: 'b', outcome: 'loss' });
    expect(queue[0].moveTimes.length).toBe(4);
  });

  it('does not add a game twice, and brings back a deleted one only when asked', async () => {
    answer({ '/games/archives': months, '/games/2026/12': { games: [1, 2, 3].map((n) => chessCom(n, 1_766_000_000 + n)) } });
    await fetchLatest('chesscom', 'SampleHero', 3);
    expect(await fetchLatest('chesscom', 'SampleHero', 3)).toEqual({ found: 3, added: 0 });
    const [first] = await queuedGames();
    await db.games.update(first.id, { deletedAt: Date.now() });
    expect((await fetchLatest('chesscom', 'SampleHero', 3, undefined, true)).added).toBe(0);
    expect((await fetchLatest('chesscom', 'SampleHero', 3)).added).toBe(1);
  });

  it('trims excess unreviewed fetched games when the player lowers the count (e.g. 5 to 3)', async () => {
    answer({ '/games/archives': months, '/games/2026/12': { games: [1, 2, 3, 4, 5].map((n) => chessCom(n, 1_766_000_000 + n * 100)) } });
    expect(await fetchLatest('chesscom', 'SampleHero', 5)).toEqual({ found: 5, added: 5 });
    expect(await trimFetchedWaiting(3)).toBe(2);
    const remaining = (await db.games.toArray()).filter((g) => !g.deletedAt && !g.archived);
    expect(remaining).toHaveLength(3);
    expect(remaining.map((g) => g.createdAt / 1000).sort((a, b) => b - a)).toEqual([1_766_000_500, 1_766_000_400, 1_766_000_300]);
  });

  it('deepScanOnline strictly fetches Rapid games (>= 8 min) and skips 3-min Blitz/Bullet for accurate diagnosis', async () => {
    const rapidGame = (n: number, at: number) =>
      chessCom(n, at, {
        pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.20"]\n[Round "-"]\n[White "SampleHero"]\n[Black "rival${n}"]\n[Result "1-0"]\n[WhiteElo "1184"]\n[BlackElo "1210"]\n[TimeControl "600"]\n[UTCDate "2026.12.20"]\n[UTCTime "18:05:${String(n).padStart(2, '0')}"]\n\n1. e4 {[%clk 0:09:57]} 1... d5 {[%clk 0:09:59]} 2. exd5 {[%clk 0:09:55]} 2... Qxd5 {[%clk 0:09:58]} 1-0\n`,
        time_control: '600',
        time_class: 'rapid',
      });
    answer({
      '/games/archives': months,
      '/games/2026/12': {
        games: [
          ...Array.from({ length: 15 }, (_, i) => rapidGame(i + 1, 1_766_000_000 + (i + 1) * 100)),
          chessCom(99, 1_766_999_999), // 3-min blitz must be skipped!
        ],
      },
    });
    const res = await deepScanOnline('chesscom', 'SampleHero', 15, 3);
    expect(res).toEqual({ found: 15, added: 15, queued: 15 });
    const all = await db.games.toArray();
    expect(all.every((g) => g.timeControl === '600+0')).toBe(true);
    expect(all.filter((g) => !g.archived)).toHaveLength(3);
    expect(all.filter((g) => g.archived && g.reviewStatus === 'done')).toHaveLength(12);
    expect(await queuedGames()).toHaveLength(15);
  });

  it('leaves out other chess variants and games without moves', async () => {
    const empty = chessCom(9, 1_766_000_900, { pgn: '[Event "Live Chess"]\n[White "a"]\n[Black "b"]\n[Result "1-0"]\n\n1-0\n' });
    answer({ '/games/archives': months, '/games/2026/12': { games: [chessCom(1, 1_766_000_001), chessCom(7, 1_766_000_700, { rules: 'chess960' }), empty] }, '/games/': { games: [] } });
    expect(await fetchLatest('chesscom', 'SampleHero', 3)).toEqual({ found: 1, added: 1 });
  });

  it('says in Arabic what went wrong', async () => {
    answer({});
    await expect(fetchLatest('chesscom', 'nobody', 3)).rejects.toThrow('لا يوجد لاعب بهذا الاسم');
    answer({ '/games/archives': months }, 429);
    await expect(fetchLatest('chesscom', 'SampleHero', 3)).rejects.toThrow('الانتظار');
    answer({ '/games/archives': { archives: [] } });
    await expect(fetchLatest('chesscom', 'SampleHero', 3)).rejects.toBeInstanceOf(FetchGamesError);
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(fetchLatest('chesscom', 'SampleHero', 3)).rejects.toThrow('الإنترنت');
    expect(await db.games.count()).toBe(0);
  });
});

describe('games from Lichess', () => {
  it('reads the PGN answer and keeps the two sites apart', async () => {
    const pgn = (id: string, t: string) => `[Event "Rated blitz game"]\n[Site "https://lichess.org/${id}"]\n[Date "2026.12.20"]\n[White "SampleHero"]\n[Black "rival"]\n[Result "1/2-1/2"]\n[UTCDate "2026.12.20"]\n[UTCTime "${t}"]\n[WhiteElo "1500"]\n[BlackElo "1490"]\n[Variant "Standard"]\n[TimeControl "180+2"]\n\n1. d4 { [%clk 0:03:00] } 1... d5 { [%clk 0:03:00] } 2. c4 { [%clk 0:02:58] } 1/2-1/2\n`;
    answer({ 'lichess.org/api/games/user/SampleHero': `${pgn('aaaaaaaa', '10:00:00')}\n\n${pgn('bbbbbbbb', '11:00:00')}` });
    expect(await fetchLatest('lichess', 'SampleHero', 3)).toEqual({ found: 2, added: 2 });
    expect(asked[0]).toContain('max=3');
    expect(asked[0]).toContain('clocks=true');
    expect((await db.games.toArray()).map((g) => g.site)).toEqual(['lichess', 'lichess']);
  });
});

describe('games played since the last visit', () => {
  const archive = { archives: ['https://api.chess.com/pub/player/samplehero/games/2026/12'] };
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    vi.stubGlobal('navigator', { onLine: true });
    profileStore.set({ profile: { ...profileStore.get().profile, settings: { ...DEFAULT_SETTINGS, chesscomUser: 'SampleHero', rapidOnlyFetch: false } } });
  });

  it('arrive by themselves, and the site is asked at most every quarter of an hour', async () => {
    answer({ '/games/archives': archive, '/games/2026/12': { games: [chessCom(1, 1_766_000_001)] } });
    const now = Date.now();
    expect(await checkNewGames(now)).toBe(1);
    expect(asked).toHaveLength(2);
    expect(await checkNewGames(now + 60_000)).toBe(0);
    expect(asked).toHaveLength(2); // no new request
    answer({ '/games/archives': archive, '/games/2026/12': { games: [chessCom(1, 1_766_000_001), chessCom(2, 1_766_000_002)] } });
    expect(await checkNewGames(now + 16 * 60_000)).toBe(1);
    expect(await db.games.count()).toBe(2);
  });

  it('automatically runs an initial 15-game Rapid scan on first setup when rapidOnlyFetch is enabled', async () => {
    profileStore.set({ profile: { ...profileStore.get().profile, settings: { ...DEFAULT_SETTINGS, chesscomUser: 'SampleHero', rapidOnlyFetch: true, fetchCount: 3 } } });
    const rapidGame = (n: number, at: number) =>
      chessCom(n, at, {
        pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.20"]\n[Round "-"]\n[White "SampleHero"]\n[Black "rival${n}"]\n[Result "1-0"]\n[WhiteElo "1240"]\n[BlackElo "1230"]\n[TimeControl "600"]\n[UTCDate "2026.12.20"]\n[UTCTime "18:05:${String(n).padStart(2, '0')}"]\n\n1. e4 {[%clk 0:09:57]} 1... d5 {[%clk 0:09:59]} 2. exd5 {[%clk 0:09:55]} 2... Qxd5 {[%clk 0:09:58]} 1-0\n`,
        time_control: '600',
        time_class: 'rapid',
      });
    answer({
      '/games/archives': archive,
      '/games/2026/12': { games: Array.from({ length: 15 }, (_, i) => rapidGame(i + 1, 1_766_000_000 + (i + 1) * 100)) },
    });
    expect(await checkNewGames(Date.now())).toBe(15);
    const all = await db.games.toArray();
    expect(all).toHaveLength(15);
    expect(all.filter((g) => !g.archived)).toHaveLength(3);
    expect(profileStore.get().profile.rating).toBe(1240);
  });

  it('stay quiet offline, without a name, and when the site is down', async () => {
    answer({}, 500);
    expect(await checkNewGames()).toBe(0);
    vi.stubGlobal('navigator', { onLine: false });
    answer({});
    expect(await checkNewGames(Date.now() + 3_600_000)).toBe(0);
    profileStore.set({ profile: { ...profileStore.get().profile, settings: DEFAULT_SETTINGS } });
    vi.stubGlobal('navigator', { onLine: true });
    expect(await checkNewGames(Date.now() + 7_200_000)).toBe(0);
    expect(asked).toHaveLength(0);
  });
});

it('accepts a name in every form people paste', () => {
  expect(['SampleHero', ' @SampleHero ', 'https://www.chess.com/member/SampleHero', 'chess.com/player/samplehero/', 'https://lichess.org/@/Sample_Hero-1'].map(cleanUsername)).toEqual(['SampleHero', 'SampleHero', 'SampleHero', 'samplehero', 'Sample_Hero-1']);
  expect(cleanUsername('  ')).toBe('');
});

/* ------------------------------------------------------------------ */

const analysed = (id: string, at: number, patch: Partial<GameRecord> = {}): GameRecord =>
  ({
    id, createdAt: at, updatedAt: at, source: 'import', white: 'SampleHero', black: 'rival', playerColor: 'w', timeControl: '600+0', sans: ['e4', 'e5'], moveTimes: [], result: '1-0', outcome: 'win', termination: 'import', pgn: '1. e4 e5', reviewStatus: 'blind',
    analysis: { at, depth: 12, moves: [{ ply: 1 }], critical: [{ ply: 1 }], white: { accuracy: 71 }, black: { accuracy: 60 }, opening: null } as unknown as GameAnalysis,
    ...patch,
  }) as GameRecord;

describe('the list that cleans itself', () => {
  it('keeps ten analysed games and lets the oldest leave without losing what they taught', async () => {
    await db.games.bulkPut(Array.from({ length: KEEP_ANALYSED + 2 }, (_, i) => analysed(`g${i}`, 1000 + i)));
    expect(await tidyGames()).toBe(2);
    const old = (await db.games.get('g0'))!;
    expect(old).toMatchObject({ archived: true, reviewStatus: 'done', outcome: 'win' });
    expect(old.analysis!.white.accuracy).toBe(71); // the numbers stay for the statistics
    expect(hasFullAnalysis(old)).toBe(false); // the heavy move list is gone
    expect(old.sans).toHaveLength(2); // the game itself can still be opened again
    expect(hasFullAnalysis((await db.games.get('g2'))!)).toBe(true);
    expect(await tidyGames()).toBe(0);
  });

  it('never counts games that still wait for analysis, and never touches pinned ones', async () => {
    const games = Array.from({ length: KEEP_ANALYSED + 1 }, (_, i) => analysed(`g${i}`, 1000 + i));
    expect(toArchive([...games, analysed('new', 1, { analysis: undefined })]).map((g) => g.id)).toEqual(['g0']);
    await db.games.bulkPut(games);
    await setKeep('g0', true);
    expect(await tidyGames()).toBe(0);
    await db.games.put(analysed('g99', 5000));
    expect(await tidyGames()).toBe(1);
    expect((await db.games.get('g0'))?.archived).toBeUndefined();
    expect((await db.games.get('g1'))?.archived).toBe(true);
  });

  it('lets the oldest game leave, although a batch is analysed newest first', () => {
    // Fetched together: g0 was played last, stands first, and was analysed first.
    const batch = Array.from({ length: KEEP_ANALYSED + 2 }, (_, i) => analysed(`g${i}`, 1000 + i, { createdAt: 5000 - i, addedAt: 9000 - i }));
    expect(toArchive(batch).map((g) => g.id)).toEqual(['g10', 'g11']);
    // An old game that was opened again moves to the front and stays.
    expect(toArchive(batch.map((g) => (g.id === 'g11' ? { ...g, addedAt: 9999 } : g))).map((g) => g.id)).toEqual(['g9', 'g10']);
  });

  it('can be switched off', async () => {
    profileStore.set({ profile: { ...profileStore.get().profile, settings: { ...DEFAULT_SETTINGS, tidyGames: false } } });
    await db.games.bulkPut(Array.from({ length: 14 }, (_, i) => analysed(`g${i}`, i)));
    expect(await tidyGames()).toBe(0);
  });
});

it('sends the review block of the plan to the newest game that waits for correction', async () => {
  expect((await blockTarget('review')).route).toBe('/review');
  await db.games.bulkPut([analysed('old', 1), analysed('new', 2), analysed('gone', 3, { archived: true }), analysed('done', 4, { reviewStatus: 'done' })]);
  expect(await blockTarget('review')).toMatchObject({ route: '/review/new', detail: 'مباراتك ضد rival' });
});

it('analyses again only what lost its moves', () => {
  expect(needsAnalysis(analysed('a', 1))).toBe(false);
  expect(needsAnalysis(analysed('a', 1, { analysis: undefined }))).toBe(true);
  expect(needsAnalysis(analysed('a', 1, { analysis: { moves: [] } as never }))).toBe(true);
  expect(needsAnalysis(analysed('a', 1, { sans: [], analysis: { moves: [] } as never }))).toBe(false); // resigned before the first move
});

describe('analysis queue', () => {
  it('works in the order games were added and forgets finished or deleted ones', async () => {
    await db.games.bulkPut([
      analysed('a', 1, { analysis: undefined }),
      analysed('b', 2, { analysis: undefined }),
      analysed('c', 3),
      analysed('d', 4, { analysis: undefined, deletedAt: 9 }),
    ]);
    await queueGames(['b', 'a', 'c', 'd']);
    expect((await queuedGames()).map((g) => g.id)).toEqual(['b', 'a']);
  });
  const sans = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+'.split(' ');
  const own = (id: string, at: number, over: Partial<GameRecord> = {}) => analysed(id, at, { source: 'strict', sans, analysis: undefined, reviewStatus: 'pending', ...over });
  it('takes a game against a bot by itself, before the fetched ones', async () => {
    await db.games.bulkPut([analysed('web', 5, { source: 'import', analysis: undefined, queuedAt: 1 })]);
    const { updatedAt: _u, ...record } = own('mine', 9);
    await saveFinishedGame(record, { result: '1-0', outcome: 'win', termination: 'resign' }, { rated: false, botElo: 1000 });
    expect((await queuedGames()).map((g) => g.id)).toEqual(['mine', 'web']);
  });
  it('leaves out drills and games given up at once, and catches up on older ones', async () => {
    expect(worthAnalysing(own('a', 1))).toBe(true);
    expect(worthAnalysing(own('a', 1, { source: 'endgame' }))).toBe(false);
    expect(worthAnalysing(own('a', 1, { presetPlies: 8 }))).toBe(false); // four moves of the player's own game
    await db.games.bulkPut([...Array(12)].map((_, i) => own(`g${String(i).padStart(2, '0')}`, i + 1)));
    await queuePlayed();
    const queue = (await queuedGames()).map((g) => g.id);
    expect(queue).toHaveLength(KEEP_ANALYSED);
    expect(queue[0]).toBe('g11');
  });
  it('goes on where it stopped', async () => {
    await db.games.put(own('half', 1, { queuedAt: 1 }));
    const game = (await db.games.get('half'))!;
    let asked = 0;
    const search = vi.spyOn(engine, 'search').mockImplementation(async (o) => {
      asked++;
      if (asked === 5) stop.abort();
      return { bestMove: 'a2a3', stopped: false, lines: [{ cp: 10, mate: null, pv: ['a2a3'], depth: o.depth ?? 1, multipv: 1 }] } as never;
    });
    const stop = new AbortController();
    expect(await analyseAndStore(game, stop.signal, () => undefined)).toBe(false);
    expect(await analyseAndStore(game, new AbortController().signal, () => undefined)).toBe(true);
    expect(asked).toBe(5 + 13 - 4); // four of the thirteen positions were known
    expect(await queuedGames()).toEqual([]);
    search.mockRestore();
  });
  it('leaves the engine to the pages where the player needs it', () => {
    expect(['/play', '/tactics', '/mistakes', '/analysis', '/calculation', '/review/abc', '/endgames/lucena', '/lessons/fork', '/strategy/pawn-breaks', '/openings/traps'].every(engineIsNeeded)).toBe(true);
    expect(['/', '/review', '/openings', '/openings/italian', '/lessons', '/strategy', '/endgames', '/stats', '/settings', '/more'].some(engineIsNeeded)).toBe(false);
  });
});
