/**
 * Brings games played since the last visit without a tap. On the very first check for a linked
 * account (with Rapid-only enabled), automatically runs a 15-game Rapid diagnosis scan so the
 * player's level, bot calibration, weaknesses, strengths, and 7-session plan build themselves.
 */
import { followOnlineLevel } from './level';
import { ACCOUNT_FIELD, deepScanOnline, fetchLatest, type Site } from './onlineGames';
import { scoped } from './players';
import { getSettings } from './settings';

const PAUSE = 2 * 60_000;
const key = (site: Site): string => scoped(`dojo-checked-${site}`);
const initialKey = (site: Site): string => scoped(`dojo-initial-scan-${site}`);

export function markChecked(site: Site, user: string, now = Date.now()): void {
  try {
    localStorage.setItem(key(site), `${now}:${user}`);
  } catch {
    /* Without storage the next visit simply checks again. */
  }
}

export function markInitialScanned(site: Site, user: string): void {
  try {
    localStorage.setItem(initialKey(site), user.toLowerCase());
  } catch {
    /* Ignore storage errors. */
  }
}

function hasInitialScan(site: Site, user: string): boolean {
  try {
    return localStorage.getItem(initialKey(site)) === user.toLowerCase();
  } catch {
    return true;
  }
}

/** A name that was just changed is always due. */
function isDue(site: Site, user: string, now: number): boolean {
  try {
    const [at, name] = (localStorage.getItem(key(site)) ?? '').split(':');
    return name !== user || now - Number(at) >= PAUSE;
  } catch {
    return true;
  }
}

let running: Promise<number> | null = null;

/** Returns how many new games arrived. Calls that overlap share one check. */
export function checkNewGames(now = Date.now()): Promise<number> {
  running ??= (async () => {
    let added = 0;
    let calibrated = false;
    const settings = getSettings();
    for (const site of ['chesscom', 'lichess'] as const) {
      const user = settings[ACCOUNT_FIELD[site]];
      if (!user || !navigator.onLine || !isDue(site, user, now)) continue;
      // Marked before asking, so a site that is down is not asked over and over.
      markChecked(site, user, now);
      if (settings.rapidOnlyFetch && !hasInitialScan(site, user)) {
        const res = await deepScanOnline(site, user, 15, settings.fetchCount).catch(() => null);
        if (res) {
          markInitialScanned(site, user);
          added += res.added;
          calibrated = true;
        }
        // Don't immediately hit the exact same 6 months again in the same check cycle.
        continue;
      }
      added += await fetchLatest(site, user, settings.fetchCount, undefined, true, settings.rapidOnlyFetch).then((r) => r.added, () => 0);
    }
    if (added || calibrated) await followOnlineLevel(calibrated).catch(() => null);
    return added;
  })().finally(() => {
    running = null;
  });
  return running;
}
