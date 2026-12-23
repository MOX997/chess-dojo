/**
 * Brings games played since the last visit without a tap. It asks each site at most once in a
 * quarter of an hour, and says nothing when there is no connection: the button does that.
 */
import { followOnlineLevel } from './level';
import { ACCOUNT_FIELD, fetchLatest, type Site } from './onlineGames';
import { scoped } from './players';
import { getSettings } from './settings';

const PAUSE = 2 * 60_000;
const key = (site: Site): string => scoped(`dojo-checked-${site}`);

export function markChecked(site: Site, user: string, now = Date.now()): void {
  try {
    localStorage.setItem(key(site), `${now}:${user}`);
  } catch {
    /* Without storage the next visit simply checks again. */
  }
}

/** A name that was just changed is always due. */
function isDue(site: Site, user: string, now: number): boolean {
  const [at, name] = (localStorage.getItem(key(site)) ?? '').split(':');
  return name !== user || now - Number(at) >= PAUSE;
}

let running: Promise<number> | null = null;

/** Returns how many new games arrived. Calls that overlap share one check. */
export function checkNewGames(now = Date.now()): Promise<number> {
  running ??= (async () => {
    let added = 0;
    const settings = getSettings();
    for (const site of ['chesscom', 'lichess'] as const) {
      const user = settings[ACCOUNT_FIELD[site]];
      if (!user || !navigator.onLine || !isDue(site, user, now)) continue;
      // Marked before asking, so a site that is down is not asked over and over.
      markChecked(site, user, now);
      added += await fetchLatest(site, user, settings.fetchCount, undefined, true, settings.rapidOnlyFetch).then((r) => r.added, () => 0);
    }
    if (added) await followOnlineLevel().catch(() => null);
    return added;
  })().finally(() => {
    running = null;
  });
  return running;
}
