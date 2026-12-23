import 'fake-indexeddb/auto';
import { Chess } from 'chess.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const box = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => box.get(k) ?? null,
  setItem: (k: string, v: string) => void box.set(k, String(v)),
  removeItem: (k: string) => void box.delete(k),
});

const { APP_LINK, parseGoogleReturn, playerFor, setAuthGate, syncOnce } = await import('@/db/cloudSync');
const { DojoDb, db } = await import('@/db/dojoDb');
const { carry, unpackCarried } = await import('@/lib/carry');
const { chessComRating } = await import('@/lib/onlineGames');
const { LEVELS, nearestLevel } = await import('@/lib/rating');
const { LEVEL_INFO } = await import('@/components/rating/levels');
const { returnCode } = await import('@/components/auth/AppReturn');
const { isEmail } = await import('@/components/auth/AuthForm');
type RemoteRecord = import('@/db/cloudSync').RemoteRecord;

beforeEach(async () => {
  box.clear();
  await db.progressRecords.clear();
});


describe('the Woodpecker cycle travels with the account', () => {
  it('arrives on another device and does not go back in time', async () => {
    const rows = new Map<string, RemoteRecord>();
    const server = { pull: async () => ({ records: [...rows.values()], cursor: '1' }), push: async (list: RemoteRecord[]) => void list.forEach((r) => rows.set(r.id, r)) };
    await carry('woodpecker-set', { id: 'a', index: 7 }, 5_000);
    await syncOnce(db, server, { cursor: null, pushedAt: 0 }, 6_000);
    expect(rows.get('carry:woodpecker-set')?.data).toMatchObject({ kind: 'carry', at: 0 });

    // The other device: the same row in its database, and an empty browser storage.
    box.clear();
    const phone = new DojoDb('phone-carry');
    await syncOnce(phone, server, { cursor: null, pushedAt: 0 }, 7_000);
    expect(await phone.progressRecords.count()).toBe(1);
    await unpackCarried();
    expect(JSON.parse(box.get('woodpecker-set')!)).toEqual({ id: 'a', index: 7 });

    // Played on here: the older row must not undo it.
    box.set('woodpecker-set', JSON.stringify({ id: 'a', index: 8 }));
    await unpackCarried();
    expect(JSON.parse(box.get('woodpecker-set')!).index).toBe(8);
  });

  it('takes along a cycle that began before cycles travelled, and an ended one ends everywhere', async () => {
    box.set('woodpecker-set', JSON.stringify({ id: 'old', index: 3 }));
    await unpackCarried();
    expect((await db.progressRecords.get('carry:woodpecker-set'))?.data).toEqual({ state: { id: 'old', index: 3 } });
    await db.progressRecords.put({ id: 'carry:woodpecker-set', kind: 'carry', at: 0, updatedAt: Date.now() + 1_000, ref: 'woodpecker-set', score: 0, data: { state: null } });
    await unpackCarried();
    expect(box.has('woodpecker-set')).toBe(false);
  });
});

describe('two accounts on one device', () => {
  const S = 'https://x.supabase.co';
  const key = (user: string, player = '') => `dojo-sync:${S}:${user}${player ? `:${player}` : ''}`;
  it('keeps the training of each account with its own player', () => {
    expect(playerFor('mo', S, [], '', [''])).toBe(''); // training without an account joins the first one
    expect(playerFor('mo', S, [key('mo')], '', [''])).toBe('');
    expect(playerFor('sara', S, [key('mo'), 'dojo-legal'], '', [''])).toBe('new');
    expect(playerFor('sara', S, [key('mo'), key('sara', 'p1')], '', ['', 'p1'])).toBe('p1');
    expect(playerFor('mo', S, [key('mo'), key('sara', 'p1')], 'p1', ['', 'p1'])).toBe('');
    // Both were already in one place before this rule: nobody is moved away from their training.
    expect(playerFor('sara', S, [key('mo'), key('sara')], '', [''])).toBe('');
    // A player that was deleted, or another server, does not count.
    expect(playerFor('sara', S, [key('sara', 'p1')], '', [''])).toBe('');
    expect(playerFor('sara', S, [`dojo-sync:https://y.supabase.co:mo`], '', [''])).toBe('');
  });
});

describe('choosing a level', () => {
  it('finds the nearest level', () => {
    expect([300, 700, 1187, 1300, 2260, 2800].map(nearestLevel)).toEqual([500, 500, 1000, 1500, 2500, 2500]);
  });
  it('shows a legal position and a legal answer for each level', () => {
    for (const level of LEVELS) {
      const { fen, best } = LEVEL_INFO[level].try;
      const game = new Chess(fen);
      expect(game.turn()).toBe('w');
      expect(game.move({ from: best[0], to: best[1] }), String(level)).toBeTruthy();
    }
  });
  it('reads the rapid rating from Chess.com, or the next pace that has one', async () => {
    const answer = (body: unknown) => vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status: 200 }));
    answer({ chess_rapid: { last: { rating: 1187 } }, chess_blitz: { last: { rating: 900 } } });
    expect(await chessComRating('SampleHero')).toMatchObject({ rating: 1187 });
    answer({ chess_blitz: { last: { rating: 900 } } });
    expect(await chessComRating('SampleHero')).toMatchObject({ rating: 900 });
    answer({});
    await expect(chessComRating('SampleHero')).rejects.toThrow('لا يوجد تقييم');
  });
});

describe('signing in', () => {
  it('knows a whole address from a half one', () => {
    expect(['name@gmail.com', ' a.b@c.co '].every(isEmail)).toBe(true);
    expect(['name', 'name@', 'name@gmail', 'na me@gmail.com'].some(isEmail)).toBe(false);
  });
  it('sees only the answer meant for the Android app', () => {
    expect(returnCode('?code=ab-1')).toBe('ab-1');
    expect(returnCode('?utm=1')).toBeNull();
    expect(parseGoogleReturn(`${APP_LINK}?code=ab-1`)).toEqual({ code: 'ab-1', error: null });
    expect(parseGoogleReturn(`${APP_LINK}?code=ab-1#_=_`)).toEqual({ code: 'ab-1', error: null });
    expect(parseGoogleReturn(`${APP_LINK}?error=access_denied&error_description=cancelled`)).toEqual({ code: null, error: 'cancelled' });
    expect(parseGoogleReturn('https://other.example/?code=ab-1')).toEqual({ code: null, error: null });
  });
  it('locks the app behind the sign-in screen after sign-out or wipe until unlocked', () => {
    setAuthGate(true);
    expect(box.get('tarqia-auth-gate')).toBe('1');
    setAuthGate(false);
    expect(box.has('tarqia-auth-gate')).toBe(false);
  });
});
