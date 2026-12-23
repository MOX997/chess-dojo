/**
 * The same app runs in browsers and inside the Android package. Everything the package
 * needs on top of the web lives here, and none of it loads in a browser.
 */
import { dayId, exportBackup, type AppIconId, type Backup } from '@/db/dojoDb';
import { activePlayer, scoped } from './players';

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
}

export const isNative = (): boolean => Boolean((globalThis as { Capacitor?: CapacitorGlobal }).Capacitor?.isNativePlatform?.());

/* ------------------------------------------------------------------ */
/* Dynamic Android launcher icon (AppIconPlugin.java)                  */
/* ------------------------------------------------------------------ */

interface AppIconNativePlugin {
  getIcon(): Promise<{ id: AppIconId; supported?: boolean }>;
  setIcon(options: { id: AppIconId }): Promise<{ id: AppIconId; applied?: boolean }>;
}

let appIconPlugin: AppIconNativePlugin | null = null;

async function getAppIconPlugin(): Promise<AppIconNativePlugin | null> {
  if (!isNative()) return null;
  if (!appIconPlugin) {
    const { registerPlugin } = await import('@capacitor/core');
    appIconPlugin = registerPlugin<AppIconNativePlugin>('AppIcon');
  }
  return appIconPlugin;
}

/** Switches the Android home-screen launcher icon between Luffy and Classic. Returns false on web or older APKs. */
export async function setNativeAppIcon(id: AppIconId): Promise<boolean> {
  try {
    const plugin = await getAppIconPlugin();
    if (!plugin) return false;
    const res = await plugin.setIcon({ id });
    return Boolean(res?.applied);
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Files                                                               */
/* ------------------------------------------------------------------ */

const FOLDER = 'LuffyChess';

export type SavedTo = 'download' | 'documents' | 'shared' | 'cancelled';

/** Writes into the phone's public Documents folder, which survives removing the app. */
async function writeDocument(name: string, text: string): Promise<void> {
  const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem');
  // Android 11 and newer always grant this; older phones ask once.
  if ((await Filesystem.checkPermissions()).publicStorage !== 'granted') {
    const asked = await Filesystem.requestPermissions();
    if (asked.publicStorage !== 'granted') throw new Error('no storage permission');
  }
  await Filesystem.writeFile({ path: `${FOLDER}/${name}`, data: text, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
}

/** Opens Android's share sheet with the file: Drive, WhatsApp, Files and so on. */
export async function shareTextFile(name: string, text: string): Promise<SavedTo> {
  const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  try {
    await Share.share({ title: name, files: [uri], dialogTitle: 'أين تحفظ النسخة؟' });
    return 'shared';
  } catch {
    return 'cancelled';
  }
}

/**
 * Saves a file where the player can find it again. The Android package cannot use browser
 * downloads: they fail there without any error.
 */
export async function saveTextFile(name: string, text: string): Promise<SavedTo> {
  if (!isNative()) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'download';
  }
  try {
    await writeDocument(name, text);
    return 'documents';
  } catch {
    return shareTextFile(name, text);
  }
}

/* ------------------------------------------------------------------ */
/* Automatic backup (Android package only)                             */
/* ------------------------------------------------------------------ */

const AUTO_KEY = scoped('dojo-auto-backup');
/** Players on the same phone each get their own file. */
const AUTO_NAME = activePlayer() ? `luffy-chess-auto-${activePlayer()}` : 'luffy-chess-auto';
const AUTO_EVERY_MS = 12 * 3_600_000;

export const lastAutoBackup = (): number => Number(localStorage.getItem(AUTO_KEY)) || 0;

const worthSaving = (b: Backup): boolean => b.userProfile.length > 0 && b.games.length + b.progressRecords.length + b.dailyLogs.length > 0;

/** Keeps one fresh copy in Documents, so removing or replacing the app never loses the training. */
export async function autoBackup(force = false): Promise<void> {
  if (!isNative() || (!force && Date.now() - lastAutoBackup() < AUTO_EVERY_MS)) return;
  try {
    const backup = await exportBackup();
    if (!worthSaving(backup)) return;
    const text = JSON.stringify(backup);
    try {
      await writeDocument(`${AUTO_NAME}.json`, text);
    } catch {
      // A file left by an earlier install belongs to that install and cannot be overwritten.
      await writeDocument(`${AUTO_NAME}-${dayId()}.json`, text);
    }
    localStorage.setItem(AUTO_KEY, String(Date.now()));
  } catch (error) {
    console.warn('auto backup skipped', error);
  }
}

/* ------------------------------------------------------------------ */
/* Start-up                                                            */
/* ------------------------------------------------------------------ */

/** The app's files are already inside the package; a service worker would keep serving the previous version. */
async function dropServiceWorker(): Promise<void> {
  const found = await navigator.serviceWorker?.getRegistrations().catch(() => []);
  await Promise.all((found ?? []).map((r) => r.unregister()));
  if (found?.length && 'caches' in globalThis) await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
}

/** What the phone's back button does: close the open dialog, then step back, then leave the app. */
export function backAction(path: string, dialogOpen: boolean, canGoBack: boolean): 'close-dialog' | 'back' | 'home' | 'leave' {
  if (dialogOpen) return 'close-dialog';
  if (path === '/') return 'leave';
  return canGoBack ? 'back' : 'home';
}

export async function installNative(): Promise<void> {
  if (!isNative()) return;
  void dropServiceWorker();
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', ({ canGoBack }) => {
    const dialog = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1);
    switch (backAction(location.pathname, Boolean(dialog), canGoBack)) {
      case 'close-dialog':
        dialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        break;
      case 'back':
        history.back();
        break;
      case 'home':
        location.assign('/');
        break;
      case 'leave':
        void App.minimizeApp();
    }
  });
  // Back from Google: with the app still open, or started again by the link.
  const { finishGoogle } = await import('@/db/cloudSync');
  await App.addListener('appUrlOpen', ({ url }) => void finishGoogle(url));
  const launch = await App.getLaunchUrl();
  if (launch?.url) void finishGoogle(launch.url);
  await App.addListener('pause', () => void autoBackup());
  void autoBackup();
}
