import { ArrowLeft, Check, CircleCheck, CircleX, Eye, Flame, Play, RefreshCw, RotateCcw, Timer } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { BoardLayout, showBoard } from '@/components/board/BoardLayout';
import { ChessBoard, type SquareMark } from '@/components/board/ChessBoard';
import { MoveNav } from '@/components/board/MoveList';
import { Solver, type SolverResult, type SolverTask } from '@/components/tactics/Solver';
import { Button, Card, Chip, cx, PageTitle, ProgressBar, Segmented, Spinner, Stat } from '@/components/ui';
import { logProgress } from '@/db/dojoDb';
import {
  advanceWoodpecker,
  buildVisualizationTask,
  calculationDepth,
  createWoodpeckerSet,
  pickVisualizationTask,
  readWoodpecker,
  saveWoodpecker,
  solvesVisualization,
  pickCandidatePuzzle,
  withKnownPuzzles,
  type VisualizationTask,
  type WoodpeckerState,
} from '@/lib/calculation';
import { sideOf, type Square } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { loadPuzzles, type Puzzle } from '@/lib/puzzles';
import { formatMinutes, useTrainingTimer } from '@/lib/session';
import { useProfile } from '@/lib/settings';
import { playSound, soundForSan } from '@/lib/soundManager';

type Tab = 'visual' | 'candidates' | 'woodpecker';

const parseTab = (raw: string | null): Tab | null =>
  raw === 'candidates' || raw === 'woodpecker' || raw === 'visual' ? raw : null;

export default function CalculationPage() {
  const [params] = useSearchParams();
  const urlTab = parseTab(params.get('tab'));
  const [tab, setTab] = useState<Tab>(urlTab ?? 'visual');
  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(null);
  useTrainingTimer('calculation');

  useEffect(() => {
    setTab(urlTab ?? 'visual');
  }, [urlTab]);

  useEffect(() => {
    let live = true;
    void loadPuzzles().then((list) => live && setPuzzles(list));
    return () => {
      live = false;
    };
  }, []);

  if (!puzzles) return <Spinner label="نجهّز تدريبات الحساب والتصوّر" />;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="p-2 lg:px-6 lg:pt-6 lg:pb-2">
        {/* On phones the header already says it, and the board needs the room. */}
        <div className="hidden lg:block">
          <PageTitle title="مدرّب الحساب والتصوّر" subtitle="ابنِ عضلة الحساب من 1000 حتى 2500: تصوّر ذهني، نقلات مرشّحة، ودورة نقّار الخشب" />
        </div>
        <Segmented<Tab>
          label="نوع تدريب الحساب"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'visual', label: 'التصوّر الذهني' },
            { value: 'candidates', label: 'نقلات مرشّحة' },
            { value: 'woodpecker', label: 'نقّار الخشب' },
          ]}
        />
      </div>
      {tab === 'visual' && <VisualizationDrill key={params.get('puzzle') ?? ''} puzzles={puzzles} />}
      {tab === 'candidates' && <CandidateCalculation key={`${params.get('focus') ?? ''}:${params.get('puzzle') ?? ''}`} puzzles={puzzles} />}
      {tab === 'woodpecker' && <WoodpeckerDrill puzzles={puzzles} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Blind-Ahead Visualization Drill                                 */
/* ------------------------------------------------------------------ */

function VisualizationDrill({ puzzles }: { puzzles: readonly Puzzle[] }) {
  const { tacticsRating, rating } = useProfile();
  const [params] = useSearchParams();
  const [depth, setDepth] = useState<2 | 4>(() => calculationDepth(rating));
  const [inputMode, setInputMode] = useState<'choices' | 'board'>('choices');
  const seen = useRef(new Set<string>());
  const [task, setTask] = useState<VisualizationTask | null>(() => {
    // The one shown on the home page comes first, then the choice is free.
    const shown = puzzles.find((p) => p.id === params.get('puzzle'));
    const first = (shown && buildVisualizationTask(shown, depth)) ?? pickVisualizationTask(puzzles, tacticsRating, seen.current, depth);
    if (first) seen.current.add(first.puzzle.id);
    return first;
  });
  const [pickedFrom, setPickedFrom] = useState<Square | null>(null);
  const [answered, setAnswered] = useState<{ ok: boolean; pickedUci: string } | null>(null);
  const [viewStep, setViewStep] = useState(0);
  const [stats, setStats] = useState({ total: 0, right: 0 });

  const nextTask = useCallback(
    (nextDepth: 2 | 4 = depth) => {
      const t = pickVisualizationTask(puzzles, tacticsRating, seen.current, nextDepth);
      if (t) seen.current.add(t.puzzle.id);
      setTask(t);
      setPickedFrom(null);
      setAnswered(null);
      setViewStep(0);
    },
    [depth, puzzles, tacticsRating],
  );

  const changeDepth = (d: 2 | 4) => {
    setDepth(d);
    nextTask(d);
  };

  const submitUci = (uci: string) => {
    if (!task || answered) return;
    const ok = solvesVisualization(task, uci);
    setAnswered({ ok, pickedUci: uci });
    setViewStep(task.fens.length - 1);
    setStats((s) => ({ total: s.total + 1, right: s.right + (ok ? 1 : 0) }));
    playSound(ok ? 'puzzleCorrect' : 'puzzleWrong');
    haptic(ok ? 'success' : 'error');
    void logProgress({ kind: 'calculation', ref: task.puzzle.id, score: ok ? 1 : 0, data: { mode: 'visual', depth } });
  };

  const onSquareTap = (sq: Square) => {
    if (!task || answered || inputMode !== 'board') return;
    if (!pickedFrom) {
      setPickedFrom(sq);
      playSound('premove');
      return;
    }
    if (pickedFrom === sq) {
      setPickedFrom(null);
      return;
    }
    const uci = `${pickedFrom}${sq}`;
    setPickedFrom(null);
    submitUci(uci);
  };

  const marks = useMemo<Record<string, SquareMark>>(() => {
    const out: Record<string, SquareMark> = {};
    if (pickedFrom && !answered) out[pickedFrom] = 'gold';
    if (answered && task) {
      out[task.answerUci.slice(2, 4)] = 'good';
      if (!answered.ok) out[answered.pickedUci.slice(2, 4)] = 'bad';
    }
    return out;
  }, [pickedFrom, answered, task]);

  if (!task) {
    return (
      <div className="p-4">
        <Card>
          <p className="text-soft">لم نعثر على لغز مناسب لهذا العمق. جرّب عمق «نقلة ورد».</p>
        </Card>
      </div>
    );
  }

  const shownFen = answered ? task.fens[Math.min(viewStep, task.fens.length - 1)] : task.shownFen;
  const shownLast: readonly [string, string] | null = !answered || viewStep === 0
    ? null
    : viewStep <= task.visualMoves.length
      ? [task.visualMoves[viewStep - 1].from, task.visualMoves[viewStep - 1].to]
      : [task.answerUci.slice(0, 2), task.answerUci.slice(2, 4)];

  return (
    <BoardLayout
      header
      board={
        <ChessBoard
          fen={shownFen}
          orientation={sideOf(task.side)}
          lastMove={shownLast}
          onSquareTap={inputMode === 'board' && !answered ? onSquareTap : undefined}
          marks={marks}
          arrows={
            answered && viewStep === task.visualMoves.length
              ? [{ from: task.answerUci.slice(0, 2), to: task.answerUci.slice(2, 4), color: 'green' }]
              : []
          }
          label="رقعة التصوّر الذهني"
        />
      }
      toolbar={
        answered ? (
          <div className="flex items-center justify-between">
            <MoveNav
              current={viewStep}
              total={task.fens.length - 1}
              onSelect={(n) => {
                setViewStep(n);
                if (n > 0 && n <= task.visualMoves.length) playSound(soundForSan(task.visualMoves[n - 1].san));
                else if (n === task.fens.length - 1) playSound(soundForSan(task.answerSan));
              }}
            />
            <span className="text-xs font-bold text-mute">تصفّح التسلسل الفعلي</span>
          </div>
        ) : (
          <div className="flex items-center justify-between px-2 py-1 text-sm font-bold text-soft">
            <span>الرقعة مجمّدة عن قصد — تخيّل النقلات في عقلك!</span>
            <Chip tone="gold">
              <bdi dir="ltr" className="num">
                {task.puzzle.rating}
              </bdi>
            </Chip>
          </div>
        )
      }
      side={
        <div className="space-y-3">
          {/* The question comes first: on a phone it has to fit under the board. */}
          <Card>
            <p className="mb-1.5 text-xs font-bold text-mute">تخيّل أن هذه النقلات لُعبت الآن من هذا الوضع:</p>
            <div dir="ltr" className="flex flex-wrap items-center gap-2 text-lg font-black">
              {task.visualMoves.map((m, i) => {
                const isWhiteMove = (task.side === 'w') === (i % 2 === 0);
                const prefix = isWhiteMove
                  ? `${Math.floor((i + (task.side === 'b' ? 1 : 0)) / 2) + 1}.`
                  : i === 0
                    ? '1...'
                    : '...';
                return (
                  <span key={i} className={cx('san rounded-lg px-2.5 py-1', i % 2 === 0 ? 'bg-brand/22 text-brand-hi' : 'bg-white/10 text-ink')}>
                    {prefix} {m.san}
                  </span>
                );
              })}
              <span className="rounded-lg border-2 border-dashed border-gold/60 px-2.5 py-1 text-gold">؟</span>
            </div>
            <p className="mt-2 text-sm text-soft">
              ما هي <b>نقلتك الحاسمة</b> ({task.side === 'w' ? 'للأبيض' : 'للأسود'}) بعد هذا التسلسل؟
            </p>

            {!answered &&
              (inputMode === 'choices' ? (
                <div dir="ltr" className="mt-3 grid grid-cols-2 gap-2">
                  {task.choices.map((c) => (
                    <Button key={c.uci} size="lg" className="san text-lg!" onClick={() => submitUci(c.uci)}>
                      {c.san}
                    </Button>
                  ))}
                </div>
              ) : (
                <p className="mt-3 rounded-lg bg-gold/14 px-3 py-2 text-center text-sm font-semibold">
                  {pickedFrom ? (
                    <>
                      اخترت المربع <bdi dir="ltr" className="san text-gold">{pickedFrom}</bdi>. الآن اضغط على المربع الهدف!
                    </>
                  ) : (
                    'اضغط على مربع القطعة (كما تتخيل مكانها الجديد)، ثم اضغط على المربع الهدف.'
                  )}
                </p>
              ))}

            {answered && (
              <div className="mt-3 space-y-3">
                <div className={cx('flex items-center gap-3 rounded-xl p-3', answered.ok ? 'bg-brand/18' : 'bg-danger/18')}>
                  {answered.ok ? <CircleCheck size={28} className="shrink-0 text-brand-hi" /> : <CircleX size={28} className="shrink-0 text-danger-hi" />}
                  <div className="min-w-0 flex-1">
                    <div className="font-extrabold">{answered.ok ? 'تصوّر ذهني دقيق!' : 'ليست هذه. راجع الصورة الذهنية'}</div>
                    <div className="text-sm text-soft">
                      النقلة الحاسمة: <bdi dir="ltr" className="san font-extrabold text-ink">{task.answerSan}</bdi>. الأسهم أسفل الرقعة تعرض التسلسل كاملًا.
                    </div>
                  </div>
                </div>
                <Button variant="primary" size="lg" block icon={ArrowLeft} onClick={() => nextTask()}>
                  الموقف التالي
                </Button>
              </div>
            )}
          </Card>

          <Card>
            <div className="space-y-2.5">
              <Segmented<2 | 4>
                label="عمق التصوّر"
                value={depth}
                onChange={changeDepth}
                options={[
                  { value: 2, label: 'نقلة ورد (1000–1800)' },
                  { value: 4, label: 'نقلتان وردان (1800+)' },
                ]}
              />
              <Segmented<'choices' | 'board'>
                label="طريقة الإجابة"
                value={inputMode}
                onChange={(m) => {
                  setInputMode(m);
                  setPickedFrom(null);
                  if (m === 'board') showBoard();
                }}
                options={[
                  { value: 'choices', label: 'اختيار من 4 نقلات' },
                  { value: 'board', label: 'اللعب على الرقعة' },
                ]}
              />
            </div>
          </Card>

          <Card>
            <div className="grid grid-cols-2 gap-2">
              <Stat label="محاولات الجلسة" value={stats.total} />
              <Stat label="دقة التصوّر" value={stats.total ? `${Math.round((stats.right / stats.total) * 100)}%` : '—'} tone="brand" />
            </div>
          </Card>
        </div>
      }
    />
  );
}

/* ------------------------------------------------------------------ */
/* 2. Strict Candidate-Move & Opponent-Reply Calculation              */
/* ------------------------------------------------------------------ */

function CandidateCalculation({ puzzles }: { puzzles: readonly Puzzle[] }) {
  const { tacticsRating } = useProfile();
  const [params] = useSearchParams();
  // Chosen by the coach report for players whose points go when a piece of theirs is attacked.
  const threatened = params.get('focus') === 'threat';
  const seen = useRef(new Set<string>());
  const [puzzle, setPuzzle] = useState<Puzzle | null>(() => {
    const p = puzzles.find((x) => x.id === params.get('puzzle')) ?? pickCandidatePuzzle(puzzles, tacticsRating + 40, seen.current, threatened);
    if (p) seen.current.add(p.id);
    return p;
  });
  const [checks, setChecks] = useState({ threat: false, candidates: false, reply: false });
  const [round, setRound] = useState(0);
  const [stats, setStats] = useState({ total: 0, clean: 0, foresawTotal: 0, foresawRight: 0 });

  const serveNext = () => {
    const p = pickCandidatePuzzle(puzzles, tacticsRating + 40, seen.current, threatened);
    if (p) seen.current.add(p.id);
    setPuzzle(p);
    setRound((n) => n + 1);
    setChecks({ threat: false, candidates: false, reply: false });
  };

  const task = useMemo<SolverTask | null>(
    () =>
      puzzle
        ? {
            key: `calc:${puzzle.id}:${round}`,
            fen: puzzle.fen,
            setup: puzzle.moves[0],
            solution: puzzle.moves.slice(1),
            motifs: puzzle.motifs,
            heading: (
              <>
                <Eye size={16} className="text-gold" aria-hidden />
                <span>{threatened ? 'قطعتك مهددة: اختر الرد' : 'حساب صارم (مع توقّع رد الخصم)'}</span>
                <bdi dir="ltr" className="num font-bold">
                  {puzzle.rating}
                </bdi>
              </>
            ),
            prompt: threatened
              ? 'إحدى قطعك مهددة. قارن ثلاثة حلول: تهرب، أو تحمي، أو تهدد ما هو أغلى. ثم احسب رد الخصم.'
              : 'استخرج 2–3 نقلات مرشّحة، ثم احسب أقوى رد للخصم قبل أن تلمس القطعة.',
          }
        : null,
    [puzzle, round, threatened],
  );

  if (!puzzle || !task) return null;

  const onResult = (r: SolverResult) => {
    setStats((s) => ({
      total: s.total + 1,
      clean: s.clean + (r.score === 1 ? 1 : 0),
      foresawTotal: s.foresawTotal + (r.foresaw === undefined ? 0 : 1),
      foresawRight: s.foresawRight + (r.foresaw ? 1 : 0),
    }));
    void logProgress({ kind: 'calculation', ref: puzzle.id, score: r.score, data: { mode: 'candidates', foresaw: r.foresaw } });
  };

  return (
    <Solver
      key={task.key}
      header
      task={task}
      antiGuess
      onResult={onResult}
      onNext={serveNext}
      nextLabel="الموقف الحسابي التالي"
      extra={
        <div className="space-y-3">
          <Card title="بروتوكول الحساب (3 خطوات)">
            <div className="space-y-1.5">
              {(
                [
                  ['threat', '1. ما تهديد الخصم الآن؟'],
                  ['candidates', '2. استخرجت 2–3 نقلات مرشّحة (كش، أخذ، تهديد)'],
                  ['reply', '3. حسبت أقوى رد للخصم في ذهني قبل اللعب'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="checkbox"
                  aria-checked={checks[k]}
                  onClick={() => setChecks((c) => ({ ...c, [k]: !c[k] }))}
                  className="flex w-full items-center gap-2.5 rounded-lg bg-black/20 px-3 py-2 text-start text-sm font-semibold"
                >
                  <span className={cx('grid size-5 shrink-0 place-items-center rounded border-2', checks[k] ? 'border-brand bg-brand' : 'border-mute')}>
                    {checks[k] && <Check size={14} aria-hidden />}
                  </span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </Card>
          <Card>
            <div className="grid grid-cols-3 gap-2">
              <Stat label="المواقف" value={stats.total} />
              <Stat label="حساب كامل" value={stats.total ? `${Math.round((stats.clean / stats.total) * 100)}%` : '—'} tone="brand" />
              <Stat label="توقّع الرد" value={stats.foresawTotal ? `${Math.round((stats.foresawRight / stats.foresawTotal) * 100)}%` : '—'} tone="gold" />
            </div>
          </Card>
        </div>
      }
    />
  );
}

/* ------------------------------------------------------------------ */
/* 3. Woodpecker Method: fixed set repeated across faster cycles      */
/* ------------------------------------------------------------------ */

function WoodpeckerDrill({ puzzles }: { puzzles: readonly Puzzle[] }) {
  const { tacticsRating } = useProfile();
  const [wp, setWp] = useState<WoodpeckerState | null>(() => withKnownPuzzles(readWoodpecker(), puzzles));
  const [size, setSize] = useState<12 | 20 | 30>(20);
  const [active, setActive] = useState(false);
  const [sec, setSec] = useState(() => wp?.elapsedSec ?? 0);
  const byId = useMemo(() => new Map(puzzles.map((p) => [p.id, p])), [puzzles]);
  const wpRef = useRef(wp);
  wpRef.current = wp;
  const hasWp = wp !== null;

  useEffect(() => {
    if (!active || !hasWp) return;
    const t = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [active, hasWp]);

  useEffect(() => {
    if (!active || !wpRef.current || sec === 0 || sec % 5 !== 0) return;
    saveWoodpecker({ ...wpRef.current, elapsedSec: sec });
  }, [active, sec]);

  /** On to the next puzzle. After the last one the cycle is written down and the summary opens. */
  const moveOn = (from: WoodpeckerState) => {
    const { state, finished } = advanceWoodpecker(from, sec);
    setWp(state);
    setSec(state.elapsedSec);
    saveWoodpecker(state);
    if (!finished) return;
    void logProgress({ kind: 'woodpecker', ref: from.id, score: finished.correct / finished.total, data: { ...finished } });
    setActive(false);
    playSound('gameEnd');
  };

  const startFresh = () => {
    const fresh = createWoodpeckerSet(puzzles, tacticsRating, size);
    setWp(fresh);
    setSec(0);
    setActive(true);
  };

  const currentPuzzle = wp ? byId.get(wp.puzzleIds[wp.index]) : undefined;
  const wpId = wp?.id ?? '';
  const wpCycle = wp?.cycle ?? 1;
  const wpIndex = wp?.index ?? 0;
  const wpTotal = wp?.puzzleIds.length ?? 0;

  // Keep task object identity stable across 1-second timer ticks so Solver/ChessBoard never reset mid-drag.
  const task = useMemo<SolverTask | null>(() => {
    if (!currentPuzzle) return null;
    return {
      key: `wp:${wpId}:${wpCycle}:${wpIndex}`,
      fen: currentPuzzle.fen,
      setup: currentPuzzle.moves[0],
      solution: currentPuzzle.moves.slice(1),
      motifs: currentPuzzle.motifs,
      heading: (
        <>
          <Flame size={16} className="text-gold" aria-hidden />
          <span>
            نقّار الخشب · الدورة <bdi className="num">{wpCycle}</bdi> ({wpIndex + 1}/{wpTotal})
          </span>
        </>
      ),
      prompt: 'تعرّف على النمط بسرعة ودقة، واحسب للنهاية.',
    };
  }, [currentPuzzle, wpId, wpCycle, wpIndex, wpTotal]);

  const solved = wp ? wp.index + (wp.answered ? 1 : 0) : 0;
  if (!wp || !active) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4 lg:p-6">
        <Card>
          <div className="flex items-start gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gold/20 text-gold">
              <Flame size={26} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-black">طريقة نقّار الخشب (Woodpecker Method)</h2>
              <p className="mt-1 text-sm leading-relaxed text-soft">
                تحل <b>نفس مجموعة الألغاز</b> في دورات متتالية (الدورة 1 ← الدورة 2 ← الدورة 3…) بهدف تقليص الوقت للنصف في كل دورة. هذه الطريقة تحفر الأنماط التكتيكية في اللاوعي بسرعة مذهلة.
              </p>
            </div>
          </div>

          {wp && (
            <div className="mt-4 rounded-xl bg-black/25 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-extrabold">
                    مجموعتك الحالية ({countNoun(wp.puzzleIds.length, 'لغز واحد', 'لغزان', 'ألغاز', 'لغزًا')}) — الدورة <span className="num">{wp.cycle}</span>
                  </div>
                  <div className="text-sm text-mute">
                    التقدم: <span className="num">{solved}</span> / <span className="num">{wp.puzzleIds.length}</span> · الوقت المنقضي: <bdi dir="ltr" className="num">{formatMinutes(sec)}</bdi>
                  </div>
                </div>
                <Button
                  variant="primary"
                  icon={Play}
                  onClick={() => {
                    setActive(true);
                    if (wp.answered) moveOn(wp); // the page was left between a solved puzzle and the next
                  }}
                >
                  أكمل الدورة {wp.cycle}
                </Button>
              </div>
              <ProgressBar value={solved / wp.puzzleIds.length} className="mt-3" />
            </div>
          )}

          <div className="mt-4 border-t border-white/8 pt-4">
            <div className="mb-2 text-sm font-bold">{wp ? 'أو ابدأ مجموعة جديدة بمستواك الحالي' : 'اختر حجم المجموعة'}</div>
            <Segmented<12 | 20 | 30>
              label="حجم مجموعة نقار الخشب"
              value={size}
              onChange={setSize}
              options={[
                { value: 12, label: '12 لغزًا (سريعة)' },
                { value: 20, label: '20 لغزًا (مثالية)' },
                { value: 30, label: '30 لغزًا (عميقة)' },
              ]}
            />
            <Button variant={wp ? 'soft' : 'primary'} size="lg" block icon={RefreshCw} className="mt-3" onClick={startFresh}>
              {wp ? 'إنشاء مجموعة جديدة' : 'ابدأ الدورة الأولى الآن'}
            </Button>
          </div>
        </Card>

        {wp && wp.history.length > 0 && (
          <Card title="سجل الدورات السابقة" icon={Timer}>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-mute">
                  <th className="pb-2 text-start">الدورة</th>
                  <th className="pb-2">الدقة</th>
                  <th className="pb-2 text-end">الزمن</th>
                </tr>
              </thead>
              <tbody>
                {wp.history.map((h) => (
                  <tr key={h.cycle} className="border-t border-white/8">
                    <td className="num py-2 font-bold">الدورة {h.cycle}</td>
                    <td className="num py-2 text-center font-extrabold text-brand-hi">
                      {h.correct}/{h.total} ({Math.round((h.correct / h.total) * 100)}%)
                    </td>
                    <td className="num py-2 text-end font-bold" dir="ltr">
                      {formatMinutes(h.durationSec)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    );
  }

  if (!currentPuzzle || !task) return null;

  const isLast = wp.index + 1 >= wp.puzzleIds.length;

  const handleResult = (r: SolverResult) => {
    const clean = r.score === 1 ? 1 : 0;
    const updated: WoodpeckerState = {
      ...wp,
      correctInCycle: wp.correctInCycle + clean,
      answered: true,
      elapsedSec: sec,
    };
    setWp(updated);
    saveWoodpecker(updated);
  };

  return (
    <Solver
      key={task.key}
      header
      task={task}
      antiGuess={false}
      lessonLinks={false}
      onResult={handleResult}
      onNext={() => moveOn(wp)}
      nextLabel={isLast ? `إنهاء الدورة ${wp.cycle}` : 'اللغز التالي في الدورة'}
      extra={
        <Card>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="الدورة" value={wp.cycle} tone="gold" />
            <Stat label="التقدم" value={`${wp.index + 1}/${wp.puzzleIds.length}`} />
            <Stat label="الوقت" value={<bdi dir="ltr">{formatMinutes(sec)}</bdi>} tone="brand" />
          </div>
          <ProgressBar value={wp.index / wp.puzzleIds.length} className="mt-3" />
          <div className="mt-3 flex justify-between gap-2">
            <Button
              size="sm"
              variant="ghost"
              icon={RotateCcw}
              onClick={() => {
                setActive(false);
                if (wp.answered) moveOn(wp);
              }}
            >
              إيقاف مؤقت والعودة للملخص
            </Button>
          </div>
        </Card>
      }
    />
  );
}
