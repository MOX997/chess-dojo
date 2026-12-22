import { describe, expect, it } from 'vitest';
import { DAY_MS, dueLabel, firstReview, isDue, isMastered, newCard, review, startOfDay } from '@/lib/srs';

const NOW = new Date(2026, 11, 22, 21, 30).getTime();
const daysUntil = (due: number, from = NOW) => Math.round((startOfDay(due) - startOfDay(from)) / DAY_MS);

describe('SM-2 schedule', () => {
  it('climbs 1 → 3 → 7 → 21 days, then grows by the ease factor', () => {
    let card = newCard(NOW);
    const steps: number[] = [];
    let now = NOW;
    for (let i = 0; i < 5; i++) {
      card = review(card, 5, now);
      steps.push(card.intervalDays);
      now = card.dueAt + 10 * 3_600_000;
    }
    expect(steps.slice(0, 4)).toEqual([1, 3, 7, 21]);
    expect(steps[4]).toBeGreaterThan(45);
    expect(isMastered(card)).toBe(true);
  });

  it('starts over after a failure and lowers the ease', () => {
    let card = review(review(newCard(NOW), 5, NOW), 5, NOW);
    const ease = card.ease;
    card = review(card, 1, NOW);
    expect(card).toMatchObject({ reps: 0, lapses: 1, intervalDays: 1 });
    expect(card.ease).toBeLessThan(ease);
    for (let i = 0; i < 20; i++) card = review(card, 1, NOW);
    expect(card.ease).toBe(1.3);
  });

  it('is due at the start of the day, so an evening session is not pushed a day late', () => {
    const card = review(newCard(NOW), 5, NOW);
    expect(daysUntil(card.dueAt)).toBe(1);
    expect(isDue(card, NOW)).toBe(false);
    expect(isDue(card, new Date(2026, 11, 23, 7).getTime())).toBe(true);
  });

  it('shows a mistake saved today for the first time tomorrow', () => {
    const card = firstReview(NOW);
    expect(daysUntil(card.dueAt)).toBe(1);
    expect(dueLabel(card, NOW)).toBe('غدًا');
    expect(review(card, 5, card.dueAt).intervalDays).toBe(1);
  });
});
