import { ArrowLeft, Check, ChevronRight, Crown, GraduationCap, Puzzle as PuzzleIcon, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { MOTIF_AR, MOTIF_LESSON, type TacticMotif } from '@/coach/motifs';
import { MiniBoard } from '@/components/board/MiniBoard';
import { PAGE_COLOR } from '@/components/layout/icons';
import { LessonIdea } from '@/components/lessons/LessonIdea';
import { colorWash, Ring } from '@/components/openings/parts';
import type { SolverTask } from '@/components/tactics/Solver';
import { SolverRun } from '@/components/tactics/SolverRun';
import { Button, Chip, cx, IconButton, PageTitle, Spinner } from '@/components/ui';
import { LESSONS, type Lesson } from '@/data/lessons';
import { db, logProgress } from '@/db/dojoDb';
import { sideOf } from '@/lib/chessUtils';
import { demoOf, LESSON_LENGTH, LESSON_PASS, lessonFor, lessonsDone, nextLesson, practiceSet, recordLesson, useLessonProgress } from '@/lib/lessons';
import { loadPuzzles, type Puzzle } from '@/lib/puzzles';
import { useSession, useTrainingTimer } from '@/lib/session';
import { getProfile } from '@/lib/settings';

const COLOR = PAGE_COLOR.lessons;

/** /lessons is the shelf, /lessons/fork is one lesson: the idea, six puzzles, the result. */
export default function LessonsPage() {
  const { motif } = useParams();
  const lesson = lessonFor(motif);
  if (lesson) return <LessonFlow key={lesson.motif} lesson={lesson} />;
  return motif ? <Navigate to="/lessons" replace /> : <Shelf />;
}

/* ------------------------------------------------------------------ */

function LessonChip({ score }: { score: number | undefined }) {
  if (score === undefined) return <Chip className="shrink-0">جديد</Chip>;
  if (score >= LESSON_LENGTH)
    return (
      <Chip tone="gold" className="shrink-0">
        <Crown size={13} aria-hidden /> كاملة
      </Chip>
    );
  const passed = score >= LESSON_PASS;
  return (
    <Chip tone={passed ? 'brand' : 'plain'} className="shrink-0">
      {passed && <Check size={13} aria-hidden />}
      <bdi className="num">
        {score}/{LESSON_LENGTH}
      </bdi>
    </Chip>
  );
}

function Shelf() {
  const navigate = useNavigate();
  const progress = useLessonProgress();
  const done = lessonsDone(progress);
  const next = nextLesson(progress);
  const shown = next ?? LESSONS[LESSONS.length - 1];
  const demo = demoOf(shown);
  return (
    <div className="mx-auto w-full max-w-6xl p-4 lg:p-6">
      <PageTitle title="دروس التكتيك" subtitle="افهم الفكرة، العبها، ثم حل ستة ألغاز عليها" />
      <section className="card relative overflow-hidden" style={colorWash(COLOR, 30)}>
        <div className="flex items-stretch gap-4 p-4 sm:gap-5 lg:p-5">
          <MiniBoard fen={demo.fens[0]} orientation={sideOf(demo.side)} className="w-28 shrink-0 self-start rounded-xl shadow-xl ring-1 ring-black/40 sm:w-44 lg:w-52" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: COLOR }}>
              <GraduationCap size={17} aria-hidden /> {next ? (done ? 'الدرس التالي' : 'ابدأ من هنا') : 'أنهيت كل الدروس'}
            </span>
            <h2 className="mt-1 text-xl leading-snug font-black sm:text-3xl">{next ? MOTIF_AR[next.motif] : 'ارجع لأي فكرة وقتما تشاء'}</h2>
            <p className="mt-1 text-[15px] leading-relaxed text-soft sm:text-lg">{next ? next.what : 'كل مرة تأتيك ألغاز جديدة على نفس الفكرة.'}</p>
            {next && (
              <Button variant="primary" size="lg" icon={GraduationCap} className="mt-auto hidden self-start sm:inline-flex" onClick={() => navigate(`/lessons/${next.motif}`)}>
                ابدأ الدرس
              </Button>
            )}
          </div>
          <div className="hidden flex-col items-center justify-center gap-2 border-s border-white/8 ps-5 lg:flex">
            <Ring value={done / LESSONS.length} size={116} stroke={10} color={COLOR} label={`نجحت في ${done} من ${LESSONS.length}`}>
              <span className="num block text-3xl font-black">{done}</span>
              <span className="mt-1 block text-xs text-mute">من {countNoun(LESSONS.length, 'درس', 'درسين', 'دروس', 'درسًا')}</span>
            </Ring>
          </div>
        </div>
        {next && (
          <div className="px-4 pb-4 sm:hidden">
            <Button variant="primary" size="lg" block icon={GraduationCap} onClick={() => navigate(`/lessons/${next.motif}`)}>
              ابدأ الدرس
            </Button>
          </div>
        )}
        <div className="flex items-center gap-3 border-t border-white/7 px-4 py-2.5 lg:hidden">
          <span className="text-sm text-soft">
            نجحت في <b className="num text-ink">{done}</b> من {countNoun(LESSONS.length, 'درس', 'درسين', 'دروس', 'درسًا')}
          </span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/35">
            <span className="block h-full rounded-full" style={{ width: `${(done / LESSONS.length) * 100}%`, background: COLOR }} />
          </span>
        </div>
      </section>

      <ol className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {LESSONS.map((l, i) => {
          const d = demoOf(l);
          const score = progress.get(l.motif);
          return (
            <li key={l.motif}>
              <Link to={`/lessons/${l.motif}`} className={cx('card group flex h-full gap-3.5 p-3 transition-[transform,background-color] duration-150 hover:-translate-y-0.5 hover:bg-card-hi active:translate-y-0', next?.motif === l.motif && 'ring-1 ring-gold/45')}>
                <MiniBoard fen={d.fens[0]} orientation={sideOf(d.side)} className="w-20 shrink-0 self-start rounded-lg shadow-lg ring-1 ring-black/40 sm:w-24" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <h3 className="min-w-0 flex-1 leading-snug font-extrabold">
                      <span className="num text-mute">{i + 1}.</span> {MOTIF_AR[l.motif]}
                    </h3>
                    <LessonChip score={score} />
                  </div>
                  <p className="mt-1 line-clamp-3 text-sm leading-snug text-mute">{l.what}</p>
                </div>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------------ */

const taskFrom = (puzzle: Puzzle, motif: TacticMotif, at: number, total: number): SolverTask => ({
  key: `${puzzle.id}:${at}:${Date.now()}`,
  fen: puzzle.fen,
  setup: puzzle.moves[0],
  solution: puzzle.moves.slice(1),
  motifs: [motif],
  heading: (
    <>
      <span>{MOTIF_AR[motif]}</span>
      <bdi dir="ltr" className="num font-bold">
        {at + 1}/{total}
      </bdi>
    </>
  ),
  prompt: `هنا ${MOTIF_AR[motif]}. ابحث عنها واحسب رد الخصم.`,
});

type Stage = 'idea' | 'practice' | 'result';

function LessonFlow({ lesson }: { lesson: Lesson }) {
  const navigate = useNavigate();
  const { motif } = lesson;
  const [stage, setStage] = useState<Stage>('idea');
  const [round, setRound] = useState(0);
  const [set, setSet] = useState<Puzzle[] | null>(null);
  const [scores, setScores] = useState<number[]>([]);
  useTrainingTimer('tactics');

  useEffect(() => {
    let live = true;
    void Promise.all([loadPuzzles(), db.progressRecords.where('kind').equals('puzzle').reverse().sortBy('at')]).then(([list, rows]) => {
      if (live) setSet(practiceSet(list, motif, getProfile().tacticsRating, new Set(rows.slice(0, 400).map((r) => r.ref ?? ''))));
    });
    return () => {
      live = false;
    };
  }, [motif, round]);
  const tasks = useMemo(() => set?.map((p, i) => taskFrom(p, motif, i, set.length)) ?? null, [set, motif]);

  const number = LESSONS.indexOf(lesson) + 1;
  const title = (
    <div className="flex items-center gap-1">
      <IconButton icon={ChevronRight} label="كل الدروس" onClick={() => navigate('/lessons')} className="-ms-2" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate leading-tight font-extrabold">{MOTIF_AR[motif]}</h1>
        <p className="truncate text-sm text-mute">
          الدرس <bdi className="num">{number}</bdi> من {LESSONS.length}
        </p>
      </div>
    </div>
  );

  if (stage === 'idea') return <LessonIdea lesson={lesson} title={title} onPractice={() => setStage('practice')} />;
  if (stage === 'practice')
    return tasks ? (
      <SolverRun
        key={round}
        tasks={tasks}
        title={title}
        note={`تنجح إذا حللت ${LESSON_PASS} من ${LESSON_LENGTH} من أول مرة وبدون تلميح.`}
        onResult={(i, result) => {
          const puzzle = set![i];
          void logProgress({ kind: 'puzzle', ref: puzzle.id, score: result.score, motif, data: { rating: puzzle.rating, lesson: true } });
        }}
        onDone={(all) => {
          setScores(all);
          void recordLesson(motif, all.filter((s) => s === 1).length);
          setStage('result');
        }}
      />
    ) : (
      <Spinner />
    );
  return (
    <LessonResult
      lesson={lesson}
      scores={scores}
      onAgain={() => {
        setSet(null);
        setRound((r) => r + 1);
        setStage('practice');
      }}
      onIdea={() => {
        setSet(null);
        setRound((r) => r + 1);
        setStage('idea');
      }}
    />
  );
}

function LessonResult({ lesson, scores, onAgain, onIdea }: { lesson: Lesson; scores: number[]; onAgain: () => void; onIdea: () => void }) {
  const navigate = useNavigate();
  const progress = useLessonProgress();
  const right = scores.filter((s) => s === 1).length;
  const passed = right >= LESSON_PASS;
  const next = nextLesson(progress);
  const follow = next && next.motif !== lesson.motif ? next : null;
  // Inside the daily session one new idea is enough: the puzzles of the same step come next.
  const { running, log } = useSession();
  const inPlan = running && log?.blocks[log.current]?.kind === 'tactics';
  const puzzles = () => navigate('/tactics?daily=1');
  return (
    <div className="mx-auto w-full max-w-xl p-4 lg:p-6">
      <section className="card p-5 text-center">
        <div className="flex justify-center">
          <Ring value={right / scores.length} size={132} stroke={11} color={passed ? 'var(--color-brand)' : 'var(--color-gold)'} label={`${right} من ${scores.length}`}>
            <span className="num block text-3xl font-black">
              {right}/{scores.length}
            </span>
          </Ring>
        </div>
        <h1 className="mt-3 text-xl font-extrabold">{right === scores.length ? 'كاملة! الفكرة صارت لك' : passed ? `نجحت في درس ${MOTIF_AR[lesson.motif]}` : 'قريب. جولة أخرى وتثبت'}</h1>
        <p className="mt-1 leading-relaxed text-soft">{MOTIF_LESSON[lesson.motif]}</p>
        {right < scores.length && <p className="mt-1 text-sm text-mute">الألغاز التي أخطأت فيها تعود إليك غدًا في صفحة التكتيك.</p>}
        <div className="mt-5 space-y-2.5">
          {passed && inPlan ? (
            <Button variant="primary" size="lg" block icon={ArrowLeft} onClick={puzzles}>
              أكمل بألغاز اليوم
            </Button>
          ) : passed && follow ? (
            <Button variant="primary" size="lg" block icon={ArrowLeft} onClick={() => navigate(`/lessons/${follow.motif}`)}>
              الدرس التالي: {MOTIF_AR[follow.motif]}
            </Button>
          ) : (
            !passed && (
              <Button variant="primary" size="lg" block icon={RotateCcw} onClick={onAgain}>
                ستة ألغاز جديدة
              </Button>
            )
          )}
          <div className="flex gap-2.5">
            {passed ? (
              <Button block icon={RotateCcw} onClick={onAgain}>
                أعد التدريب
              </Button>
            ) : (
              <Button block icon={GraduationCap} onClick={onIdea}>
                راجع الفكرة
              </Button>
            )}
            {!(passed && inPlan) && (
              <Button block icon={PuzzleIcon} onClick={puzzles}>
                ألغاز متنوعة
              </Button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
