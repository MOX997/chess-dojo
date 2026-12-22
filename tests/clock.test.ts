import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatClock, GameClock } from '@/lib/gameClock';

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] }));
afterEach(() => vi.useRealTimers());

describe('GameClock', () => {
  it('runs one side at a time and adds the increment', () => {
    const clock = new GameClock(900_000, 10_000, () => undefined);
    clock.start('w');
    vi.advanceTimersByTime(4_000);
    expect(clock.press()).toBe(4_000);
    expect(clock.time('w')).toBe(906_000);
    clock.start('b');
    vi.advanceTimersByTime(1_500);
    expect(clock.time('b')).toBe(898_500);
    expect(clock.time('w')).toBe(906_000);
  });

  it('flags once, for the side that ran out', () => {
    const flag = vi.fn();
    const clock = new GameClock(1_000, 0, flag);
    clock.start('b');
    vi.advanceTimersByTime(5_000);
    expect(flag).toHaveBeenCalledTimes(1);
    expect(flag).toHaveBeenCalledWith('b');
    expect(clock.time('b')).toBe(0);
  });

  it('counts a move in full when the blunder guard paused it', () => {
    const clock = new GameClock(600_000, 0, () => undefined);
    clock.start('w');
    vi.advanceTimersByTime(3_000);
    clock.pause();
    vi.advanceTimersByTime(900); // checking the move costs the player nothing
    clock.start('w');
    vi.advanceTimersByTime(2_000);
    expect(clock.press()).toBe(5_000);
    expect(clock.time('w')).toBe(595_000);
  });

  it('charges a premove a tenth of a second', () => {
    const clock = new GameClock(600_000, 0, () => undefined);
    clock.start('w');
    clock.press(100);
    expect(clock.time('w')).toBe(599_900);
  });

  it('shows tenths under twenty seconds', () => {
    expect(formatClock(600_000)).toBe('10:00');
    expect(formatClock(61_000)).toBe('1:01');
    expect(formatClock(19_940)).toBe('0:19.9');
    expect(formatClock(7_300)).toBe('0:07.3');
    expect(formatClock(0)).toBe('0:00.0');
  });
});
