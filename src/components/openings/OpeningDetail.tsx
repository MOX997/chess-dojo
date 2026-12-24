import { Bot, Check, ChevronRight, Compass, Crown, Dumbbell, GraduationCap, Lock, LockOpen, Play, Shuffle, Zap } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { MiniBoard } from '@/components/board/MiniBoard';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Chip, cx, IconButton, Modal } from '@/components/ui';
import { STRATEGY_LESSONS } from '@/data/strategy';
import { sideOf } from '@/lib/chessUtils';
import { branchPly, dueLines, knownLines, linePosition, lineStatus, movesText, nextLine, portrait, progressOf, summarise, type LineStatus, type Opening, type OpeningLine, type useOpeningProgress } from '@/lib/openings';
import { contentRating, openContent, useProfile } from '@/lib/settings';
import { dueLabel, isDue } from '@/lib/srs';
import { useStrategyProgress } from '@/lib/strategy';
import { trapsOfOpening, trapsSolved, useTrapProgress } from '@/lib/traps';
import { accentOf, accentWash, continuePreset, OPENING_STRATEGY_IDS, Segments, SideTag, StatusChip } from './parts';
import { TrapList } from './TrapParts';

type Progress = ReturnType<typeof useOpeningProgress>;

/** One opening: its picture, its ideas, and its lines in the order to learn them. */
export function OpeningDetail({ opening, progress }: { opening: Opening; progress: Progress }) {
  const navigate = useNavigate();
  const profile = useProfile();
  const rating = contentRating(profile);
  const [unlock, setUnlock] = useState<OpeningLine | null>(null);
  const accent = accentOf(opening);
  const summary = summarise(opening, progress, rating);
  const next = nextLine(progress, rating, [opening]);
  const known = knownLines(progress, [opening]);
  const mine = new Set(opening.lines.map((l) => l.id));
  const due = dueLines(progress).filter((id) => mine.has(id));
  const basic = opening.lines.filter((l) => l.minRating === 0);
  const deep = opening.lines.filter((l) => l.minRating > 0);
  const traps = trapsOfOpening(opening, rating);
  const trapProgress = useTrapProgress();
  const strategyProgress = useStrategyProgress();
  const deepLocked = deep.some((l) => lineStatus(l, progressOf(progress, l.id), rating) === 'locked');
  const middlegameLessons = (OPENING_STRATEGY_IDS[opening.id] ?? ['king-attack', 'worst-piece', 'pawn-breaks'])
    .map((id) => STRATEGY_LESSONS.find((s) => s.id === id))
    .filter((s): s is (typeof STRATEGY_LESSONS)[number] => Boolean(s));
  const sparLine = [...opening.lines].reverse().find((l) => progressOf(progress, l.id).passed) ?? opening.lines[0];

  const row = (line: OpeningLine, index: number, last: boolean) => (
    <LineRow
      key={line.id}
      opening={opening}
      line={line}
      number={index + 1}
      last={last}
      current={next?.line.id === line.id}
      status={lineStatus(line, progressOf(progress, line.id), rating)}
      progress={progressOf(progress, line.id)}
      onLocked={() => setUnlock(line)}
    />
  );

  return (
    <div className="mx-auto w-full max-w-5xl p-4 lg:p-6">
      <Link to="/openings" className="-ms-1.5 mb-2 inline-flex min-h-10 items-center gap-1 rounded-lg px-1.5 text-sm font-bold text-soft hover:text-ink">
        <ChevronRight size={20} aria-hidden /> كل الافتتاحيات
      </Link>

      <section className="card relative overflow-hidden" style={accentWash(opening, 34)}>
        <div className="grid gap-4 p-4 sm:grid-cols-[13rem_1fr] sm:gap-6 lg:grid-cols-[16rem_1fr] lg:p-6">
          <div className="flex gap-4 sm:block">
            <MiniBoard fen={portrait(opening)} orientation={sideOf(opening.side)} className="w-32 shrink-0 rounded-xl shadow-2xl ring-1 ring-black/40 sm:w-full" />
            <div className="min-w-0 flex-1 sm:hidden">
              <SideTag opening={opening} />
              <h1 className="mt-1 text-xl leading-snug font-black text-balance">
                <CoachText text={opening.title} />
              </h1>
              <span dir="ltr" className="block text-end text-xs text-mute">
                {opening.en}
              </span>
              <Segments statuses={summary.statuses} className="mt-3" />
              <span className="mt-1.5 block text-xs text-soft">
                نجحت في <b className="num">{summary.passed}</b> من <b className="num">{summary.total}</b>
              </span>
            </div>
          </div>
          <div className="flex min-w-0 flex-col">
            <div className="hidden sm:block">
              <SideTag opening={opening} className="text-sm!" />
              <h1 className="mt-1 text-3xl leading-tight font-black text-balance">
                <CoachText text={opening.title} />
              </h1>
              <span dir="ltr" className="block text-end text-sm text-mute">
                {opening.en}
              </span>
            </div>
            <p className="leading-relaxed text-soft sm:mt-2">
              <CoachText text={opening.summary} />
            </p>
            <ol className="mt-3 space-y-2">
              {opening.ideas.map((idea, i) => (
                <li key={idea} className="flex gap-2.5 text-[15px] leading-relaxed">
                  <span className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg text-sm font-black text-[#171614]" style={{ background: accent }}>
                    {i + 1}
                  </span>
                  <span>
                    <CoachText text={idea} />
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              {due.length > 0 ? (
                <Button variant="primary" size="lg" icon={Dumbbell} className="flex-1 sm:flex-none" onClick={() => navigate(`/openings/${due[0]}?mode=drill`)}>
                  راجع المستحق اليوم
                </Button>
              ) : next ? (
                <Button variant="primary" size="lg" icon={next.status === 'new' ? Play : Dumbbell} className="flex-1 sm:flex-none" onClick={() => navigate(`/openings/${next.line.id}${next.status === 'new' ? '' : '?mode=drill'}`)}>
                  {summary.statuses.every((s) => s === 'new' || s === 'locked') ? 'ابدأ أول خط' : next.status === 'new' ? 'الخط التالي' : 'اختبر آخر خط'}
                </Button>
              ) : null}
              {known.length > 1 && (
                <Button size="lg" icon={Shuffle} className="flex-1 sm:flex-none" onClick={() => navigate(`/openings/run?set=${opening.id}`)}>
                  اختبار مختلط
                </Button>
              )}
              <div className="ms-auto hidden items-center gap-3 sm:flex">
                <Segments statuses={summary.statuses} className="w-36" />
                <span className="num text-sm font-bold text-soft">
                  {summary.passed}/{summary.total}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <h2 className="mt-6 mb-3 text-lg font-extrabold">الخطوط الأساسية</h2>
      <ol>{basic.map((l, i) => row(l, i, i === basic.length - 1))}</ol>

      {deep.length > 0 && (
        <>
          <div className="mt-6 mb-3 flex items-center gap-3">
            <h2 className="text-lg font-extrabold">خطوط العمق</h2>
            <Chip>
              للمستوى <bdi className="num">{deep[0].minRating}+</bdi>
            </Chip>
            {deepLocked && (
              <Button size="sm" icon={LockOpen} className="ms-auto" onClick={() => setUnlock(deep[0])}>
                افتحها الآن
              </Button>
            )}
          </div>
          <ol>{deep.map((l, i) => row(l, basic.length + i, i === deep.length - 1))}</ol>
        </>
      )}
      {middlegameLessons.length > 0 && (
        <section className="mt-6">
          <div className="mb-3 flex flex-wrap items-center gap-2.5">
            <Compass size={20} className="text-brand-hi" aria-hidden />
            <div className="min-w-0 flex-1">
              <h2 className="text-lg leading-tight font-extrabold">ماذا تلعب بعد هذا الافتتاح؟</h2>
              <p className="text-xs text-mute">خطط الهجوم ووسط المباراة المرتبطة مباشرة بهذا الافتتاح</p>
            </div>
            {sparLine && (
              <Button
                size="sm"
                variant="primary"
                icon={Bot}
                onClick={() => navigate('/play', { state: { preset: continuePreset(opening, sparLine, true) } })}
              >
                طبّق الميدل جيم ضد البوت
              </Button>
            )}
          </div>
          <ul className="grid gap-3 sm:grid-cols-3">
            {middlegameLessons.map((lesson) => {
              const done = Boolean(strategyProgress.get(lesson.id));
              return (
                <li key={lesson.id}>
                  <Link
                    to={`/strategy/${lesson.id}`}
                    className="card flex h-full gap-3 p-3 transition-[transform,background-color] duration-150 hover:-translate-y-0.5 hover:bg-card-hi"
                  >
                    <MiniBoard fen={lesson.demo.fen} orientation={sideOf(lesson.demo.side)} className="w-18 shrink-0 self-start rounded-lg shadow-md ring-1 ring-black/40" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start gap-1.5">
                        <h3 className="min-w-0 flex-1 text-sm leading-snug font-extrabold">{lesson.title}</h3>
                        {done && (
                          <Chip tone="brand" className="shrink-0">
                            <Check size={12} aria-hidden /> تم
                          </Chip>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-mute">
                        <CoachText text={lesson.summary} />
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {traps.length > 0 && (
        <>
          <div className="mt-6 mb-3 flex items-center gap-3">
            <h2 className="flex-1 text-lg font-extrabold">عاقب الخطأ</h2>
            <span className="num text-sm font-bold text-soft">
              {trapsSolved(traps, trapProgress)}/{traps.length}
            </span>
            <Button size="sm" icon={Zap} onClick={() => navigate(`/openings/traps?of=${opening.id}`)}>
              ابدأ
            </Button>
          </div>
          <TrapList of={opening.id} traps={traps} progress={trapProgress} />
        </>
      )}
      <UnlockModal line={unlock} onClose={() => setUnlock(null)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */

const NODE: Record<LineStatus, string> = {
  locked: 'bg-well text-mute',
  new: 'bg-raised text-soft',
  learned: 'bg-m-great text-white',
  trying: 'bg-m-mistake text-white',
  passed: 'bg-brand text-white',
  mastered: 'bg-gold text-[#302e2b]',
};

function LineRow({
  opening,
  line,
  number,
  last,
  current,
  status,
  progress,
  onLocked,
}: {
  opening: Opening;
  line: OpeningLine;
  number: number;
  last: boolean;
  current: boolean;
  status: LineStatus;
  progress: ReturnType<typeof progressOf>;
  onLocked: () => void;
}) {
  const navigate = useNavigate();
  const locked = status === 'locked';
  const due = progress.srs ? isDue(progress.srs) : false;
  const testFirst = due || status === 'learned' || status === 'trying';
  const learn = () => (locked ? onLocked() : navigate(`/openings/${line.id}`));
  return (
    <li className="relative flex gap-3 pb-3 sm:gap-4">
      {!last && <span className={cx('absolute start-[0.94rem] top-9 -bottom-1 w-0.5 rounded-full sm:start-[1.06rem]', status === 'passed' || status === 'mastered' ? 'bg-brand/60' : 'bg-white/10')} aria-hidden />}
      <span className={cx('num relative mt-3 grid size-8 shrink-0 place-items-center rounded-full text-sm font-black sm:size-9', NODE[status], current && !locked && 'ring-3 ring-gold/70 ring-offset-3 ring-offset-bg')} aria-hidden>
        {status === 'mastered' ? <Crown size={17} /> : status === 'passed' ? <Check size={18} /> : locked ? <Lock size={15} /> : number}
      </span>
      <div className={cx('card flex min-w-0 flex-1 gap-3 p-3 sm:gap-4', locked && 'opacity-70', current && !locked && 'ring-1 ring-gold/45')}>
        <button type="button" onClick={learn} className="shrink-0 self-start" aria-label={locked ? 'افتح الخط' : 'افتح الشرح'} tabIndex={-1}>
          <MiniBoard fen={linePosition(line)} orientation={sideOf(opening.side)} className="w-22 rounded-lg shadow-md ring-1 ring-black/40 sm:w-28" />
        </button>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start gap-2">
            <h3 className="min-w-0 flex-1 leading-snug font-extrabold">
              <CoachText text={line.title} />
            </h3>
            <StatusChip status={status} progress={progress} />
          </div>
          <span dir="ltr" className="san mt-1 block truncate text-end text-xs font-semibold! text-mute">
            {/* From where the line leaves its sisters, or its last four moves when that is close to the end. */}
            {movesText(line, Math.max(0, Math.min(branchPly(opening, line), line.moves.length - 8)), 8)}
          </span>
          <div className="mt-auto flex flex-wrap items-center gap-2 pt-2.5">
            {locked ? (
              <Button size="sm" icon={LockOpen} onClick={onLocked}>
                افتحه الآن
              </Button>
            ) : (
              <>
                <Button size="sm" icon={GraduationCap} variant={status === 'new' && current ? 'primary' : 'soft'} onClick={learn}>
                  الشرح
                </Button>
                <Button size="sm" icon={Dumbbell} variant={testFirst ? 'primary' : 'soft'} onClick={() => navigate(`/openings/${line.id}?mode=drill`)}>
                  اختبار
                </Button>
                {progress.passed && (
                  <IconButton icon={Bot} label="أكمل المباراة ضد البوت" size={19} className="size-9! bg-raised" onClick={() => navigate('/play', { state: { preset: continuePreset(opening, line, true) } })} />
                )}
              </>
            )}
            {progress.srs && <span className={cx('ms-auto text-xs font-semibold', due ? 'text-gold' : 'text-mute')}>{due ? 'مراجعته اليوم' : `مراجعته ${dueLabel(progress.srs)}`}</span>}
          </div>
        </div>
      </div>
    </li>
  );
}

/** Deeper lines open with the rating. A player who wants them sooner can have them. */
function UnlockModal({ line, onClose }: { line: OpeningLine | null; onClose: () => void }) {
  return (
    <Modal open={line !== null} onClose={onClose} title="خطوط العمق">
      <p className="mb-4 leading-relaxed text-soft">
        تُفتح وحدها عند تقييم <bdi className="num">{line?.minRating}</bdi>، لأن الخطوط الأساسية تكسبك نقاطًا أكثر قبله. وإذا أردت التقدم في الخطة الآن فافتحها.
      </p>
      <div className="flex gap-2">
        <Button
          variant="primary"
          block
          icon={LockOpen}
          onClick={() => {
            if (line) void openContent(line.minRating);
            onClose();
          }}
        >
          افتح خطوط العمق
        </Button>
        <Button block onClick={onClose}>
          لاحقًا
        </Button>
      </div>
    </Modal>
  );
}
