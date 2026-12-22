import type { PieceSymbol } from 'chess.js';
import { useEffect, useMemo, useState } from 'react';
import { parseBoard, type Side } from '@/lib/chessUtils';
import { useSettings } from '@/lib/settings';
import { BOARD_THEMES, flatTextureUrl, woodTextureUrl } from './boardTheme';
import { installPieceSet, type Role } from './pieceSet';

installPieceSet();

const ROLE: Record<PieceSymbol, Role> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Static thumbnail of a position, cheap enough for long lists. */
export function MiniBoard({ fen, orientation = 'white', className }: { fen: string; orientation?: Side; className?: string }) {
  const { boardTheme } = useSettings();
  const theme = BOARD_THEMES[boardTheme];
  const [texture, setTexture] = useState(() => flatTextureUrl(theme));
  useEffect(() => {
    let live = true;
    if (theme.id === 'wood') void woodTextureUrl().then((url) => live && setTexture(url));
    else setTexture(flatTextureUrl(theme));
    return () => {
      live = false;
    };
  }, [theme]);
  const pieces = useMemo(() => parseBoard(fen), [fen]);
  return (
    <div dir="ltr" aria-hidden className={`relative aspect-square overflow-hidden rounded-md ${className ?? ''}`} style={{ backgroundImage: `url("${texture}")`, backgroundSize: '100% 100%' }}>
      {pieces.map((p, i) => {
        if (!p) return null;
        const at = orientation === 'white' ? i : 63 - i;
        return (
          <span
            key={i}
            className={`pc pc-${p.color === 'w' ? 'white' : 'black'}-${ROLE[p.type]} absolute size-[12.5%]`}
            style={{ left: `${(at % 8) * 12.5}%`, top: `${(at >> 3) * 12.5}%` }}
          />
        );
      })}
    </div>
  );
}
