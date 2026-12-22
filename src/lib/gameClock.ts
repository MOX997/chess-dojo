import type { Color } from './chessUtils';

/**
 * Precision chess clock. Time is derived from timestamps, never counted in ticks,
 * so background tabs and sleeping phones cannot make it drift.
 */
export class GameClock {
  private bank: Record<Color, number>;
  private running: Color | null = null;
  private startedMono = 0;
  private startedWall = 0;
  /** Time already spent on this move before a pause (blunder guard, hidden page). */
  private carried = 0;
  private lastSide: Color | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly initialMs: number,
    readonly incrementMs: number,
    private readonly onFlag: (loser: Color) => void,
    bank?: Record<Color, number>,
  ) {
    this.bank = bank ? { ...bank } : { w: initialMs, b: initialMs };
  }

  private elapsed(): number {
    // Monotonic time can stop while a phone sleeps; wall time does not.
    return Math.max(performance.now() - this.startedMono, Date.now() - this.startedWall, 0);
  }

  time(color: Color): number {
    const left = this.bank[color] - (this.running === color ? this.elapsed() : 0);
    return Math.max(0, left);
  }

  get active(): Color | null {
    return this.running;
  }

  /** Milliseconds the running side has spent on the current move. */
  spentOnMove(): number {
    return this.running ? this.elapsed() + this.carried : 0;
  }

  start(color: Color): void {
    if (color !== this.lastSide) this.carried = 0;
    this.lastSide = color;
    this.running = color;
    this.startedMono = performance.now();
    this.startedWall = Date.now();
    this.arm();
  }

  /** Stops the running side, adds its increment and returns the time spent on the move. */
  press(minimumMs = 0): number {
    if (!this.running) return 0;
    const spent = Math.max(this.elapsed(), minimumMs);
    const color = this.running;
    this.bank[color] = Math.max(0, this.bank[color] - spent);
    if (this.bank[color] > 0) this.bank[color] += this.incrementMs;
    this.running = null;
    this.disarm();
    const total = spent + this.carried;
    this.carried = 0;
    this.lastSide = null;
    return total;
  }

  pause(): void {
    if (!this.running) return;
    this.carried += this.elapsed();
    this.bank[this.running] = this.time(this.running);
    this.running = null;
    this.disarm();
  }

  snapshot(): Record<Color, number> {
    return { w: this.time('w'), b: this.time('b') };
  }

  private arm(): void {
    this.disarm();
    if (!this.running) return;
    const color = this.running;
    this.timer = setTimeout(() => {
      if (this.running !== color) return;
      if (this.time(color) > 0) return this.arm();
      this.bank[color] = 0;
      this.running = null;
      this.onFlag(color);
    }, this.time(color) + 5);
  }

  private disarm(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  dispose(): void {
    this.running = null;
    this.disarm();
  }
}

/** 9:41 normally, 0:07.3 under twenty seconds. */
export function formatClock(ms: number): string {
  if (ms < 20_000) {
    const tenths = Math.floor(ms / 100);
    return `0:${String(Math.floor(tenths / 10)).padStart(2, '0')}.${tenths % 10}`;
  }
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
