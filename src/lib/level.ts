/**
 * The player's level follows their ten-minute games on Chess.com. The bots carry the same scale
 * (engine/humanBot.ts), so a bot with the player's number plays like the people they meet there.
 */
import { db, type GameRecord } from '@/db/dojoDb';
import { clampRating, getProfile, updateProfile } from './settings';
import { gamePace } from './timeControl';

export interface OnlineLevel {
  /** Rapid games the opponents' level was taken from. */
  games: number;
  /** Rating after the newest game. */
  mine: number;
  /** The middle opponent. */
  theirs: number;
  /** When the newest game was played. */
  at: number;
}

const WINDOW = 15;

const middle = (xs: readonly number[]): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return Math.round(sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2);
};

/** Lichess numbers run on another scale, so only Chess.com counts. */
export function onlineLevel(all: readonly GameRecord[]): OnlineLevel | null {
  const games = all
    .filter((g) => !g.deletedAt && g.site === 'chesscom' && gamePace(g.timeControl) === 'rapid' && g.playerElo && g.opponentElo)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, WINDOW);
  return games.length ? { games: games.length, mine: games[0].playerElo!, theirs: middle(games.map((g) => g.opponentElo!)), at: games[0].createdAt } : null;
}

/** Recommended bot Elo rounded to 50: matches scanned Chess.com rapid opponents when available, else the player's rating. */
export function recommendedBotElo(all: readonly GameRecord[], fallbackRating: number): { elo: number; online: OnlineLevel | null } {
  const online = onlineLevel(all);
  const target = online ? online.theirs : fallbackRating;
  return { elo: Math.round(clampRating(target) / 50) * 50, online };
}

/**
 * Sets the rating here to the one there. By itself that happens once per new game, so games against
 * the bots in between keep moving it; `asked` is the button, which always does it.
 */
export async function followOnlineLevel(asked = false): Promise<OnlineLevel | null> {
  const level = onlineLevel(await db.games.toArray());
  if (!level) return null;
  const profile = getProfile();
  if (!asked && level.at <= (profile.settings.levelAt || 0)) return level;
  const rating = clampRating(level.mine);
  // Puzzles have a rating of their own; it only moves when it is far off for this player.
  const tacticsRating = Math.abs(rating - profile.rating) >= 100 ? Math.max(profile.tacticsRating, rating - 100) : profile.tacticsRating;
  await updateProfile({ rating, peakRating: Math.max(profile.ratedGames ? profile.peakRating : 0, rating), tacticsRating, settings: { ...profile.settings, levelAt: level.at } });
  return level;
}
