import { Chess } from 'chess.js';
import { ArrowLeft, Flag, GraduationCap, RotateCcw, Target } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow, type BoardMove, type ChessBoardHandle, type SquareMark } from '@/components/board/ChessBoard';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Card, Chip, cx, ProgressBar } from '@/components/ui';
import { sideOf, tryMove } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { DRILL_PASS, isUserPly, recommendedMoves, recordDrill, toArrows, userMoves, type Opening, type OpeningLine, type OpeningProgress } from '@/lib/openings';
import { contentRating, useProfile } from '@/lib/settings';
import { playSound, soundForSan } from '@/lib/soundManager';
import { LineSide, useLinePositions, type BoardProps } from './boardParts';
import { ContinueVsBot } from './ContinueVsBot';
import { PunishButton } from './TrapParts';

/** Set when the line is one of several tested in a row. */
export interface DrillQueue {
  last: boolean;
  onScore: (score: number) => void;
  onNext: () => void;
}

/** Drill: no arrows. A clean first try scores 1, the second try after a hint scores one half. */
export function DrillBoard({ opening, line, progress, title, tabs, restart, onLearn, queue }: BoardProps & { onLearn: () => void; queue?: DrillQueue }) {
  const board = useRef<ChessBoardHandle>(null);
  const { fens, moves } = useLinePositions(line);
  const [ply, setPly] = useState(0);
  const [tries, setTries] = useState(0);
  const [points, setPoints] = useState(0);
  const [flash, setFlash] = useState<Record<string, SquareMark>>({});
  const [result, setResult] = useState<{ score: number; progress: OpeningProgress } | null>(null);
  const [weak, setWeak] = useState<number[]>([]);
  /** A sound move that belongs to another line: no point lost, but this line wants a different one. */
  const [sister, setSister] = useState<string | null>(null);
  const saved = useRef(false);
  const wrongTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (wrongTimer.current) clearTimeout(wrongTimer.current); }, []);
  const count = userMoves(opening, line);
  const total = moves.length;
  const atEnd = ply >= total;
  const mine = !atEnd && isUserPly(opening, ply);

  useEffect(() => {
    if (atEnd || mine) return;
    const timer = setTimeout(() => {
      playSound(soundForSan(moves[ply].san));
      setPly(ply + 1);
    }, 550);
    return () => clearTimeout(timer);
  }, [ply, atEnd, mine, moves]);

  useEffect(() => {
    if (!atEnd || saved.current) return;
    saved.current = true;
    const score = points / count;
    playSound(score >= DRILL_PASS ? 'puzzleCorrect' : 'puzzleWrong');
    void recordDrill(line.id, score).then((p) => {
      setResult({ score, progress: p });
      queue?.onScore(score);
    });
  }, [atEnd, points, count, line.id, queue]);

  const onMove = (m: BoardMove) => {
    const played = tryMove(new Chess(fens[ply]), m);
    if (played?.san === moves[ply].san) {
      playSound(soundForSan(played.san));
      haptic('move');
      setPoints((p) => p + (tries === 0 ? 1 : tries === 1 ? 0.5 : 0));
      if (tries > 0) setWeak((w) => [...w, ply]);
      setTries(0);
      setSister(null);
      setPly(ply + 1);
      return;
    }
    if (played && recommendedMoves(fens[ply]).has(played.san)) {
      setSister(played.san);
      board.current?.reset();
      return;
    }
    setSister(null);
    playSound('puzzleWrong');
    haptic('error');
    setTries((t) => t + 1);
    setFlash({ [m.to]: 'bad' });
    if (wrongTimer.current) clearTimeout(wrongTimer.current);
    wrongTimer.current = setTimeout(() => {
      wrongTimer.current = null;
      setFlash({});
      board.current?.reset();
    }, 380);
  };

  const last = ply > 0 ? moves[ply - 1] : null;
  const done = moves.slice(0, ply).filter((_, i) => isUserPly(opening, i)).length;
  const arrows: BoardArrow[] = mine && tries >= 2 ? [{ from: moves[ply].from, to: moves[ply].to, color: 'green' }] : atEnd ? toArrows(line.plan.arrows) : [];
  const passed = result ? result.score >= DRILL_PASS : false;
  const percent = result ? Math.round(result.score * 100) : 0;

  return (
    <BoardLayout
      board={
        <ChessBoard
          ref={board}
          fen={fens[ply]}
          orientation={sideOf(opening.side)}
          lastMove={last ? [last.from, last.to] : null}
          movable={mine && Object.keys(flash).length === 0 ? sideOf(opening.side) : null}
          onMove={onMove}
          arrows={arrows}
          marks={flash}
        />
      }
      phoneTop={title}
      side={
        <LineSide title={title} tabs={tabs}>
          {!atEnd && (
            <Card>
              <div className="mb-3 flex items-center gap-3">
                <ProgressBar value={done / count} className="flex-1" />
                <span className="num text-sm font-bold text-mute">
                  {done}/{count}
                </span>
              </div>
              <p className="font-bold" aria-live="polite">
                {mine ? (tries === 0 ? 'دورك. ما النقلة التالية في الخط؟' : tries === 1 ? 'ليست هذه. تذكّر الفكرة:' : 'شاهد السهم والعبها، وستعود إليك قريبًا.') : 'الخصم يرد…'}
              </p>
              {mine && sister && (
                <p className="mt-1.5 animate-rise rounded-lg bg-brand/14 px-3 py-2 text-[15px]" role="status">
                  <CoachText text={`{{${sister}}} نقلة سليمة من خط آخر عندك، ولم تخسر شيئًا. هذا الخط يريد نقلة غيرها.`} />
                </p>
              )}
              {mine && tries >= 1 && (
                <p className="mt-1.5 animate-rise rounded-lg bg-gold/14 px-3 py-2 text-[15px]">
                  <CoachText text={line.moves[ply].note ?? ''} />
                </p>
              )}
              <p className="mt-3 text-sm text-mute">
                النجاح من <bdi className="num">{Math.round(DRILL_PASS * 100)}%</bdi>. المحاولة الثانية بنصف نقطة.
              </p>
            </Card>
          )}
          {atEnd && result && (
            <Card>
              <div className="text-center">
                <div className={cx('num text-5xl font-extrabold', passed ? 'text-brand-hi' : 'text-gold')}>{percent}%</div>
                <p className="mt-1 font-bold">{passed ? 'نجحت في الاختبار' : percent >= 60 ? 'قريب. راجع النقلات التي نسيتها' : 'يحتاج مراجعة. ابدأ بالنقلات التي نسيتها'}</p>
              </div>
              {weak.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {weak.map((i) => (
                    <li key={i} className="rounded-lg bg-black/20 px-3 py-2 text-sm leading-relaxed">
                      <CoachText text={`{{${moves[i].san}}}: ${line.moves[i].note ?? ''}`} />
                    </li>
                  ))}
                </ul>
              )}
              {line.plan.points.length > 0 && (
                <div className="mt-4 rounded-xl border border-brand/25 bg-brand/8 p-3">
                  <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-brand-hi">
                    <Target size={16} aria-hidden /> خطتك في وسط المباراة من هنا
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-soft">
                    {line.plan.points.map((p) => (
                      <li key={p} className="flex items-start gap-2">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                        <span>
                          <CoachText text={p} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {queue && (
                <div className="mt-4 space-y-2.5">
                  <Button variant="primary" size="lg" block icon={queue.last ? Flag : ArrowLeft} onClick={queue.onNext}>
                    {queue.last ? 'النتيجة' : 'الخط التالي'}
                  </Button>
                  {!passed && (
                    <Button block icon={RotateCcw} onClick={restart}>
                      أعد هذا الخط
                    </Button>
                  )}
                </div>
              )}
              <div className={cx('mt-4 space-y-2.5', queue && 'hidden')}>
                <ContinueVsBot opening={opening} line={line} progress={result.progress} />
                {passed && <PunishButton line={line} />}
                <div className="flex gap-2">
                  <Button className="flex-1" variant={passed ? 'soft' : 'primary'} icon={RotateCcw} onClick={restart}>
                    أعد الاختبار
                  </Button>
                  <Button className="flex-1" icon={GraduationCap} onClick={onLearn}>
                    راجع الشرح
                  </Button>
                </div>
              </div>
              {!queue && <NextLine opening={opening} line={line} />}
            </Card>
          )}
          {!atEnd && !queue && progress.passed && (
            <Chip tone="brand">
              نجحت فيه من قبل بنسبة <span className="num">{Math.round(progress.best * 100)}%</span>
            </Chip>
          )}
        </LineSide>
      }
    />
  );
}

function NextLine({ opening, line }: { opening: Opening; line: OpeningLine }) {
  const navigate = useNavigate();
  const rating = contentRating(useProfile());
  const next = opening.lines[opening.lines.indexOf(line) + 1];
  if (!next || rating < next.minRating) return null;
  return (
    <button type="button" onClick={() => navigate(`/openings/${next.id}`)} className="mt-3 flex w-full items-center gap-2 border-t border-white/8 pt-3 text-start text-sm">
      <span className="text-mute">الخط التالي:</span>
      <span className="min-w-0 flex-1 truncate font-bold">
        <CoachText text={next.title} />
      </span>
      <ArrowLeft size={18} className="text-mute" aria-hidden />
    </button>
  );
}
