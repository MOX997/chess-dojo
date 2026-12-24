import { Chess } from 'chess.js';
import { AlertTriangle, ArrowLeft, Dumbbell, GraduationCap, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow, type BoardMove, type ChessBoardHandle } from '@/components/board/ChessBoard';
import { MoveNav } from '@/components/board/MoveList';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Card } from '@/components/ui';
import { ltr } from '@/coach/arabic';
import type { Lesson } from '@/data/lessons';
import { sideOf, tryMove } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { useBoardKeys } from '@/lib/hooks';
import { demoOf, LESSON_LENGTH } from '@/lib/lessons';
import { playSound, soundForSan } from '@/lib/soundManager';

/** The idea of a lesson: the player plays the example, and every move says what it does. */
export function LessonIdea({ lesson, title, onPractice }: { lesson: Lesson; title: ReactNode; onPractice: () => void }) {
  const board = useRef<ChessBoardHandle>(null);
  const endSoundTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (endSoundTimer.current) clearTimeout(endSoundTimer.current); }, []);
  const demo = useMemo(() => demoOf(lesson), [lesson]);
  const total = demo.steps.length;
  const [ply, setPly] = useState(0);
  const [seen, setSeen] = useState(0);
  const [nope, setNope] = useState(false);
  const mine = ply < total && ply % 2 === 0;

  /** The opponent's move waits for the player, so there is time to read what the last one did. */
  const reply = ply < total && !mine;
  const answer = () => {
    playSound(soundForSan(demo.steps[ply].san));
    setPly(ply + 1);
    setSeen((s) => Math.max(s, ply + 1));
  };
  const go = (next: number) => (reply && next === ply + 1 ? answer() : setPly(Math.max(0, Math.min(seen, next))));
  useBoardKeys({ prev: () => go(ply - 1), next: () => go(ply + 1), first: () => go(0), last: () => go(seen) });

  const onMove = (m: BoardMove) => {
    const step = demo.steps[ply];
    const played = tryMove(new Chess(demo.fens[ply]), m);
    if (played?.san !== step.san) {
      playSound('illegal');
      setNope(true);
      board.current?.reset();
      return;
    }
    playSound(soundForSan(played.san));
    haptic('move');
    setNope(false);
    setPly(ply + 1);
    if (ply + 1 > seen) {
      setSeen(ply + 1);
      if (ply + 1 === total) endSoundTimer.current = setTimeout(() => playSound('puzzleCorrect'), 250);
    }
  };

  const arrows = useMemo<BoardArrow[]>(() => {
    if (mine) return [{ from: demo.steps[ply].from, to: demo.steps[ply].to, color: 'green' }];
    return ply === 1 ? demo.arrows : [];
  }, [mine, ply, demo]);
  const last = ply > 0 ? demo.steps[ply - 1] : null;

  return (
    <BoardLayout
      phoneTop={title}
      board={
        <ChessBoard
          ref={board}
          fen={demo.fens[ply]}
          orientation={sideOf(demo.side)}
          lastMove={last ? [last.from, last.to] : null}
          movable={mine ? sideOf(demo.side) : null}
          onMove={onMove}
          arrows={arrows}
        />
      }
      toolbar={<MoveNav current={ply} total={reply ? ply + 1 : seen} onSelect={go} />}
      side={
        <div className="space-y-4">
          <div className="hidden lg:block">{title}</div>
          <Card>
            <div className="flex items-start gap-3" aria-live="polite">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand">
                <GraduationCap size={26} aria-hidden />
              </span>
              <div className="min-w-0 flex-1 pt-1 leading-relaxed">
                <p className="text-[17px] font-bold">
                  <CoachText text={ply === 0 ? lesson.what : lesson.demo.says[ply - 1]} />
                </p>
                {mine && (
                  <p className="mt-1 text-soft">
                    <CoachText text={`${ply === 0 ? 'جرّبها بنفسك' : 'الآن'}: العب ${ltr(demo.steps[ply].san)}`} />
                  </p>
                )}
                {nope && mine && <p className="text-sm text-gold">اتبع السهم الأخضر.</p>}
              </div>
            </div>

            {ply < total ? (
              <div className="mt-4 flex gap-2">
                {reply && (
                  <Button variant="primary" icon={ArrowLeft} className="flex-1" onClick={answer}>
                    رد الخصم
                  </Button>
                )}
                <Button variant={reply ? 'soft' : 'ghost'} icon={Dumbbell} className={reply ? '' : 'flex-1'} onClick={onPractice}>
                  {reply ? 'الألغاز' : 'أعرفها، إلى الألغاز'}
                </Button>
              </div>
            ) : (
              <>
                <h2 className="mt-4 font-extrabold">كيف تجدها في مبارياتك</h2>
                <ol className="mt-2 space-y-2">
                  {lesson.spot.map((s, i) => (
                    <li key={s} className="flex gap-2.5 text-[15px] leading-relaxed">
                      <span className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg bg-brand/25 text-sm font-black text-brand-hi">{i + 1}</span>
                      <span>
                        <CoachText text={s} />
                      </span>
                    </li>
                  ))}
                </ol>
                <p className="mt-3 flex gap-2.5 rounded-lg bg-gold/12 px-3 py-2 text-[15px] leading-relaxed">
                  <AlertTriangle size={19} className="mt-1 shrink-0 text-gold" aria-hidden />
                  <span>
                    <CoachText text={lesson.trap} />
                  </span>
                </p>
                <div className="sticky-foot sticky bottom-0 z-10 -mx-4 -mb-4 flex gap-2 bg-card px-4 pt-2 pb-4 lg:static lg:pt-4">
                  <Button variant="primary" size="lg" icon={Dumbbell} className="flex-1" onClick={onPractice}>
                    تدرّب عليها: {LESSON_LENGTH} ألغاز
                  </Button>
                  <Button size="lg" icon={RotateCcw} aria-label="أعد المثال" title="أعد المثال" onClick={() => setPly(0)} />
                </div>
              </>
            )}
          </Card>
        </div>
      }
    />
  );
}
