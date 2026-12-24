/**
 * Fetches the player's latest finished games from Chess.com and Lichess. Both publish them for
 * everyone, so a username is enough: no password, no key and no account link.
 */
import { db, type GameRecord } from '@/db/dojoDb';
import { followOnlineLevel, type OnlineLevel } from './level';
import { detectSide, parseMany, parsePgn, toGameRecord, type ParsedGame } from './pgn';
import { gamePace } from './timeControl';

export type Site = 'chesscom' | 'lichess';

export const SITE_NAME: Record<Site, string> = { chesscom: 'Chess.com', lichess: 'Lichess' };
/** The setting that holds the player's name on each site. */
export const ACCOUNT_FIELD = { chesscom: 'chesscomUser', lichess: 'lichessUser' } as const satisfies Record<Site, string>;

export class FetchGamesError extends Error {}

/** Accepts a bare name, "@name" or a pasted profile link. */
export function cleanUsername(text: string): string {
  const link = text.trim().match(/(?:chess\.com\/(?:member|players?)|lichess\.org\/@)\/?([\w-]+)/i);
  return (link?.[1] ?? text.trim().replace(/^@/, '')).replace(/[^\w-]/g, '');
}

async function get(url: string, accept: string, signal?: AbortSignal): Promise<Response> {
  const ctrl = new AbortController();
  let timedOut = false;
  const onAbort = () => ctrl.abort(signal?.reason);
  if (signal?.aborted) ctrl.abort(signal.reason);
  else signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, 25_000);
  let response: Response;
  try {
    response = await fetch(url, { headers: { accept }, cache: 'no-store', signal: ctrl.signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new FetchGamesError(timedOut ? 'تأخر رد الموقع. حاول مرة أخرى.' : 'لم أصل إلى الموقع. تأكد من اتصال الإنترنت.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
  if (response.status === 404) throw new FetchGamesError('لا يوجد لاعب بهذا الاسم. راجع كتابته كما يظهر في الموقع.');
  if (response.status === 429) throw new FetchGamesError('الموقع يطلب الانتظار. جرّب بعد دقيقة.');
  if (!response.ok) throw new FetchGamesError(`رد الموقع بخطأ (${response.status}). جرّب بعد قليل.`);
  return response;
}

async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new FetchGamesError('رد الموقع ببيانات غير صالحة. جرّب بعد قليل.');
  }
}

/* ------------------------------------------------------------------ */

interface ChessComGame {
  pgn?: string;
  rules?: string;
  end_time?: number;
  time_control?: string;
  time_class?: string;
}

const CHESSCOM = 'https://api.chess.com/pub/player/';
type Pace = { last?: { rating?: number } } | undefined;

/** The player's own rating there: rapid when they play it, because that is what the training aims at. */
export async function chessComRating(user: string): Promise<{ rating: number; pace: string }> {
  const stats = await readJson<Record<string, Pace>>(await get(`${CHESSCOM}${encodeURIComponent(user.toLowerCase())}/stats`, 'application/json'));
  for (const [key, pace] of [['chess_rapid', 'الرابيد'], ['chess_blitz', 'البليتز'], ['chess_bullet', 'البولت']] as const) {
    const rating = stats[key]?.last?.rating;
    if (rating) return { rating, pace };
  }
  throw new FetchGamesError('لا يوجد تقييم بعد لهذا الاسم. اسحب البيدق إلى مستواك.');
}

/** A player who took a break still gets their last games, without walking through years of months. */
const MONTHS_BACK = 12;

/**
 * Chess.com keeps one list per month; walk back from the newest until there are enough games.
 * When `rapidOnly` is true, fetches ONLY Rapid/Classical games (>= 8 min) and skips 3-min Blitz
 * & Bullet so fast time-scrambles never clutter review or skew the Coach Report.
 */
async function fromChessCom(user: string, count: number, signal?: AbortSignal, opts: { rapidOnly?: boolean } = {}): Promise<ParsedGame[]> {
  const base = `${CHESSCOM}${encodeURIComponent(user.toLowerCase())}/games/`;
  const { archives = [] } = await readJson<{ archives?: string[] }>(await get(`${base}archives`, 'application/json', signal));
  const picked: ParsedGame[] = [];
  const maxMonths = opts.rapidOnly ? 6 : MONTHS_BACK;

  for (const url of archives.slice(-maxMonths).reverse()) {
    const month = url.match(/\/games\/(\d{4}\/\d{2})$/)?.[1];
    if (!month) continue;
    let games: ChessComGame[] = [];
    try {
      const payload = await readJson<{ games?: ChessComGame[] }>(await get(base + month, 'application/json', signal));
      games = payload.games ?? [];
    } catch (err) {
      if (signal?.aborted) throw err;
      if (picked.length > 0) break;
      throw err;
    }
    const standard = games
      .filter((g) => {
        if (!g.pgn || (g.rules ?? 'chess') !== 'chess') return false;
        if (!opts.rapidOnly) return true;
        if (g.time_class === 'bullet' || g.time_class === 'blitz') return false;
        if (g.time_control && gamePace(g.time_control) !== 'rapid') return false;
        return true;
      })
      .sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0));

    for (const game of standard) {
      try {
        const one = parsePgn(game.pgn!);
        const stamped: ParsedGame = { ...one, date: game.end_time ? game.end_time * 1000 : one.date };
        if (opts.rapidOnly && gamePace(stamped.timeControl) !== 'rapid') continue;
        picked.push(stamped);
        if (picked.length >= count) break;
      } catch {
        /* A game that ended before the first move has nothing to analyse. */
      }
    }
    if (picked.length >= count) break;
  }

  return picked.sort((a, b) => (b.date ?? 0) - (a.date ?? 0)).slice(0, count);
}

async function fromLichess(user: string, count: number, signal?: AbortSignal, opts: { rapidOnly?: boolean } = {}): Promise<ParsedGame[]> {
  const perfType = opts.rapidOnly ? 'rapid,classical,correspondence' : 'bullet,blitz,rapid,classical,correspondence';
  const query = new URLSearchParams({ max: String(count), clocks: 'true', ongoing: 'false', perfType });
  const text = await (await get(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?${query}`, 'application/x-chess-pgn', signal)).text();
  return parseMany(text).games.filter((g) => g.sans.length >= 2 && g.result !== '*').slice(0, count);
}

/* ------------------------------------------------------------------ */

export interface FetchedGames {
  /** Games found on the site. */
  found: number;
  /** Games that were not in the app yet. */
  added: number;
}

/** Turns fetched games into records that wait for the background analysis. */
export function toRecords(games: readonly ParsedGame[], user: string, site: Site, now = Date.now()): GameRecord[] {
  return games.map((g, i) => ({
    ...toGameRecord(g, detectSide(g, user) ?? 'w'),
    site,
    // The newest game is analysed first and stands first in the list.
    addedAt: now - i,
    queuedAt: now + i,
  }));
}

/** `quiet` marks a check the player did not press a button for: games they deleted then stay deleted. */
export async function fetchLatest(
  site: Site,
  user: string,
  count: number,
  signal?: AbortSignal,
  quiet = false,
  rapidOnly = false,
): Promise<FetchedGames> {
  const games = await (site === 'chesscom' ? fromChessCom : fromLichess)(user, count, signal, { rapidOnly });
  if (!games.length) {
    throw new FetchGamesError(
      rapidOnly
        ? 'الاسم صحيح، لكن لا توجد مباريات رابيد (10+ دقائق) منتهية مؤخرًا. (مباريات الـ 3 دقائق والبولت مُستبعدة لدقة التقييم)'
        : 'الاسم صحيح، لكن لا توجد مباريات شطرنج عادية منتهية.',
    );
  }
  const records = toRecords(games, user, site);
  const known = await db.games.bulkGet(records.map((r) => r.id));
  const toPut: GameRecord[] = [];
  const toRestore: GameRecord[] = [];
  for (let i = 0; i < records.length; i++) {
    const prev = known[i];
    if (!prev) {
      toPut.push(records[i]);
    } else if ((prev.deletedAt || prev.archived) && !quiet) {
      if (prev.archived && !prev.deletedAt && prev.analysis) {
        toRestore.push({ ...prev, archived: undefined, addedAt: records[i].addedAt, updatedAt: Date.now() });
      } else {
        toPut.push(records[i]);
      }
    }
  }
  const changed = [...toPut, ...toRestore];
  if (changed.length) await db.games.bulkPut(changed);
  return { found: records.length, added: changed.length };
}

/**
 * Deep background scan for coach diagnosis: strictly fetches up to `total` (default 15) recent
 * Rapid/Classical (>= 8 min) games — never 3-min Blitz or Bullet — so the Coach Report is 100% accurate.
 */
export async function deepScanOnline(
  site: Site,
  user: string,
  total = 15,
  visibleLimit = 3,
  signal?: AbortSignal,
): Promise<{ found: number; added: number; queued: number }> {
  const games = await (site === 'chesscom' ? fromChessCom : fromLichess)(user, total, signal, { rapidOnly: true });
  if (!games.length) {
    throw new FetchGamesError(`لا توجد مباريات رابيد (10+ دقائق) منتهية مؤخرًا للفحص. العب 10+0 أو 10+5 على ${SITE_NAME[site]} للحصول على تشخيص دقيق.`);
  }
  const records = toRecords(games, user, site);
  const known = await db.games.bulkGet(records.map((r) => r.id));
  const toPut: GameRecord[] = [];
  const toQueue: string[] = [];
  let added = 0;

  records.forEach((rec, i) => {
    const existing = known[i];
    if (!existing || existing.deletedAt) {
      added++;
      if (i < visibleLimit) {
        toPut.push(rec);
      } else {
        toPut.push({ ...rec, archived: true, reviewStatus: 'done' });
      }
      toQueue.push(rec.id);
    } else if (!existing.analysis && !existing.queuedAt) {
      toQueue.push(existing.id);
    }
  });

  if (toPut.length) await db.games.bulkPut(toPut);
  const now = Date.now();
  const existingToQueue = toQueue.filter((id) => !toPut.some((r) => r.id === id));
  await Promise.all(existingToQueue.map((id, idx) => db.games.update(id, { queuedAt: now + toPut.length + idx, updatedAt: now })));
  return { found: records.length, added, queued: toQueue.length };
}

/** Runs a 15-game Rapid deep scan across all linked Chess.com / Lichess accounts and calibrates rating + bot level. */
export async function scanLinkedAccounts(
  accounts: { chesscomUser?: string; lichessUser?: string; fetchCount?: number },
  total = 15,
  onChecked?: (site: Site, user: string) => void,
  signal?: AbortSignal,
): Promise<{ found: number; added: number; queued: number; level: OnlineLevel | null }> {
  let found = 0;
  let added = 0;
  let queued = 0;
  let succeeded = 0;
  let firstError: unknown = null;
  const visible = accounts.fetchCount ?? 3;
  for (const site of ['chesscom', 'lichess'] as const) {
    if (signal?.aborted) break;
    const user = site === 'chesscom' ? accounts.chesscomUser?.trim() : accounts.lichessUser?.trim();
    if (!user) continue;
    try {
      const r = await deepScanOnline(site, user, total, visible, signal);
      onChecked?.(site, user);
      found += r.found;
      added += r.added;
      queued += r.queued;
      succeeded++;
    } catch (error) {
      if (signal?.aborted) throw error;
      firstError ??= error;
    }
  }
  if (!succeeded && firstError) throw firstError;
  const level = succeeded ? await followOnlineLevel(true) : null;
  return { found, added, queued, level };
}

/**
 * When the player lowers fetchCount (e.g. from 5 back to 3), trims excess unreviewed, unpinned
 * online games beyond the newest `limit` so the waiting list matches what they asked for.
 * Analysed games are archived (keeping stats & mistake cards); unanalysed ones are soft-deleted
 * so they leave the queue cleanly and can be fetched again if the player raises the count later.
 */
export async function trimFetchedWaiting(limit: number): Promise<number> {
  const all = await db.games.toArray();
  const waitingOnline = all
    .filter((g) => !g.deletedAt && !g.archived && !g.keep && Boolean(g.site) && g.reviewStatus !== 'done')
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  const excess = waitingOnline.slice(Math.max(0, limit));
  if (!excess.length) return 0;
  const now = Date.now();
  await Promise.all(
    excess.map((g) =>
      g.analysis?.moves.length
        ? db.games.update(g.id, { archived: true, queuedAt: undefined, updatedAt: now })
        : db.games.update(g.id, { deletedAt: now, queuedAt: undefined, updatedAt: now }),
    ),
  );
  return excess.length;
}
