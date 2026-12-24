import { CircleCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ChessBoard, type BoardMove, type ChessBoardHandle } from '@/components/board/ChessBoard';
import { CoachText } from '@/components/coach/CoachText';
import { Button } from '@/components/ui';
import { moveUci } from '@/lib/chessUtils';
import { Chess } from 'chess.js';
import type { LEVELS } from '@/lib/rating';
import { LEVEL_INFO } from './levels';

/** One position of the chosen level to try: finding the move says more than reading a description. */
export function LevelTry({ level }: { level: (typeof LEVELS)[number] }) {
  const { fen, best, idea } = LEVEL_INFO[level].try;
  const [result, setResult] = useState<'open' | 'wrong' | 'found' | 'shown'>('open');
  const board = useRef<ChessBoardHandle>(null);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setResult('open');
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, [level]);

  const done = result === 'found' || result === 'shown';
  const after = (() => {
    const chess = new Chess(fen);
    moveUci(chess, best.join(''));
    return chess.fen();
  })();
  const play = (m: BoardMove) => {
    if (m.from === best[0] && m.to === best[1]) return setResult('found');
    setResult('wrong');
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => board.current?.reset(), 250);
  };
  return (
    <div>
      <ChessBoard key={level} ref={board} fen={done ? after : fen} lastMove={done ? best : null} movable={done ? null : 'white'} onMove={play} label={`موقف من مستوى ${level}`} />
      <div className="mt-3 flex min-h-11 items-center justify-between gap-3">
        <p className="leading-snug">
          {done ? (
            <span className="flex items-center gap-2 font-bold">
              {result === 'found' && <CircleCheck size={22} className="shrink-0 text-brand-hi" aria-hidden />}
              <span>
                {result === 'found' && 'وجدتها! '}
                <CoachText text={idea} />
              </span>
            </span>
          ) : result === 'wrong' ? (
            <b className="text-gold">ليست هذه. جرّب نقلة أخرى.</b>
          ) : (
            <>
              <b>جرّب موقفًا من هذا المستوى.</b> <span className="text-soft">الأبيض يلعب ويكسب.</span>
            </>
          )}
        </p>
        {!done && (
          <Button size="sm" variant="ghost" onClick={() => setResult('shown')}>
            أظهر النقلة
          </Button>
        )}
      </div>
    </div>
  );
}
