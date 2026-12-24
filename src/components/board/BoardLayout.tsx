import { useLayoutEffect, type ReactNode } from 'react';
import { useOwnTitle } from '@/components/layout/shellStore';
import { cx } from '@/components/ui';
import { useSessionRunning } from '@/lib/session';

/** Brings the board back into view on phones, e.g. when a drill starts from a button below it. */
export function showBoard(): void {
  document.getElementById('scroller')?.scrollTo({ top: 0 });
}

/**
 * Shared frame of every board page.
 * Phones: player bar, thin eval strip, edge-to-edge board, player bar, then the rest.
 * Desktop: eval bar + board in the middle, one side panel.
 */
export function BoardLayout({
  top,
  bottom,
  board,
  evalBar,
  evalStrip,
  toolbar,
  side,
  below,
  header,
  phoneTop,
}: {
  top?: ReactNode;
  bottom?: ReactNode;
  board: ReactNode;
  /** Vertical bar, desktop only. */
  evalBar?: ReactNode;
  /** Horizontal bar, phones only. */
  evalStrip?: ReactNode;
  toolbar?: ReactNode;
  side?: ReactNode;
  below?: ReactNode;
  /** The page has a title and tabs above the board, so the board leaves room for them. */
  header?: boolean;
  /** Slim title row above the board, phones only. Desktop shows it in the side panel. */
  phoneTop?: ReactNode;
}) {
  // A new board always starts fully in view, even if the last one was scrolled away on a phone.
  useLayoutEffect(() => showBoard(), []);
  // During a session its own strip already says where the player is.
  const running = useSessionRunning();
  useOwnTitle(Boolean(phoneTop) || running);

  return (
    <div
      className={cx(
        'board-stage mx-auto flex w-full flex-col items-center gap-3 lg:flex-row lg:items-start lg:justify-center lg:gap-5 lg:p-5',
        header && 'with-header',
        !top && !bottom && 'no-players',
      )}
    >
      <div className={`flex w-full flex-col items-center lg:sticky lg:top-5 lg:w-auto ${evalBar ? 'lg:pl-9' : ''}`}>
        {phoneTop && <div className="board-bar-glass w-(--board) px-2 py-1 lg:hidden">{phoneTop}</div>}
        {top && <div className="board-bar-glass w-(--board) px-2 py-1.5">{top}</div>}
        {evalStrip && <div className="w-(--board) lg:hidden">{evalStrip}</div>}
        <div className="relative">
          {evalBar && <div className="absolute inset-y-0 right-full mr-2 hidden lg:block">{evalBar}</div>}
          {board}
        </div>
        {bottom && <div className="board-bar-glass w-(--board) px-2 py-1.5">{bottom}</div>}
        {toolbar && <div className="board-bar-glass w-(--board) px-1">{toolbar}</div>}
        {below}
      </div>
      {side && <aside className="w-full max-w-[500px] px-3 pb-4 lg:w-(--side) lg:max-w-none lg:px-0">{side}</aside>}
    </div>
  );
}
