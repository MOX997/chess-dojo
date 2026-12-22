import { formatScore, winPct, type PositionEval } from '@/engine/evaluation';
import type { Side } from '@/lib/chessUtils';

/** Vertical beside the board on desktop, a thin horizontal strip above it on phones. */
export function EvalBar({
  value,
  orientation = 'white',
  layout,
  hidden = false,
}: {
  value: PositionEval | null;
  orientation?: Side;
  layout: 'vertical' | 'horizontal';
  hidden?: boolean;
}) {
  const white = value ? (value.over === 'draw' ? 50 : Math.max(3, Math.min(97, winPct(value)))) : 50;
  const share = value?.over === 'mate' || (value?.mate ?? null) !== null ? (winPct(value!) > 50 ? 100 : 0) : white;
  const label = value ? formatScore(value) : '';
  const whiteLeads = share >= 50;

  if (layout === 'vertical') {
    const whiteAtBottom = orientation === 'white';
    return (
      <div
        dir="ltr"
        role="img"
        aria-label={hidden ? 'شريط التقييم مخفي' : `التقييم ${label}`}
        className="relative h-full w-7 shrink-0 overflow-hidden rounded-md bg-[#403d39]"
      >
        {!hidden && (
          <>
            <div
              className="absolute inset-x-0 bg-[#f4f3f1] transition-[height] duration-500 ease-out"
              style={{ height: `${share}%`, ...(whiteAtBottom ? { bottom: 0 } : { top: 0 }) }}
            />
            <span
              className={`num absolute inset-x-0 text-center text-[11px] font-extrabold ${whiteLeads ? 'text-[#302e2b]' : 'text-[#f4f3f1]'}`}
              style={whiteLeads === whiteAtBottom ? { bottom: 4 } : { top: 4 }}
            >
              {label.replace(/^[+-]/, '')}
            </span>
          </>
        )}
      </div>
    );
  }

  const whiteAtLeft = orientation === 'white';
  return (
    <div
      dir="ltr"
      role="img"
      aria-label={hidden ? 'شريط التقييم مخفي' : `التقييم ${label}`}
      className="relative h-4 w-full overflow-hidden bg-[#403d39]"
    >
      {!hidden && (
        <>
          <div
            className="absolute inset-y-0 bg-[#f4f3f1] transition-[width] duration-500 ease-out"
            style={{ width: `${share}%`, ...(whiteAtLeft ? { left: 0 } : { right: 0 }) }}
          />
          <span
            className={`num absolute top-0 text-[11px] font-extrabold leading-4 ${whiteLeads ? 'text-[#302e2b]' : 'text-[#f4f3f1]'}`}
            style={whiteLeads === whiteAtLeft ? { left: 8 } : { right: 8 }}
          >
            {label.replace(/^[+-]/, '')}
          </span>
        </>
      )}
    </div>
  );
}
