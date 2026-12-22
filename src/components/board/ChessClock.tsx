import { useEffect, useRef, useState } from 'react';
import type { Color } from '@/lib/chessUtils';
import { formatClock, type GameClock } from '@/lib/gameClock';
import { playSound } from '@/lib/soundManager';

interface Props {
  clock: GameClock;
  color: Color;
  /** Ticks under thirty seconds are only played for the user's own clock. */
  mine?: boolean;
  /** Silent time-coach cue. */
  nudge?: boolean;
  compact?: boolean;
}

/** Reads the clock on every frame and writes straight to the DOM, so the page never re-renders for it. */
export function ChessClock({ clock, color, mine = false, nudge = false, compact = false }: Props) {
  const label = useRef<HTMLSpanElement>(null);
  const [view, setView] = useState({ low: false, active: false });

  useEffect(() => {
    let frame = 0;
    let shown = '';
    let lastTick = Math.ceil(clock.time(color) / 1000);
    let last = { low: false, active: false };
    const loop = () => {
      const ms = clock.time(color);
      const text = formatClock(ms);
      if (text !== shown && label.current) {
        label.current.textContent = text;
        shown = text;
      }
      const active = clock.active === color;
      const low = ms < 30_000;
      if (active !== last.active || low !== last.low) {
        last = { low, active };
        setView(last);
      }
      const second = Math.ceil(ms / 1000);
      if (mine && active && low && second < lastTick && second > 0) playSound('lowTimeTick');
      lastTick = second;
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [clock, color, mine]);

  return (
    <div
      dir="ltr"
      role="timer"
      aria-label={mine ? 'وقتك' : 'وقت الخصم'}
      className={[
        'num relative grid place-items-center rounded-lg font-extrabold transition-colors',
        compact ? 'h-10 min-w-24 px-3 text-xl' : 'h-12 min-w-32 px-4 text-2xl',
        view.active ? (view.low ? 'bg-danger text-white' : 'bg-[#f4f3f1] text-[#262421]') : view.low ? 'bg-[#5a2b2a] text-white/85' : 'bg-card text-mute',
        nudge && 'ring-3 ring-gold',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span ref={label}>{formatClock(clock.time(color))}</span>
      {nudge && <span className="absolute -top-2 rounded-full bg-gold px-2 text-[10px] leading-4 text-[#302e2b]" dir="rtl">راقب وقتك</span>}
    </div>
  );
}
