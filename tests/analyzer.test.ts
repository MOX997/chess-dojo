import { describe, expect, it } from 'vitest';
import { formatScore, moveAccuracy, toWhite, winPct } from '@/engine/evaluation';
import { accuracyOf, classify, criticalPlies, estimateElo, gameAccuracy, type MoveBadge } from '@/engine/gameAnalyzer';

const base = { isBook: false, isBest: false, onlyLegal: false, loss: 0, winBefore: 50, winAfter: 50, secondWin: 45, sacrifice: false, recapture: false, gift: 0, missedMate: false };
const badge = (patch: Partial<typeof base> & { secondWin?: number | null }): MoveBadge => classify({ ...base, ...patch });

describe('win chances', () => {
  it('follow the logistic curve from the specification', () => {
    for (const cp of [-900, -250, 0, 35, 100, 480]) {
      const spec = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
      expect(winPct({ cp, mate: null })).toBeCloseTo(spec, 10);
    }
    expect(winPct({ cp: null, mate: 3 })).toBe(100);
    expect(winPct({ cp: null, mate: -1 })).toBe(0);
  });

  it('turn a side-to-move score into White’s view', () => {
    expect(toWhite({ cp: 120, mate: null }, 'b')).toEqual({ cp: -120, mate: null });
    expect(toWhite({ cp: null, mate: -2 }, 'b')).toEqual({ cp: null, mate: 2 });
    expect(formatScore({ cp: -140, mate: null })).toBe('-1.4');
    expect(formatScore({ cp: null, mate: -2 })).toBe('-M2');
  });
});

describe('accuracy', () => {
  it('is 100 for a move that loses nothing and falls with the loss', () => {
    expect(moveAccuracy(55, 55)).toBe(100);
    expect(moveAccuracy(55, 60)).toBe(100);
    const steps = [2, 5, 10, 20, 40].map((loss) => moveAccuracy(80, 80 - loss));
    expect([...steps].sort((a, b) => b - a)).toEqual(steps);
    expect(steps.at(-1)).toBeGreaterThanOrEqual(0);
  });

  it('does not let one blunder hide behind easy moves', () => {
    const clean = Array.from({ length: 20 }, () => ({ accuracy: 98, weight: 1 }));
    const one = [...clean.slice(1), { accuracy: 5, weight: 6 }];
    expect(accuracyOf(clean)).toBeCloseTo(98, 5);
    expect(accuracyOf(one)).toBeLessThan(82);
  });

  it('treats both colours the same', () => {
    const wins = [50, 52, 47, 60, 38, 38, 20, 44, 44, 71, 70, 70];
    const mirrored = wins.map((w) => 100 - w);
    const a = gameAccuracy(wins, 'w');
    const b = gameAccuracy(mirrored, 'b');
    expect(b.b).toBeCloseTo(a.w, 8);
    expect(b.w).toBeCloseTo(a.b, 8);
  });
});

describe('move badges', () => {
  it('cover all ten classes', () => {
    expect(badge({ isBook: true })).toBe('book');
    expect(badge({ isBest: true, sacrifice: true, winAfter: 70, winBefore: 70 })).toBe('brilliant');
    expect(badge({ isBest: true, winBefore: 60, winAfter: 60, secondWin: 40 })).toBe('great');
    expect(badge({ isBest: true })).toBe('best');
    expect(badge({ loss: 1.5 })).toBe('excellent');
    expect(badge({ loss: 4 })).toBe('good');
    expect(badge({ loss: 8 })).toBe('inaccuracy');
    expect(badge({ loss: 15 })).toBe('mistake');
    expect(badge({ loss: 15, gift: 25, winAfter: 50 })).toBe('miss');
    expect(badge({ loss: 30 })).toBe('blunder');
  });

  it('call a missed mate a miss while the game is still good', () => {
    expect(badge({ loss: 12, missedMate: true, winBefore: 100, winAfter: 88 })).toBe('miss');
  });
});

describe('critical moments', () => {
  const move = (ply: number, loss: number) => ({ ply, loss, color: ply % 2 ? ('w' as const) : ('b' as const), badge: 'blunder' as MoveBadge });
  it('pick at most three, in game order, never two from one sequence', () => {
    const picked = criticalPlies([move(3, 22), move(5, 40), move(21, 12), move(31, 60), move(41, 30), move(42, 90)], 'w');
    expect(picked).toEqual([5, 31, 41]);
  });
  it('leave a clean game alone', () => {
    expect(criticalPlies([move(3, 1), move(5, 2)], 'w')).toEqual([]);
  });
});

it('estimates a stronger performance for a smaller average loss', () => {
  const sharp = estimateElo(18, 40);
  const club = estimateElo(75, 40);
  expect(sharp).toBeGreaterThan(club + 500);
  expect(estimateElo(18, 3)).toBeLessThan(sharp); // three moves prove little
});
