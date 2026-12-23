import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Brain, Castle, Check, ChevronLeft, ChevronRight, CircleCheckBig, Clock, Compass, Crown, Eye, FastForward, History, Play, Puzzle, RotateCcw, Sparkles, Swords, type LucideIcon } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { MiniBoard } from '@/components/board/MiniBoard';
import type { TrainingData } from '@/components/dashboard/data';
import { PAGE_COLOR } from '@/components/layout/icons';
import { Button, cx } from '@/components/ui';
import { dayId, type BlockKind, type SessionBlock, type SessionMode } from '@/db/dojoDb';
import { START_FEN } from '@/lib/chessUtils';
import type { AdaptiveHints, WeekDayFocus } from '@/lib/coachReport';
import { blockTarget, enterSession } from '@/lib/plan';
import { BLOCK_INFO, countsForStreak, gamesInPlan, goToBlock, MODE_NAME, planFor, previewPlan, roundOf, sessionsDone, setActiveAdaptive, useSession } from '@/lib/session';
import { normalizeSessionMode, updateSettings, useProfile } from '@/lib/settings';
import { startOfDay } from '@/lib/srs';

const STEP: Record<BlockKind, { icon: LucideIcon; color: string; short: string }> = {
  vision: { icon: Eye, color: PAGE_COLOR.vision, short: 'معلّقة' },
  tactics: { icon: Puzzle, color: PAGE_COLOR.tactics, short: 'تكتيك' },
  calculation: { icon: Brain, color: PAGE_COLOR.calculation, short: 'حساب' },
  strategy: { icon: Compass, color: PAGE_COLOR.strategy, short: 'استراتيجية' },
  endgames: { icon: Castle, color: PAGE_COLOR.endgames, short: 'نهايات' },
  openings: { icon: BookOpen, color: PAGE_COLOR.openings, short: 'افتتاح' },
  masters: { icon: Crown, color: PAGE_COLOR.masters, short: 'أساتذة' },
  play: { icon: Swords, color: PAGE_COLOR.play, short: 'تطبيق' },
  review: { icon: History, color: PAGE_COLOR.review, short: 'مراجعة' },
};

const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';

const LENGTHS: readonly [mode: SessionMode, label: string][] = [
  [30, '30 د'],
  [60, '60 د'],
  [90, '90 د'],
];

export const minutesText = (sec: number): string => countNoun(Math.round(sec / 60), 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة');

/** What was really done today, for the moment the session ends. */
function todaysWork(data: TrainingData): string[] {
  const start = startOfDay(Date.now());
  const today = data.progress.filter((p) => p.at >= start);
  const puzzles = today.filter((p) => p.kind === 'puzzle').length;
  const games = data.games.filter((g) => g.source !== 'import' && g.createdAt >= start).length;
  const lines = today.filter((p) => p.kind === 'opening').length;
  const drills = today.filter((p) => p.kind === 'endgame').length;
  const log = data.logs.find((l) => l.id === dayId());
  return [
    log && log.totalSec >= 60 ? minutesText(log.totalSec) : '',
    puzzles ? countNoun(puzzles, 'لغز واحد', 'لغزان', 'ألغاز', 'لغزًا') : '',
    games ? countNoun(games, 'مباراة واحدة', 'مباراتان', 'مباريات', 'مباراة') : '',
    lines ? countNoun(lines, 'خط افتتاح', 'خطا افتتاح', 'خطوط افتتاح', 'خط افتتاح') : '',
    drills ? countNoun(drills, 'نهاية واحدة', 'نهايتان', 'نهايات', 'نهاية') : '',
  ].filter(Boolean);
}

/**
 * The one thing to do now, with the very position that waits behind the button. Everything else
 * of the session is a row of steps under it.
 */
export function SessionHero({
  data,
  adaptive,
  selectedDay,
  todayIdx,
  weekSchedule,
  onSelectDay,
}: {
  data: TrainingData;
  adaptive?: AdaptiveHints;
  selectedDay?: number;
  todayIdx?: number;
  weekSchedule?: readonly WeekDayFocus[];
  onSelectDay?: (dayIndex: number) => void;
}) {
  const navigate = useNavigate();
  const { settings, rating, tacticsRating } = useProfile();
  const { log, running } = useSession();
  const mode = normalizeSessionMode(settings.sessionMode);
  const [preview, setPreview] = useState<SessionBlock[]>([]);
  const [replayMain, setReplayMain] = useState(false);

  const isOtherDay = selectedDay !== undefined && todayIdx !== undefined && selectedDay !== todayIdx;
  const isYesterday = isOtherDay && selectedDay === (todayIdx! + 6) % 7;
  const chosenDayName = isOtherDay && weekSchedule ? weekSchedule[selectedDay!]?.dayName : null;

  const today = log?.id === dayId() ? log : null;
  const done = Boolean(today?.completed);
  const round = roundOf(today) + (done ? 1 : 0);
  const customDay = isOtherDay || replayMain;
  const started = !customDay && today !== null && !done && normalizeSessionMode(today.mode) === mode && (today.current > 0 || today.blocks.some((b) => b.done || b.spentSec > 0) || running);

  useEffect(() => {
    setActiveAdaptive(adaptive);
  }, [adaptive]);

  useEffect(() => {
    if (isOtherDay) setReplayMain(false);
  }, [isOtherDay]);

  useEffect(() => {
    let live = true;
    if (customDay) {
      setPreview(planFor(mode, false, rating, adaptive));
    } else {
      void previewPlan(mode, adaptive).then((p) => live && setPreview(p));
    }
    return () => {
      live = false;
    };
  }, [mode, done, round, rating, adaptive, customDay]);

  const blocks = started ? today.blocks : preview;
  const at = started ? today.current : 0;
  const block = blocks[at];
  const target = useLiveQuery(async () => (block ? { kind: block.kind, ...(await blockTarget(block.kind, adaptive)) } : undefined), [block?.kind, rating, tacticsRating, settings.openRating, adaptive?.tacticMotif, adaptive?.focusKind]);
  // While the next step loads, the last one must not stand under its title.
  const found = target?.kind === block?.kind ? target : undefined;
  const step = block && STEP[block.kind];
  const played = today ? today.gameIds.length - (today.gamesBefore ?? 0) : 0;
  const games = block?.games ?? gamesInPlan(mode);
  const detail = !block ? '' : block.kind === 'play' && played > 0 && started ? `لعبت ${Math.min(played, games)} من ${games}` : (found?.detail ?? BLOCK_INFO[block.kind].text);
  const begin = () => void enterSession(mode, adaptive, customDay).then((route) => navigate(route));

  const heading = isOtherDay
    ? isYesterday
      ? `جلسة الأمس (${chosenDayName})`
      : `جلسة ${chosenDayName}`
    : replayMain
      ? 'إعادة جلسة اليوم'
      : round > 1
        ? 'جلسة إضافية'
        : 'جلسة اليوم';

  const label = isOtherDay
    ? isYesterday
      ? 'ابدأ جلسة الأمس'
      : `ابدأ جلسة ${chosenDayName}`
    : replayMain
      ? 'ابدأ جلسة اليوم من جديد'
      : done
        ? 'كمّل في الخطة'
        : started
          ? 'أكمل من هنا'
          : 'ابدأ الجلسة';

  return (
    <section
      className="card relative overflow-hidden p-4 lg:p-6"
      style={{ backgroundImage: step && `radial-gradient(85% 95% at 0% 12%, color-mix(in srgb, ${step.color} 30%, transparent), transparent 70%)` }}
    >
      {done && !isOtherDay && !replayMain && today && <SessionDone work={todaysWork(data)} sessions={sessionsDone(today)} counted={countsForStreak(today)} />}

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <h2 className="truncate text-lg font-extrabold">{heading}</h2>
          {onSelectDay && selectedDay !== undefined && todayIdx !== undefined && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelectDay((selectedDay + 6) % 7)}
                title="اليوم السابق"
                aria-label="اليوم السابق"
                className="grid size-7 place-items-center rounded-md bg-black/25 text-soft hover:bg-raised-hi hover:text-ink"
              >
                <ChevronRight size={16} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => onSelectDay((selectedDay + 1) % 7)}
                title="اليوم التالي"
                aria-label="اليوم التالي"
                className="grid size-7 place-items-center rounded-md bg-black/25 text-soft hover:bg-raised-hi hover:text-ink"
              >
                <ChevronLeft size={16} aria-hidden />
              </button>
              {isOtherDay && (
                <button
                  type="button"
                  onClick={() => onSelectDay(todayIdx)}
                  className="rounded-md bg-brand/20 px-2 py-0.5 text-xs font-extrabold text-brand-hi hover:bg-brand/30"
                >
                  اليوم
                </button>
              )}
            </div>
          )}
        </div>
        <div role="radiogroup" aria-label="مدة الجلسة" className="flex rounded-lg bg-black/25 p-0.5">
          {LENGTHS.map(([value, text]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              title={MODE_NAME[value]}
              onClick={() => void updateSettings({ sessionMode: value })}
              className={cx('num min-h-9 rounded-md px-2.5 text-sm font-bold', mode === value ? 'bg-raised-hi text-ink' : 'text-mute hover:text-ink')}
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {adaptive?.reason && (round === 1 || customDay) && (
          <p className="inline-flex items-center gap-1.5 rounded-lg bg-black/25 px-2.5 py-1 text-xs font-bold text-soft">
            <Sparkles size={13} className="shrink-0 text-gold" aria-hidden />
            <span>{adaptive.reason}</span>
          </p>
        )}
        {!isOtherDay && done && (
          <button
            type="button"
            onClick={() => setReplayMain((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-white/8 px-2.5 py-1 text-xs font-bold text-soft hover:bg-white/14 hover:text-ink"
          >
            <RotateCcw size={12} aria-hidden />
            {replayMain ? 'الرجوع للجلسة الإضافية' : 'إعادة جلسة اليوم الكاملة'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(8.5rem,45%)] items-center gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-8">
        <div className="min-w-0 lg:self-stretch lg:pt-2">
          {block && step && (
            <>
              <p className="text-sm font-bold" style={{ color: step.color }}>
                الخطوة {at + 1} من {blocks.length}
              </p>
              <h3 className="text-2xl leading-tight font-black text-balance lg:text-4xl">{block.kind === 'play' ? 'طبّق ما تعلّمته' : HEADLINE[block.kind]}</h3>
              <p className="mt-1 line-clamp-3 text-[15px] leading-snug text-soft lg:text-lg">{detail}</p>
              <p className="num mt-2 inline-flex items-center gap-1.5 rounded-full bg-black/25 px-2.5 py-0.5 text-sm font-bold text-soft">
                <Clock size={14} aria-hidden /> {minutesText(block.targetSec)}
              </p>
            </>
          )}
          <div className="hidden lg:mt-6 lg:block">
            <Steps blocks={blocks} at={at} started={started} />
            <Button variant="primary" size="lg" icon={done && !customDay ? FastForward : Play} className="mt-5 min-w-64" onClick={begin}>
              {label}
            </Button>
          </div>
        </div>
        <button
          type="button"
          onClick={begin}
          aria-label={label}
          className="overflow-hidden rounded-xl shadow-[0_14px_34px_rgb(0_0_0/0.45)] ring-2 transition-transform duration-200 hover:-translate-y-0.5"
          style={{ ['--tw-ring-color' as string]: step && `color-mix(in srgb, ${step.color} 60%, transparent)` }}
        >
          <MiniBoard fen={found?.board?.fen ?? (block?.kind === 'review' ? START_FEN : EMPTY)} orientation={found?.board?.side} className="w-full rounded-none!" />
        </button>
      </div>

      <div className="lg:hidden">
        <Steps blocks={blocks} at={at} started={started} />
        <Button variant="primary" size="lg" block icon={done && !customDay ? FastForward : Play} className="mt-4" onClick={begin}>
          {label}
        </Button>
      </div>
      {done && !customDay && <p className="mt-2 text-center text-sm text-mute lg:text-start">بلا حد أقصى. ويمكنك الرجوع لليوم السابق أو إعادة جلسة اليوم من الأعلى في أي وقت.</p>}
    </section>
  );
}

const HEADLINE: Record<Exclude<BlockKind, 'play'>, string> = {
  vision: 'القطع المعلّقة والرقعة',
  tactics: 'احسب واكسب',
  calculation: 'تصوّر واحسب',
  strategy: 'ضع خطة محكمة',
  endgames: 'احسم النهاية',
  openings: 'ثبّت افتتاحك',
  masters: 'تعلّم من الأساتذة',
  review: 'راجع مباراتك',
};

/** The session at a glance. Once it has begun, any step opens with one tap. */
function Steps({ blocks, at, started }: { blocks: SessionBlock[]; at: number; started: boolean }) {
  const navigate = useNavigate();
  return (
    <ol className="mt-4 flex items-start" aria-label="خطوات الجلسة">
      {blocks.map((b, i) => {
        const { icon: Icon, color, short } = STEP[b.kind];
        const current = i === at;
        return (
          <Fragment key={`${b.kind}-${i}`}>
            {i > 0 && <li aria-hidden className={cx('mt-[18px] h-1 min-w-1 flex-1 rounded-full sm:mt-5', blocks[i - 1].done ? 'bg-brand' : 'bg-white/10')} />}
            <li className="shrink-0">
              <button
                type="button"
                disabled={!started}
                aria-current={current ? 'step' : undefined}
                onClick={() => {
                  const target = goToBlock(i);
                  if (target) void blockTarget(target.kind).then((t) => navigate(t.route));
                }}
                className="flex w-[46px] flex-col items-center rounded-lg disabled:cursor-default sm:w-14"
              >
                <span
                  className={cx('grid size-9 place-items-center rounded-full sm:size-11', current && !b.done && 'ring-2 ring-current ring-offset-2 ring-offset-card sm:ring-offset-3')}
                  style={b.done ? { background: 'var(--color-brand)', color: '#fff' } : { background: `color-mix(in srgb, ${color} ${current ? 34 : 20}%, transparent)`, color }}
                >
                  {b.done ? <Check size={18} aria-label="تم" /> : <Icon size={18} aria-hidden />}
                </span>
                <span className={cx('mt-1.5 text-[10px] font-bold whitespace-nowrap sm:text-xs', current ? 'text-ink' : 'text-mute')}>{short}</span>
                <span className="num text-[10px] leading-4 text-mute sm:text-[11px]">{Math.round(b.targetSec / 60)} د</span>
              </button>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

function SessionDone({ work, sessions, counted }: { work: string[]; sessions: number; counted: boolean }) {
  return (
    <div className="mb-5 flex items-center gap-3 rounded-2xl bg-brand/18 p-3.5">
      <CircleCheckBig size={40} className="shrink-0 text-brand-hi" aria-hidden />
      <div className="min-w-0">
        <h2 className="text-lg leading-tight font-black">{sessions > 1 ? `أنهيت ${countNoun(sessions, 'جلسة', 'جلستين', 'جلسات', 'جلسة')} اليوم` : 'أنهيت جلسة اليوم'}</h2>
        {work.length > 0 && <p className="text-sm text-soft">{work.join('، ')}</p>}
        {!counted && <p className="text-sm text-soft">تدرّب 10 دقائق في اليوم على الأقل ليُحسب ضمن أيامك المتتالية.</p>}
      </div>
    </div>
  );
}
