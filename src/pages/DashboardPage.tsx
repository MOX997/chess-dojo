import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Castle, Check, ChevronLeft, CircleCheckBig, Eye, FastForward, Flame, History, Play, Puzzle, Route as RouteIcon, RotateCcw, Sprout, Swords, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTrainingData, type TrainingData } from '@/components/dashboard/data';
import { SkillRadar } from '@/components/dashboard/SkillRadar';
import { Button, Card, cx, ProgressBar, Segmented, Spinner } from '@/components/ui';
import { countNoun } from '@/coach/arabic';
import { dayId, type BlockKind, type SessionBlock, type SessionMode } from '@/db/dojoDb';
import { warmUpEngine } from '@/engine/stockfishService';
import { blockTarget, enterSession } from '@/lib/plan';
import { stageOf, stageProgress, weekActivity } from '@/lib/roadmap';
import { BLOCK_INFO, blockTitle, countsForStreak, gamesInPlan, goToBlock, MODE_NAME, previewPlan, roundOf, sessionsDone, streakOf, useSession } from '@/lib/session';
import { updateSettings, useProfile } from '@/lib/settings';
import { computeSkills, weakestSkill } from '@/lib/skills';
import { startOfDay } from '@/lib/srs';
import { PAGE_COLOR } from '@/components/layout/icons';
import { RankStrip } from '@/components/stats/Rank';

const BLOCK_ICON: Record<BlockKind, LucideIcon> = {
  vision: Eye,
  tactics: Puzzle,
  endgames: Castle,
  openings: BookOpen,
  play: Swords,
  review: History,
};

const BLOCK_COLOR: Record<BlockKind, string> = { vision: PAGE_COLOR.vision, tactics: PAGE_COLOR.tactics, endgames: PAGE_COLOR.endgames, openings: PAGE_COLOR.openings, play: PAGE_COLOR.play, review: PAGE_COLOR.review };

/** One-letter Arabic weekday for "2026-12-22". */
const weekday = (id: string): string => {
  const [y, m, d] = id.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('ar-EG', { weekday: 'narrow' });
};

const minutes = (sec: number): string => countNoun(Math.round(sec / 60), 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة');

export default function DashboardPage() {
  const profile = useProfile();
  const data = useTrainingData();
  useEffect(warmUpEngine, []);

  const skills = useMemo(() => (data ? computeSkills({ profile, ...data }) : []), [data, profile]);
  if (!data) return <Spinner />;

  const streak = streakOf(data.logs);
  const weak = weakestSkill(skills);
  const today = new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="mx-auto w-full max-w-6xl p-4 lg:p-6">
      <header className="mb-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-mute">{today}</p>
          <h1 className="truncate text-xl font-extrabold lg:text-2xl">أهلًا {profile.name}</h1>
          <RankStrip seconds={data.logs.reduce((n, l) => n + (l.deletedAt ? 0 : l.totalSec), 0)} />
        </div>
        <Week logs={data.logs} streak={streak.current} />
      </header>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-4">
          <SessionCard data={data} />
          {data.dueCards > 0 && (
            <Link to="/mistakes" className="card flex items-center gap-3 p-4 transition-colors hover:bg-card-hi">
              <RotateCcw size={26} className="shrink-0 text-gold" aria-hidden />
              <span className="flex-1 font-bold">{countNoun(data.dueCards, 'خطأ واحد مستحق للمراجعة', 'خطآن مستحقان للمراجعة', 'أخطاء مستحقة للمراجعة', 'خطأ مستحقًا للمراجعة')}</span>
              <ChevronLeft size={20} className="text-mute" aria-hidden />
            </Link>
          )}
          <StageCard rating={profile.rating} />
        </div>
        <Card title="خريطة مهاراتك">
          <SkillRadar skills={skills} />
          {weak && (
            <Link to={weak.link} className="mt-3 flex items-center gap-3 rounded-xl bg-gold/12 px-3 py-2.5">
              <span className="flex-1 text-sm">
                أكثر ما يرفع مستواك الآن: <b>{weak.name}</b>
              </span>
              <ChevronLeft size={18} className="text-gold" aria-hidden />
            </Link>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Week({ logs, streak }: { logs: Parameters<typeof weekActivity>[0]; streak: number }) {
  const ids = useMemo(() => {
    const out: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      out.push(dayId(d.getTime()));
    }
    return out;
  }, []);
  const days = weekActivity(logs, ids);
  return (
    <div className="flex shrink-0 items-center gap-3">
      <div className="hidden gap-1 sm:flex" aria-label="نشاط آخر سبعة أيام">
        {days.map((d) => (
          <span
            key={d.id}
            title={`${d.id}: ${d.minutes} دقيقة`}
            className={cx('grid size-7 place-items-center rounded-md', d.counted ? 'bg-brand' : d.minutes > 0 ? 'bg-brand/30' : 'bg-white/6')}
          >
            {d.counted ? <Check size={15} aria-hidden /> : <span className="text-xs font-bold text-soft">{weekday(d.id)}</span>}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-1.5 rounded-xl bg-card px-3 py-1.5" aria-label={`${streak} يوم متتالٍ`}>
        <Flame size={22} className={streak ? 'text-gold' : 'text-mute'} aria-hidden />
        <span className="num text-xl font-extrabold">{streak}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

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
    log && log.totalSec >= 60 ? minutes(log.totalSec) : '',
    puzzles ? countNoun(puzzles, 'لغز واحد', 'لغزان', 'ألغاز', 'لغزًا') : '',
    games ? countNoun(games, 'مباراة واحدة', 'مباراتان', 'مباريات', 'مباراة') : '',
    lines ? countNoun(lines, 'خط افتتاح', 'خطا افتتاح', 'خطوط افتتاح', 'خط افتتاح') : '',
    drills ? countNoun(drills, 'نهاية واحدة', 'نهايتان', 'نهايات', 'نهاية') : '',
  ].filter(Boolean);
}

const EXTRA = ['', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة'];

function SessionCard({ data }: { data: TrainingData }) {
  const navigate = useNavigate();
  const { settings, rating } = useProfile();
  const { log, running } = useSession();
  const mode = settings.sessionMode;
  const [preview, setPreview] = useState<SessionBlock[]>([]);
  const today = log?.id === dayId() ? log : null;
  const done = Boolean(today?.completed);
  const round = roundOf(today) + (done ? 1 : 0);
  const started = today !== null && !done && today.mode === mode && (today.current > 0 || today.blocks.some((b) => b.done || b.spentSec > 0) || running);

  useEffect(() => {
    let live = true;
    void previewPlan(mode).then((p) => live && setPreview(p));
    return () => {
      live = false;
    };
  }, [mode, done, round]);

  const blocks = started ? today.blocks : preview;
  const kinds = [...new Set(blocks.map((b) => b.kind))].join();
  const details = useLiveQuery(
    async () => Object.fromEntries(await Promise.all((kinds ? kinds.split(',') : []).map(async (k) => [k, (await blockTarget(k as BlockKind)).detail]))) as Partial<Record<BlockKind, string | null>>,
    [kinds, rating, settings.openRating],
  );
  const total = blocks.reduce((s, b) => s + b.targetSec, 0);
  const spent = started ? blocks.reduce((s, b) => s + (b.done ? b.targetSec : Math.min(b.targetSec, b.spentSec)), 0) : 0;
  const played = today ? today.gameIds.length - (today.gamesBefore ?? 0) : 0;
  const work = done ? todaysWork(data) : [];
  const finished = sessionsDone(today);

  return (
    <Card>
      {done && today && (
        <div className="mb-5 rounded-2xl bg-linear-to-b from-brand/28 to-brand/10 p-4 text-center">
          <CircleCheckBig size={40} className="mx-auto text-brand-hi" aria-hidden />
          <h2 className="mt-1.5 text-xl font-black">{finished > 1 ? `أنهيت ${countNoun(finished, 'جلسة', 'جلستين', 'جلسات', 'جلسة')} اليوم` : 'أنهيت جلسة اليوم'}</h2>
          {work.length > 0 && <p className="mt-0.5 text-soft">{work.join('، ')}</p>}
          {!countsForStreak(today) && <p className="mt-1 text-sm text-soft">تدرّب 10 دقائق في اليوم على الأقل ليُحسب ضمن أيامك المتتالية.</p>}
        </div>
      )}
      <div className="mb-3 flex items-center gap-3">
        <h2 className="flex-1 text-lg font-extrabold">{done ? 'عندك وقت؟ كمّل في الخطة' : round > 1 ? `الجلسة الإضافية ${EXTRA[round - 1] ?? round - 1}` : 'جلسة اليوم'}</h2>
        <span className="text-sm text-mute">{MODE_NAME[mode]}</span>
      </div>
      <Segmented<SessionMode>
        label="مدة الجلسة"
        value={mode}
        onChange={(v) => void updateSettings({ sessionMode: v })}
        options={[
          { value: 30, label: '30 دقيقة' },
          { value: 60, label: '60 دقيقة' },
          { value: 180, label: round > 1 ? 'ساعتان' : '3 ساعات' },
        ]}
      />

      <ol className="mt-3 space-y-1.5">
        {blocks.map((b, i) => {
          const Icon = BLOCK_ICON[b.kind];
          const current = started && i === today.current;
          const color = BLOCK_COLOR[b.kind];
          const games = b.games ?? gamesInPlan(mode);
          const text = b.kind === 'play' && played > 0 && !b.done ? `لعبت ${Math.min(played, games)} من ${games}` : b.swapped ? 'يوم النهايات الأسبوعي بدل التكتيك' : (details?.[b.kind] ?? BLOCK_INFO[b.kind].text);
          return (
            <li key={`${b.kind}-${i}`}>
              <button
                type="button"
                disabled={!started}
                onClick={() => {
                  const target = goToBlock(i);
                  if (target) void blockTarget(target.kind).then((t) => navigate(t.route));
                }}
                className={cx('flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-1.5 text-start', current ? 'bg-brand/16 ring-1 ring-brand/40' : 'bg-black/18', started && 'hover:bg-white/8')}
              >
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-xl"
                  style={b.done ? { background: 'var(--color-brand)', color: '#fff' } : { background: `color-mix(in srgb, ${color} 20%, transparent)`, color }}
                >
                  {b.done ? <Check size={21} aria-label="تم" /> : <Icon size={21} aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cx('block leading-tight font-bold', b.done && 'text-mute line-through')}>{blockTitle(b)}</span>
                  <span className="block truncate text-xs text-mute">{text}</span>
                </span>
                <span className="shrink-0 text-sm font-bold text-mute">{minutes(b.targetSec)}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {started && <ProgressBar value={spent / Math.max(1, total)} className="mt-3" />}
      <Button variant="primary" size="lg" block icon={done ? FastForward : Play} className="mt-4" onClick={() => void enterSession(mode).then((route) => navigate(route))}>
        {done ? 'كمّل في الخطة' : started ? 'أكمل الجلسة' : 'ابدأ الجلسة'}
      </Button>
      {done && <p className="mt-2 text-center text-sm text-mute">بلا حد أقصى. كل جلسة إضافية تأخذ ما لم يأتِ دوره في التي قبلها.</p>}
    </Card>
  );
}

/* ------------------------------------------------------------------ */

function StageCard({ rating }: { rating: number }) {
  const stage = stageOf(rating);
  return (
    <Link to="/roadmap" className="card block p-4 transition-colors hover:bg-card-hi">
      <div className="flex items-center gap-3">
        <span className="num grid size-12 shrink-0 place-items-center rounded-xl bg-gold text-2xl font-extrabold text-[#302e2b]" aria-label={stage.name}>
          {stage.id || <Sprout size={26} aria-hidden />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block leading-tight font-extrabold">{stage.name}: {stage.title}</span>
          <span className="block text-sm text-mute">{stage.focus}</span>
        </span>
        <RouteIcon size={20} className="shrink-0 text-mute" aria-hidden />
      </div>
      <ProgressBar value={stageProgress(rating)} tone="gold" className="mt-3" />
      <div className="num mt-1 flex justify-between text-xs font-bold text-mute">
        <span>{stage.from}</span>
        <span className="text-ink">{rating}</span>
        <span>{stage.to}</span>
      </div>
    </Link>
  );
}
