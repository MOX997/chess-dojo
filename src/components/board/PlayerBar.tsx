import type { PieceSymbol } from 'chess.js';
import { Bot, UserRound } from 'lucide-react';
import { useMemo } from 'react';
import { materialSummary, type Color } from '@/lib/chessUtils';
import type { GameClock } from '@/lib/gameClock';
import { ChessClock } from './ChessClock';
import type { Role } from './pieceSet';

const ROLE: Record<PieceSymbol, Role> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

interface Props {
  name: string;
  rating?: number | string;
  color: Color;
  fen: string;
  clock?: GameClock | null;
  isBot?: boolean;
  mine?: boolean;
  thinking?: boolean;
  nudge?: boolean;
  /** Off for set-up positions, where "captured" pieces were never on the board. */
  captured?: boolean;
}

export function PlayerBar({ name, rating, color, fen, clock, isBot, mine, thinking, nudge, captured = true }: Props) {
  const { taken, lead } = useMemo(() => {
    const m = materialSummary(fen);
    return { taken: color === 'w' ? m.lostByBlack : m.lostByWhite, lead: color === 'w' ? m.lead : -m.lead };
  }, [fen, color]);
  const Avatar = isBot ? Bot : UserRound;

  return (
    <div className="flex h-11 items-center gap-2.5 lg:h-12">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#45423e] text-soft lg:size-10">
        <Avatar size={22} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5 leading-tight">
          <span className="truncate font-bold">{name}</span>
          {rating !== undefined && <span className="num text-sm text-mute">({rating})</span>}
          {thinking && <span className="animate-pulse text-xs text-gold">يفكر…</span>}
        </div>
        {captured && (
          <div dir="ltr" className="flex h-4 items-center justify-end">
            <Taken pieces={taken} color={color === 'w' ? 'black' : 'white'} />
            {lead > 0 && <span className="num ms-1 text-xs font-bold text-mute">+{lead}</span>}
          </div>
        )}
      </div>
      {clock && <ChessClock clock={clock} color={color} mine={mine} nudge={nudge} compact />}
    </div>
  );
}

function Taken({ pieces, color }: { pieces: PieceSymbol[]; color: 'white' | 'black' }) {
  return (
    <span className="flex" aria-hidden>
      {pieces.map((p, i) => (
        <span key={i} className={`pc pc-${color}-${ROLE[p]} size-4 ${i && pieces[i - 1] === p ? '-ms-2' : i ? '-ms-0.5' : ''}`} />
      ))}
    </span>
  );
}
