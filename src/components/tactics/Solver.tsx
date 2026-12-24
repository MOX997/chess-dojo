import { Chess } from 'chess.js';
import { ArrowLeft, CircleCheck, CircleX, Eye, GraduationCap, Lightbulb, MessageCircleQuestion, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow, type BoardMove, type ChessBoardHandle, type PenColor, type SquareMark } from '@/components/board/ChessBoard';
import { MoveNav } from '@/components/board/MoveList';
import { PenTools } from '@/components/board/PenTools';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Chip, cx } from '@/components/ui';
import { countNoun, ltr } from '@/coach/arabic';
import { describeIdea, explainTry } from '@/coach/offlineCoach';
import { engine, warmUpEngine, type EngineLine } from '@/engine/stockfishService';
import { isTacticMotif, MOTIF_AR, MOTIF_HINT, MOTIF_LESSON, type Motif } from '@/coach/motifs';
import { fenAfter, moveUci, parseUci, pvToSan, sideOf, toUci, turnOf, uciToSan } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { useBoardKeys } from '@/lib/hooks';
import { playSound, soundForSan } from '@/lib/soundManager';

/** One thing to solve: a puzzle, or a mistake from the player's own games. */
export interface SolverTask {
  key: string;
  fen: string;
  /** Opponent's introducing move, animated first. */
  setup?: string;
  /** Solver move, reply, solver move … starting with the solver. */
  solution: string[];
  /** Other first moves that also count. */
  accept?: string[];
  motifs: Motif[];
  heading: ReactNode;
  /** Shown while the player is thinking. */
  prompt: string;
  /** Extra explanation after solving. */
  explanation?: string;
  hint?: string;
}

export interface SolverResult {
  /** 1 clean, 0.5 with a hint or an unexpected reply, 0 failed. */
  score: number;
  wrongTries: number;
  usedHint: boolean;
  /** Anti-guessing answer: undefined when it was not asked. */
  foresaw?: boolean;
}

type Stage = 'intro' | 'think' | 'foresee' | 'replying' | 'done';

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((ok) => {
    if (signal?.aborted) return ok();
    const timer = setTimeout(ok, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        ok();
      },
      { once: true },
    );
  });

/** The opponent's best answer, or null when the engine cannot say in time. */
const answerTo = (fen: string, signal?: AbortSignal): Promise<EngineLine | null> => {
  const local = new AbortController();
  const relay = () => local.abort();
  signal?.addEventListener('abort', relay, { once: true });
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  return Promise.race([
    engine
      .search({ fen, depth: 13, movetime: 700, signal: local.signal })
      .then((r) => r.lines[0] ?? null)
      .catch(() => null),
    new Promise<null>((resolve) => {
      timeoutId = setTimeout(() => {
        local.abort();
        resolve(null);
      }, 2500);
      local.signal.addEventListener('abort', () => resolve(null), { once: true });
    }),
  ]).finally(() => {
    if (timeoutId) clearTimeout(timeoutId);
    signal?.removeEventListener('abort', relay);
  });
};

interface Props {
  task: SolverTask;
  antiGuess: boolean;
  onResult: (result: SolverResult) => void;
  onNext: () => void;
  nextLabel?: string;
  /** Panel content under the coach card. */
  extra?: ReactNode;
  /** Slim title row: above the board on phones, on top of the panel on wide screens. */
  title?: ReactNode;
  /** The names of the ideas open their lessons. Off inside a lesson. */
  lessonLinks?: boolean;
  /** The page has its own title and tabs above the board. */
  header?: boolean;
}

export function Solver({ task, antiGuess, onResult, onNext, nextLabel = 'اللغز التالي', extra, title, lessonLinks = true, header }: Props) {
  const board = useRef<ChessBoardHandle>(null);
  const start = useMemo(() => (task.setup ? (fenAfter(task.fen, task.setup) ?? task.fen) : task.fen), [task]);
  const solverSide = sideOf(turnOf(start));
  const [stage, setStage] = useState<Stage>(task.setup ? 'intro' : 'think');
  const [step, setStep] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [hintLevel, setHintLevel] = useState(0);
  const [flash, setFlash] = useState<{ square: string; mark: SquareMark } | null>(null);
  const [staged, setStaged] = useState<{ move: BoardMove; san: string } | null>(null);
  const [foresaw, setForesaw] = useState<boolean | undefined>(undefined);
  const [outcome, setOutcome] = useState<SolverResult | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [view, setView] = useState<number | null>(null);
  const [pen, setPen] = useState<PenColor | null>(null);
  const reported = useRef(false);
  /** A try that is not the solution stays on the board for a moment, and the opponent answers it. */
  const [trial, setTrial] = useState<{ fen: string; last: readonly [string, string] } | null>(null);
  const [why, setWhy] = useState('');
  const trials = useRef(0);
  const trialAbort = useRef<AbortController | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.current = timers.current.filter((t) => t !== id);
      fn();
    }, ms);
    timers.current.push(id);
  }, []);
  useEffect(() => {
    warmUpEngine();
    return () => {
      trials.current++; // an answer that arrives later finds nobody
      trialAbort.current?.abort();
      for (const id of timers.current) clearTimeout(id);
      timers.current = [];
    };
  }, []);

  /* Every position along the solution. */
  const line = useMemo(() => {
    const chess = new Chess(start);
    const fens = [start];
    const moves: { from: string; to: string; san: string }[] = [];
    for (const uci of task.solution) {
      const m = moveUci(chess, uci);
      if (!m) break;
      moves.push({ from: m.from, to: m.to, san: m.san });
      fens.push(chess.fen());
    }
    return { fens, moves };
  }, [start, task]);

  const solverMoves = Math.ceil(line.moves.length / 2);
  const askReply = antiGuess && line.moves.length > 1;

  useEffect(() => {
    if (stage !== 'intro') return;
    const timer = setTimeout(() => {
      playSound(soundForSan(uciToSan(task.fen, task.setup!)));
      setStage('think');
    }, 450);
    return () => clearTimeout(timer);
  }, [stage, task]);

  const finish = useCallback(
    (result: SolverResult) => {
      setOutcome(result);
      setStage('done');
      setView(line.moves.length);
      if (reported.current) return;
      reported.current = true;
      onResult(result);
    },
    [line.moves.length, onResult],
  );

  const solved = useCallback(
    (sawReply: boolean | undefined) => {
      playSound('puzzleCorrect');
      haptic('success');
      const usedHint = hintLevel > 0;
      const score = wrong > 0 ? 0 : usedHint || sawReply === false ? 0.5 : 1;
      finish({ score, wrongTries: wrong, usedHint, foresaw: sawReply });
    },
    [finish, hintLevel, wrong],
  );

  /** Plays the accepted move, then the opponent's reply. */
  const advance = useCallback(
    (from: number, sawReply: boolean | undefined, silentMine = false) => {
      const mine = line.moves[from];
      if (!silentMine) playSound(soundForSan(mine.san));
      setFlash({ square: mine.to, mark: 'good' });
      if (from + 1 >= line.moves.length) {
        setStep(from + 1);
        setStage('replying');
        schedule(() => solved(sawReply), 180);
        return;
      }
      setStep(from + 1);
      setStage('replying');
      schedule(() => {
        setFlash(null);
        playSound(soundForSan(line.moves[from + 1].san));
        setStep(from + 2);
        if (from + 2 >= line.moves.length) solved(sawReply);
        else setStage('think');
      }, 520);
    },
    [line, schedule, solved],
  );

  const onMove = (move: BoardMove) => {
    const uci = toUci(move);
    if (stage === 'foresee' && staged) {
      const expected = task.solution[step + 1];
      const right = uci.slice(0, 4) === expected.slice(0, 4);
      setForesaw(right);
      setStaged(null);
      board.current?.reset();
      advance(step, right, true);
      return;
    }
    const expected = task.solution[step];
    const here = line.fens[step];
    const after = new Chess(here);
    const played = moveUci(after, uci);
    if (!played) return board.current?.reset();
    const lastMove = step === line.moves.length - 1;
    const ok = uci === expected || (step === 0 && task.accept?.includes(uci)) || (lastMove && after.isCheckmate());
    if (!ok) {
      void refute(here, uci, played.san, after);
      return;
    }
    setWhy('');
    if (uci !== expected) {
      // An equally good first move, or another mate: accept it and show the main line.
      playSound(soundForSan(played.san));
      setFlash({ square: move.to, mark: 'good' });
      setStep(line.moves.length);
      setStage('replying');
      schedule(() => solved(foresaw), 250);
      return;
    }
    if (askReply && step === 0 && foresaw === undefined) {
      playSound(soundForSan(played.san));
      setStaged({ move, san: played.san });
      setStage('foresee');
      return;
    }
    advance(step, foresaw);
  };

  /** Shows what happens after a wrong try, then puts the position back with the reason. */
  const refute = async (here: string, uci: string, san: string, after: Chess) => {
    const id = ++trials.current;
    trialAbort.current?.abort();
    const abort = new AbortController();
    trialAbort.current = abort;
    playSound(soundForSan(san));
    setWhy('');
    setTrial({ fen: after.fen(), last: [uci.slice(0, 2), uci.slice(2, 4)] });
    const reply = after.isGameOver() ? null : await answerTo(after.fen(), abort.signal);
    if (id !== trials.current || abort.signal.aborted) return;
    const { text, stillWinning } = explainTry(here, uci, reply);
    if (stillWinning) setFlash({ square: uci.slice(2, 4), mark: 'gold' });
    else {
      setWrong((w) => w + 1);
      playSound('puzzleWrong');
      haptic('error');
      setFlash({ square: uci.slice(2, 4), mark: 'bad' });
      const answer = text && reply ? moveUci(after, reply.pv[0]) : null;
      if (answer) {
        await pause(260, abort.signal);
        if (id !== trials.current || abort.signal.aborted) return;
        playSound(soundForSan(answer.san));
        setTrial({ fen: after.fen(), last: [answer.from, answer.to] });
      }
    }
    await pause(text ? 1250 : 420, abort.signal);
    if (id !== trials.current || abort.signal.aborted) return;
    setTrial(null);
    setFlash(null);
    setWhy(text);
  };

  const giveUp = () => {
    setGaveUp(true);
    playSound('puzzleWrong');
    finish({ score: 0, wrongTries: wrong, usedHint: true, foresaw });
  };

  /* What the board shows. */
  const done = stage === 'done';
  const at = done && view !== null ? view : step;
  const fen = trial ? trial.fen : stage === 'intro' ? task.fen : stage === 'foresee' && staged ? (fenAfter(line.fens[step], toUci(staged.move)) ?? line.fens[step]) : line.fens[Math.min(at, line.fens.length - 1)];
  const last = trial
    ? trial.last
    : stage === 'foresee' && staged
      ? ([staged.move.from, staged.move.to] as const)
      : at > 0
        ? ([line.moves[at - 1].from, line.moves[at - 1].to] as const)
        : task.setup && stage !== 'intro'
          ? ([task.setup.slice(0, 2), task.setup.slice(2, 4)] as const)
          : null;

  const expected = line.moves[step];
  const marks = useMemo<Record<string, SquareMark>>(() => {
    const out: Record<string, SquareMark> = {};
    if (flash) out[flash.square] = flash.mark;
    if (hintLevel >= 2 && stage === 'think' && expected) out[expected.from] = 'gold';
    return out;
  }, [flash, hintLevel, stage, expected]);

  const arrows = useMemo<BoardArrow[]>(() => {
    if (!done || at >= line.moves.length) return [];
    const m = line.moves[at];
    return [{ from: m.from, to: m.to, color: at % 2 === 0 ? 'green' : 'grey' }];
  }, [done, at, line.moves]);

  /* Names the exact mechanism when it can be named; otherwise gives the lesson of the motif. */
  const idea = useMemo(() => {
    if (!done) return '';
    const found = describeIdea(start, { cp: null, mate: null, pv: task.solution });
    const lesson = task.motifs.find(isTacticMotif);
    return found.tactic || !lesson ? `الفكرة: ${found.text}.` : MOTIF_LESSON[lesson];
  }, [done, start, task]);
  const solutionSans = useMemo(() => pvToSan(start, task.solution), [start, task.solution]);

  useBoardKeys(
    {
      prev: () => setView((v) => Math.max(0, (v ?? 0) - 1)),
      next: () => setView((v) => Math.min(line.moves.length, (v ?? 0) + 1)),
      first: () => setView(0),
      last: () => setView(line.moves.length),
    },
    done,
  );

  const good = outcome !== null && outcome.score > 0;
  const message =
    stage === 'foresee'
      ? `نقلتك ${ltr(staged?.san ?? '')}. قبل أن تُلعب: ما رد الخصم الذي تتوقعه؟ العبه على الرقعة.`
      : done
        ? outcome!.score === 1
          ? 'ممتاز! حسبتها كاملة.'
          : outcome!.score === 0.5
            ? outcome!.foresaw === false
              ? `النقلة صحيحة، لكن الرد الأقوى كان ${ltr(line.moves[1]?.san ?? '')}. احسب رد الخصم قبل أن تلعب.`
              : 'صحيح، بمساعدة التلميح.'
            : !gaveUp && wrong > 0 && line.moves.length
              ? 'وصلت للحل بعد محاولات. سيعود إليك قريبًا لتثبت الفكرة.'
              : 'شاهد الحل نقلة نقلة، وستعود الفكرة إليك لاحقًا.'
        : trial
          ? 'انظر ماذا يحدث بعدها…'
          : why
            ? why
            : wrong > 0
              ? `جرّبت ${countNoun(wrong, 'مرة', 'مرتين', 'مرات', 'مرة')}. ابدأ بالكشات، ثم الأخذات، ثم التهديدات.`
              : task.prompt;

  return (
    <BoardLayout
      header={header}
      phoneTop={title}
      board={
        <ChessBoard
          ref={board}
          fen={fen}
          orientation={solverSide}
          lastMove={last}
          movable={!trial && ((stage === 'think' && !flash) || stage === 'foresee') ? 'turn' : null}
          onMove={onMove}
          marks={marks}
          arrows={arrows}
          pen={pen}
        />
      }
      toolbar={
        <div className="flex min-h-11 items-center justify-between gap-2">
          <PenTools pen={pen} onChange={setPen} onClear={() => board.current?.clearDrawings()} />
          {done ? (
            <MoveNav current={at} total={line.moves.length} onSelect={setView} />
          ) : stage === 'foresee' ? (
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
              <span className="truncate text-xs font-extrabold text-gold sm:text-sm">حرّك رد الخصم المتوقّع</span>
              <Button
                size="sm"
                variant="soft"
                onClick={() => {
                  setForesaw(false);
                  setStaged(null);
                  advance(step, false, true);
                }}
              >
                دع الخصم يرد
              </Button>
            </div>
          ) : (
            <span className="flex items-center gap-2 px-2 text-sm font-bold text-soft">
              <span className={cx('size-3.5 rounded-sm border border-black/40', solverSide === 'white' ? 'bg-[#f4f3f1]' : 'bg-[#4a4c4f]')} aria-hidden />
              {stage === 'replying' ? 'الخصم يرد…' : solverSide === 'white' ? 'الأبيض يلعب' : 'الأسود يلعب'}
            </span>
          )}
        </div>
      }
      side={
        <div className="space-y-4">
          {title && <div className="hidden lg:block">{title}</div>}
          <section className="card overflow-clip">
            <div className={cx('p-4', done && (good ? 'bg-brand/14' : 'bg-danger/15'))}>
              <div className="mb-2 flex items-center gap-2 text-sm text-mute">{task.heading}</div>
              <div className="flex items-start gap-3">
                <span className={cx('grid size-11 shrink-0 place-items-center rounded-full', done && !good ? 'bg-danger' : stage === 'foresee' ? 'bg-gold text-[#302e2b]' : 'bg-brand')}>
                  {done ? good ? <CircleCheck size={26} aria-hidden /> : <CircleX size={26} aria-hidden /> : stage === 'foresee' ? <MessageCircleQuestion size={25} aria-hidden /> : <GraduationCap size={26} aria-hidden />}
                </span>
                <p className="min-w-0 flex-1 pt-1.5 font-semibold leading-relaxed" aria-live="polite">
                  <CoachText text={message} />
                </p>
              </div>
            </div>

            {!done && (
              <div className="space-y-2 border-t border-white/6 p-4">
                {hintLevel > 0 && (
                  <p className="rounded-lg bg-black/20 px-3 py-2 text-sm">
                    <CoachText text={task.hint ?? MOTIF_HINT[task.motifs[0] ?? 'positional']} />
                  </p>
                )}
                <div className="flex gap-2">
                  <Button icon={Lightbulb} className="flex-1" disabled={hintLevel >= 2 || stage !== 'think' || trial !== null} onClick={() => setHintLevel((h) => h + 1)}>
                    {hintLevel === 0 ? 'تلميح' : 'أي قطعة؟'}
                  </Button>
                  <Button icon={Eye} className="flex-1" disabled={(wrong < 1 && hintLevel < 1) || stage !== 'think' || trial !== null} onClick={giveUp}>
                    الحل
                  </Button>
                </div>
                <p className="text-center text-xs text-mute">بدون عدّاد وقت. احسب حتى آخر نقلة{solverMoves > 1 ? ` (لك ${countNoun(solverMoves, 'نقلة', 'نقلتان', 'نقلات', 'نقلة')})` : ''}.</p>
              </div>
            )}

            {done && (
              <div className="space-y-3 border-t border-white/6 p-4">
                {task.motifs.length > 0 && lessonLinks && (
                  <div className="flex flex-wrap gap-1.5">
                    {task.motifs.map((m) =>
                      isTacticMotif(m) ? (
                        <Link key={m} to={`/lessons/${m}`} title={`درس ${MOTIF_AR[m]}`} className={cx('inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-sm font-bold', good ? 'bg-brand/20 text-brand-hi' : 'bg-gold/18 text-gold')}>
                          <GraduationCap size={16} aria-hidden /> {good ? MOTIF_AR[m] : `درس: ${MOTIF_AR[m]}`}
                        </Link>
                      ) : (
                        <Chip key={m} tone="brand">
                          {MOTIF_AR[m]}
                        </Chip>
                      ),
                    )}
                  </div>
                )}
                <p className="text-[15px] leading-relaxed">
                  <CoachText text={task.explanation ?? idea} />
                </p>
                <p dir="ltr" className="rounded-lg bg-black/25 px-3 py-2 text-sm leading-relaxed" data-selectable>
                  {solutionSans.map((s, i) => (
                    <button key={i} type="button" onClick={() => setView(i + 1)} className={cx('san me-2 rounded px-1', at === i + 1 ? 'bg-white/20' : 'hover:bg-white/10')}>
                      {s}
                    </button>
                  ))}
                </p>
                <div className="sticky-foot sticky bottom-0 z-10 -mx-4 -mb-4 flex gap-2 bg-card px-4 pt-1 pb-4 lg:static">
                  <Button variant="primary" size="lg" className="flex-1" icon={ArrowLeft} onClick={onNext}>
                    {nextLabel}
                  </Button>
                  <Button size="lg" icon={RotateCcw} aria-label="أعد مشاهدة الحل" onClick={() => setView(0)} />
                </div>
              </div>
            )}
          </section>
          {extra}
        </div>
      }
    />
  );
}

/** The from-square of the expected first move, used by tests. */
export const firstMoveOf = (task: SolverTask): string => parseUci(task.solution[0]).from;
