/**
 * Cross-device cloud sync via Supabase (pre-configured for Luffy Chess with optional custom server override).
 * Runs automatically once signed in: debounced 2.5s after any local change, on focus/reconnect, and every 20s.
 *
 * Merge rule: last write wins, per record, on `updatedAt`, with two exceptions. The logs of one day are
 * joined, so training on both phone and PC never loses minutes or cycle credits, and the rating follows
 * the device with more rated games, so changing a colour on one never undoes a game played on the other.
 * Deletions travel as tombstones. API keys (the 'secrets' row) are never uploaded.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { unpackCarried } from '@/lib/carry';
import { hash8 } from '@/lib/hash';
import { isNative } from '@/lib/native';
import { activePlayer, addPlayer, readPlayers, scoped, switchPlayer } from '@/lib/players';
import { cycleCreditsOf, reloadToday } from '@/lib/session';
import { getSettings, loadProfile, profileStore, updateSettings } from '@/lib/settings';
import { createStore, useStore } from '@/lib/store';
import { db, SYNC_TABLES, type DailyLog, type DojoDb, type Stamped, type SyncTable, type UserProfile } from './dojoDb';

/** Built-in Luffy Chess Supabase project (public URL + publishable key, 100% protected by user RLS). */
export const DEFAULT_SYNC_URL = import.meta.env.VITE_SUPABASE_URL || 'https://yxnvchhxbqwxururmglv.supabase.co';
export const DEFAULT_SYNC_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_I193hRhrA6AQk_2l9SNt-g_LXGY7enn';
const AUTH_REDIRECT_URL = 'https://mox997.github.io/chess-dojo/';
/** Opens the Android app. scripts/configure-android.mjs registers it, starting with this version of the package. */
export const APP_LINK = 'com.mox997.tarqia://login';
export const APP_LINK_SINCE = '2.8.0';

type Row = Stamped & { id: string };

export interface RemoteRecord {
  tbl: SyncTable;
  id: string;
  data: Row;
  updated_at: number;
}

/** The only two operations sync needs. Tests use an in-memory version. */
export interface RemoteStore {
  /** Records changed on the server after `cursor`, plus the cursor for next time. */
  pull(cursor: string | null): Promise<{ records: RemoteRecord[]; cursor: string | null }>;
  /** Uploads records; the server keeps its own copy when that one is newer. */
  push(records: RemoteRecord[]): Promise<void>;
}

export interface SyncState {
  cursor: string | null;
  /** Local time of the last completed upload. */
  pushedAt: number;
}

/** Clock differences and overlapping transactions are covered by looking back a little. */
const OVERLAP_MS = 120_000;
const PUSH_CHUNK = 150;

const isSyncTable = (t: string): t is SyncTable => (SYNC_TABLES as readonly string[]).includes(t);
const ratedGames = (row: Row): number => Number((row as Partial<UserProfile>).ratedGames ?? 0);

/** Merges two DailyLogs for the same calendar day so neither device loses minutes, games, or cycle credits. */
export function mergeDailyLogs(mine: DailyLog, remote: DailyLog, remoteUpdatedAt: number): DailyLog {
  const mineCredits = cycleCreditsOf(mine);
  const remoteCredits = cycleCreditsOf(remote);
  const mineRound = mine.round ?? 1;
  const remoteRound = remote.round ?? 1;
  const remoteLeads =
    remoteCredits !== mineCredits
      ? remoteCredits > mineCredits
      : remoteRound !== mineRound
        ? remoteRound > mineRound
        : Boolean(remote.completed) !== Boolean(mine.completed)
          ? Boolean(remote.completed)
          : remoteUpdatedAt >= (mine.updatedAt ?? 0);
  const lead = remoteLeads ? remote : mine;
  const gameIds = [...new Set([...(mine.gameIds ?? []), ...(remote.gameIds ?? [])])];
  const cycleCredits = Math.max(mineCredits, remoteCredits);
  const totalSec = Math.max(mine.totalSec ?? 0, remote.totalSec ?? 0);
  const endgameDay = Boolean(mine.endgameDay || remote.endgameDay || mine.blocks.some((b) => b.swapped) || remote.blocks.some((b) => b.swapped));
  return {
    ...lead,
    round: Math.max(mineRound, remoteRound),
    totalSec,
    gameIds,
    cycleCredits,
    endgameDay,
    completed: Boolean(lead.completed),
    updatedAt: Math.max(mine.updatedAt ?? 0, remoteUpdatedAt),
  };
}

/** Device-local preferences (sync server, sidebar layout, local custom wallpaper) stay on this device. */
function withOwnSettings(profile: UserProfile, mine: UserProfile): UserProfile {
  const { syncEnabled, supabaseUrl, sidebarCollapsed, wallpaper: myWallpaper } = mine.settings ?? {};
  const keepWallpaper =
    profile.settings?.wallpaper === 'custom' && !profileStore.get().customWallpaper
      ? { wallpaper: myWallpaper && myWallpaper !== 'custom' ? myWallpaper : ('none' as const) }
      : {};
  return {
    ...profile,
    settings: {
      ...profile.settings,
      ...(syncEnabled === undefined ? {} : { syncEnabled }),
      ...(supabaseUrl === undefined ? {} : { supabaseUrl }),
      ...(sidebarCollapsed === undefined ? {} : { sidebarCollapsed }),
      ...keepWallpaper,
    },
  };
}

const HISTORY: readonly SyncTable[] = ['games', 'progressRecords', 'dailyLogs'];

/**
 * Applies server records that are newer than the local ones. Returns how many changed.
 *
 * A device that syncs for the first time has just written a brand-new profile, which would win on
 * date alone and wipe the real one. So on `first` the profile that has been used more is kept.
 */
export async function applyRemote(database: DojoDb, records: readonly RemoteRecord[], first = false, now = Date.now()): Promise<number> {
  let changed = 0;
  await database.transaction('rw', SYNC_TABLES.map((t) => database.table(t)), async () => {
    const myHistory = first ? (await Promise.all(HISTORY.map((t) => database.table(t).count()))).reduce((a, b) => a + b, 0) : 0;
    const theirHistory = records.filter((r) => HISTORY.includes(r.tbl)).length;
    for (const r of records) {
      if (!isSyncTable(r.tbl) || !r.data?.id || r.id === 'secrets' || r.id === 'wallpaper') continue;
      const table = database.table<Row, string>(r.tbl);
      const mine = await table.get(r.id);
      if (mine && r.tbl === 'dailyLogs' && !mine.deletedAt && !r.data.deletedAt) {
        const merged = mergeDailyLogs(mine as DailyLog, r.data as DailyLog, r.updated_at);
        const complete = (log: DailyLog) =>
          merged.totalSec === (log.totalSec ?? 0) &&
          merged.cycleCredits === cycleCreditsOf(log) &&
          merged.gameIds.length === (log.gameIds?.length ?? 0) &&
          Boolean(merged.endgameDay) === Boolean(log.endgameDay) &&
          Boolean(merged.completed) === Boolean(log.completed) &&
          (merged.round ?? 1) === (log.round ?? 1);
        if (r.updated_at <= (mine.updatedAt ?? 0) && complete(mine as DailyLog)) continue;
        // What the other device does not have yet must travel back, so the joined log counts as new.
        await table.put(complete(r.data as DailyLog) ? merged : { ...merged, updatedAt: Math.max(now, r.updated_at + 1) });
        changed++;
        continue;
      }
      if (mine && r.tbl === 'userProfile') {
        const me = mine as UserProfile;
        const them = r.data as UserProfile;
        const more = ratedGames(them) - ratedGames(me);
        if (first) {
          const keep = Boolean(me.onboarded) !== Boolean(them.onboarded) ? me.onboarded : more ? more < 0 : myHistory > theirHistory;
          await table.put(keep ? { ...me, updatedAt: Math.max(now, r.updated_at + 1) } : { ...withOwnSettings(them, me), updatedAt: r.updated_at });
          if (!keep) changed++;
          continue;
        }
        const newer = r.updated_at > (me.updatedAt ?? 0) ? them : me;
        const peakRating = Math.max(me.peakRating, them.peakRating);
        if (newer === me && more <= 0 && peakRating === me.peakRating) continue;
        const played = more > 0 ? them : more < 0 ? me : newer;
        const back = newer === me || played !== them || peakRating !== them.peakRating;
        await table.put({
          ...withOwnSettings(newer, me),
          rating: played.rating,
          ratedGames: played.ratedGames,
          peakRating,
          updatedAt: back ? Math.max(now, r.updated_at + 1) : r.updated_at,
        } as Row);
        changed++;
        continue;
      }
      if (mine && (mine.updatedAt ?? 0) >= r.updated_at) continue;
      await table.put({ ...r.data, updatedAt: r.updated_at });
      changed++;
    }
  });
  return changed;
}

/** Local records written since the last upload. */
export async function localChanges(database: DojoDb, since: number): Promise<RemoteRecord[]> {
  const out: RemoteRecord[] = [];
  for (const tbl of SYNC_TABLES) {
    const rows = (await database.table<Row, string>(tbl).toArray()) as Row[];
    for (const row of rows) {
      if (row.id === 'secrets' || row.id === 'wallpaper' || !row.updatedAt || row.updatedAt < since) continue;
      // The empty profile of the first screen is nobody's yet, and must not replace a real one elsewhere.
      if (tbl === 'userProfile' && (row as Partial<UserProfile>).onboarded === false) continue;
      out.push({ tbl, id: row.id, data: row, updated_at: row.updatedAt });
    }
  }
  return out;
}

/** One full round: download, merge, upload. */
export async function syncOnce(database: DojoDb, remote: RemoteStore, state: SyncState, now = Date.now()): Promise<{ state: SyncState; received: number; sent: number }> {
  const { records, cursor } = await remote.pull(state.cursor);
  // An empty server gives no cursor, so the first round is known by what was sent, not by the cursor alone.
  const received = await applyRemote(database, records, state.cursor === null && state.pushedAt === 0, now);
  const outgoing = await localChanges(database, Math.max(0, state.pushedAt - OVERLAP_MS));
  // What just arrived does not need to go back.
  const fresh = new Map(records.map((r) => [`${r.tbl}:${r.id}`, r.updated_at]));
  const send = outgoing.filter((r) => fresh.get(`${r.tbl}:${r.id}`) !== r.updated_at);
  for (let i = 0; i < send.length; i += PUSH_CHUNK) await remote.push(send.slice(i, i + PUSH_CHUNK));
  return { state: { cursor: cursor ?? state.cursor, pushedAt: now }, received, sent: send.length };
}

/* ------------------------------------------------------------------ */
/* Supabase                                                            */
/* ------------------------------------------------------------------ */

/** Run once in the Supabase SQL editor when using your own custom Supabase project. */
export const SCHEMA_SQL = `create table if not exists public.dojo_records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text        not null,
  id         text        not null,
  data       jsonb       not null,
  updated_at bigint      not null,
  server_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, tbl, id)
);

create index if not exists dojo_records_changes on public.dojo_records (user_id, server_at);

alter table public.dojo_records enable row level security;

revoke all on table public.dojo_records from public, anon;
grant select, insert, update, delete on table public.dojo_records to authenticated;

drop policy if exists "dojo own rows" on public.dojo_records;
create policy "dojo own rows" on public.dojo_records
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Last write wins: an older copy never replaces a newer one.
create or replace function public.dojo_push(records jsonb)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.dojo_records (user_id, tbl, id, data, updated_at, server_at)
  select (select auth.uid()), r ->> 'tbl', r ->> 'id', r -> 'data', (r ->> 'updated_at')::bigint, clock_timestamp()
  from jsonb_array_elements(records) as r
  on conflict (user_id, tbl, id) do update
    set data = excluded.data, updated_at = excluded.updated_at, server_at = excluded.server_at
    where public.dojo_records.updated_at < excluded.updated_at;
$$;

revoke all on function public.dojo_push(jsonb) from public, anon;
grant execute on function public.dojo_push(jsonb) to authenticated;
`;

const PAGE = 500;

function supabaseStore(client: SupabaseClient): RemoteStore {
  return {
    async pull(cursor) {
      const records: RemoteRecord[] = [];
      let last = cursor;
      const from = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null;
      for (let page = 0; ; page++) {
        let query = client.from('dojo_records').select('tbl,id,data,updated_at,server_at').order('server_at').order('tbl').order('id').range(page * PAGE, page * PAGE + PAGE - 1);
        if (from) query = query.gte('server_at', from);
        const { data, error } = await query;
        if (error) throw error;
        for (const row of data as (RemoteRecord & { server_at: string })[]) {
          records.push({ tbl: row.tbl, id: row.id, data: row.data, updated_at: Number(row.updated_at) });
          last = row.server_at;
        }
        if (data.length < PAGE) break;
      }
      return { records, cursor: last };
    },
    async push(records) {
      const { error } = await client.rpc('dojo_push', { records });
      if (error) throw error;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Runtime                                                             */
/* ------------------------------------------------------------------ */

export type SyncStatus = 'off' | 'signedOut' | 'idle' | 'syncing' | 'error';

interface SyncInfo {
  status: SyncStatus;
  email: string | null;
  message: string;
  lastAt: number | null;
  /** Came in through a "forgot password" link, so a new password is due. */
  recovery: boolean;
}

const info = createStore<SyncInfo>({ status: 'off', email: null, message: '', lastAt: null, recovery: false });
export const useSyncInfo = (): SyncInfo => useStore(info, (s) => s);

const authGateKey = (): string => scoped('tarqia-auth-gate');
const readAuthGate = (): boolean => {
  try {
    return localStorage.getItem(authGateKey()) === '1';
  } catch {
    return false;
  }
};
const authGateStore = createStore<{ locked: boolean }>({ locked: readAuthGate() });
export const useAuthGate = (): boolean => useStore(authGateStore, (s) => s.locked);
export function setAuthGate(locked: boolean): void {
  try {
    if (locked) localStorage.setItem(authGateKey(), '1');
    else localStorage.removeItem(authGateKey());
  } catch {
    /* Ignore storage errors. */
  }
  authGateStore.set({ locked });
}

/** What the account button says: signed out, in step with the server, or cut off from it. */
export const syncState = (sync: Pick<SyncInfo, 'status' | 'email' | 'message'>): 'out' | 'ok' | 'failed' =>
  !sync.email || sync.status === 'signedOut' || sync.status === 'off'
    ? 'out'
    : // Trying again after a failure is not yet a success: the message stays until a round goes through.
      sync.status === 'error' || (sync.status === 'syncing' && sync.message)
      ? 'failed'
      : 'ok';

let client: SupabaseClient | null = null;
let clientFor = '';
let running: Promise<void> | null = null;
let applyingRemote = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let authEpoch = 0;

export const activeSyncUrl = (): string => getSettings().supabaseUrl.trim() || DEFAULT_SYNC_URL;
export const activeSyncKey = (): string => profileStore.get().secrets.supabaseAnonKey?.trim() || DEFAULT_SYNC_KEY;
export const usingBuiltInSync = (): boolean => !getSettings().supabaseUrl.trim() && !profileStore.get().secrets.supabaseAnonKey?.trim();
export const syncConfigured = (): boolean => Boolean(activeSyncUrl() && activeSyncKey());

const stateKey = (userId: string): string => scoped(`dojo-sync:${activeSyncUrl()}:${userId}`);

/**
 * Training on this device belongs to the account it was synced with. Signing in with another account
 * must not pour one into the other, so that account goes to the player that already holds it, or to a
 * new one. Training that never had an account joins the first one that signs in.
 */
export function playerFor(userId: string, server: string, keys: readonly string[], active: string, players: readonly string[]): string | 'new' {
  const start = `dojo-sync:${server}:`;
  const held = keys.filter((k) => k.startsWith(start)).map((k) => k.slice(start.length).split(':')).map(([user, player = '']) => ({ user, player }));
  if (held.some((h) => h.user === userId && h.player === active)) return active;
  const there = held.find((h) => h.user === userId && players.includes(h.player));
  if (there) return there.player;
  return held.some((h) => h.player === active) ? 'new' : active;
}

function readState(userId: string): SyncState {
  try {
    return { cursor: null, pushedAt: 0, ...(JSON.parse(localStorage.getItem(stateKey(userId)) ?? '{}') as Partial<SyncState>) };
  } catch {
    return { cursor: null, pushedAt: 0 };
  }
}

/** Restored records carry old dates. This makes the next round upload everything again. */
export function uploadAllNext(): void {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith('dojo-sync:')) continue;
    try {
      localStorage.setItem(key, JSON.stringify({ ...(JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<SyncState>), pushedAt: 0 }));
    } catch {
      localStorage.removeItem(key);
    }
  }
}

/** Where the signed-in session is kept. Custom servers get their own key so sessions never collide. */
const SESSION_KEY = 'dojo-supabase-auth';
const sessionStorageKey = (id?: string): string =>
  scoped(usingBuiltInSync() ? SESSION_KEY : `${SESSION_KEY}:${hash8(activeSyncUrl())}`, id);

async function connect(): Promise<SupabaseClient> {
  const url = activeSyncUrl();
  const key = activeSyncKey();
  if (!/^https:\/\/[^\s/]+/.test(url) || !key) throw new Error('أدخل رابط المشروع والمفتاح العام أولًا.');
  if (client && clientFor === url + key) return client;
  const { createClient } = await import('@supabase/supabase-js');
  client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: sessionStorageKey() } });
  clientFor = url + key;
  return client;
}

function arabicError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : String(error);
  if (/Unsupported provider|provider is not enabled/i.test(message))
    return 'زر Google يحتاج تفعيل مرة واحدة من لوحة Supabase ← Authentication ← Providers ← Google. يمكنك الدخول بالبريد وكلمة المرور الآن فورًا.';
  if (/Invalid login credentials/i.test(message)) return 'البريد أو كلمة المرور غير صحيحة.';
  if (/already registered/i.test(message)) return 'هذا البريد مسجّل بالفعل. اضغط «دخول» بدل «حساب جديد».';
  if (/not authorized/i.test(message)) return 'لا نستطيع إرسال رسائل إلى هذا البريد حاليًا. ادخل بحساب Google، أو جرّب بدون حساب.';
  if (/code verifier|flow state|invalid.*code/i.test(message)) return 'انتهت محاولة الدخول بحساب Google. اضغط الزر مرة أخرى.';
  if (/different from the old password/i.test(message)) return 'هذه هي كلمة مرورك الحالية، ويمكنك الدخول بها مباشرة.';
  if (/reauthenticat/i.test(message)) return 'سجّل الخروج ثم ادخل من جديد، وبعدها غيّر كلمة المرور.';
  if (/Email not confirmed/i.test(message)) return 'أكّد بريدك من الرسالة التي وصلتك في البريد ثم اضغط «دخول».';
  if (/Password should be at least/i.test(message)) return 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.';
  if (/rate limit|too many requests/i.test(message)) return 'محاولات كثيرة متتالية. انتظر دقيقة وحاول مجددًا.';
  if (/dojo_records|dojo_push|schema cache|PGRST/i.test(message)) return 'جدول المزامنة غير موجود. نفّذ كود SQL في مشروعك أولًا.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return 'لا يوجد اتصال بالسيرفر. بياناتك محفوظة على الجهاز وستتزامن عند عودة الإنترنت.';
  if (/Invalid API key|JWT/i.test(message)) return 'المفتاح العام غير صحيح.';
  return /[\u0600-\u06FF]/.test(message) ? message : `تعذرت المزامنة: ${message}`;
}

export async function syncNow(force = false): Promise<void> {
  if (!force && !getSettings().syncEnabled) {
    info.set({ status: 'off' });
    return;
  }
  const epoch = authEpoch;
  running ??= (async () => {
    try {
      const supabase = await connect();
      if (epoch !== authEpoch) return;
      const { data } = await supabase.auth.getSession();
      if (epoch !== authEpoch) return;
      const user = data.session?.user;
      if (!user) {
        info.set({ status: 'signedOut', email: null, message: '' });
        return;
      }
      info.set({ status: 'syncing', email: user.email ?? null });
      applyingRemote = true;
      let result: { state: SyncState; received: number; sent: number };
      try {
        result = await syncOnce(db, supabaseStore(supabase), readState(user.id));
      } finally {
        applyingRemote = false;
      }
      if (epoch !== authEpoch) return;
      localStorage.setItem(stateKey(user.id), JSON.stringify(result.state));
      if (result.received) {
        await unpackCarried();
        if (epoch !== authEpoch) return;
        await loadProfile();
        await reloadToday();
      }
      if (epoch !== authEpoch) return;
      info.set({ status: 'idle', lastAt: Date.now(), message: '' });
    } catch (error) {
      if (epoch !== authEpoch) return;
      info.set({ status: 'error', message: arabicError(error) });
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Debounced automatic push/pull triggered whenever local training data changes. */
export function scheduleSync(delayMs = 2_500): void {
  if (applyingRemote || !getSettings().syncEnabled || !syncConfigured() || typeof navigator === 'undefined' || !navigator.onLine) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    if (getSettings().syncEnabled && navigator.onLine) void syncNow();
  }, delayMs);
}

const ENTERING_KEY = 'dojo-entering';

/** Moves the fresh session to the right player. True when the page is about to reload as that player. */
async function moveToOwnPlayer(): Promise<boolean> {
  if (!usingBuiltInSync()) return false; // A player's own server is written in that player's settings.
  const { data } = await (await connect()).auth.getSession();
  if (!data.session) return false;
  const to = playerFor(data.session.user.id, activeSyncUrl(), Object.keys(localStorage), activePlayer(), readPlayers().list.map((p) => p.id));
  if (to === activePlayer()) return false;
  const hand = (id: string) => {
    localStorage.setItem(scoped(SESSION_KEY, id), localStorage.getItem(scoped(SESSION_KEY)) ?? '');
    localStorage.setItem(scoped(ENTERING_KEY, id), info.get().recovery ? 'recovery' : 'yes');
    localStorage.removeItem(scoped(SESSION_KEY));
  };
  if (to === 'new') addPlayer('', hand);
  else switchPlayer(to, hand);
  return true;
}

/** After any sign-in: first bring what the account already holds, then switch syncing on. */
async function enter(): Promise<void> {
  setAuthGate(false);
  if (await moveToOwnPlayer()) return;
  try {
    // Pull cloud profile/progress BEFORE enabling sync locally so a fresh device never overwrites an older real profile.
    await syncNow(true);
    if (info.get().email && !getSettings().syncEnabled) {
      await updateSettings({ syncEnabled: true });
      await syncNow(true);
    }
  } finally {
    try {
      localStorage.removeItem(scoped(ENTERING_KEY));
    } catch {
      /* Ignore storage errors. */
    }
  }
}

export async function signIn(email: string, password: string, create: boolean): Promise<string | null> {
  try {
    const supabase = await connect();
    const { data, error } = create
      ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: AUTH_REDIRECT_URL } })
      : await supabase.auth.signInWithPassword({ email, password });
    if (error) return arabicError(error);
    // The server hides that an address is taken: it answers with a user that has no way to sign in.
    if (create && !data.session && data.user?.identities?.length === 0) return 'هذا البريد مسجّل بالفعل. اضغط «تسجيل الدخول»، أو ادخل بحساب Google إن كان مسجّلًا به.';
    if (create && !data.session) return 'أرسلنا رسالة تأكيد إلى بريدك. افتحها واضغط رابط التأكيد ثم عد واضغط «دخول».';
    await enter();
    return null;
  } catch (error) {
    return arabicError(error);
  }
}

/**
 * The Android app cannot show Google's page itself, so the phone's browser does. After Google signs
 * the player in, Supabase redirects straight to `APP_LINK` (`com.mox997.tarqia://login?code=...`),
 * which Android hands directly back to the app (with `AppReturn.tsx` still kept as a web fallback).
 */
const GOOGLE_KEY = scoped('dojo-google');
let handlingGoogleCode: string | null = null;

async function googleClient(): Promise<SupabaseClient> {
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(activeSyncUrl(), activeSyncKey(), {
    auth: { flowType: 'pkce', storageKey: GOOGLE_KEY, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Extracts the PKCE code or OAuth error from the Android deep link, stripping any trailing `#` hash. */
export function parseGoogleReturn(address: string): { code: string | null; error: string | null } {
  if (!address.startsWith(APP_LINK)) return { code: null, error: null };
  try {
    const parsed = new URL(address);
    const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
    return {
      code: parsed.searchParams.get('code'),
      error: parsed.searchParams.get('error_description') || parsed.searchParams.get('error') || hash.get('error_description') || hash.get('error'),
    };
  } catch {
    return { code: null, error: null };
  }
}

/** Called with the address that opened the app. Anything but an answer we are waiting for is ignored. */
export async function finishGoogle(address: string): Promise<void> {
  const { code, error: oauthError } = parseGoogleReturn(address);
  if (!localStorage.getItem(`${GOOGLE_KEY}-code-verifier`)) return;
  if (oauthError && !code) {
    for (const key of Object.keys(localStorage)) if (key.startsWith(GOOGLE_KEY)) localStorage.removeItem(key);
    info.set({ status: 'signedOut', message: /access_denied|cancel/i.test(oauthError) ? 'تم إلغاء تسجيل الدخول بحساب Google.' : arabicError(oauthError) });
    return;
  }
  if (!code || handlingGoogleCode === code) return;
  handlingGoogleCode = code;
  info.set({ status: 'syncing', message: '' });
  try {
    const { data, error } = await (await googleClient()).auth.exchangeCodeForSession(code);
    if (error) throw error;
    const { access_token, refresh_token } = data.session;
    const main = await (await connect()).auth.setSession({ access_token, refresh_token });
    if (main.error) throw main.error;
    await enter();
  } catch (error) {
    info.set({ status: 'signedOut', message: arabicError(error) });
  } finally {
    handlingGoogleCode = null;
    for (const key of Object.keys(localStorage)) if (key.startsWith(GOOGLE_KEY)) localStorage.removeItem(key);
  }
}

export async function signInWithGoogle(): Promise<string | null> {
  try {
    if (isNative()) {
      const { data, error } = await (await googleClient()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: APP_LINK, skipBrowserRedirect: true } });
      if (error) return arabicError(error);
      // An address outside the app opens in the phone's browser; Supabase redirects straight back to APP_LINK.
      location.assign(data.url);
      return null;
    }
    const supabase = await connect();
    const redirectTo =
      typeof location !== 'undefined' && /^https?:\/\/(?!localhost|127\.0\.0\.1)/i.test(location.origin)
        ? `${location.origin}${import.meta.env.BASE_URL}`
        : AUTH_REDIRECT_URL;
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    });
    if (error) return arabicError(error);
    if (!data?.url) return 'تعذر فتح صفحة تسجيل الدخول بحساب Google. جرّب الدخول بالبريد وكلمة المرور.';
    return null;
  } catch (error) {
    return arabicError(error);
  }
}

export async function requestPasswordReset(email: string): Promise<string | null> {
  try {
    const { error } = await (await connect()).auth.resetPasswordForEmail(email, { redirectTo: AUTH_REDIRECT_URL });
    return error ? arabicError(error) : null;
  } catch (error) {
    return arabicError(error);
  }
}

/** A new password, after a reset link or for an account that was made with Google. */
export async function setPassword(password: string): Promise<string | null> {
  try {
    const { error } = await (await connect()).auth.updateUser({ password });
    if (!error) info.set({ recovery: false });
    return error ? arabicError(error) : null;
  } catch (error) {
    return arabicError(error);
  }
}

/** Leaves the account on this device only. Without the scope every other device is signed out as well. */
export async function signOut(): Promise<void> {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  // The last minutes of training go up first. A slow connection does not hold the player back.
  if (navigator.onLine) await Promise.race([syncNow(true), new Promise((done) => setTimeout(done, 5_000))]);
  authEpoch++;
  await client?.auth.signOut({ scope: 'local' }).catch(() => undefined);
  try {
    localStorage.removeItem(sessionStorageKey());
  } catch {
    /* Ignore storage errors. */
  }
  await updateSettings({ syncEnabled: false });
  info.set({ status: 'signedOut', email: null, lastAt: null, message: '', recovery: false });
  setAuthGate(true);
}

let hooksInstalled = false;

/** Starts live background sync: immediately on data changes (2.5s debounce), on launch/focus/reconnect, and every 20s. */
export function installSync(): void {
  if (!hooksInstalled) {
    hooksInstalled = true;
    for (const tbl of SYNC_TABLES) {
      const table = db.table(tbl);
      table.hook('creating', () => {
        if (!applyingRemote) scheduleSync();
      });
      table.hook('updating', () => {
        if (!applyingRemote) scheduleSync();
      });
    }
  }
  const hasAuthCallback =
    typeof location !== 'undefined' && /[#&]access_token=/.test(location.hash);
  // A confirmation link that expired or was used before comes back with an error instead of a session.
  if (typeof location !== 'undefined' && /[#&?]error_description=/.test(`${location.search}${location.hash}`)) {
    info.set({ message: 'انتهت صلاحية الرابط أو استُخدم من قبل. سجّل الدخول من جديد.' });
    history.replaceState(history.state, '', location.pathname);
  }
  const run = () => {
    if (getSettings().syncEnabled && syncConfigured() && navigator.onLine) void syncNow();
  };
  // Signed in a moment ago as another player, and brought here.
  const entering = localStorage.getItem(scoped(ENTERING_KEY));
  if ((hasAuthCallback || entering) && syncConfigured() && navigator.onLine) {
    info.set({ status: 'syncing', recovery: entering === 'recovery' || /[#&]type=recovery\b/.test(location.hash) });
    void enter().catch((error: unknown) => info.set({ status: 'signedOut', message: arabicError(error) }));
  } else {
    run();
  }
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', run);
  setInterval(() => document.visibilityState === 'visible' && run(), 20_000);
}
