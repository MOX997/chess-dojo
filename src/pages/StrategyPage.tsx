import { ArrowLeft, Bot, Check, ChevronLeft, ChevronRight, Compass, Eye, Lightbulb, Play, RotateCcw, Sparkles, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow } from '@/components/board/ChessBoard';
import { MiniBoard } from '@/components/board/MiniBoard';
import { MoveNav } from '@/components/board/MoveList';
import { CoachText } from '@/components/coach/CoachText';
import { PAGE_COLOR } from '@/components/layout/icons';
import { colorWash, Ring } from '@/components/openings/parts';
import { Solver, type SolverTask } from '@/components/tactics/Solver';
import { Button, Card, Chip, cx, IconButton, PageTitle, Segmented } from '@/components/ui';
import { STRATEGY_LESSONS, type StrategyLesson } from '@/data/strategy';
import { sideOf } from '@/lib/chessUtils';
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
      <PageTitle title="الاستراتيجية ووسط المباراة" subtitle="كيف تضع خطة بعد الافتتاح: كسر البيادق، المربعات القوية، الوقاية، وتحويل الأفضلية" />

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

type Mode = 'idea' | 'quiz';

function LessonView({ lesson }: { lesson: StrategyLesson }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('idea');
  const [step, setStep] = useState(0);
  const [quizKey, setQuizKey] = useState(0);
  const demo = useMemo(() => strategyDemoOf(lesson), [lesson]);
  useTrainingTimer('strategy');

  const go = (next: number) => {
    const clamped = Math.max(0, Math.min(demo.steps.length, next));
    if (clamped > step && demo.steps[clamped - 1]) playSound(soundForSan(demo.steps[clamped - 1].san));
    setStep(clamped);
  };

  useBoardKeys({ prev: () => go(step - 1), next: () => go(step + 1), first: () => go(0), last: () => go(demo.steps.length) }, mode === 'idea');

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
      onChange={setMode}
      options={[
        { value: 'idea', label: '1. الفكرة والمثال' },
        { value: 'quiz', label: '2. اختبر فهمك' },
      ]}
    />
  );

  const quizTask = useMemo<SolverTask>(
    () => ({
      key: `${lesson.id}:${quizKey}`,
      fen: lesson.quiz.fen,
      solution: [...lesson.quiz.solution],
      accept: lesson.quiz.accept ? [...lesson.quiz.accept] : undefined,
      motifs: ['positional'],
      heading: (
        <>
          <Sparkles size={16} className="text-gold" aria-hidden />
          <span>اختبار الفهم الاستراتيجي</span>
        </>
      ),
      prompt: lesson.quiz.prompt,
      explanation: lesson.quiz.why,
      hint: lesson.rules[0],
    }),
    [lesson, quizKey],
  );

  if (mode === 'quiz') {
    const nextIdx = STRATEGY_LESSONS.findIndex((l) => l.id === lesson.id) + 1;
    const nextL = STRATEGY_LESSONS[nextIdx];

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
        nextLabel={nextL ? `الدرس التالي: ${nextL.title}` : 'كل دروس الاستراتيجية'}
        onResult={(r) => {
          if (r.score > 0) void recordStrategy(lesson.id, true);
        }}
        onNext={() => (nextL ? navigate(`/strategy/${nextL.id}`) : navigate('/strategy'))}
        extra={
          <Card>
            <h3 className="font-extrabold">طبّق الخطة في مباراة حقيقية</h3>
            <p className="mt-1 text-sm leading-relaxed text-soft">
              <CoachText text={lesson.sparring.goal} />
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="primary" icon={Bot} className="flex-1" onClick={launchSparring}>
                طبّق الموقف ضد البوت
              </Button>
              <Button icon={RotateCcw} onClick={() => setQuizKey((k) => k + 1)}>
                أعد السؤال
              </Button>
            </div>
          </Card>
        }
      />
    );
  }

  const arrows: BoardArrow[] =
    step === 0
      ? (lesson.demo.arrows ?? []).map(([from, to, color]) => ({ from, to: to ?? undefined, color }))
      : step < demo.steps.length
        ? [{ from: demo.steps[step].from, to: demo.steps[step].to, color: 'green' }]
        : [];
  const last = step > 0 ? demo.steps[step - 1] : null;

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
          fen={demo.fens[step]}
          orientation={sideOf(lesson.demo.side)}
          lastMove={last ? [last.from, last.to] : null}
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
                <h2 className="text-sm font-bold text-mute">{step === 0 ? 'شاهد الخطة خطوة بخطوة' : `النقلة ${step}: ${last?.san ?? ''}`}</h2>
                <p className="mt-1 text-[15px] leading-relaxed font-semibold">
                  <CoachText text={step === 0 ? lesson.summary : (lesson.demo.says[step - 1] ?? lesson.summary)} />
                </p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              {step < demo.steps.length ? (
                <Button variant="primary" className="flex-1" icon={ChevronLeft} onClick={() => go(step + 1)}>
                  النقلة التالية في المثال
                </Button>
              ) : (
                <Button variant="primary" className="flex-1" icon={ArrowLeft} onClick={() => setMode('quiz')}>
                  انتقل إلى الاختبار
                </Button>
              )}
              {step > 0 && <IconButton icon={RotateCcw} label="من البداية" onClick={() => go(0)} className="bg-raised" />}
            </div>
          </Card>

          <Card title="كيف تطبقها على الرقعة؟" icon={Lightbulb}>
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
          </Card>

          <Card>
            <h3 className="font-extrabold">تدريب عملي ضد البوت</h3>
            <p className="mt-1 text-sm text-soft">
              <CoachText text={lesson.sparring.goal} />
            </p>
            <Button block icon={Bot} className="mt-3" onClick={launchSparring}>
              طبّق هذا الموقف ضد البوت
            </Button>
          </Card>
        </div>
      }
    />
  );
}
