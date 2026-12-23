import { useEffect, useState, type ReactNode } from 'react';
import { Chess } from 'chess.js';
import { ChessBoard } from '@/components/board/ChessBoard';

/**
 * The first screens share one stage: a big board on the far side and one column of controls.
 * On phones the board becomes a band above the controls, or steps aside.
 */
export function AuthStage({ board, band = false, children }: { board: ReactNode; /** Keep the board on phones, cut to its upper half. */ band?: boolean; children: ReactNode }) {
  return (
    <div className="h-dvh overflow-y-auto lg:grid lg:grid-cols-[minmax(26rem,34rem)_1fr] lg:overflow-hidden">
      {band && (
        <div aria-hidden className="pointer-events-none h-[min(46vw,30dvh)] [--board:100%] overflow-hidden mask-b-from-55% mask-b-to-100% sm:hidden">
          {board}
        </div>
      )}
      <div className="pb-safe lg:overflow-y-auto lg:bg-panel">
        <div className={`mx-auto flex w-full max-w-md flex-col justify-center px-5 pb-3 lg:min-h-full lg:px-8 lg:py-10 ${band ? 'max-sm:-mt-3 sm:pt-12' : 'pt-safe'}`}>{children}</div>
      </div>
      <div className="relative hidden place-items-center p-8 lg:grid">
        <div className="w-[min(82dvh,100%)] [--board:100%]">{board}</div>
      </div>
    </div>
  );
}

/** Scholar's mate: every step of signing in plays a little more of it. */
const LINE = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'];
const FRAMES = (() => {
  const chess = new Chess();
  const frames: { fen: string; last: [string, string] | null }[] = [{ fen: chess.fen(), last: null }];
  for (const san of LINE) {
    const m = chess.move(san);
    frames.push({ fen: chess.fen(), last: [m.from, m.to] });
  }
  return frames;
})();
export const AUTH_STEP = { start: 0, email: 4, password: 6, enter: 7 } as const;

export function AuthBoard({ step }: { step: number }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (at === step) return;
    // Forwards one move at a time, so it reads as play. Backwards at once.
    const timer = setTimeout(() => setAt(at < step ? at + 1 : step), at < step ? 330 : 0);
    return () => clearTimeout(timer);
  }, [at, step]);
  return <ChessBoard fen={FRAMES[at].fen} lastMove={FRAMES[at].last} coordinates={false} className="pointer-events-none" label="رقعة شطرنج" />;
}
