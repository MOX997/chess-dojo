/**
 * Keeps the Android app current without installing it again. The website carries a copy of the
 * app's files for phones (written by scripts/make-update.mjs). When that copy is newer, the phone
 * brings the files that changed, checks each one, and opens from its own storage the next time it
 * starts. A version that fails to start is dropped and the last good one comes back.
 *
 * Browsers never use this: there the service worker does the same job.
 */
import { APP_VERSION } from './brand';
import { createStore, useStore } from './store';

/** Moment of the last change to the app, in seconds. 0 in builds that were not published. */
export const appBuild = (): number => Number(import.meta.env.VITE_APP_BUILD) || 0;
const SOURCE = import.meta.env.VITE_UPDATE_URL || 'https://mox997.github.io/chess-dojo/app/';
export const APK_URL = 'https://github.com/MOX997/chess-dojo/releases/download/latest/luffy-chess.apk';

const KEY = 'app-update';
const FOLDER = 'updates';
/** Two starts, because closing the app in its first second looks the same as a failure. */
const MAX_TRIES = 2;
const FIRST_CHECK_MS = 2_000;
/** Minimum gap between background re-checks when returning to the app. */
const RECHECK_MS = 2 * 60_000;
/** After this long away, a ready update opens automatically when the player isn't mid-game. */
const AUTO_APPLY_MS = 2 * 60_000;
/** Bounded parallel file transfers keep mobile OTA updates fast without spiking memory. */
const CONCURRENCY = 6;
const RETRY_DELAY_MS = 300;

export interface UpdateList {
  build: number;
  version: string;
  /** The oldest installed app these files work in. */
  needsApp: string;
  files: Record<string, [size: number, sha256: string]>;
}

interface Waiting {
  build: number;
  version: string;
  path: string;
  tries: number;
}

interface Saved {
  /** Downloaded in full, not opened yet. */
  waiting?: Waiting;
  /** Did not start on this phone. */
  bad?: number;
}

export type UpdatePhase = 'current' | 'checking' | 'downloading' | 'ready' | 'install' | 'offline';

export const updateStore = createStore<{ phase: UpdatePhase; version: string; progress: number }>({ phase: 'current', version: APP_VERSION, progress: 0 });
export const useUpdatePhase = (): UpdatePhase => useStore(updateStore, (s) => s.phase);
export const useUpdateState = () => useStore(updateStore, (s) => s);

function read(): Saved {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Saved | null) ?? {};
  } catch {
    return {};
  }
}
const write = (saved: Saved): void => localStorage.setItem(KEY, JSON.stringify(saved));

/* ------------------------------------------------------------------ */
/* Decisions                                                           */
/* ------------------------------------------------------------------ */

/** "1.10.0" is newer than "1.9.2". */
export function compareVersions(a: string, b: string): number {
  const [x, y] = [a, b].map((v) => v.split('.').map((n) => parseInt(n, 10) || 0));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

export function judge(found: Pick<UpdateList, 'build' | 'needsApp'>, mine: { build: number; app: string; bad?: number; waiting?: number }): 'nothing' | 'ready' | 'download' | 'install' {
  if (!mine.build || found.build <= mine.build || found.build === mine.bad) return 'nothing';
  if (compareVersions(mine.app, found.needsApp) < 0) return 'install';
  return found.build === mine.waiting ? 'ready' : 'download';
}

/* ------------------------------------------------------------------ */
/* Files                                                               */
/* ------------------------------------------------------------------ */

const storage = async () => {
  const { Directory, Filesystem } = await import('@capacitor/filesystem');
  return { Filesystem, directory: Directory.Data };
};

const sha256 = async (data: ArrayBuffer): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('');

function toBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** Most files stay the same between versions, so the running app is asked first and the website second (with 1 retry on transient mobile drops). */
async function bring(name: string, hash: string): Promise<ArrayBuffer> {
  const remote = `${SOURCE}${name}?${hash.slice(0, 12)}`;
  const attempts = [`/${name}`, remote, remote];
  for (let i = 0; i < attempts.length; i++) {
    if (i === 2) await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    try {
      const response = await fetch(attempts[i], { signal: AbortSignal.timeout(60_000) });
      const data = response.ok ? await response.arrayBuffer() : null;
      if (data && (await sha256(data)) === hash) return data;
    } catch {
      /* not in this version, or transient network drop */
    }
  }
  throw new Error(`update file not available: ${name}`);
}

/** What an interrupted download already left behind, so it goes on from there. */
async function alreadyThere(root: string, names: string[]): Promise<Map<string, number>> {
  const { Filesystem, directory } = await storage();
  const sizes = new Map<string, number>();
  for (const folder of new Set(names.map((n) => n.slice(0, n.lastIndexOf('/') + 1)))) {
    const { files } = await Filesystem.readdir({ path: `${root}/${folder}`, directory }).catch(() => ({ files: [] }));
    for (const f of files) if (f.type === 'file') sizes.set(folder + f.name, f.size);
  }
  return sizes;
}

async function download(list: UpdateList): Promise<string> {
  const { Filesystem, directory } = await storage();
  const root = `${FOLDER}/${list.build}`;
  const files = Object.entries(list.files);
  const there = await alreadyThere(root, files.map(([name]) => name));
  let next = 0;
  let done = 0;
  let failed: unknown = null;

  const worker = async (): Promise<void> => {
    while (!failed) {
      const idx = next++;
      if (idx >= files.length) return;
      const [name, [size, hash]] = files[idx];
      try {
        if (there.get(name) !== size) {
          const data = await bring(name, hash);
          if (failed) return;
          await Filesystem.writeFile({ path: `${root}/${name}`, data: toBase64(data), directory, recursive: true });
        }
        done++;
        updateStore.set({ progress: done / files.length });
      } catch (error) {
        failed ??= error;
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, files.length)) }, worker));
  if (failed) throw failed;
  const { uri } = await Filesystem.getUri({ path: root, directory });
  return uri.replace(/^file:\/\//, '').replace(/\/$/, '');
}

async function removeOthers(keep: readonly number[]): Promise<void> {
  const { Filesystem, directory } = await storage();
  const { files } = await Filesystem.readdir({ path: FOLDER, directory }).catch(() => ({ files: [] }));
  for (const f of files) if (!keep.includes(Number(f.name))) await Filesystem.rmdir({ path: `${FOLDER}/${f.name}`, directory, recursive: true });
}

/* ------------------------------------------------------------------ */
/* Opening a new version                                               */
/* ------------------------------------------------------------------ */

/** Reloads the app from the files that are waiting. */
export async function openUpdate(): Promise<boolean> {
  const saved = read();
  if (!saved.waiting) return false;
  const { Filesystem, directory } = await storage();
  try {
    await Filesystem.stat({ path: `${FOLDER}/${saved.waiting.build}/index.html`, directory });
  } catch {
    write({ bad: saved.bad }); // its files are gone; the next check brings them again
    updateStore.set({ phase: 'current', version: APP_VERSION, progress: 0 });
    return false;
  }
  const { WebView } = await import('@capacitor/core');
  write({ ...saved, waiting: { ...saved.waiting, tries: saved.waiting.tries + 1 } });
  await WebView.setServerBasePath({ path: saved.waiting.path });
  return true;
}

/** Runs before the app draws anything. True when a newer version is about to take over. */
export async function startWaiting(): Promise<boolean> {
  const { waiting, bad } = read();
  if (!waiting || waiting.build === appBuild()) return false;
  if (waiting.build < appBuild()) write({ bad }); // a newer app was installed by hand
  else if (waiting.tries >= MAX_TRIES) write({ bad: waiting.build });
  else return openUpdate();
  return false;
}

/** The app has drawn itself, so this version works and becomes the one that opens from now on. */
export async function confirmStart(): Promise<void> {
  const { waiting, bad } = read();
  if (waiting?.build !== appBuild()) return;
  const { WebView } = await import('@capacitor/core');
  await WebView.persistServerBasePath();
  write({ bad });
  await removeOthers([appBuild()]).catch(() => undefined);
}

/* ------------------------------------------------------------------ */
/* Looking for one                                                     */
/* ------------------------------------------------------------------ */

let running: Promise<void> | null = null;
let lastCheckedAt = 0;

async function look(): Promise<void> {
  lastCheckedAt = Date.now();
  updateStore.set({ phase: 'checking' });
  try {
    const response = await fetch(`${SOURCE}update.json?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`update list: ${response.status}`);
    const list = (await response.json()) as UpdateList;
    const { App } = await import('@capacitor/app');
    const saved = read();
    const verdict = judge(list, { build: appBuild(), app: (await App.getInfo()).version, bad: saved.bad, waiting: saved.waiting?.build });
    if (verdict === 'nothing') {
      updateStore.set({ phase: 'current', version: APP_VERSION });
      return await removeOthers([appBuild()]).catch(() => undefined); // left behind by a version that failed, or by one from before a new APK
    }
    if (verdict === 'install') return updateStore.set({ phase: 'install', version: list.version });
    if (verdict === 'download') {
      updateStore.set({ phase: 'downloading', version: list.version, progress: 0 });
      const path = await download(list);
      write({ bad: saved.bad, waiting: { build: list.build, version: list.version, path, tries: 0 } });
      await removeOthers([appBuild(), list.build]).catch(() => undefined);
    }
    updateStore.set({ phase: 'ready', version: list.version });
  } catch (error) {
    console.warn('update check failed', error);
    // A version that came down earlier still opens without a connection.
    const { waiting } = read();
    updateStore.set(waiting && waiting.build > appBuild() ? { phase: 'ready', version: waiting.version } : { phase: 'offline', version: APP_VERSION });
  }
}

export const checkForUpdate = (): Promise<void> => (running ??= look().finally(() => (running = null)));

/** Checks at start, on reconnect, and whenever returning to the app. `busy` is true in the middle of a game or an exercise. */
export function watchForUpdates(busy: () => boolean): () => void {
  if (!appBuild()) return () => undefined;
  let left = 0;
  let stop = (): void => undefined;
  let stopped = false;
  const first = setTimeout(() => void checkForUpdate(), FIRST_CHECK_MS);
  const onOnline = () => {
    const phase = updateStore.get().phase;
    if (phase === 'offline' || Date.now() - lastCheckedAt >= RECHECK_MS) void checkForUpdate();
  };
  globalThis.addEventListener?.('online', onOnline);
  void import('@capacitor/app').then(async ({ App }) => {
    const handle = await App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) {
        left = Date.now();
        return;
      }
      const away = left ? Date.now() - left : 0;
      if (updateStore.get().phase === 'ready' && !busy() && away >= AUTO_APPLY_MS) {
        void openUpdate();
        return;
      }
      if (Date.now() - lastCheckedAt >= RECHECK_MS) void checkForUpdate();
    });
    stop = () => void handle.remove();
    if (stopped) stop();
  });
  return () => {
    stopped = true;
    clearTimeout(first);
    globalThis.removeEventListener?.('online', onOnline);
    stop();
  };
}
