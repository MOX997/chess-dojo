import { ArrowLeft, BookOpen, ChevronRight, CircleCheckBig, Dumbbell, GraduationCap, Lock, Repeat, RotateCcw, Target } from 'lucide-react';
import { Chess } from 'chess.js';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow, type BoardMove, type ChessBoardHandle, type SquareMark } from '@/components/board/ChessBoard';
import { MoveList, MoveNav } from '@/components/board/MoveList';
import { CoachText } from '@/components/coach/CoachText';
import { ContinueVsBot } from '@/components/openings/ContinueVsBot';
import { Button, Card, Chip, cx, IconButton, PageTitle, ProgressBar, Segmented } from '@/components/ui';
import { countNoun } from '@/coach/arabic';
import { sideOf, tryMove } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { useBoardKeys } from '@/lib/hooks';
import {
  DRILL_PASS,
  dueLines,
  findLine,
  isUserPly,
  markLearned,
  progressOf,
  recordDrill,
  REPERTOIRE,
  toArrows,
  useOpeningProgress,
  userMoves,
  type Opening,
  type OpeningLine,
  type OpeningProgress,
} from '@/lib/openings';
import { useTrainingTimer } from '@/lib/session';
import { useProfile } from '@/lib/settings';
import { playSound, soundForSan } from '@/lib/soundManager';
import { isDue } from '@/lib/srs';

type Mode = 'learn' | 'drill';

export default function OpeningsPage() {
  const { lineId } = useParams();
  const [params] = useSearchParams();
  const progress = useOpeningProgress();
  const found = findLine(lineId);
  useTrainingTimer('openings');
  if (!found) return <OpeningList progress={progress} />;
  return <LinePage key={found.line.id} {...found} progress={progressOf(progress, found.line.id)} initialMode={params.get('mode') === 'drill' ? 'drill' : 'learn'} />;
}

/* ------------------------------------------------------------------ */
/* List                                                                */
/* ------------------------------------------------------------------ */

function OpeningList({ progress }: { progress: ReturnType<typeof useOpeningProgress> }) {
  const navigate = useNavigate();
  const { rating } = useProfile();
  const due = dueLines(progress);
  return (
    <div className="mx-auto w-full max-w-5xl p-4 lg:p-6">
      <PageTitle title="الافتتاحيات" subtitle="افهم الفكرة أولًا، ثم اختبر نفسك بدون أسهم" />
      {due.length > 0 && (
        <button type="button" onClick={() => navigate(`/openings/${due[0]}?mode=drill`)} className="card mb-5 flex w-full items-center gap-3 border border-gold/40 p-4 text-start">
          <Repeat size={28} className="shrink-0 text-gold" aria-hidden />
          <span className="flex-1">
            <span className="block font-extrabold">{countNoun(due.length, 'خط مستحق للمراجعة', 'خطان مستحقان للمراجعة', 'خطوط مستحقة للمراجعة', 'خطًا مستحقًا للمراجعة')}</span>
            <span className="block text-sm text-mute">
              <CoachText text={findLine(due[0])?.line.title ?? ''} />
            </span>
          </span>
          <span className="rounded-lg bg-brand px-3 py-1.5 text-sm font-bold">اختبر الآن</span>
        </button>
      )}
      <div className="space-y-6">
        {REPERTOIRE.map((o) => (
          <OpeningSection key={o.id} opening={o} progress={progress} rating={rating} onOpen={(id) => navigate(`/openings/${id}`)} />
        ))}
      </div>
    </div>
  );
}

function OpeningSection({ opening, progress, rating, onOpen }: { opening: Opening; progress: ReturnType<typeof useOpeningProgress>; rating: number; onOpen: (id: string) => void }) {
  const passed = opening.lines.filter((l) => progressOf(progress, l.id).passed).length;
  return (
    <section className="card p-4">
      <div className="flex items-start gap-3">
        <span className={cx('mt-0.5 grid size-11 shrink-0 place-items-center rounded-xl', opening.side === 'w' ? 'bg-[#efeeeb] text-[#302e2b]' : 'border border-white/15 bg-[#3b3936] text-white')}>
          <BookOpen size={22} aria-label={opening.side === 'w' ? 'تلعب بالأبيض' : 'تلعب بالأسود'} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="leading-tight font-extrabold">
            <CoachText text={opening.title} />
          </h2>
          <p className="text-sm text-mute">
            {opening.side === 'w' ? 'بالأبيض' : 'بالأسود'} ضد <bdi dir="ltr">{opening.versus}</bdi>
          </p>
        </div>
        <span className="num text-sm font-bold text-mute">
          {passed}/{opening.lines.length}
        </span>
      </div>
      <p className="mt-2 text-[15px] leading-relaxed text-soft">
        <CoachText text={opening.summary} />
      </p>
      {opening.ideas.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5">
          {opening.ideas.map((idea) => (
            <li key={idea} className="rounded-lg bg-white/5 px-2.5 py-1 text-xs text-soft">
              <CoachText text={idea} />
            </li>
          ))}
        </ul>
      )}
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {opening.lines.map((l) => {
          const p = progressOf(progress, l.id);
          const locked = rating < l.minRating;
          return (
            <li key={l.id}>
              <button
                type="button"
                disabled={locked}
                onClick={() => onOpen(l.id)}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl bg-black/20 px-3 py-2 text-start transition-colors hover:bg-white/6 disabled:opacity-55"
              >
                {locked ? (
                  <Lock size={20} className="shrink-0 text-mute" aria-hidden />
                ) : p.passed ? (
                  <CircleCheckBig size={20} className="shrink-0 text-brand" aria-hidden />
                ) : (
                  <span className={cx('size-3 shrink-0 rounded-full', p.runs || p.learned ? 'bg-gold' : 'bg-white/20')} aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug font-semibold">
                    <CoachText text={l.title} />
                  </span>
                  <span className="block text-xs text-mute">
                    {locked ? (
                      <>
                        يُفتح عند <bdi className="num">{l.minRating}</bdi>
                      </>
                    ) : p.runs ? (
                      <>
                        أفضل نتيجة <bdi className="num">{Math.round(p.best * 100)}%</bdi>
                        {p.srs && isDue(p.srs) ? '، مستحق اليوم' : ''}
                      </>
                    ) : p.learned ? (
                      'تعلمته، ولم تختبره بعد'
                    ) : (
                      'جديد'
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* One line                                                            */
/* ------------------------------------------------------------------ */

function LinePage({ opening, line, progress, initialMode }: { opening: Opening; line: OpeningLine; progress: OpeningProgress; initialMode: Mode }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [round, setRound] = useState(0);
  const title = (
    <div className="flex items-center gap-1">
      <IconButton icon={ChevronRight} label="كل الافتتاحيات" onClick={() => navigate('/openings')} className="-ms-2" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate leading-tight font-extrabold">
          <CoachText text={opening.title} />
        </h1>
        <p className="truncate text-sm text-mute">
          <CoachText text={line.title} />
        </p>
      </div>
    </div>
  );
  const tabs = (
    <Segmented<Mode>
      label="وضع التدريب"
      value={mode}
      onChange={(m) => {
        setMode(m);
        setRound((r) => r + 1);
      }}
      options={[
        { value: 'learn', label: 'تعلّم' },
        { value: 'drill', label: 'اختبار (Drill)' },
      ]}
    />
  );
  const props = { opening, line, progress, title, tabs, restart: () => setRound((r) => r + 1) };
  return mode === 'learn' ? (
    <LearnBoard
      key={`learn-${round}`}
      {...props}
      onDrill={() => {
        setMode('drill');
        setRound((r) => r + 1);
      }}
    />
  ) : (
    <DrillBoard key={`drill-${round}`} {...props} onLearn={() => setMode('learn')} />
  );
}

interface BoardProps {
  opening: Opening;
  line: OpeningLine;
  progress: OpeningProgress;
  title: ReactNode;
  tabs: ReactNode;
  restart: () => void;
}

/** Phones: the explanation comes right under the board, and the mode switch after it. */
function LineSide({ title, tabs, children, moves }: { title: ReactNode; tabs: ReactNode; children: ReactNode; moves?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="hidden lg:block">{title}</div>
      <div className="order-1 lg:order-none">{tabs}</div>
      {children}
      {moves && <section className="card order-2 min-w-0 lg:order-none">{moves}</section>}
    </div>
  );
}

function useLinePositions(line: OpeningLine) {
  return useMemo(() => {
    const chess = new Chess();
    const fens = [chess.fen()];
    const moves: { from: string; to: string; san: string }[] = [];
    for (const m of line.moves) {
      const played = chess.move(m.san);
      moves.push({ from: played.from, to: played.to, san: played.san });
      fens.push(chess.fen());
    }
    return { fens, moves };
  }, [line]);
}

/** Learn: the next move and its idea are drawn on the board, and the coach says why. */
function LearnBoard({ opening, line, progress, title, tabs, restart, onDrill }: BoardProps & { onDrill: () => void }) {
  const board = useRef<ChessBoardHandle>(null);
  const { fens, moves } = useLinePositions(line);
  const [ply, setPly] = useState(0);
  const [seen, setSeen] = useState(0);
  const [nope, setNope] = useState(false);
  const total = moves.length;
  const atEnd = ply >= total;
  const mine = !atEnd && isUserPly(opening, ply);

  /* The opponent answers on their own while new ground is being covered. */
  useEffect(() => {
    if (atEnd || mine || ply < seen) return;
    const timer = setTimeout(() => {
      playSound(soundForSan(moves[ply].san));
      setPly(ply + 1);
      setSeen(ply + 1);
    }, ply === 0 ? 700 : 900);
    return () => clearTimeout(timer);
  }, [ply, seen, atEnd, mine, moves]);

  useEffect(() => {
    if (atEnd) void markLearned(line.id);
  }, [atEnd, line.id]);

  const go = (next: number) => setPly(Math.max(0, Math.min(seen, next)));
  useBoardKeys({ prev: () => go(ply - 1), next: () => go(ply + 1), first: () => go(0), last: () => go(seen) });

  const onMove = (m: BoardMove) => {
    const played = tryMove(new Chess(fens[ply]), m);
    if (played?.san === moves[ply].san) {
      playSound(soundForSan(played.san));
      haptic('move');
      setNope(false);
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

/** Drill: no arrows. A clean first try scores 1, the second try after a hint scores one half. */
function DrillBoard({ opening, line, progress, title, tabs, restart, onLearn }: BoardProps & { onLearn: () => void }) {
  const board = useRef<ChessBoardHandle>(null);
  const { fens, moves } = useLinePositions(line);
  const [ply, setPly] = useState(0);
  const [tries, setTries] = useState(0);
  const [points, setPoints] = useState(0);
  const [flash, setFlash] = useState<Record<string, SquareMark>>({});
  const [result, setResult] = useState<{ score: number; progress: OpeningProgress } | null>(null);
  const [weak, setWeak] = useState<number[]>([]);
  const saved = useRef(false);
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
    void recordDrill(line.id, score).then((p) => setResult({ score, progress: p }));
  }, [atEnd, points, count, line.id]);

  const onMove = (m: BoardMove) => {
    const played = tryMove(new Chess(fens[ply]), m);
    if (played?.san === moves[ply].san) {
      playSound(soundForSan(played.san));
      haptic('move');
      setPoints((p) => p + (tries === 0 ? 1 : tries === 1 ? 0.5 : 0));
      if (tries > 0) setWeak((w) => [...w, ply]);
      setTries(0);
      setPly(ply + 1);
      return;
    }
    playSound('puzzleWrong');
    haptic('error');
    setTries((t) => t + 1);
    setFlash({ [m.to]: 'bad' });
    setTimeout(() => {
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
              <div className="mt-4 space-y-2.5">
                <ContinueVsBot opening={opening} line={line} progress={result.progress} />
                <div className="flex gap-2">
                  <Button className="flex-1" variant={passed ? 'soft' : 'primary'} icon={RotateCcw} onClick={restart}>
                    أعد الاختبار
                  </Button>
                  <Button className="flex-1" icon={GraduationCap} onClick={onLearn}>
                    راجع الشرح
                  </Button>
                </div>
              </div>
              <NextLine opening={opening} line={line} />
            </Card>
          )}
          {!atEnd && progress.passed && (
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
  const { rating } = useProfile();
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
