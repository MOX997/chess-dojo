import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/* A phone in memory: its storage, the page it serves itself from, and the website. */
const phone = vi.hoisted(() => ({
  files: new Map<string, string>(),
  base: 'public',
  persisted: 'public',
  app: '1.2.0',
  writes: 0,
  breakAfter: Infinity,
}));

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Data: 'DATA' },
  Filesystem: {
    writeFile: async ({ path, data }: { path: string; data: string }) => {
      if (phone.writes >= phone.breakAfter) throw new Error('storage is full');
      phone.writes++;
      phone.files.set(path, data);
    },
    readdir: async ({ path }: { path: string }) => {
      const prefix = `${path.replace(/\/$/, '')}/`;
      const inside = [...phone.files].filter(([p]) => p.startsWith(prefix));
      if (!inside.length) throw new Error('no such folder');
      const names = new Map(inside.map(([p, data]) => [p.slice(prefix.length).split('/')[0], p.slice(prefix.length).includes('/') ? null : data]));
      return { files: [...names].map(([name, data]) => ({ name, type: data === null ? 'directory' : 'file', size: data === null ? 0 : Buffer.from(data, 'base64').length })) };
    },
    rmdir: async ({ path }: { path: string }) => [...phone.files.keys()].filter((p) => p.startsWith(`${path}/`)).forEach((p) => phone.files.delete(p)),
    stat: async ({ path }: { path: string }) => {
      if (!phone.files.has(path)) throw new Error('missing');
      return {};
    },
    getUri: async ({ path }: { path: string }) => ({ uri: `file:///data/app/files/${path}/` }),
  },
}));
vi.mock('@capacitor/core', () => ({
  WebView: {
    setServerBasePath: async ({ path }: { path: string }) => void (phone.base = path),
    persistServerBasePath: async () => void (phone.persisted = phone.base),
  },
}));
vi.mock('@capacitor/app', () => ({ App: { getInfo: async () => ({ version: phone.app }) } }));

const { checkForUpdate, compareVersions, confirmStart, judge, openUpdate, startWaiting, updateStore } = await import('@/lib/appUpdate');

const site = new Map<string, string>();
const own = new Map<string, string>();
const asked: string[] = [];

function publish(build: number, files: Record<string, string>, patch: Partial<{ needsApp: string; version: string }> = {}) {
  site.clear();
  for (const [name, text] of Object.entries(files)) site.set(name, text);
  const list = { build, version: `1.2.${build}`, needsApp: '1.2.0', files: Object.fromEntries(Object.entries(files).map(([name, text]) => [name, [Buffer.byteLength(text), createHash('sha256').update(text).digest('hex')]])), ...patch };
  site.set('update.json', JSON.stringify(list));
}
const running = (build: number) => vi.stubEnv('VITE_APP_BUILD', String(build));
const text = (path: string) => Buffer.from(phone.files.get(path) ?? '', 'base64').toString();

const V1 = { 'index.html': 'one', 'assets/a-1.js': 'a1', 'assets/same.js': 'same', 'pieces/neon/wK.svg': 'king' };
const V2 = { 'index.html': 'two', 'assets/a-2.js': 'a2', 'assets/same.js': 'same', 'pieces/neon/wK.svg': 'king' };

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal('fetch', async (url: string) => {
    const online = url.startsWith('https://');
    const name = url.replace(/^https:\/\/[^/]+\/chess-dojo\/app\//, '').replace(/^\//, '').replace(/\?.*$/, '');
    if (online) {
      if (!site.size) throw new TypeError('offline');
      asked.push(name);
    }
    const found = (online ? site : own).get(name);
    return new Response(found ?? 'not found', { status: found === undefined ? 404 : 200 });
  });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  phone.files.clear();
  Object.assign(phone, { base: 'public', persisted: 'public', app: '1.2.0', writes: 0, breakAfter: Infinity });
  own.clear();
  for (const [name, content] of Object.entries(V1)) own.set(name, content);
  site.clear();
  asked.length = 0;
  running(100);
  updateStore.set({ phase: 'current', progress: 0 });
});

describe('the Android app updates itself', () => {
  it('compares versions by number', () => {
    expect(['1.2.0', '1.10.0', '2.0', '1.2'].map((v) => compareVersions(v, '1.2.0'))).toEqual([0, 1, 1, 0]);
    expect(compareVersions('1.9.9', '1.10.0')).toBe(-1);
  });

  it('decides from the two build numbers', () => {
    const found = { build: 200, needsApp: '1.2.0' };
    expect(judge(found, { build: 0, app: '1.2.0' })).toBe('nothing'); // a build made at home
    expect(judge(found, { build: 200, app: '1.2.0' })).toBe('nothing');
    expect(judge(found, { build: 300, app: '1.2.0' })).toBe('nothing');
    expect(judge(found, { build: 100, app: '1.2.0', bad: 200 })).toBe('nothing');
    expect(judge(found, { build: 100, app: '1.2.0', waiting: 200 })).toBe('ready');
    expect(judge(found, { build: 100, app: '1.2.0', waiting: 150 })).toBe('download');
    expect(judge(found, { build: 100, app: '1.1.9' })).toBe('install');
  });

  it('brings only what changed, opens it on the next start and keeps it once it works', async () => {
    publish(200, V2);
    await checkForUpdate();
    expect(updateStore.get()).toEqual({ phase: 'ready', version: '1.2.200', progress: 1 });
    expect([...asked].sort()).toEqual(['assets/a-2.js', 'index.html', 'update.json']);
    expect(Object.keys(V2).map((n) => text(`updates/200/${n}`))).toEqual(Object.values(V2));
    expect(phone.base).toBe('public'); // nothing moves under the player

    expect(await startWaiting()).toBe(true);
    expect(phone.base).toBe('/data/app/files/updates/200');
    expect(phone.persisted).toBe('public'); // still on trial

    running(200);
    expect(await startWaiting()).toBe(false);
    await confirmStart();
    expect(phone.persisted).toBe('/data/app/files/updates/200');
    await checkForUpdate();
    expect(updateStore.get().phase).toBe('current');
    expect(await openUpdate()).toBe(false);
  });

  it('removes the previous version only after the new one works', async () => {
    publish(200, V2);
    await checkForUpdate();
    await startWaiting();
    running(200);
    await confirmStart();
    for (const [name, content] of Object.entries(V2)) own.set(name, content);
    publish(300, { ...V2, 'index.html': 'three' });
    await checkForUpdate();
    expect([...phone.files.keys()].some((p) => p.startsWith('updates/200/'))).toBe(true);
    await startWaiting();
    expect([...phone.files.keys()].some((p) => p.startsWith('updates/200/'))).toBe(true);
    running(300);
    await confirmStart();
    expect([...new Set([...phone.files.keys()].map((p) => p.split('/')[1]))]).toEqual(['300']);
  });

  it('goes back to the working version when the new one does not start', async () => {
    publish(200, V2);
    await checkForUpdate();
    expect([await startWaiting(), await startWaiting(), await startWaiting()]).toEqual([true, true, false]);
    asked.length = 0;
    await checkForUpdate();
    expect(updateStore.get().phase).toBe('current'); // not offered again
    expect(phone.files.size).toBe(0); // and it takes no space
    expect(asked).toEqual(['update.json']);
    publish(300, V2); // the repaired one
    await checkForUpdate();
    expect(updateStore.get().phase).toBe('ready');
  });

  it('never opens a damaged or half-finished download, and goes on where it stopped', async () => {
    publish(200, V2);
    site.set('assets/a-2.js', 'cut off');
    await checkForUpdate();
    expect(updateStore.get().phase).toBe('offline');
    expect(await startWaiting()).toBe(false);

    publish(200, V2);
    phone.files.clear();
    Object.assign(phone, { writes: 0, breakAfter: 2 });
    await checkForUpdate();
    expect(updateStore.get().phase).toBe('offline');
    phone.breakAfter = Infinity;
    await checkForUpdate();
    expect(updateStore.get().phase).toBe('ready');
    expect(phone.writes).toBe(Object.keys(V2).length); // the first two were not written again
  });

  it('stays quiet without a connection and still opens what came down before', async () => {
    await checkForUpdate();
    expect(updateStore.get().phase).toBe('offline');
    publish(200, V2);
    await checkForUpdate();
    site.clear();
    await checkForUpdate();
    expect(updateStore.get()).toMatchObject({ phase: 'ready', version: '1.2.200' });
    expect(await startWaiting()).toBe(true);
  });

  it('gives way to a newer app that was installed by hand, and asks for one when it must', async () => {
    publish(200, V2);
    await checkForUpdate();
    running(250);
    expect(await startWaiting()).toBe(false);
    expect(phone.base).toBe('public');
    publish(300, V2, { needsApp: '1.3.0', version: '1.3.0' });
    await checkForUpdate();
    expect(updateStore.get()).toMatchObject({ phase: 'install', version: '1.3.0' });
    expect([...phone.files.keys()].some((p) => p.startsWith('updates/300/'))).toBe(false);
  });

  it('survives losing the downloaded files', async () => {
    publish(200, V2);
    await checkForUpdate();
    phone.files.clear();
    expect(await startWaiting()).toBe(false);
    expect(phone.base).toBe('public');
    await checkForUpdate();
    expect(updateStore.get().phase).toBe('ready');
  });

  it('recovers from a one-time remote fetch glitch without failing the update', async () => {
    publish(200, V2);
    let droppedOnce = false;
    const origFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('assets/a-2.js') && url.startsWith('https://') && !droppedOnce) {
        droppedOnce = true;
        throw new TypeError('temporary drop');
      }
      return origFetch(url);
    });
    await checkForUpdate();
    expect(droppedOnce).toBe(true);
    expect(updateStore.get()).toEqual({ phase: 'ready', version: '1.2.200', progress: 1 });
    expect(text('updates/200/assets/a-2.js')).toBe('a2');
  });

  it('knows which installed app it needs', () => {
    // When this fails, the Android side changed: phones need the new APK once. Copy the versions into
    // scripts/app-shell.json and set "since" to the version that is about to be published.
    const { since, parts } = JSON.parse(readFileSync('scripts/app-shell.json', 'utf8')) as { since: string; parts: Record<string, string> };
    const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, { version: string }> };
    const { dependencies, devDependencies, version } = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string>; devDependencies: Record<string, string>; version: string };
    const used = Object.keys({ ...dependencies, ...devDependencies }).filter((n) => n.startsWith('@capacitor/') && n !== '@capacitor/cli');
    expect(Object.fromEntries(used.map((n) => [n, packages[`node_modules/${n}`].version]))).toEqual(parts);
    expect(compareVersions(version, since)).toBeGreaterThanOrEqual(0);
  });
});
