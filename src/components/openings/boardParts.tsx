import { Chess } from 'chess.js';
import { useMemo, type ReactNode } from 'react';
import { lineFens, type Opening, type OpeningLine, type OpeningProgress } from '@/lib/openings';

export interface BoardProps {
  opening: Opening;
  line: OpeningLine;
  progress: OpeningProgress;
  title: ReactNode;
  tabs: ReactNode;
  restart: () => void;
}

/** Phones: the explanation comes right under the board, and the mode switch after it. */
export function LineSide({ title, tabs, children, moves }: { title: ReactNode; tabs: ReactNode; children: ReactNode; moves?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="hidden lg:block">{title}</div>
      {tabs && <div className="order-1 lg:order-none">{tabs}</div>}
      {children}
      {moves && <section className="card order-2 min-w-0 lg:order-none">{moves}</section>}
    </div>
  );
}

export function useLinePositions(line: OpeningLine) {
  return useMemo(() => {
    const chess = new Chess();
    const moves = line.moves.map((m) => {
      const { from, to, san } = chess.move(m.san);
      return { from, to, san };
    });
    return { fens: lineFens(line), moves };
  }, [line]);
}
