import type { PieceSymbol } from 'chess.js';
import type { Side } from '@/lib/chessUtils';
import type { Role } from './pieceSet';

const CHOICES: { type: PieceSymbol; role: Role; name: string }[] = [
  { type: 'q', role: 'queen', name: 'وزير' },
  { type: 'n', role: 'knight', name: 'حصان' },
  { type: 'r', role: 'rook', name: 'قلعة' },
  { type: 'b', role: 'bishop', name: 'فيل' },
];

export function PromotionDialog({
  square,
  color,
  orientation,
  onPick,
  onCancel,
}: {
  square: string;
  color: Side;
  orientation: Side;
  onPick: (piece: PieceSymbol) => void;
  onCancel: () => void;
}) {
  const file = square.charCodeAt(0) - 97;
  const column = orientation === 'white' ? file : 7 - file;
  const fromTop = color === orientation;
  return (
    <div className="absolute inset-0 z-40 animate-fade bg-black/45" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div
        role="dialog"
        aria-label="اختر قطعة الترقية"
        className="absolute flex w-[12.5%] flex-col overflow-hidden rounded-md bg-[#f4f1ea] shadow-2xl"
        style={{ left: `${column * 12.5}%`, ...(fromTop ? { top: 0 } : { bottom: 0, flexDirection: 'column-reverse' }) }}
      >
        {CHOICES.map((c) => (
          <button
            key={c.type}
            type="button"
            aria-label={c.name}
            onClick={() => onPick(c.type)}
            className={`pc pc-${color}-${c.role} aspect-square w-full transition-colors hover:bg-brand/60`}
          />
        ))}
      </div>
    </div>
  );
}
