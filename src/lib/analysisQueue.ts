/**
 * Analyses games one after another in the background: the ones played here first, then the fetched
 * ones. The queue lives in the database, so closing the app only pauses it.
 */
import { db, type GameRecord } from '@/db/dojoDb';
import { analyzeGame, type StoredLine } from '@/engine/gameAnalyzer';
import { engine } from '@/engine/stockfishService';
import { analysisDepth } from './deviceUtils';
import { hasFullAnalysis, KEEP_ANALYSED, slimAnalysis, tidyGames } from './gameShelf';
import { withLeaks } from './leaks';
import { followOnlineLevel } from './level';
import { cardsFromAnalysis, storeCards } from './mistakes';
import { createStore, useStore } from './store';

const SCORE = { win: 1, draw: 0.5, loss: 0, unknown: undefined } as const;

interface QueueState {
  gameId: string | null;
  /** 0–1 through the current game. */
  progress: number;
  /** Games completed in the current active batch. */
  done: number;
  /** Total games in the current active batch (done + remaining). */
  total: number;
}

const queueStore = createStore<QueueState>({ gameId: null, progress: 0, done: 0, total: 0 });
export const useAnalysisQueue = (): QueueState => useStore(queueStore, (s) => s);

/** Positions already searched per game whose analysis was interrupted, so reopening continues without re-work. */
const unfinished = new Map<string, StoredLine[][]>();

/**
 * Runs one full analysis and files everything it teaches. Returns false when it was interrupted.
 * `opened` marks a game the player is waiting for: it moves to the front of the list, so the
 * tidying that follows can never take away the game on the screen.
 */
export async function analyseAndStore(game: GameRecord, signal: AbortSignal, onProgress: (done: number, total: number) => void, opened = false): Promise<boolean> {
  // Foreground opens wait briefly for any aborting background queue run to release Stockfish cleanly.
  if (opened) {
    while (activeRun) {
      await activeRun.catch(() => undefined);
      if (signal.aborted) return false;
    }
  }
  // Skip if another synced device already delivered a full analysis before we started.
  const pre = await db.games.get(game.id);
  if (pre && hasFullAnalysis(pre)) {
    if (pre.queuedAt) await db.games.update(game.id, { queuedAt: undefined, updatedAt: Date.now() });
    return true;
  }
  let found = unfinished.get(game.id);
  if (!found) {
    found = [];
    if (unfinished.size >= 3) {
      const oldest = unfinished.keys().next().value;
      if (oldest) unfinished.delete(oldest);
    }
    unfinished.set(game.id, found);
  }
  const raw = await analyzeGame(
    engine,
    {
      startFen: game.startFen,
      sans: game.sans,
      playerColor: game.playerColor,
      opponentElo: game.opponentElo,
      playerScore: SCORE[game.outcome],
      presetPlies: game.presetPlies,
    },
    { depth: analysisDepth(), signal, onProgress, found },
  );
  if (!raw || signal.aborted) return false;
  unfinished.delete(game.id);
  // Another device may have analysed or even reviewed it in the meantime.
  const latest = await db.games.get(game.id);
  if (latest && hasFullAnalysis(latest)) {
    if (latest.queuedAt) await db.games.update(game.id, { queuedAt: undefined, updatedAt: Date.now() });
    return true;
  }
  const { reviewStatus } = latest ?? game;
  const archived = opened ? undefined : (latest?.archived ?? game.archived);
  const full = withLeaks(raw, game);
  await storeCards(cardsFromAnalysis(game, full));
  // Background-archived diagnostic games only need summary stats/leaks, not ~60 KB of per-move arrays.
  const storedAnalysis = archived ? slimAnalysis(full) : full;
  await db.games.update(game.id, {
    analysis: storedAnalysis,
    // A game that was reviewed before or fetched for background profile diagnosis stays done/archived.
    reviewStatus: reviewStatus !== 'done' && full.critical.length ? 'blind' : 'done',
    queuedAt: undefined,
    archived,
    ...(opened ? { addedAt: Date.now() } : {}),
    updatedAt: Date.now(),
  });
  await tidyGames();
  return true;
}

const playedHere = (g: GameRecord): boolean => g.source !== 'import';
const MIN_OWN_PLIES = 10;
/** A real game against a bot. Endgame drills and games given up in the first moves teach nothing here. */
export const worthAnalysing = (g: Pick<GameRecord, 'source' | 'sans' | 'presetPlies'>): boolean =>
  g.source !== 'endgame' && g.source !== 'import' && g.sans.length - (g.presetPlies ?? 0) >= MIN_OWN_PLIES;

export const queuedGames = async (): Promise<GameRecord[]> =>
  (await db.games.toArray())
    .filter((g) => g.queuedAt && !g.deletedAt && !hasFullAnalysis(g))
    .sort((a, b) => Number(playedHere(b)) - Number(playedHere(a)) || (playedHere(a) ? b.createdAt - a.createdAt : a.queuedAt! - b.queuedAt!));

/** Fast check for AnalysisWorker: stops at the first queued game instead of sorting all games. */
export const hasQueuedGames = async (): Promise<boolean> =>
  Boolean(await db.games.filter((g) => Boolean(g.queuedAt && !g.deletedAt && !hasFullAnalysis(g))).first());

/** Games against the bots from before they were queued by themselves. Only as many as the list holds. */
export async function queuePlayed(): Promise<void> {
  const own = (await db.games.toArray()).filter((g) => !g.deletedAt && !g.archived && worthAnalysing(g)).sort((a, b) => b.createdAt - a.createdAt);
  await queueGames(own.slice(0, KEEP_ANALYSED).filter((g) => !g.analysis && !g.queuedAt).map((g) => g.id));
}

export async function queueGames(ids: readonly string[]): Promise<void> {
  const now = Date.now();
  await Promise.all(ids.map((id, i) => db.games.update(id, { queuedAt: now + i })));
}

/** Pages that need the engine for themselves. The queue waits until the player leaves them. */
export const engineIsNeeded = (path: string): boolean => /^\/(play|tactics|mistakes|analysis|calculation)(\/|$)|^\/(review|endgames|lessons|strategy)\/.|^\/openings\/traps/.test(path);

/** On the result screen the game is over, and its analysis can start while the player looks at it. */
const resting = createStore<{ on: boolean }>({ on: false });
export const setEngineResting = (on: boolean): void => resting.set({ on });
export const useEngineResting = (): boolean => useStore(resting, (s) => s.on);

/** Single-flight lock so rapid tab switches never run two overlapping queue loops on Stockfish. */
let activeRun: Promise<void> | null = null;

/** Works through the queue until it is empty or `signal` stops it. */
export async function runQueue(signal: AbortSignal): Promise<void> {
  while (activeRun) {
    await activeRun.catch(() => undefined);
    if (signal.aborted) return;
  }
  const run = runQueueLoop(signal);
  activeRun = run;
  try {
    await run;
  } finally {
    if (activeRun === run) activeRun = null;
  }
}

async function runQueueLoop(signal: AbortSignal): Promise<void> {
  const failed = new Set<string>();
  let completed = 0;
  let scannedOnline = false;
  try {
    while (!signal.aborted) {
      const pending = (await queuedGames()).filter((g) => !failed.has(g.id));
      const game = pending[0];
      if (!game || signal.aborted) return;
      const total = completed + pending.length;
      queueStore.set({ gameId: game.id, progress: 0, done: completed, total });
      const ok = await analyseAndStore(game, signal, (done, sum) => queueStore.set({ progress: done / Math.max(1, sum) })).catch(() => false);
      if (ok) {
        completed++;
        if (game.site) scannedOnline = true;
      } else if (!signal.aborted) {
        // A game the engine cannot finish must not block the ones behind it or loop forever on tab switches.
        failed.add(game.id);
        await db.games.update(game.id, { queuedAt: undefined, updatedAt: Date.now() }).catch(() => undefined);
      }
    }
  } finally {
    queueStore.set({ gameId: null, progress: 0, done: 0, total: 0 });
    if (scannedOnline) void followOnlineLevel(false).catch(() => null);
  }
}
