import { getSettings } from './settings';

/* ------------------------------------------------------------------ */
/* Screen Wake Lock                                                    */
/* ------------------------------------------------------------------ */

let sentinel: WakeLockSentinel | null = null;
let pending: Promise<void> | null = null;
let wanted = false;

/** One request at a time, so leaving and re-entering a game quickly never strands a lock. */
function requestLock(): Promise<void> {
  if (pending) return pending;
  if (!wanted || sentinel || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return Promise.resolve();
  pending = (async () => {
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!wanted) return void (await lock.release());
      sentinel = lock;
      lock.addEventListener('release', () => {
        if (sentinel === lock) sentinel = null;
      });
    } catch {
      // Low battery or an unsupported browser: playing on without the lock is fine.
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/** Keeps the screen on during a game. The browser drops the lock when hidden, so it is taken again on return. */
export async function acquireWakeLock(): Promise<void> {
  if (!getSettings().wakeLock) return;
  wanted = true;
  await requestLock();
}

export async function releaseWakeLock(): Promise<void> {
  wanted = false;
  const lock = sentinel;
  sentinel = null;
  await lock?.release().catch(() => undefined);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void requestLock();
  });
}

/* ------------------------------------------------------------------ */
/* Vibration                                                           */
/* ------------------------------------------------------------------ */

export type Haptic = 'move' | 'capture' | 'check' | 'blunder' | 'success' | 'error' | 'tap';

const PATTERNS: Record<Haptic, number | number[]> = {
  tap: 6,
  move: 10,
  capture: 18,
  check: [12, 30, 12],
  success: [10, 40, 18],
  error: [28, 40, 28],
  blunder: [45, 45, 70],
};

/** No-op on desktops, iPhones and any browser without the Vibration API. */
export function haptic(kind: Haptic): void {
  if (!getSettings().vibration) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    /* Blocked until the first tap: nothing to do. */
  }
}

/* ------------------------------------------------------------------ */
/* Device capability                                                   */
/* ------------------------------------------------------------------ */

export const isTouchDevice = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

export type DeviceTier = 'low' | 'mid' | 'high';

export function deviceTier(): DeviceTier {
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  if (cores <= 4 || memory <= 2) return isTouchDevice() ? 'low' : 'mid';
  if (isTouchDevice()) return cores >= 8 && memory >= 6 ? 'high' : 'mid';
  return cores >= 8 ? 'high' : 'mid';
}

/** Full-game analysis depth, inside the 12–15 band from the specification. */
export const analysisDepth = (): number => ({ low: 12, mid: 13, high: 15 })[deviceTier()];

/** Engine hash in MB: small enough that a phone never kills the tab. */
export const engineHashMb = (): number => ({ low: 16, mid: 24, high: 48 })[deviceTier()];
