/**
 * SM-2 spaced repetition with the dojo's fixed opening ladder: 1 → 3 → 7 → 21 days,
 * then the interval grows by the card's ease factor.
 */
export interface SrsState {
  reps: number;
  lapses: number;
  /** SM-2 ease factor, never below 1.3. */
  ease: number;
  intervalDays: number;
  dueAt: number;
  lastAt?: number;
}

export const DAY_MS = 86_400_000;
export const SRS_LADDER = [1, 3, 7, 21] as const;

/** 5 = solved at once, 4 = solved with effort, 3 = solved with a hint, 1 = failed. */
export type SrsGrade = 0 | 1 | 2 | 3 | 4 | 5;

export function newCard(now = Date.now()): SrsState {
  return { reps: 0, lapses: 0, ease: 2.5, intervalDays: 0, dueAt: now };
}

/** Reviews are due at the start of a day, so an evening session is not pushed a day late. */
export function startOfDay(at: number): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function addDays(at: number, days: number): number {
  const d = new Date(startOfDay(at));
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/** A mistake saved today is still fresh, so its first review is tomorrow. */
export const firstReview = (now = Date.now()): SrsState => ({ ...newCard(now), intervalDays: 1, dueAt: addDays(now, 1) });

export function review(card: SrsState, grade: SrsGrade, now = Date.now()): SrsState {
  const ease = Math.max(1.3, card.ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)));
  if (grade < 3) {
    return { reps: 0, lapses: card.lapses + 1, ease, intervalDays: 1, dueAt: addDays(now, 1), lastAt: now };
  }
  const reps = card.reps + 1;
  const intervalDays =
    reps <= SRS_LADDER.length ? SRS_LADDER[reps - 1] : Math.min(365, Math.round(card.intervalDays * ease));
  return { reps, lapses: card.lapses, ease, intervalDays, dueAt: addDays(now, intervalDays), lastAt: now };
}

export const isDue = (card: Pick<SrsState, 'dueAt'>, now = Date.now()): boolean => card.dueAt <= now;

/** Four solved reviews in a row means the 21-day step was reached. */
export const isMastered = (card: Pick<SrsState, 'reps'>): boolean => card.reps >= SRS_LADDER.length;

export function dueLabel(card: Pick<SrsState, 'dueAt'>, now = Date.now()): string {
  const days = Math.round((startOfDay(card.dueAt) - startOfDay(now)) / DAY_MS);
  if (days <= 0) return 'مستحقة اليوم';
  if (days === 1) return 'غدًا';
  if (days === 2) return 'بعد يومين';
  if (days <= 10) return `بعد ${days} أيام`;
  return `بعد ${days} يومًا`;
}
