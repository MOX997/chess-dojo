/**
 * The review list stays short by itself. Once more than ten games are analysed, the oldest ones
 * leave the list and lose their heavy move-by-move data. What the player learned from them
 * stays: the mistake cards, the result, the accuracy and the opening.
 */
import { db, type GameRecord } from '@/db/dojoDb';
import type { GameAnalysis } from '@/engine/gameAnalyzer';
import { getSettings } from './settings';

export const KEEP_ANALYSED = 10;

/** The totals of an analysis without its moves: about 1 KB instead of 60. */
export const slimAnalysis = (a: GameAnalysis): GameAnalysis => ({ ...a, moves: [], critical: [] });

/** True when the moves are still there, so the game can be opened for review. */
export const hasFullAnalysis = (game: Pick<GameRecord, 'analysis'>): boolean => Boolean(game.analysis?.moves.length);

/** A game that was never analysed, or that lost its moves when it left the list. A game without moves has nothing to add. */
export const needsAnalysis = (game: Pick<GameRecord, 'analysis' | 'sans'>): boolean => !game.analysis || (game.sans.length > 0 && !hasFullAnalysis(game));

/** Where a game stands in the list. Not the time of its analysis: a fetched batch is analysed newest first. */
export const shelfDate = (game: Pick<GameRecord, 'addedAt' | 'createdAt'>): number => game.addedAt ?? game.createdAt;

/** Games that no longer fit on the shelf, oldest first to go. Pinned games never count. */
export function toArchive(games: readonly GameRecord[], keep = KEEP_ANALYSED): GameRecord[] {
  return games
    .filter((g) => !g.deletedAt && !g.archived && !g.keep && hasFullAnalysis(g))
    .sort((a, b) => shelfDate(b) - shelfDate(a))
    .slice(keep);
}

export async function tidyGames(): Promise<number> {
  if (!getSettings().tidyGames) return 0;
  const old = toArchive(await db.games.toArray());
  const now = Date.now();
  await Promise.all(old.map((g) => db.games.update(g.id, { archived: true, reviewStatus: 'done', analysis: slimAnalysis(g.analysis!), queuedAt: undefined, updatedAt: now })));
  return old.length;
}

export const setKeep = (id: string, keep: boolean): Promise<number> => db.games.update(id, { keep, updatedAt: Date.now() });
