import { Eraser, Pencil } from 'lucide-react';
import { IconButton } from '@/components/ui';
import type { PenColor } from './ChessBoard';

const COLORS: { id: PenColor; hex: string; name: string }[] = [
  { id: 'green', hex: '#eb8a1f', name: 'برتقالي' },
  { id: 'red', hex: '#d23b33', name: 'أحمر' },
  { id: 'blue', hex: '#3f8fd0', name: 'أزرق' },
  { id: 'yellow', hex: '#7aa93f', name: 'أخضر' },
];

/** Arrow/pen mode: the touch replacement for right-click drawing. */
export function PenTools({ pen, onChange, onClear }: { pen: PenColor | null; onChange: (pen: PenColor | null) => void; onClear: () => void }) {
  return (
    <div className="flex items-center">
      <IconButton icon={Pencil} label={pen ? 'إيقاف وضع الأسهم' : 'وضع الأسهم'} active={Boolean(pen)} onClick={() => onChange(pen ? null : 'green')} />
      {pen && (
        <div className="flex animate-fade items-center gap-1 ps-1">
          {COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-label={`سهم ${c.name}`}
              aria-pressed={pen === c.id}
              onClick={() => onChange(c.id)}
              className={`size-7 rounded-full border-3 transition-transform ${pen === c.id ? 'scale-110 border-white' : 'border-transparent'}`}
              style={{ background: c.hex }}
            />
          ))}
          <IconButton icon={Eraser} label="مسح الأسهم" size={18} onClick={onClear} />
        </div>
      )}
    </div>
  );
}
