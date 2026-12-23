import { db, logProgress, type GameRecord } from '@/db/dojoDb';
import type { GameConfig, GameEndState } from '@/pages/play/useGame';
import { worthAnalysing } from './analysisQueue';
import { gameK, nextRating } from './rating';
import { recordSessionGame } from './session';
import { getProfile, updateProfile } from './settings';

const SCORE = { win: 1, draw: 0.5, loss: 0, unknown: 0.5 } as const;
const MIN_PLIES_TO_COUNT = 10;

export interface SavedGame {
  record: GameRecord;
  ratingBefore: number;
  ratingAfter: number;
}

/** Stores a finished game, moves the rating for rated games and links it to today's session. */
export async function saveFinishedGame(record: Omit<GameRecord, 'updatedAt'>, end: GameEndState, config: Pick<GameConfig, 'rated' | 'botElo'>): Promise<SavedGame> {
  const profile = getProfile();
  const before = profile.rating;
  let after = before;
  const counts = config.rated && config.botElo !== null && (record.sans.length >= MIN_PLIES_TO_COUNT || end.termination === 'resign');
  if (counts) {
    after = nextRating(before, config.botElo!, SCORE[end.outcome], gameK(profile.ratedGames));
    await updateProfile({ rating: after, peakRating: Math.max(profile.peakRating, after), ratedGames: profile.ratedGames + 1 });
    await logProgress({ kind: 'rating', score: after, ref: record.id });
  }
  const full: GameRecord = { ...record, playerElo: before, ratingAfter: counts ? after : undefined, queuedAt: worthAnalysing(record) ? Date.now() : undefined, updatedAt: Date.now() };
  await db.games.put(full);
  if (record.source === 'strict' || record.source === 'opening' || record.source === 'position') recordSessionGame(record.id);
  return { record: full, ratingBefore: before, ratingAfter: after };
}

/**
 * Anti-Tilt Lock: the latest strict game must be reviewed before the next one starts.
 * Very short games and games older than a day do not lock.
 */
export async function pendingReview(now = Date.now()): Promise<GameRecord | null> {
  const recent = await db.games.where('createdAt').above(now - 24 * 3_600_000).toArray();
  const strict = recent
    .filter((g) => g.source === 'strict' && !g.deletedAt && g.sans.length >= 20)
    .sort((a, b) => b.createdAt - a.createdAt);
  const latest = strict[0];
  return latest && latest.reviewStatus !== 'done' ? latest : null;
}
