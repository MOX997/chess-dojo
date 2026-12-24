import { ArrowLeft, Check, ChevronRight, RotateCcw, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { MiniBoard } from '@/components/board/MiniBoard';
import { CoachText } from '@/components/coach/CoachText';
import type { SolverTask } from '@/components/tactics/Solver';
import { SolverRun } from '@/components/tactics/SolverRun';
import { Button, cx, EmptyState, IconButton, Spinner } from '@/components/ui';
import type { Trap } from '@/data/traps';
import { sideOf } from '@/lib/chessUtils';
import { findLine, findOpening } from '@/lib/openings';
import { contentRating, getProfile } from '@/lib/settings';
import { recordTrap, trapPosition, trapProgress, trapsFor, trapsToTrain } from '@/lib/traps';
import { Ring } from './parts';

/** At most this many in one go. */
const RUN_LENGTH = 6;

const taskFrom = (trap: Trap, at: number, total: number): SolverTask => {
  const p = trapPosition(trap);
  return {
    key: `${trap.id}:${at}:${Date.now()}`,
    fen: p.before,
    setup: p.mistake,
    solution: p.solution,
    accept: p.accept,
    motifs: [],
    heading: (
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate">
            <CoachText text={findLine(trap.line)?.line.title ?? ''} />
          </span>
          <bdi dir="ltr" className="num shrink-0 font-bold">
            {at + 1}/{total}
          </bdi>
        </div>
        {p.lineText && (
          <span dir="ltr" className="san mt-0.5 block truncate text-end text-xs font-semibold! text-mute/90">
            {p.lineText}
          </span>
        )}
      </div>
    ),
    prompt: trap.prompt ?? `الخصم لعب {{${p.mistakeText}}}، وهذه غلطة. كيف تعاقبه؟`,
    explanation: trap.why,
    hint: 'اسأل أولًا: ماذا ترك وراءه بهذه النقلة؟ ثم افحص الكشات والأخذات.',
  };
};

/** Punish the mistake: positions where the opponent has just gone wrong in one of the player's own openings. */
export function TrapRun({ of, only }: { of: string | null; only: string | null }) {
  const navigate = useNavigate();
  const [round, setRound] = useState(0);
  const [traps, setTraps] = useState<Trap[] | null>(null);
  const [scores, setScores] = useState<number[] | null>(null);

  useEffect(() => {
    let live = true;
    const all = trapsFor(of, contentRating(getProfile()));
    void trapProgress().then((progress) => {
      if (!live) return;
      const first = all.find((t) => t.id === only);
      // One was chosen from the list: that one first, then the rest of what is still open.
      const rest = trapsToTrain(all, progress, RUN_LENGTH).filter((t) => t !== first);
      setTraps(first && round === 0 ? [first, ...(progress.get(first.id) === 1 ? [] : rest)].slice(0, RUN_LENGTH) : trapsToTrain(all, progress, RUN_LENGTH));
      setScores(null);
    });
    return () => {
      live = false;
    };
  }, [of, only, round]);

  const tasks = useMemo(() => traps?.map((t, i) => taskFrom(t, i, traps.length)) ?? null, [traps]);
  const line = findLine(of ?? undefined);
  const opening = line?.opening ?? findOpening(of ?? undefined);
  const back = opening ? `/openings/${opening.id}` : '/openings';
  if (!traps || !tasks) return <Spinner />;

  if (!traps.length) {
    return (
      <div className="mx-auto max-w-lg p-4 pt-10">
        <EmptyState
          icon={Check}
          title="لا توجد أخطاء إضافية هنا"
          text="يمكنك مراجعة خطوط الافتتاح أو اختبار أخطاء من كل افتتاحياتك."
          action={
            <Button variant="primary" onClick={() => navigate(back)}>
              رجوع
            </Button>
          }
        />
      </div>
    );
  }
  if (scores) return <TrapResult traps={traps} scores={scores} back={back} onAgain={() => setRound((r) => r + 1)} />;
  return (
    <SolverRun
      key={round}
      tasks={tasks}
      title={
        <div className="flex items-center gap-1">
          <IconButton icon={ChevronRight} label="رجوع" onClick={() => navigate(back)} className="-ms-2" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate leading-tight font-extrabold">عاقب الخطأ</h1>
            <p className="truncate text-sm text-mute">
              <CoachText text={opening?.title ?? 'من كل افتتاحياتك'} />
            </p>
          </div>
        </div>
      }
      onResult={(i, result) => void recordTrap(traps[i].id, result.score)}
      onDone={setScores}
    />
  );
}

function TrapResult({ traps, scores, back, onAgain }: { traps: Trap[]; scores: number[]; back: string; onAgain: () => void }) {
  const navigate = useNavigate();
  const right = scores.filter((s) => s === 1).length;
  return (
    <div className="mx-auto w-full max-w-xl p-4 lg:p-6">
      <section className="card p-5 text-center">
        <div className="flex justify-center">
          <Ring value={right / Math.max(1, scores.length)} size={120} stroke={10} color={right === scores.length ? 'var(--color-brand)' : 'var(--color-gold)'} label={`${right} من ${scores.length}`}>
            <span className="num block text-3xl font-black">
              {right}/{scores.length}
            </span>
          </Ring>
        </div>
        <h1 className="mt-3 text-xl font-extrabold">{right === scores.length ? 'لن يفلت منك أحد' : 'هذه الأخطاء ستقابلها كثيرًا'}</h1>
        <p className="text-soft">{right === scores.length ? 'عاقبت كل خطأ من أول مرة.' : 'أعد ما فاتك مرة واحدة ليثبت في ذاكرتك.'}</p>
        <ul className="mt-4 space-y-2 text-start">
          {traps.map((t, i) => {
            const p = trapPosition(t);
            const ok = scores[i] === 1;
            return (
              <li key={t.id} className="flex items-center gap-3 rounded-xl bg-black/20 p-2">
                <MiniBoard fen={p.fen} orientation={sideOf(p.side)} className="w-14 shrink-0" />
                <span className="min-w-0 flex-1 leading-snug font-bold">
                  <CoachText text={t.title} />
                </span>
                <span className={cx('grid size-8 shrink-0 place-items-center rounded-full', ok ? 'bg-brand text-white' : 'bg-gold/20 text-gold')}>{ok ? <Check size={18} aria-label="من أول مرة" /> : <X size={18} aria-label="يحتاج إعادة" />}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-5 flex gap-2.5">
          <Button variant="primary" block icon={ArrowLeft} onClick={() => navigate(back)}>
            تم
          </Button>
          <Button block icon={RotateCcw} onClick={onAgain}>
            {right === scores.length ? 'المزيد' : 'أعد ما فاتك'}
          </Button>
        </div>
      </section>
    </div>
  );
}
