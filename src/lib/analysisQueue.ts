/**
 * Analyses fetched games one after another in the background, newest first. The queue lives in
 * the database, so closing the app only pauses it.
 */
import { db, type GameRecord } from '@/db/dojoDb';
import { analyzeGame } from '@/engine/gameAnalyzer';
import { engine } from '@/engine/stockfishService';
import { analysisDepth } from './deviceUtils';
import { hasFullAnalysis, tidyGames } from './gameShelf';
import { cardsFromAnalysis, storeCards } from './mistakes';
import { createStore, useStore } from './store';

const SCORE = { win: 1, draw: 0.5, loss: 0, unknown: undefined } as const;

interface QueueState {
  gameId: string | null;
  /** 0–1 through the current game. */
  progress: number;
}

const queueStore = createStore<QueueState>({ gameId: null, progress: 0 });
export const useAnalysisQueue = (): QueueState => useStore(queueStore, (s) => s);

/**
 * Runs one full analysis and files everything it teaches. Returns false when it was interrupted.
 * `opened` marks a game the player is waiting for: it moves to the front of the list, so the
 * tidying that follows can never take away the game on the screen.
 */
export async function analyseAndStore(game: GameRecord, signal: AbortSignal, onProgress: (done: number, total: number) => void, opened = false): Promise<boolean> {
  const analysis = await analyzeGame(
    engine,
    {
      startFen: game.startFen,
      sans: game.sans,
      playerColor: game.playerColor,
      opponentElo: game.opponentElo,
      playerScore: SCORE[game.outcome],
      presetPlies: game.presetPlies,
    },
    { depth: analysisDepth(), signal, onProgress },
  );
  if (!analysis || signal.aborted) return false;
  await storeCards(cardsFromAnalysis(game, analysis));
  await db.games.update(game.id, {
    analysis,
    // A game that was reviewed before or fetched for background profile diagnosis stays done/archived.
    reviewStatus: game.reviewStatus !== 'done' && analysis.critical.length ? 'blind' : 'done',
    queuedAt: undefined,
    archived: opened ? undefined : game.archived,
    ...(opened ? { addedAt: Date.now() } : {}),
    updatedAt: Date.now(),
  });
  await tidyGames();
  return true;
}

export const queuedGames = async (): Promise<GameRecord[]> =>
  (await db.games.toArray()).filter((g) => g.queuedAt && !g.deletedAt && !hasFullAnalysis(g)).sort((a, b) => a.queuedAt! - b.queuedAt!);

export async function queueGames(ids: readonly string[]): Promise<void> {
  const now = Date.now();
  await Promise.all(ids.map((id, i) => db.games.update(id, { queuedAt: now + i })));
}

/** Pages that need the engine for themselves. The queue waits until the player leaves them. */
export const engineIsNeeded = (path: string): boolean => /^\/(play|tactics|mistakes|analysis|calculation)(\/|$)|^\/(review|endgames|lessons|strategy)\/.|^\/openings\/traps/.test(path);

/** Works through the queue until it is empty or `signal` stops it. */
export async function runQueue(signal: AbortSignal): Promise<void> {
  const failed = new Set<string>();
  try {
    while (!signal.aborted) {
      const game = (await queuedGames()).find((g) => !failed.has(g.id));
      if (!game || signal.aborted) return;
      queueStore.set({ gameId: game.id, progress: 0 });
      const ok = await analyseAndStore(game, signal, (done, total) => queueStore.set({ progress: done / Math.max(1, total) })).catch(() => false);
      // A game the engine cannot finish must not block the ones behind it.
      if (!ok && !signal.aborted) failed.add(game.id);
    }
  } finally {
    queueStore.set({ gameId: null, progress: 0 });
  }
}
