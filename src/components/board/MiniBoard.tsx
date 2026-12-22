import type { PieceSymbol } from 'chess.js';
import { useEffect, useMemo, useState } from 'react';
import { parseBoard, type Side } from '@/lib/chessUtils';
import { useSettings } from '@/lib/settings';
import { flatTextureUrl, resolveBoardTheme, resolveBoardTexture, type BoardThemeId } from './boardTheme';
import { installPieceSet, type Role } from './pieceSet';

const ROLE: Record<PieceSymbol, Role> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Static thumbnail of a position, cheap enough for long lists. */
export function MiniBoard({ fen, orientation = 'white', themeId, className }: { fen: string; orientation?: Side; themeId?: BoardThemeId; className?: string }) {
  const { boardTheme, pieceSet } = useSettings();
  const theme = resolveBoardTheme(themeId ?? boardTheme);
  const [texture, setTexture] = useState(() => flatTextureUrl(theme));
  useEffect(() => {
    installPieceSet(pieceSet);
  }, [pieceSet]);
  useEffect(() => {
    let live = true;
    const resolved = resolveBoardTexture(theme);
    if (typeof resolved === 'string') setTexture(resolved);
    else void resolved.then((url) => live && setTexture(url));
    return () => {
      live = false;
    };
  }, [theme]);
  const pieces = useMemo(() => parseBoard(fen), [fen]);
  return (
    <div dir="ltr" aria-hidden className={`relative aspect-square overflow-hidden rounded-md ${theme.darkSquares ? 'dark-squares' : ''} ${className ?? ''}`} style={{ backgroundImage: `url("${texture}")`, backgroundSize: '100% 100%' }}>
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
