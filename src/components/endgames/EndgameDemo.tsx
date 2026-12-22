import { ChevronRight, Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type SquareMark } from '@/components/board/ChessBoard';
import { MoveList, MoveNav } from '@/components/board/MoveList';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Card, IconButton } from '@/components/ui';
import { other, sideOf, startMoveNumber, turnOf } from '@/lib/chessUtils';
import { demoCaption, kingCage, type EndgameDemo as Demo } from '@/lib/endgameDemo';
import { GOAL_TEXT, type EndgameDrill, type EndgamePosition } from '@/lib/endgames';
import { useBoardKeys } from '@/lib/hooks';
import { playSound, soundForSan } from '@/lib/soundManager';

const STEP_MS = 1300;

/** Plays the technique through once. In mating drills the squares left to the enemy king are painted, so the cage is seen closing. */
export function EndgameDemo({ drill, position, demo, onTry, onBack }: { drill: EndgameDrill; position: EndgamePosition; demo: Demo; onTry: () => void; onBack: () => void }) {
  const total = demo.moves.length;
  const [ply, setPly] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    if (ply >= total) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      playSound(soundForSan(demo.moves[ply].san));
      setPly(ply + 1);
    }, STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, ply, total, demo]);

  const go = (next: number) => {
    setPlaying(false);
    setPly(Math.max(0, Math.min(total, next)));
  };
  useBoardKeys({ prev: () => go(ply - 1), next: () => go(ply + 1), first: () => go(0), last: () => go(total) });

  const fen = demo.fens[ply];
  const last = ply > 0 ? demo.moves[ply - 1] : null;
  const marks = useMemo<Record<string, SquareMark>>(() => (position.goal === 'mate' ? Object.fromEntries(kingCage(fen, other(position.side)).map((sq) => [sq, 'blue' as const])) : {}), [fen, position]);
  const caption = demoCaption(demo, ply, position.side, position.goal);
  const title = (
    <div className="flex items-center gap-1">
      <IconButton icon={ChevronRight} label="العودة للشرح" onClick={onBack} className="-ms-2" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate leading-tight font-extrabold">{drill.title}</h1>
        <p className="truncate text-sm text-mute">{GOAL_TEXT[position.goal]}</p>
      </div>
    </div>
  );

  return (
    <BoardLayout
      phoneTop={title}
      board={<ChessBoard fen={fen} orientation={sideOf(position.side)} lastMove={last ? [last.from, last.to] : null} movable={null} marks={marks} />}
      toolbar={
        <div className="flex items-center justify-center gap-1">
          <IconButton icon={playing ? Pause : Play} label={playing ? 'توقف' : 'شغّل'} onClick={() => (ply >= total ? (setPly(0), setPlaying(true)) : setPlaying(!playing))} />
          <MoveNav current={ply} total={total} onSelect={go} />
        </div>
      }
      side={
        <div className="space-y-4">
          <div className="hidden lg:block">{title}</div>
          <Card>
            <p className="min-h-7 font-bold" aria-live="polite">
              {caption || (ply === 0 ? 'شاهد الطريقة نقلة نقلة، ثم العبها بنفسك.' : ply === total ? 'هذه هي الطريقة.' : <span className="text-soft">تابع النقلات…</span>)}
            </p>
            {position.goal === 'mate' && <p className="text-sm text-mute">المربعات الزرقاء هي كل ما بقي لملك الخصم.</p>}
            <ol className="mt-3 space-y-2">
              {drill.steps.map((s, i) => (
                <li key={i} className="flex gap-2.5 text-[15px] leading-relaxed">
                  <span className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand/20 text-sm font-extrabold text-brand-hi">{i + 1}</span>
                  <span>
                    <CoachText text={s} />
                  </span>
                </li>
              ))}
            </ol>
            <div className="sticky-foot sticky bottom-0 z-10 -mx-4 -mb-4 bg-card px-4 pt-3 pb-4 lg:static">
              <Button variant="primary" size="lg" block icon={Play} onClick={onTry}>
                العبها بنفسك
              </Button>
            </div>
          </Card>
          <section className="card hidden lg:block">
            <MoveList moves={demo.moves} current={ply} onSelect={go} firstPly={turnOf(position.fen) === 'w' ? 1 : 2} firstMoveNumber={startMoveNumber(position.fen)} className="max-h-60" />
          </section>
        </div>
      }
    />
  );
}
