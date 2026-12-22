import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { IconButton } from '@/components/ui';
import type { MoveBadge } from '@/engine/gameAnalyzer';
import { BadgeIcon } from './BadgeIcon';

export interface ListedMove {
  san: string;
  badge?: MoveBadge;
}

/** Two-column score sheet on desktop, one scrolling line on phones. */
export function MoveList({
  moves,
  current,
  onSelect,
  firstPly = 1,
  firstMoveNumber = 1,
  className,
}: {
  moves: readonly ListedMove[];
  /** Number of plies shown on the board, 0 for the starting position. */
  current: number;
  onSelect: (ply: number) => void;
  /** 2 when Black moves first. */
  firstPly?: 1 | 2;
  /** Fullmove number of the first row (1 for normal games). */
  firstMoveNumber?: number;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = box.current?.querySelector<HTMLElement>('[data-active="true"]');
    if (!active || !box.current) return;
    const b = box.current;
    b.scrollTo({ top: active.offsetTop - b.clientHeight / 2, left: active.offsetLeft - b.clientWidth / 2, behavior: 'smooth' });
  }, [current, moves.length]);

  const cells = firstPly === 2 ? [null, ...moves] : [...moves];
  const rows: (ListedMove | null)[][] = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(cells.slice(i, i + 2));

  const cell = (move: ListedMove | null | undefined, index: number) => {
    if (!move) return <span className="flex-1 px-2 text-mute">{index === 0 ? '…' : ''}</span>;
    const ply = index + 1 - (firstPly === 2 ? 1 : 0);
    const active = ply === current;
    return (
      <button
        type="button"
        data-active={active}
        onClick={() => onSelect(ply)}
        className={`san flex flex-none items-center gap-1 rounded px-1.5 py-0.5 text-start lg:flex-1 ${active ? 'bg-white/20 text-white' : 'text-soft hover:bg-white/8'}`}
      >
        {move.badge && <BadgeIcon badge={move.badge} className="size-4 shrink-0" />}
        {move.san}
      </button>
    );
  };

  return (
    <div
      ref={box}
      dir="ltr"
      className={`relative flex gap-1 overflow-x-auto overscroll-contain whitespace-nowrap px-2 py-1 lg:block lg:overflow-y-auto lg:overflow-x-hidden ${className ?? ''}`}
    >
      {rows.length === 0 && <p dir="rtl" className="w-full py-2 text-center text-sm text-mute">لم تُلعب أي نقلة بعد</p>}
      {rows.map((row, r) => (
        <div key={r} className="flex flex-none items-center gap-1 rounded text-[15px] lg:px-1 lg:py-px lg:odd:bg-white/[0.035]">
          <span className="num w-6 shrink-0 text-end text-xs text-mute lg:w-8 lg:text-start">{firstMoveNumber + r}.</span>
          {cell(row[0], r * 2)}
          {row.length > 1 && cell(row[1], r * 2 + 1)}
          {row.length === 1 && <span className="hidden flex-1 lg:block" />}
        </div>
      ))}
    </div>
  );
}

export function MoveNav({ current, total, onSelect, compact }: { current: number; total: number; onSelect: (ply: number) => void; compact?: boolean }) {
  return (
    <div dir="ltr" className="flex justify-center gap-1">
      {!compact && <IconButton icon={ChevronFirst} label="البداية" disabled={current === 0} onClick={() => onSelect(0)} />}
      <IconButton icon={ChevronLeft} label="النقلة السابقة" size={26} disabled={current === 0} onClick={() => onSelect(current - 1)} />
      <IconButton icon={ChevronRight} label="النقلة التالية" size={26} disabled={current >= total} onClick={() => onSelect(current + 1)} />
      {!compact && <IconButton icon={ChevronLast} label="النهاية" disabled={current >= total} onClick={() => onSelect(total)} />}
    </div>
  );
}
