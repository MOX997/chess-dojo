import { ArrowLeft, Check, ChevronLeft, ChevronRight, CircleCheck, Crown, Eye, Lightbulb, Microscope, Play, RotateCcw, Trophy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow, type BoardMove, type ChessBoardHandle, type SquareMark } from '@/components/board/ChessBoard';
import { MiniBoard } from '@/components/board/MiniBoard';
import { MoveList, MoveNav } from '@/components/board/MoveList';
import { CoachText } from '@/components/coach/CoachText';
import { PAGE_COLOR } from '@/components/layout/icons';
import { colorWash, Ring } from '@/components/openings/parts';
import { Button, Card, Chip, cx, IconButton, PageTitle, Segmented } from '@/components/ui';
import { MASTER_GAMES, type MasterGame } from '@/data/masterGames';
import { Chess } from 'chess.js';
import { sideOf, toUci, tryMove } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { useBoardKeys } from '@/lib/hooks';
import { masterGameById, parseMasterGame, recordMasterGame, useMasterProgress } from '@/lib/masterGames';
import { useTrainingTimer } from '@/lib/session';
import { playSound, soundForSan } from '@/lib/soundManager';

const COLOR = PAGE_COLOR.masters;

export default function MastersPage() {
  const { gameId } = useParams();
  const game = masterGameById(gameId);
  if (game) return <GameStudy key={game.id} game={game} />;
  return gameId ? <Navigate to="/masters" replace /> : <Shelf />;
}

function Shelf() {
  const navigate = useNavigate();
  const progress = useMasterProgress();
  const doneCount = MASTER_GAMES.filter((g) => (progress.get(g.id)?.score ?? 0) > 0).length;
  const next = MASTER_GAMES.find((g) => !(progress.get(g.id)?.score ?? 0)) ?? MASTER_GAMES[0];
  const nextParsed = parseMasterGame(next);
  const heroPly = next.questions[Math.floor(next.questions.length / 2)]?.ply ?? 12;

  return (
    <div className="mx-auto w-full max-w-6xl p-4 lg:p-6">
      <PageTitle title="مباريات الأساتذة: خمّن النقلة" subtitle="تعلّم التفكير الاستراتيجي والحساب العميق من أعظم 8 مباريات في تاريخ الشطرنج" />

      <section className="card relative overflow-hidden" style={colorWash(COLOR, 30)}>
        <div className="flex items-stretch gap-4 p-4 sm:gap-5 lg:p-5">
          <MiniBoard
            fen={nextParsed.fens[Math.min(heroPly - 1, nextParsed.fens.length - 1)]}
            orientation={sideOf(next.side)}
            className="w-28 shrink-0 self-start rounded-xl shadow-xl ring-1 ring-black/40 sm:w-44 lg:w-52"
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: COLOR }}>
              <Crown size={17} aria-hidden /> {doneCount ? 'المباراة التالية للدراسة' : 'ابدأ من هنا'}
            </span>
            <h2 className="mt-1 text-xl leading-snug font-black sm:text-3xl">{next.title}</h2>
            <p className="mt-0.5 text-sm font-bold text-gold">
              {next.players} ({next.year})
            </p>
            <p className="mt-1 text-[15px] leading-relaxed text-soft">
              <CoachText text={next.intro} />
            </p>
            <div className="mt-auto hidden pt-3 sm:block">
              <Button variant="primary" size="lg" icon={Play} onClick={() => navigate(`/masters/${next.id}`)}>
                ابدأ «خمّن النقلة»
              </Button>
            </div>
          </div>
          <div className="hidden flex-col items-center justify-center gap-2 border-s border-white/8 ps-5 lg:flex">
            <Ring value={doneCount / MASTER_GAMES.length} size={116} stroke={10} color={COLOR} label={`درست ${doneCount} من ${MASTER_GAMES.length}`}>
              <span className="num block text-3xl font-black">{doneCount}</span>
              <span className="mt-1 block text-xs text-mute">من {MASTER_GAMES.length} مباريات</span>
            </Ring>
          </div>
        </div>
        <div className="px-4 pb-4 sm:hidden">
          <Button variant="primary" size="lg" block icon={Play} onClick={() => navigate(`/masters/${next.id}`)}>
            ابدأ «خمّن النقلة»
          </Button>
        </div>
      </section>

      <ol className="mt-4 grid gap-3 sm:grid-cols-2">
        {MASTER_GAMES.map((g) => {
          const parsed = parseMasterGame(g);
          const snap = parsed.fens[Math.min((g.questions[2]?.ply ?? 12) - 1, parsed.fens.length - 1)];
          const stat = progress.get(g.id);
          return (
            <li key={g.id}>
              <Link
                to={`/masters/${g.id}`}
                className="card group flex h-full gap-3.5 p-3.5 transition-[transform,background-color] duration-150 hover:-translate-y-0.5 hover:bg-card-hi"
              >
                <MiniBoard fen={snap} orientation={sideOf(g.side)} className="w-24 shrink-0 self-start rounded-lg shadow-lg ring-1 ring-black/40 sm:w-28" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start gap-2">
                    <h3 className="min-w-0 flex-1 leading-snug font-extrabold">{g.title}</h3>
                    {stat && stat.score > 0 ? (
                      <Chip tone="brand" className="shrink-0">
                        <Check size={13} aria-hidden />{' '}
                        <bdi className="num">
                          {stat.score}/{g.questions.length}
                        </bdi>
                      </Chip>
                    ) : (
                      <Chip className="shrink-0">
                        <bdi dir="ltr" className="num">
                          {g.range}
                        </bdi>
                      </Chip>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-bold text-gold">
                    {g.players} · {g.year}
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm text-soft">{g.theme}</p>
                  <span className="mt-auto pt-2 text-xs text-mute">
                    {g.questions.length} لحظات حاسمة للتخمين · <bdi dir="ltr">{g.result}</bdi>
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

type StudyMode = 'guess' | 'browse';

function GameStudy({ game }: { game: MasterGame }) {
  const navigate = useNavigate();
  const board = useRef<ChessBoardHandle>(null);
  const parsed = useMemo(() => parseMasterGame(game), [game]);
  const [mode, setMode] = useState<StudyMode>('guess');
  const [ply, setPly] = useState(0);
  /** The list of moves must not give the next answer away. */
  const [reached, setReached] = useState(0);
  useEffect(() => setReached((r) => Math.max(r, ply)), [ply]);
  const [solved, setSolved] = useState<Record<number, { status: 'right' | 'shown'; alt?: string }>>({});
  const [hintOpen, setHintOpen] = useState(false);
  const [wrongMsg, setWrongMsg] = useState('');
  const [flash, setFlash] = useState<Record<string, SquareMark>>({});
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recorded = useRef(false);
  const clearFlashTimer = () => {
    if (flashTimer.current) {
      clearTimeout(flashTimer.current);
      flashTimer.current = null;
    }
  };
  useEffect(() => clearFlashTimer, []);
  const total = parsed.moves.length;
  useTrainingTimer('masters');

  const questionHere = useMemo(() => game.questions.find((q) => q.ply === ply + 1) ?? null, [game.questions, ply]);
  const waitingForGuess = mode === 'guess' && questionHere !== null && !solved[questionHere.ply];
  const answeredQuestion = useMemo(() => game.questions.find((q) => q.ply === ply) ?? null, [game.questions, ply]);

  const rightCount = Object.values(solved).filter((v) => v.status === 'right').length;
  const allAnswered = game.questions.every((q) => Boolean(solved[q.ply]));

  useEffect(() => {
    if (allAnswered && mode === 'guess' && !recorded.current) {
      recorded.current = true;
      void recordMasterGame(game.id, rightCount, game.questions.length);
    }
  }, [allAnswered, game.id, game.questions.length, mode, rightCount]);

  const go = (next: number) => {
    clearFlashTimer();
    setFlash({});
    const clamped = Math.max(0, Math.min(total, next));
    // In Guess mode, stop automatically at the next unanswered turning point
    if (mode === 'guess' && clamped > ply) {
      const stopAt = game.questions.find((q) => q.ply > ply && q.ply <= clamped && !solved[q.ply]);
      if (stopAt) {
        const dest = stopAt.ply - 1;
        if (dest > ply && parsed.moves[dest - 1]) playSound(soundForSan(parsed.moves[dest - 1].san));
        setPly(dest);
        setHintOpen(false);
        setWrongMsg('');
        return;
      }
    }
    if (clamped > ply && parsed.moves[clamped - 1]) playSound(soundForSan(parsed.moves[clamped - 1].san));
    setPly(clamped);
    setHintOpen(false);
    setWrongMsg('');
  };

  useBoardKeys({ prev: () => go(ply - 1), next: () => !waitingForGuess && go(ply + 1), first: () => go(0), last: () => mode === 'browse' && go(total) });

  const jumpToNextQuestion = () => {
    const nextQ = game.questions.find((q) => q.ply > ply && !solved[q.ply]);
    if (nextQ) {
      setPly(nextQ.ply - 1);
      setHintOpen(false);
      setWrongMsg('');
      playSound('move');
    } else {
      go(total);
    }
  };

  const onMove = (m: BoardMove) => {
    if (!waitingForGuess || !questionHere) return;
    const expected = parsed.moves[questionHere.ply - 1];
    const chess = new Chess(parsed.fens[ply]);
    const played = tryMove(chess, m);
    if (!played) return board.current?.reset();
    const uci = toUci(m);
    const exact = played.san === expected.san || uci === expected.uci;
    const alt = !exact && Boolean(questionHere.accept?.some((a) => a === played.san || a === uci));
    const ok = exact || alt;

    if (ok) {
      clearFlashTimer();
      playSound('puzzleCorrect');
      haptic('success');
      setSolved((s) => ({ ...s, [questionHere.ply]: { status: 'right', ...(alt ? { alt: played.san } : {}) } }));
      setWrongMsg('');
      setHintOpen(false);
      setFlash({ [alt ? m.to : expected.to]: 'good' });
      setPly(questionHere.ply);
      flashTimer.current = setTimeout(() => setFlash({}), 500);
      return;
    }

    clearFlashTimer();
    playSound('puzzleWrong');
    haptic('error');
    setWrongMsg(`لعبت {{${played.san}}}. فكرة تستحق التجربة، لكن الأستاذ اختار نقلة أخرى. جرّب مرة أخرى أو اطلب تلميحًا.`);
    setFlash({ [m.to]: 'bad' });
    flashTimer.current = setTimeout(() => {
      setFlash({});
      board.current?.reset();
    }, 400);
  };

  const revealMove = () => {
    if (!questionHere) return;
    clearFlashTimer();
    setFlash({});
    setSolved((s) => ({ ...s, [questionHere.ply]: { status: 'shown' } }));
    setWrongMsg('');
    setHintOpen(false);
    playSound(soundForSan(parsed.moves[questionHere.ply - 1].san));
    setPly(questionHere.ply);
  };

  const last = ply > 0 ? parsed.moves[ply - 1] : null;
  const moreAhead = mode === 'guess' && game.questions.some((q) => q.ply > ply && !solved[q.ply]);
  const filler = ply >= total ? 'هكذا انتهت المباراة.' : moreAhead ? 'واصل التقدم لتصل إلى اللحظة الحاسمة التالية.' : 'تابع المباراة نقلة نقلة حتى نهايتها.';
  const arrows: BoardArrow[] = answeredQuestion ? [{ from: parsed.moves[answeredQuestion.ply - 1].from, to: parsed.moves[answeredQuestion.ply - 1].to, color: 'green' }] : [];

  const title = (
    <div className="flex items-center gap-1">
      <IconButton icon={ChevronRight} label="كل مباريات الأساتذة" onClick={() => navigate('/masters')} className="-ms-2" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate leading-tight font-extrabold">{game.title}</h1>
        <p className="truncate text-sm text-mute">
          {game.players} · {game.year} ({game.result})
        </p>
      </div>
      <IconButton
        icon={Microscope}
        label="افتح في رقعة التحليل"
        className="bg-raised"
        onClick={() => navigate(`/analysis?fen=${encodeURIComponent(parsed.fens[ply])}`)}
      />
    </div>
  );

  return (
    <BoardLayout
      phoneTop={title}
      board={
        <ChessBoard
          ref={board}
          fen={parsed.fens[ply]}
          orientation={sideOf(game.side)}
          lastMove={last ? [last.from, last.to] : null}
          movable={waitingForGuess && Object.keys(flash).length === 0 ? sideOf(game.side) : null}
          onMove={onMove}
          marks={flash}
          arrows={arrows}
        />
      }
      toolbar={
        <div className="flex items-center justify-between">
          <MoveNav current={ply} total={waitingForGuess ? ply : total} onSelect={(n) => (!waitingForGuess || n <= ply) && go(n)} />
          <span className="num text-xs font-bold text-mute">
            {ply}/{total}
          </span>
        </div>
      }
      side={
        <div className="space-y-3">
          <div className="hidden lg:block">{title}</div>

          <Segmented<StudyMode>
            label="وضع الدراسة"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'guess', label: `خمّن النقلة (${rightCount}/${game.questions.length})` },
              { value: 'browse', label: 'تصفّح حر' },
            ]}
          />

          <Card>
            {waitingForGuess && questionHere ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-gold">
                  <Crown size={17} aria-hidden /> لحظة حاسمة — دورك مكان الأستاذ!
                </div>
                <p className="text-[15px] leading-relaxed font-semibold">
                  <CoachText text={questionHere.prompt} />
                </p>
                {wrongMsg && (
                  <p className="rounded-lg bg-danger/16 px-3 py-2 text-sm">
                    <CoachText text={wrongMsg} />
                  </p>
                )}
                {hintOpen && (
                  <p className="rounded-lg bg-gold/15 px-3 py-2 text-sm font-semibold">
                    <span className="text-gold">تلميح: </span>
                    <CoachText text={questionHere.hint} />
                  </p>
                )}
                <div className="flex gap-2">
                  <Button icon={Lightbulb} className="flex-1" disabled={hintOpen} onClick={() => setHintOpen(true)}>
                    تلميح
                  </Button>
                  <Button icon={Eye} className="flex-1" onClick={revealMove}>
                    أظهر نقلة الأستاذ
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {answeredQuestion && solved[answeredQuestion.ply] ? (
                  <div className={cx('rounded-xl p-3', solved[answeredQuestion.ply].status === 'right' ? 'bg-brand/16' : 'bg-gold/14')}>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5 font-extrabold">
                      <CircleCheck size={18} className="shrink-0 text-brand-hi" aria-hidden />
                      {solved[answeredQuestion.ply].status === 'right'
                        ? solved[answeredQuestion.ply].alt
                          ? (
                              <>
                                أحسنت! <bdi dir="ltr" className="san">{solved[answeredQuestion.ply].alt}</bdi> قوية أيضًا، والأستاذ لعب
                              </>
                            )
                          : 'أحسنت! فكّرت مثل الأستاذ'
                        : 'نقلة الأستاذ:'}{' '}
                      <bdi dir="ltr" className="san">
                        {parsed.moves[answeredQuestion.ply - 1].san}
                      </bdi>
                    </div>
                    <p className="text-sm leading-relaxed">
                      <CoachText text={answeredQuestion.why} />
                    </p>
                  </div>
                ) : (
                  <p className="text-[15px] leading-relaxed text-soft">
                    <CoachText text={game.notes[ply] ?? (ply === 0 ? game.intro : filler)} />
                  </p>
                )}

                {allAnswered && ply === total ? (
                  <div className="rounded-xl bg-brand/16 p-3 text-center">
                    <Trophy size={28} className="mx-auto text-gold" aria-hidden />
                    <div className="mt-1 font-extrabold">
                      أنهيت المباراة! خمّنت {rightCount} من {game.questions.length}
                    </div>
                    <Button
                      variant="primary"
                      block
                      icon={RotateCcw}
                      className="mt-2.5"
                      onClick={() => {
                        recorded.current = false;
                        setSolved({});
                        setPly(0);
                        setReached(0);
                      }}
                    >
                      أعد التحدي
                    </Button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Button variant="primary" className="flex-1" icon={ChevronLeft} disabled={ply >= total} onClick={() => go(ply + 1)}>
                      النقلة التالية
                    </Button>
                    {moreAhead && (
                      <Button icon={ArrowLeft} onClick={jumpToNextQuestion}>
                        للّحظة الحاسمة
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
          </Card>

          <Card>
            <MoveList moves={mode === 'browse' ? parsed.moves : parsed.moves.slice(0, Math.max(reached, ply))} current={ply} onSelect={(n) => (!waitingForGuess || n <= ply) && go(n)} className="lg:max-h-56" />
          </Card>
        </div>
      }
    />
  );
}
