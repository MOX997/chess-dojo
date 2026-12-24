import { Chess } from 'chess.js';
import { ArrowLeft, Bot, Check, ChevronLeft, ChevronRight, Compass, Eye, Lightbulb, Play, RotateCcw, Sparkles, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow, type BoardMove, type ChessBoardHandle } from '@/components/board/ChessBoard';
import { MiniBoard } from '@/components/board/MiniBoard';
import { MoveNav } from '@/components/board/MoveList';
import { CoachText } from '@/components/coach/CoachText';
import { PAGE_COLOR } from '@/components/layout/icons';
import { colorWash, Ring } from '@/components/openings/parts';
import { Solver, type SolverTask } from '@/components/tactics/Solver';
import { Button, Card, Chip, cx, IconButton, PageTitle, ProgressBar, Segmented } from '@/components/ui';
import { STRATEGY_LESSONS, type StrategyLesson } from '@/data/strategy';
import { sideOf, tryMove } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { useBoardKeys } from '@/lib/hooks';
import { useTrainingTimer } from '@/lib/session';
import { playSound, soundForSan } from '@/lib/soundManager';
import { nextStrategy, recordStrategy, strategyDemoOf, strategyDoneCount, strategyFor, useStrategyProgress } from '@/lib/strategy';
import type { PlayPreset } from './PlayPage';

const COLOR = PAGE_COLOR.strategy;
const TIER_LABEL: Record<1 | 2 | 3, { name: string; range: string; color: string }> = {
  1: { name: 'أساسيات وسط المباراة', range: '1000–1500', color: '#81b64c' },
  2: { name: 'الخطط والهيكل الاستراتيجي', range: '1500–2000', color: '#2fb5a3' },
  3: { name: 'عمق الاستراتيجية', range: '1600–2200', color: '#a48be0' },
};

export default function StrategyPage() {
  const { lessonId } = useParams();
  const lesson = strategyFor(lessonId);
  if (lesson) return <LessonView key={lesson.id} lesson={lesson} />;
  return lessonId ? <Navigate to="/strategy" replace /> : <Shelf />;
}

function Shelf() {
  const navigate = useNavigate();
  const progress = useStrategyProgress();
  const done = strategyDoneCount(progress);
  const next = nextStrategy(progress);
  const shown = next ?? STRATEGY_LESSONS[0];
  const demo = strategyDemoOf(shown);

  return (
    <div className="mx-auto w-full max-w-6xl p-4 lg:p-6">
      <PageTitle title="الاستراتيجية ووسط المباراة" subtitle="كيف تضع خطة بعد الافتتاح: الهجوم، كسر البيادق، المربعات القوية، الوقاية، وتحويل الأفضلية" />

      <section className="card relative overflow-hidden" style={colorWash(COLOR, 30)}>
        <div className="flex items-stretch gap-4 p-4 sm:gap-5 lg:p-5">
          <MiniBoard fen={demo.fens[0]} orientation={sideOf(shown.demo.side)} className="w-28 shrink-0 self-start rounded-xl shadow-xl ring-1 ring-black/40 sm:w-44 lg:w-52" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: COLOR }}>
              <Compass size={17} aria-hidden /> {next ? (done ? 'المبدأ التالي' : 'ابدأ من هنا') : 'أنهيت كل المبادئ'}
            </span>
            <h2 className="mt-1 text-xl leading-snug font-black sm:text-3xl">{shown.title}</h2>
            <p className="mt-1 text-[15px] leading-relaxed text-soft sm:text-lg">
              <CoachText text={shown.summary} />
            </p>
            <div className="mt-auto hidden pt-3 sm:block">
              <Button variant="primary" size="lg" icon={Play} onClick={() => navigate(`/strategy/${shown.id}`)}>
                {next ? 'ابدأ الدرس' : 'راجع الدرس'}
              </Button>
            </div>
          </div>
          <div className="hidden flex-col items-center justify-center gap-2 border-s border-white/8 ps-5 lg:flex">
            <Ring value={done / STRATEGY_LESSONS.length} size={116} stroke={10} color={COLOR} label={`أتممت ${done} من ${STRATEGY_LESSONS.length}`}>
              <span className="num block text-3xl font-black">{done}</span>
              <span className="mt-1 block text-xs text-mute">من {STRATEGY_LESSONS.length} دروس</span>
            </Ring>
          </div>
        </div>
        <div className="px-4 pb-4 sm:hidden">
          <Button variant="primary" size="lg" block icon={Play} onClick={() => navigate(`/strategy/${shown.id}`)}>
            {next ? 'ابدأ الدرس' : 'راجع الدرس'}
          </Button>
        </div>
      </section>

      {([1, 2, 3] as const).map((tier) => {
        const items = STRATEGY_LESSONS.filter((l) => l.tier === tier);
        const info = TIER_LABEL[tier];
        return (
          <section key={tier} className="mt-6">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="size-3 rounded-full" style={{ background: info.color }} aria-hidden />
              <h2 className="text-lg font-extrabold">{info.name}</h2>
              <bdi dir="ltr" className="num text-sm font-bold text-mute">
                {info.range}
              </bdi>
            </div>
            <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((l) => {
                const passed = Boolean(progress.get(l.id));
                return (
                  <li key={l.id}>
                    <Link
                      to={`/strategy/${l.id}`}
                      className={cx(
                        'card group flex h-full gap-3.5 p-3 transition-[transform,background-color] duration-150 hover:-translate-y-0.5 hover:bg-card-hi active:translate-y-0',
                        next?.id === l.id && 'ring-1 ring-gold/45',
                      )}
                    >
                      <MiniBoard fen={l.demo.fen} orientation={sideOf(l.demo.side)} className="w-22 shrink-0 self-start rounded-lg shadow-lg ring-1 ring-black/40" />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex items-start gap-2">
                          <h3 className="min-w-0 flex-1 leading-snug font-extrabold">{l.title}</h3>
                          {passed ? (
                            <Chip tone="brand" className="shrink-0">
                              <Check size={13} aria-hidden /> تم
                            </Chip>
                          ) : (
                            <Chip className="shrink-0">
                              <bdi dir="ltr" className="num">
                                {l.range}
                              </bdi>
                            </Chip>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-3 text-sm leading-snug text-mute">
                          <CoachText text={l.summary} />
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

type Mode = 'idea' | 'quiz' | 'spar';

function RulesList({ lesson }: { lesson: StrategyLesson }) {
  return (
    <>
      <ol className="space-y-2 text-[15px] leading-relaxed">
        {lesson.rules.map((r, i) => (
          <li key={i} className="flex gap-2.5">
            <span className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand/20 text-sm font-extrabold text-brand-hi">{i + 1}</span>
            <span>
              <CoachText text={r} />
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 flex gap-2 rounded-lg bg-danger/18 px-3 py-2 text-sm leading-relaxed">
        <TriangleAlert size={18} className="mt-0.5 shrink-0 text-danger-hi" aria-hidden />
        <span>
          <CoachText text={lesson.trap} />
        </span>
      </p>
    </>
  );
}

function LessonView({ lesson }: { lesson: StrategyLesson }) {
  const navigate = useNavigate();
  const demoBoard = useRef<ChessBoardHandle>(null);
  const [mode, setMode] = useState<Mode>('idea');
  const [step, setStep] = useState(0);
  const [browsing, setBrowsing] = useState(false);
  const [nope, setNope] = useState(false);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizKey, setQuizKey] = useState(0);
  const [passedAny, setPassedAny] = useState(false);

  const demo = useMemo(() => strategyDemoOf(lesson), [lesson]);
  const quizzes = useMemo(() => [lesson.quiz, ...(lesson.extraQuizzes ?? [])], [lesson]);
  const currentQuiz = quizzes[Math.min(quizIdx, quizzes.length - 1)];
  const nextIdx = STRATEGY_LESSONS.findIndex((l) => l.id === lesson.id) + 1;
  const nextL = STRATEGY_LESSONS[nextIdx];
  useTrainingTimer('strategy');

  const atEnd = step >= demo.steps.length;
  const mine = !atEnd && step % 2 === 0;

  /* Auto-play the opponent's demo reply when the user played their own move on the board. */
  useEffect(() => {
    if (mode !== 'idea' || atEnd || mine || browsing) return;
    const timer = setTimeout(() => {
      playSound(soundForSan(demo.steps[step].san));
      setStep((s) => Math.min(demo.steps.length, s + 1));
    }, 680);
    return () => clearTimeout(timer);
  }, [mode, step, atEnd, mine, browsing, demo]);

  const go = (next: number) => {
    const clamped = Math.max(0, Math.min(demo.steps.length, next));
    setBrowsing(true);
    setNope(false);
    if (clamped > step && demo.steps[clamped - 1]) playSound(soundForSan(demo.steps[clamped - 1].san));
    setStep(clamped);
  };

  useBoardKeys({ prev: () => go(step - 1), next: () => go(step + 1), first: () => go(0), last: () => go(demo.steps.length) }, mode === 'idea');

  const onDemoMove = (m: BoardMove) => {
    if (!mine) return demoBoard.current?.reset();
    const played = tryMove(new Chess(demo.fens[step]), m);
    if (played?.san === demo.steps[step].san) {
      playSound(soundForSan(played.san));
      haptic('move');
      setNope(false);
      setBrowsing(false);
      setStep(step + 1);
      return;
    }
    playSound('illegal');
    setNope(true);
    demoBoard.current?.reset();
  };

  const launchSparring = () => {
    const preset: PlayPreset = {
      kind: 'position',
      title: lesson.sparring.title,
      playerColor: lesson.sparring.side,
      startFen: lesson.sparring.fen,
      autoStart: true,
      goalCard: {
        badge: 'تطبيق استراتيجي',
        title: lesson.title,
        goals: [lesson.sparring.goal, ...lesson.rules],
      },
    };
    navigate('/play', { state: { preset } });
  };

  const title = (
    <div className="flex items-center gap-1">
      <IconButton icon={ChevronRight} label="كل دروس الاستراتيجية" onClick={() => navigate('/strategy')} className="-ms-2" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate leading-tight font-extrabold">{lesson.title}</h1>
        <p className="truncate text-sm text-mute">
          <bdi dir="ltr">{lesson.en}</bdi> · <bdi dir="ltr" className="num">{lesson.range}</bdi>
        </p>
      </div>
    </div>
  );

  const tabs = (
    <Segmented<Mode>
      label="مرحلة الدرس"
      value={mode}
      onChange={(nextMode) => {
        setMode(nextMode);
        if (nextMode === 'idea') setNope(false);
      }}
      options={[
        { value: 'idea', label: '1. المثال' },
        { value: 'quiz', label: quizzes.length > 1 ? `2. الاختبار (${quizzes.length})` : '2. الاختبار' },
        { value: 'spar', label: '3. ضد البوت' },
      ]}
    />
  );

  const quizTask = useMemo<SolverTask>(
    () => ({
      key: `${lesson.id}:${quizIdx}:${quizKey}`,
      fen: currentQuiz.fen,
      solution: [...currentQuiz.solution],
      accept: currentQuiz.accept ? [...currentQuiz.accept] : undefined,
      motifs: ['positional'],
      heading: (
        <div className="flex w-full items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles size={16} className="text-gold" aria-hidden />
            <span>اختبار الفهم الاستراتيجي</span>
          </span>
          {quizzes.length > 1 && (
            <span className="num rounded-md bg-white/10 px-2 py-0.5 text-xs font-extrabold text-soft">
              {quizIdx + 1} / {quizzes.length}
            </span>
          )}
        </div>
      ),
      prompt: currentQuiz.prompt,
      explanation: currentQuiz.why,
      hint: lesson.rules[Math.min(quizIdx, lesson.rules.length - 1)] ?? lesson.rules[0],
    }),
    [lesson, currentQuiz, quizIdx, quizKey, quizzes.length],
  );

  /* Stage 2: Focused strategic quizzes (zero conflicting sparring text from a different board!). */
  if (mode === 'quiz') {
    const moreQuizzes = quizIdx < quizzes.length - 1;
    return (
      <Solver
        key={quizTask.key}
        task={quizTask}
        antiGuess={false}
        lessonLinks={false}
        title={
          <div className="space-y-2">
            {title}
            {tabs}
          </div>
        }
        nextLabel={moreQuizzes ? `السؤال التالي (${quizIdx + 2} من ${quizzes.length})` : 'انتقل للتطبيق ضد البوت'}
        onResult={(r) => {
          const ok = passedAny || r.score > 0;
          if (r.score > 0) setPassedAny(true);
          if (!moreQuizzes && ok) void recordStrategy(lesson.id, true);
          else if (quizzes.length === 1 && r.score > 0) void recordStrategy(lesson.id, true);
        }}
        onNext={() => {
          if (moreQuizzes) {
            setQuizIdx((i) => i + 1);
            setQuizKey(0);
          } else {
            setMode('spar');
          }
        }}
        extra={
          <div className="space-y-3">
            {quizzes.length > 1 && (
              <Card>
                <div className="mb-2 flex items-center justify-between text-xs font-bold text-mute">
                  <span>تقدّمك في اختبار هذا الدرس</span>
                  <span className="num">
                    سؤال {quizIdx + 1} من {quizzes.length}
                  </span>
                </div>
                <ProgressBar value={(quizIdx + 1) / quizzes.length} />
              </Card>
            )}
            <Card>
              <details>
                <summary className="flex cursor-pointer items-center gap-2 text-sm font-extrabold text-soft hover:text-ink">
                  <Lightbulb size={16} className="text-gold" aria-hidden />
                  <span>تذكير بقواعد «{lesson.title}»</span>
                </summary>
                <div className="mt-3">
                  <RulesList lesson={lesson} />
                </div>
              </details>
              <div className="mt-3 flex flex-wrap gap-2 border-t border-white/6 pt-3">
                <Button size="sm" icon={RotateCcw} onClick={() => setQuizKey((k) => k + 1)}>
                  أعد هذا السؤال
                </Button>
                <Button size="sm" variant="ghost" icon={Bot} className="ms-auto" onClick={() => setMode('spar')}>
                  التدريب ضد البوت
                </Button>
              </div>
            </Card>
          </div>
        }
      />
    );
  }

  /* Stage 3: Dedicated sparring preview — board and goal match 100%! */
  if (mode === 'spar') {
    return (
      <BoardLayout
        phoneTop={
          <div className="space-y-2">
            {title}
            {tabs}
          </div>
        }
        board={<ChessBoard fen={lesson.sparring.fen} orientation={sideOf(lesson.sparring.side)} />}
        side={
          <div className="space-y-3">
            <div className="hidden space-y-2 lg:block">
              {title}
              {tabs}
            </div>
            <Card>
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand-hi">
                <Bot size={15} aria-hidden /> تطبيق عملي في وسط المباراة
              </span>
              <h2 className="mt-1 text-lg font-black">{lesson.sparring.title}</h2>
              <p className="mt-1.5 text-[15px] leading-relaxed text-soft">
                <CoachText text={lesson.sparring.goal} />
              </p>
              <Button variant="primary" size="lg" block icon={Play} className="mt-4" onClick={launchSparring}>
                ابدأ المباراة ضد البوت الآن
              </Button>
              {nextL && (
                <Button block variant="soft" icon={ArrowLeft} className="mt-2" onClick={() => navigate(`/strategy/${nextL.id}`)}>
                  الدرس التالي: {nextL.title}
                </Button>
              )}
            </Card>
            <Card title="تذكّر أثناء اللعب" icon={Lightbulb}>
              <RulesList lesson={lesson} />
            </Card>
          </div>
        }
      />
    );
  }

  /* Stage 1: Interactive guided walkthrough — drag the highlighted move OR step with buttons. */
  const nextStep = !atEnd ? demo.steps[step] : null;
  const arrows: BoardArrow[] = atEnd
    ? []
    : mine && nextStep
      ? [
          { from: nextStep.from, to: nextStep.to, color: 'green' },
          ...(step === 0
            ? (lesson.demo.arrows ?? [])
                .filter(([from, to]) => !(from === nextStep.from && to === nextStep.to))
                .map(([from, to, color]) => ({ from, to: to ?? undefined, color }))
            : []),
        ]
      : browsing && nextStep
        ? [{ from: nextStep.from, to: nextStep.to, color: 'blue' }]
        : [];
  const last = step > 0 ? demo.steps[step - 1] : null;
  const opponentRecap = step > 0 && mine ? lesson.demo.says[step - 1] : null;

  return (
    <BoardLayout
      phoneTop={
        <div className="space-y-2">
          {title}
          {tabs}
        </div>
      }
      board={
        <ChessBoard
          ref={demoBoard}
          fen={demo.fens[step]}
          orientation={sideOf(lesson.demo.side)}
          lastMove={last ? [last.from, last.to] : null}
          movable={mine ? sideOf(lesson.demo.side) : null}
          onMove={onDemoMove}
          arrows={arrows}
        />
      }
      toolbar={
        <div className="flex items-center justify-between">
          <MoveNav current={step} total={demo.steps.length} onSelect={go} />
          <span className="num text-xs font-bold text-mute">
            {step}/{demo.steps.length}
          </span>
        </div>
      }
      side={
        <div className="space-y-3">
          <div className="hidden space-y-2 lg:block">
            {title}
            {tabs}
          </div>

          <Card>
            <div className="flex items-start gap-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/20 text-brand-hi">
                <Eye size={20} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold text-mute">
                  <CoachText
                    text={
                      atEnd
                        ? `اكتمل المثال (${last?.san ? `{{${last.san}}}` : ''})`
                        : mine && nextStep
                          ? `العب {{${nextStep.san}}} على الرقعة`
                          : browsing && nextStep
                            ? `نقلة الخصم: {{${nextStep.san}}}`
                            : 'الخصم يرد…'
                    }
                  />
                </h2>
                {opponentRecap && last && (
                  <p className="mt-1 text-xs leading-relaxed text-mute">
                    <CoachText text={`رد الخصم {{${last.san}}}: ${opponentRecap}`} />
                  </p>
                )}
                <p className="mt-1 text-[15px] leading-relaxed font-semibold">
                  <CoachText
                    text={
                      atEnd
                        ? (lesson.demo.says[demo.steps.length - 1] ?? lesson.summary)
                        : (lesson.demo.says[step] ?? lesson.summary)
                    }
                  />
                </p>
                {nope && (
                  <p className="mt-1.5 text-sm font-bold text-gold">
                    اتبع السهم الأخضر على الرقعة لتطبيق الخطة (أو جرّب بحرية في «3. ضد البوت»).
                  </p>
                )}
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              {!atEnd ? (
                <Button
                  variant="primary"
                  className="flex-1"
                  icon={ChevronLeft}
                  onClick={() => {
                    setBrowsing(false);
                    setNope(false);
                    if (demo.steps[step]) playSound(soundForSan(demo.steps[step].san));
                    setStep((s) => Math.min(demo.steps.length, s + 1));
                  }}
                >
                  {mine && nextStep ? `نفّذ ${nextStep.san} تلقائيًا` : 'النقلة التالية'}
                </Button>
              ) : (
                <Button variant="primary" className="flex-1" icon={ArrowLeft} onClick={() => setMode('quiz')}>
                  انتقل إلى الاختبار ({quizzes.length})
                </Button>
              )}
              {step > 0 && <IconButton icon={RotateCcw} label="من البداية" onClick={() => go(0)} className="bg-raised" />}
            </div>
          </Card>

          <Card title="كيف تطبقها على الرقعة؟" icon={Lightbulb}>
            <RulesList lesson={lesson} />
          </Card>
        </div>
      }
    />
  );
}
