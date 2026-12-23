import { Chess } from 'chess.js';
import { Dumbbell, GraduationCap, RotateCcw, Target } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow, type BoardMove, type ChessBoardHandle, type SquareMark } from '@/components/board/ChessBoard';
import { MoveList, MoveNav } from '@/components/board/MoveList';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Card, ProgressBar } from '@/components/ui';
import { sideOf, tryMove } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { useBoardKeys } from '@/lib/hooks';
import { isUserPly, markLearned, toArrows } from '@/lib/openings';
import { playSound, soundForSan } from '@/lib/soundManager';
import { LineSide, useLinePositions, type BoardProps } from './boardParts';
import { ContinueVsBot } from './ContinueVsBot';
import { PunishButton } from './TrapParts';

/** Learn: the next move and its idea are drawn on the board, and the coach says why. */
export function LearnBoard({ opening, line, progress, title, tabs, restart, onDrill }: BoardProps & { onDrill: () => void }) {
  const board = useRef<ChessBoardHandle>(null);
  const { fens, moves } = useLinePositions(line);
  const [ply, setPly] = useState(0);
  const [seen, setSeen] = useState(0);
  const [browsing, setBrowsing] = useState(false);
  const [nope, setNope] = useState(false);
  const total = moves.length;
  const atEnd = ply >= total;
  const mine = !atEnd && isUserPly(opening, ply);

  /* The opponent answers on their own whenever the player is actively walking through the line. */
  useEffect(() => {
    if (atEnd || mine || browsing) return;
    const timer = setTimeout(() => {
      playSound(soundForSan(moves[ply].san));
      setPly(ply + 1);
      setSeen((s) => Math.max(s, ply + 1));
    }, ply === 0 ? 700 : 900);
    return () => clearTimeout(timer);
  }, [ply, browsing, atEnd, mine, moves]);

  useEffect(() => {
    if (atEnd) void markLearned(line.id);
  }, [atEnd, line.id]);

  const go = (next: number) => {
    setBrowsing(true);
    setPly(Math.max(0, Math.min(seen, next)));
  };
  useBoardKeys({ prev: () => go(ply - 1), next: () => go(ply + 1), first: () => go(0), last: () => go(seen) });

  const onMove = (m: BoardMove) => {
    const played = tryMove(new Chess(fens[ply]), m);
    if (played?.san === moves[ply].san) {
      playSound(soundForSan(played.san));
      haptic('move');
      setNope(false);
      setBrowsing(false);
      setPly(ply + 1);
      setSeen((s) => Math.max(s, ply + 1));
    } else {
      playSound('illegal');
      setNope(true);
      board.current?.reset();
    }
  };

  const arrows = useMemo<BoardArrow[]>(() => {
    if (atEnd) return toArrows(line.plan.arrows);
    if (!mine) return ply > 0 ? toArrows(line.moves[ply - 1].arrows) : [];
    return [{ from: moves[ply].from, to: moves[ply].to, color: 'green' }, ...toArrows(line.moves[ply].arrows).filter((a) => a.to && !(a.from === moves[ply].from && a.to === moves[ply].to))];
  }, [atEnd, mine, ply, line, moves]);
  const marks = useMemo<Record<string, SquareMark>>(() => {
    const source = atEnd ? [] : mine ? (line.moves[ply].arrows ?? []) : [];
    return Object.fromEntries(source.filter(([, to]) => !to).map(([square]) => [square, 'gold' as const]));
  }, [atEnd, mine, ply, line]);

  const last = ply > 0 ? moves[ply - 1] : null;
  const opponentNote = ply > 0 && !isUserPly(opening, ply - 1) ? line.moves[ply - 1].note : undefined;

  return (
    <BoardLayout
      board={
        <ChessBoard
          ref={board}
          fen={fens[ply]}
          orientation={sideOf(opening.side)}
          lastMove={last ? [last.from, last.to] : null}
          movable={mine ? sideOf(opening.side) : null}
          onMove={onMove}
          arrows={arrows}
          marks={marks}
        />
      }
      phoneTop={title}
      toolbar={<MoveNav current={ply} total={seen} onSelect={go} />}
      side={
        <LineSide title={title} tabs={tabs} moves={<MoveList moves={moves.slice(0, seen)} current={ply} onSelect={go} className="lg:max-h-60" />}>
          <Card>
            <div className="flex items-start gap-3" aria-live="polite">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand">
                <GraduationCap size={26} aria-hidden />
              </span>
              <div className="min-w-0 flex-1 leading-relaxed">
                {atEnd ? (
                  <>
                    <h2 className="font-extrabold">خطتك من هنا</h2>
                    <ul className="mt-1.5 space-y-1.5 text-[15px]">
                      {line.plan.points.map((p) => (
                        <li key={p} className="flex gap-2">
                          <Target size={17} className="mt-1 shrink-0 text-brand" aria-hidden />
                          <span>
                            <CoachText text={p} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : mine ? (
                  <>
                    {opponentNote && (
                      <p className="mb-1.5 text-sm text-mute">
                        <CoachText text={`{{${moves[ply - 1].san}}}: ${opponentNote}`} />
                      </p>
                    )}
                    <p className="font-bold">
                      <CoachText text={`العب {{${moves[ply].san}}}`} />
                    </p>
                    <p className="text-[15px]">
                      <CoachText text={line.moves[ply].note ?? ''} />
                    </p>
                    {nope && <p className="mt-1 text-sm text-gold">اتبع السهم الأخضر في وضع التعلّم.</p>}
                  </>
                ) : browsing ? (
                  <div className="space-y-2">
                    <p className="text-soft">أنت تتصفّح الخط. دور الخصم هنا.</p>
                    <Button size="sm" variant="primary" onClick={() => setBrowsing(false)}>
                      أكمل رد الخصم
                    </Button>
                  </div>
                ) : (
                  <p className="text-soft">الخصم يرد…</p>
                )}
              </div>
            </div>
            {!atEnd && <ProgressBar value={ply / total} className="mt-4" />}
            {atEnd && (
              <div className="mt-4 space-y-2.5">
                <Button variant="primary" size="lg" block icon={Dumbbell} onClick={onDrill}>
                  اختبر نفسك الآن
                </Button>
                <PunishButton line={line} />
                <ContinueVsBot opening={opening} line={line} progress={progress} />
                <Button block variant="ghost" icon={RotateCcw} onClick={restart}>
                  أعد الشرح
                </Button>
              </div>
            )}
          </Card>
        </LineSide>
      }
    />
  );
}
