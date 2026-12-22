/**
 * Fetches the player's latest finished games from Chess.com and Lichess. Both publish them for
 * everyone, so a username is enough: no password, no key and no account link.
 */
import { db, type GameRecord } from '@/db/dojoDb';
import { detectSide, parseMany, parsePgn, toGameRecord, type ParsedGame } from './pgn';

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
  const timeout = AbortSignal.timeout(25_000);
  let response: Response;
  try {
    response = await fetch(url, { headers: { accept }, cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new FetchGamesError(timeout.aborted ? 'تأخر رد الموقع. حاول مرة أخرى.' : 'لم أصل إلى الموقع. تأكد من اتصال الإنترنت.');
  }
  if (response.status === 404) throw new FetchGamesError('لا يوجد لاعب بهذا الاسم. راجع كتابته كما يظهر في الموقع.');
  if (response.status === 429) throw new FetchGamesError('الموقع يطلب الانتظار. جرّب بعد دقيقة.');
  if (!response.ok) throw new FetchGamesError(`رد الموقع بخطأ (${response.status}). جرّب بعد قليل.`);
  return response;
}

/* ------------------------------------------------------------------ */

interface ChessComGame {
  pgn?: string;
  rules?: string;
  end_time?: number;
}

const CHESSCOM = 'https://api.chess.com/pub/player/';
/** A player who took a break still gets their last games, without walking through years of months. */
const MONTHS_BACK = 12;

/** Chess.com keeps one list per month; walk back from the newest until there are enough games. */
async function fromChessCom(user: string, count: number, signal?: AbortSignal): Promise<ParsedGame[]> {
  const base = `${CHESSCOM}${encodeURIComponent(user.toLowerCase())}/games/`;
  const { archives = [] } = (await (await get(`${base}archives`, 'application/json', signal)).json()) as { archives?: string[] };
  const found: ChessComGame[] = [];
  for (const url of archives.slice(-MONTHS_BACK).reverse()) {
    const month = url.match(/\/games\/(\d{4}\/\d{2})$/)?.[1];
    if (!month) continue;
    const { games = [] } = (await (await get(base + month, 'application/json', signal)).json()) as { games?: ChessComGame[] };
    found.push(...games.filter((g) => g.pgn && (g.rules ?? 'chess') === 'chess'));
    if (found.length >= count) break;
  }
  const parsed: ParsedGame[] = [];
  for (const game of found.sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0))) {
    if (parsed.length >= count) break;
    try {
      const one = parsePgn(game.pgn!);
      parsed.push({ ...one, date: game.end_time ? game.end_time * 1000 : one.date });
    } catch {
      /* A game that ended before the first move has nothing to analyse. */
    }
  }
  return parsed;
}

async function fromLichess(user: string, count: number, signal?: AbortSignal): Promise<ParsedGame[]> {
  const query = new URLSearchParams({ max: String(count), clocks: 'true', perfType: 'bullet,blitz,rapid,classical,correspondence' });
  const text = await (await get(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?${query}`, 'application/x-chess-pgn', signal)).text();
  return parseMany(text).games.slice(0, count);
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
export async function fetchLatest(site: Site, user: string, count: number, signal?: AbortSignal, quiet = false): Promise<FetchedGames> {
  const games = await (site === 'chesscom' ? fromChessCom : fromLichess)(user, count, signal);
  if (!games.length) throw new FetchGamesError('الاسم صحيح، لكن لا توجد مباريات شطرنج عادية منتهية.');
  const records = toRecords(games, user, site);
  const known = await db.games.bulkGet(records.map((r) => r.id));
  const fresh = records.filter((_, i) => !known[i] || ((known[i].deletedAt || known[i].archived) && !quiet));
  if (fresh.length) await db.games.bulkPut(fresh);
  return { found: records.length, added: fresh.length };
}

/**
 * Deep background scan for coach diagnosis: fetches up to `total` (default 15) recent standard games.
 * The newest `visibleLimit` remain in the manual review queue; older games are archived right away
 * with `reviewStatus: 'done'` while still queued for Stockfish analysis so they power Skills,
 * Insights, Mistake Cards, and the Coach Report without cluttering the review list.
 */
export async function deepScanOnline(
  site: Site,
  user: string,
  total = 15,
  visibleLimit = 3,
  signal?: AbortSignal,
): Promise<{ found: number; added: number; queued: number }> {
  const games = await (site === 'chesscom' ? fromChessCom : fromLichess)(user, total, signal);
  if (!games.length) throw new FetchGamesError('الاسم صحيح، لكن لا توجد مباريات شطرنج عادية منتهية.');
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
    } else if (!existing.analysis?.moves.length && !existing.queuedAt) {
      toQueue.push(existing.id);
    }
  });

  if (toPut.length) await db.games.bulkPut(toPut);
  const now = Date.now();
  const existingToQueue = toQueue.filter((id) => !toPut.some((r) => r.id === id));
  await Promise.all(existingToQueue.map((id, idx) => db.games.update(id, { queuedAt: now + toPut.length + idx, updatedAt: now })));
  return { found: records.length, added, queued: toQueue.length };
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
