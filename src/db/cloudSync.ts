/**
 * Optional cross-device sync through the player's own Supabase project. Off by default:
 * the app never contacts a server unless a URL and key are entered and sync is switched on.
 *
 * Merge rule: last write wins, per record, on `updatedAt`. Deletions travel as tombstones.
 * API keys (the 'secrets' row) are never uploaded.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { scoped } from '@/lib/players';
import { getSettings, loadProfile, profileStore } from '@/lib/settings';
import { createStore, useStore } from '@/lib/store';
import { db, SYNC_TABLES, type DojoDb, type Stamped, type SyncTable, type UserProfile } from './dojoDb';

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

/**
 * Applies server records that are newer than the local ones. Returns how many changed.
 *
 * A device that syncs for the first time has just written a brand-new profile, which would win on
 * date alone and wipe the real one. So on `first` the profile with more rated games is kept.
 */
export async function applyRemote(database: DojoDb, records: readonly RemoteRecord[], first = false, now = Date.now()): Promise<number> {
  let changed = 0;
  await database.transaction('rw', SYNC_TABLES.map((t) => database.table(t)), async () => {
    for (const r of records) {
      if (!isSyncTable(r.tbl) || !r.data?.id || r.id === 'secrets' || r.id === 'wallpaper') continue;
      const table = database.table<Row, string>(r.tbl);
      const mine = await table.get(r.id);
      if (mine && first && r.tbl === 'userProfile') {
        if (ratedGames(mine) > ratedGames(r.data)) {
          await table.put({ ...mine, updatedAt: Math.max(now, r.updated_at + 1) });
          continue;
        }
      } else if (mine && (mine.updatedAt ?? 0) >= r.updated_at) continue;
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
      out.push({ tbl, id: row.id, data: row, updated_at: row.updatedAt });
    }
  }
  return out;
}

/** One full round: download, merge, upload. */
export async function syncOnce(database: DojoDb, remote: RemoteStore, state: SyncState, now = Date.now()): Promise<{ state: SyncState; received: number; sent: number }> {
  const { records, cursor } = await remote.pull(state.cursor);
  const received = await applyRemote(database, records, state.cursor === null, now);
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

/** Run once in the Supabase SQL editor. Also kept in supabase/schema.sql. */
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
  select auth.uid(), r ->> 'tbl', r ->> 'id', r -> 'data', (r ->> 'updated_at')::bigint, clock_timestamp()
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
}

const info = createStore<SyncInfo>({ status: 'off', email: null, message: '', lastAt: null });
export const useSyncInfo = (): SyncInfo => useStore(info, (s) => s);

let client: SupabaseClient | null = null;
let clientFor = '';
let running: Promise<void> | null = null;

const stateKey = (userId: string): string => scoped(`dojo-sync:${getSettings().supabaseUrl}:${userId}`);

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

export const syncConfigured = (): boolean => Boolean(getSettings().supabaseUrl.trim() && profileStore.get().secrets.supabaseAnonKey?.trim());

async function connect(): Promise<SupabaseClient> {
  const url = getSettings().supabaseUrl.trim();
  const key = profileStore.get().secrets.supabaseAnonKey?.trim() ?? '';
  if (!/^https:\/\/[^\s/]+/.test(url) || !key) throw new Error('أدخل رابط المشروع والمفتاح العام أولًا.');
  if (client && clientFor === url + key) return client;
  // Loaded only when sync is used, so the app stays small for everyone else.
  const { createClient } = await import('@supabase/supabase-js');
  client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: scoped('dojo-supabase-auth') } });
  clientFor = url + key;
  return client;
}

function arabicError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : String(error);
  if (/Invalid login credentials/i.test(message)) return 'البريد أو كلمة المرور غير صحيحة.';
  if (/already registered/i.test(message)) return 'هذا البريد مسجّل بالفعل. سجّل الدخول.';
  if (/Email not confirmed/i.test(message)) return 'أكّد بريدك من الرسالة التي وصلتك ثم سجّل الدخول.';
  if (/dojo_records|dojo_push|schema cache|PGRST/i.test(message)) return 'جدول المزامنة غير موجود. نفّذ كود SQL في مشروعك أولًا.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return 'لا يوجد اتصال بالسيرفر. بياناتك محفوظة على الجهاز.';
  if (/Invalid API key|JWT/i.test(message)) return 'المفتاح العام غير صحيح.';
  return /[\u0600-\u06FF]/.test(message) ? message : `تعذرت المزامنة: ${message}`;
}

export async function syncNow(): Promise<void> {
  if (!getSettings().syncEnabled) {
    info.set({ status: 'off' });
    return;
  }
  running ??= (async () => {
    try {
      const supabase = await connect();
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!user) {
        info.set({ status: 'signedOut', email: null, message: '' });
        return;
      }
      info.set({ status: 'syncing', email: user.email ?? null, message: '' });
      const result = await syncOnce(db, supabaseStore(supabase), readState(user.id));
      localStorage.setItem(stateKey(user.id), JSON.stringify(result.state));
      if (result.received) await loadProfile();
      info.set({ status: 'idle', lastAt: Date.now(), message: '' });
    } catch (error) {
      info.set({ status: 'error', message: arabicError(error) });
    } finally {
      running = null;
    }
  })();
  return running;
}

export async function signIn(email: string, password: string, create: boolean): Promise<string | null> {
  try {
    const supabase = await connect();
    const { data, error } = create ? await supabase.auth.signUp({ email, password }) : await supabase.auth.signInWithPassword({ email, password });
    if (error) return arabicError(error);
    if (create && !data.session) return 'أرسلنا رسالة تأكيد إلى بريدك. افتحها ثم سجّل الدخول.';
    await syncNow();
    return null;
  } catch (error) {
    return arabicError(error);
  }
}

export async function signOut(): Promise<void> {
  await client?.auth.signOut().catch(() => undefined);
  info.set({ status: 'signedOut', email: null, lastAt: null });
}

/** Starts background sync: at launch, on reconnect, when the app is hidden and every five minutes. */
export function installSync(): void {
  const run = () => {
    if (getSettings().syncEnabled && syncConfigured() && navigator.onLine) void syncNow();
  };
  run();
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', run);
  setInterval(() => document.visibilityState === 'visible' && run(), 5 * 60_000);
}
