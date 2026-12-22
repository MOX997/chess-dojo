import type { Side } from '@/lib/chessUtils';
import type { BoardTheme } from './boardTheme';

/** Ranks sit in the top-left of the left file, files in the bottom-right of the bottom rank. */
export function BoardCoordinates({ orientation, theme, opacity }: { orientation: Side; theme: BoardTheme; opacity: number }) {
  const ranks = orientation === 'white' ? '87654321' : '12345678';
  const files = orientation === 'white' ? 'abcdefgh' : 'hgfedcba';
  // Square (row 0, column 0) is light from both sides of the board.
  const color = (row: number, column: number) => ((row + column) % 2 === 0 ? theme.coordOnLight : theme.coordOnDark);
  return (
    <svg className="coords" viewBox="0 0 800 800" aria-hidden style={{ opacity }}>
      {[...ranks].map((r, i) => (
        <text key={r} x="6" y={i * 100 + 25} fill={color(i, 0)}>
          {r}
        </text>
      ))}
      {[...files].map((f, i) => (
        <text key={f} x={i * 100 + 94} y="793" textAnchor="end" fill={color(7, i)}>
          {f}
        </text>
      ))}
    </svg>
  );
}
