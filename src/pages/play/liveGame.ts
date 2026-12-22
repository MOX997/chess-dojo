import type { Color } from '@/lib/chessUtils';
import { scoped } from '@/lib/players';
import type { GameConfig } from './useGame';

/** The running game, kept so that a closed tab or a killed phone app does not lose it. */
export interface LiveGame {
  config: Omit<GameConfig, 'stopWhen'>;
  sans: string[];
  moveTimes: number[];
  bank: Record<Color, number> | null;
  savedAt: number;
}

const KEY = scoped('dojo-live-game');
const MAX_AGE_MS = 24 * 3_600_000;

export function saveLiveGame(game: LiveGame): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(game));
  } catch {
    /* Private mode or full storage: the game simply cannot be resumed. */
  }
}

export function clearLiveGame(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* Nothing to clear. */
  }
}

export function readLiveGame(): LiveGame | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const game = JSON.parse(raw) as LiveGame;
    if (!game?.config?.id || !Array.isArray(game.sans) || Date.now() - game.savedAt > MAX_AGE_MS) return null;
    return game;
  } catch {
    return null;
  }
}
