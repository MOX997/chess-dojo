import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyRemote, localChanges, syncOnce, type RemoteRecord, type RemoteStore, type SyncState } from '@/db/cloudSync';
import { DojoDb, exportBackup, importBackup, parseBackup, type GameRecord, type Secrets, type UserProfile } from '@/db/dojoDb';

const NEW: SyncState = { cursor: null, pushedAt: 0 };
const game = (id: string, updatedAt: number, patch: Partial<GameRecord> = {}) =>
  ({ id, createdAt: updatedAt, updatedAt, source: 'strict', white: 'أنت', black: 'بوت', playerColor: 'w', timeControl: '600+0', sans: ['e4'], moveTimes: [], result: '1-0', outcome: 'win', termination: 'checkmate', pgn: '1. e4', reviewStatus: 'pending', ...patch }) as GameRecord;
const profile = (rating: number, ratedGames: number, updatedAt: number) => ({ id: 'me', name: 'محمد', createdAt: 1, updatedAt, onboarded: true, rating, peakRating: rating, tacticsRating: rating, ratedGames, settings: {} }) as unknown as UserProfile;

/** A server that keeps the newest copy, like the SQL function in supabase/schema.sql. */
class MemoryServer implements RemoteStore {
  rows = new Map<string, RemoteRecord & { at: number }>();
  private clock = 0;
  async pull(cursor: string | null) {
    const list = [...this.rows.values()].filter((r) => r.at > Number(cursor ?? 0)).sort((a, b) => a.at - b.at);
    return { records: list.map(({ at: _, ...r }) => structuredClone(r)), cursor: list.length ? String(list.at(-1)!.at) : cursor };
  }
  async push(records: RemoteRecord[]) {
    for (const r of records) {
      const key = `${r.tbl}:${r.id}`;
      const mine = this.rows.get(key);
      if (!mine || mine.updated_at < r.updated_at) this.rows.set(key, { ...structuredClone(r), at: ++this.clock });
    }
  }
}

let n = 0;
let desktop: DojoDb;
let phone: DojoDb;
beforeEach(() => {
  desktop = new DojoDb(`desktop-${++n}`);
  phone = new DojoDb(`phone-${n}`);
});

describe('two-device sync', () => {
  it('carries games both ways, last write wins', async () => {
    const server = new MemoryServer();
    await desktop.games.put(game('a', 100));
    await phone.games.put(game('b', 110));
    let d = (await syncOnce(desktop, server, NEW, 1000)).state;
    let p = (await syncOnce(phone, server, NEW, 1000)).state;
    d = (await syncOnce(desktop, server, d, 1001)).state;
    expect((await desktop.games.toCollection().primaryKeys()).sort()).toEqual(['a', 'b']);
    expect((await phone.games.toCollection().primaryKeys()).sort()).toEqual(['a', 'b']);

    await phone.games.update('a', { reviewStatus: 'done', updatedAt: 500 });
    await desktop.games.update('a', { reviewStatus: 'blind', updatedAt: 400 });
    p = (await syncOnce(phone, server, p, 1002)).state;
    d = (await syncOnce(desktop, server, d, 1003)).state;
    expect((await desktop.games.get('a'))?.reviewStatus).toBe('done');
    expect((await phone.games.get('a'))?.reviewStatus).toBe('done');
    expect(p.pushedAt).toBe(1002);
  });

  it('spreads deletions as tombstones', async () => {
    const server = new MemoryServer();
    await desktop.games.put(game('a', 100));
    const d = (await syncOnce(desktop, server, NEW, 1000)).state;
    const p = (await syncOnce(phone, server, NEW, 1000)).state;
    await phone.games.update('a', { deletedAt: 700, updatedAt: 700 });
    await syncOnce(phone, server, p, 1100);
    await syncOnce(desktop, server, d, 1200);
    expect((await desktop.games.get('a'))?.deletedAt).toBe(700);
  });

  it('never uploads API keys', async () => {
    const secrets: Secrets = { id: 'secrets', geminiKey: 'AIza-private', updatedAt: 900 };
    await desktop.userProfile.put(secrets);
    await desktop.games.put(game('a', 100));
    const out = await localChanges(desktop, 0);
    expect(JSON.stringify(out)).not.toContain('AIza-private');
    expect(await applyRemote(phone, [{ tbl: 'userProfile', id: 'secrets', data: { id: 'secrets', updatedAt: 1 }, updated_at: 1 }])).toBe(0);
  });

  it('keeps the experienced profile when a fresh device joins', async () => {
    const server = new MemoryServer();
    await desktop.userProfile.put(profile(1430, 62, 1_000));
    await syncOnce(desktop, server, NEW, 1_100);
    await phone.userProfile.put(profile(1100, 0, 9_000)); // just created on the phone, so it is newer
    const p = await syncOnce(phone, server, NEW, 9_100);
    expect(await phone.userProfile.get('me')).toMatchObject({ rating: 1430, ratedGames: 62 });
    expect(server.rows.get('userProfile:me')?.data).toMatchObject({ rating: 1430 });
    // From then on the newest edit wins as usual.
    await phone.userProfile.put(profile(1445, 63, 9_500));
    await syncOnce(phone, server, p.state, 9_600);
    expect(server.rows.get('userProfile:me')?.data).toMatchObject({ rating: 1445 });
  });

  it('lets the busier device win when it joins second', async () => {
    const server = new MemoryServer();
    await phone.userProfile.put(profile(1100, 0, 9_000));
    await syncOnce(phone, server, NEW, 9_100);
    await desktop.userProfile.put(profile(1430, 62, 1_000));
    await syncOnce(desktop, server, NEW, 9_200);
    expect(server.rows.get('userProfile:me')?.data).toMatchObject({ rating: 1430 });
  });

  it('merges same-day DailyLogs across phone and desktop without losing minutes, games, or 7-session cycle credits', async () => {
    const server = new MemoryServer();
    await phone.dailyLogs.put({
      id: '2026-12-23',
      mode: 60,
      blocks: [],
      current: 4,
      totalSec: 1500,
      completed: true,
      round: 1,
      cycleCredits: 2,
      gameIds: ['g-phone'],
      updatedAt: 500,
    });
    await syncOnce(phone, server, NEW, 1_000);
    await desktop.dailyLogs.put({
      id: '2026-12-23',
      mode: 60,
      blocks: [],
      current: 0,
      totalSec: 180,
      completed: false,
      round: 1,
      cycleCredits: 0,
      gameIds: ['g-pc'],
      updatedAt: 900, // newer local tick on PC, but phone had way more progress!
    });
    await syncOnce(desktop, server, NEW, 1_200);
    const merged = (await desktop.dailyLogs.get('2026-12-23'))!;
    expect(merged.totalSec).toBe(1500);
    expect(merged.cycleCredits).toBe(2);
    expect(merged.gameIds.sort()).toEqual(['g-pc', 'g-phone']);
    // The phone lacked the game played on the PC, so the joined day goes back to it.
    await syncOnce(phone, server, { cursor: '1', pushedAt: 1_000 }, 400_000);
    expect((await phone.dailyLogs.get('2026-12-23'))!.gameIds.sort()).toEqual(['g-pc', 'g-phone']);
  });

  it('sends back what an older log of the day adds to a newer one, and then settles', async () => {
    const server = new MemoryServer();
    const day = (patch: object) => ({ id: '2026-12-23', mode: 60, blocks: [], current: 0, completed: false, round: 1, ...patch }) as never;
    await phone.dailyLogs.put(day({ totalSec: 300, cycleCredits: 0, gameIds: [], updatedAt: 900 }));
    const phoneState = (await syncOnce(phone, server, NEW, 1_000)).state;
    await desktop.dailyLogs.put(day({ totalSec: 1800, cycleCredits: 1, gameIds: ['g'], updatedAt: 500 }));
    const pcState = (await syncOnce(desktop, server, NEW, 2_000)).state;
    await syncOnce(phone, server, phoneState, 3_000);
    expect(await phone.dailyLogs.get('2026-12-23')).toMatchObject({ totalSec: 1800, cycleCredits: 1, gameIds: ['g'] });
    const before = [...server.rows.values()].map((r) => r.updated_at);
    await syncOnce(desktop, server, pcState, 4_000);
    await syncOnce(phone, server, phoneState, 5_000);
    expect([...server.rows.values()].map((r) => r.updated_at)).toEqual(before);
  });

  it('never lets the empty profile of a new device replace one with training behind it', async () => {
    const server = new MemoryServer();
    // The phone signed in first, before its owner chose a name and a level.
    await phone.userProfile.put({ ...profile(1000, 0, 900), onboarded: false } as UserProfile);
    await syncOnce(phone, server, NEW, 1_000);
    expect(server.rows.size).toBe(0);
    // Even if it did finish the first screen, the device with the training history wins.
    await phone.userProfile.put(profile(1000, 0, 950));
    await syncOnce(phone, server, NEW, 1_100);
    await desktop.userProfile.put(profile(1345, 0, 500));
    await desktop.games.put(game('a', 400));
    await syncOnce(desktop, server, NEW, 2_000);
    expect(await desktop.userProfile.get('me')).toMatchObject({ rating: 1345 });
    expect(server.rows.get('userProfile:me')?.data).toMatchObject({ rating: 1345 });
  });

  it('does not bring back its own old profile in the round after the very first one', async () => {
    const server = new MemoryServer();
    await desktop.userProfile.put({ ...profile(1300, 0, 100), settings: { syncEnabled: false } } as unknown as UserProfile);
    const { state } = await syncOnce(desktop, server, NEW, 1_000); // the server was empty
    await desktop.userProfile.put({ ...profile(1300, 0, 1_100), settings: { syncEnabled: true, boardTheme: 'green' } } as unknown as UserProfile);
    await syncOnce(desktop, server, state, 1_200);
    expect(await desktop.userProfile.get('me')).toMatchObject({ settings: { syncEnabled: true, boardTheme: 'green' } });
  });

  it('keeps a rated game when the other device only changed a setting later', async () => {
    const server = new MemoryServer();
    const settings = (patch: object) => ({ settings: { syncEnabled: true, boardTheme: 'wood', ...patch } }) as object;
    await desktop.userProfile.put({ ...profile(1300, 5, 100), ...settings({}) } as UserProfile);
    const pcState = (await syncOnce(desktop, server, NEW, 1_000)).state;
    await phone.userProfile.put({ ...profile(1300, 5, 100), ...settings({}) } as UserProfile);
    const phoneState = (await syncOnce(phone, server, NEW, 1_100)).state;
    await phone.userProfile.put({ ...profile(1312, 6, 2_000), ...settings({}) } as UserProfile); // a win, offline
    await desktop.userProfile.put({ ...profile(1300, 5, 3_000), ...settings({ boardTheme: 'green', syncEnabled: false }) } as UserProfile);
    await syncOnce(desktop, server, pcState, 400_000);
    await syncOnce(phone, server, phoneState, 400_100);
    expect(await phone.userProfile.get('me')).toMatchObject({ rating: 1312, ratedGames: 6, settings: { boardTheme: 'green', syncEnabled: true } });
    await syncOnce(desktop, server, pcState, 400_200);
    expect(await desktop.userProfile.get('me')).toMatchObject({ rating: 1312, ratedGames: 6, settings: { boardTheme: 'green', syncEnabled: false } });
  });
});

describe('JSON backup', () => {
  it('survives a round trip without the API keys', async () => {
    const secrets: Secrets = { id: 'secrets', openaiKey: 'sk-private', updatedAt: 60 };
    await desktop.userProfile.bulkPut([profile(1300, 9, 50), secrets]);
    await desktop.games.bulkPut([game('a', 100), game('b', 120)]);
    await desktop.customPuzzles.put({ id: 'li-1', fen: 'x', moves: ['a'], rating: 1200, motifs: ['fork'] });
    const text = JSON.stringify(await exportBackup(desktop));
    expect(text).not.toContain('sk-private');
    expect(await importBackup(parseBackup(text), 'replace', phone)).toBe(4);
    expect(await phone.games.count()).toBe(2);
    expect(await phone.userProfile.get('me')).toMatchObject({ rating: 1300 });
    expect(await phone.customPuzzles.count()).toBe(1);
  });

  it('merges by date and replaces only when asked', async () => {
    await phone.games.bulkPut([game('a', 900, { reviewStatus: 'done' }), game('mine', 5)]);
    await desktop.games.bulkPut([game('a', 100), game('b', 120)]);
    const backup = await exportBackup(desktop);
    await importBackup(backup, 'merge', phone);
    expect((await phone.games.get('a'))?.reviewStatus).toBe('done');
    expect(await phone.games.count()).toBe(3);
    await importBackup(backup, 'replace', phone);
    expect((await phone.games.toCollection().primaryKeys()).sort()).toEqual(['a', 'b']);
  });

  it('explains a wrong file in Arabic', () => {
    expect(() => parseBackup('not json')).toThrow(/JSON/);
    expect(() => parseBackup('{"app":"other"}')).toThrow(/ليس نسخة احتياطية/);
    expect(() => parseBackup('{"app":"chess-dojo","version":99}')).toThrow(/أحدث/);
  });
});
