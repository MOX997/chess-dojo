import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef } from 'react';
import { db } from '@/db/dojoDb';
import { streakOf } from './session';

const NO_STREAK = { current: 0, best: 0 };

export function useStreak(): { current: number; best: number } {
  return useLiveQuery(async () => streakOf(await db.dailyLogs.toArray()), []) ?? NO_STREAK;
}

/** Runs a handler for keys pressed anywhere except inside text fields and dialogs. */
export function useHotkeys(handler: (event: KeyboardEvent) => void, enabled = true): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [role="dialog"]') || e.ctrlKey || e.metaKey || e.altKey) return;
      latest.current(e);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

/** Move navigation shared by every board page: arrows step, Home/End jump, F flips. */
export function useBoardKeys(actions: { prev?: () => void; next?: () => void; first?: () => void; last?: () => void; flip?: () => void }, enabled = true): void {
  useHotkeys((e) => {
    const action =
      e.key === 'ArrowLeft' ? actions.prev
      : e.key === 'ArrowRight' ? actions.next
      : e.key === 'ArrowUp' || e.key === 'Home' ? actions.first
      : e.key === 'ArrowDown' || e.key === 'End' ? actions.last
      : e.code === 'KeyF' ? actions.flip
      : undefined;
    if (!action) return;
    e.preventDefault();
    action();
  }, enabled);
}
