import { BookOpen, Castle, Check, ChevronLeft, CircleCheckBig, Eye, Flame, History, Play, Puzzle, Route as RouteIcon, RotateCcw, Swords, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTrainingData } from '@/components/dashboard/data';
import { SkillRadar } from '@/components/dashboard/SkillRadar';
import { Button, Card, cx, ProgressBar, Segmented, Spinner } from '@/components/ui';
import { countNoun } from '@/coach/arabic';
import { dayId, type BlockKind, type SessionBlock, type SessionMode } from '@/db/dojoDb';
import { warmUpEngine } from '@/engine/stockfishService';
import { stageOf, stageProgress, weekActivity } from '@/lib/roadmap';
import { BLOCK_INFO, countsForStreak, gamesInPlan, goToBlock, isolate, MODE_NAME, previewPlan, startSession, streakOf, useSession } from '@/lib/session';
import { updateSettings, useProfile } from '@/lib/settings';
import { computeSkills, weakestSkill } from '@/lib/skills';

const BLOCK_ICON: Record<BlockKind, LucideIcon> = {
  vision: Eye,
  tactics: Puzzle,
  endgames: Castle,
  openings: BookOpen,
  play: Swords,
  review: History,
};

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
        </div>
        <Week logs={data.logs} streak={streak.current} />
      </header>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-4">
          <SessionCard gamesToday={data.games.filter((g) => g.source === 'strict' && dayId(g.createdAt) === dayId()).length} />
          {data.dueCards > 0 && (
            <Link to="/mistakes" className="card flex items-center gap-3 p-4 transition-colors hover:bg-[#2b2926]">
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

function SessionCard({ gamesToday }: { gamesToday: number }) {
  const navigate = useNavigate();
  const { settings } = useProfile();
  const { log, running } = useSession();
  const mode = settings.sessionMode;
  const [preview, setPreview] = useState<SessionBlock[]>([]);
  const started = log !== null && log.mode === mode && (log.current > 0 || log.blocks.some((b) => b.done || b.spentSec > 0) || running);

  useEffect(() => {
    let live = true;
    void previewPlan(mode).then((p) => live && setPreview(p));
    return () => {
      live = false;
    };
  }, [mode]);

  const blocks = started ? log.blocks : preview;
  const done = started && log.completed;
  const total = blocks.reduce((s, b) => s + b.targetSec, 0);
  const spent = started ? blocks.reduce((s, b) => s + (b.done ? b.targetSec : Math.min(b.targetSec, b.spentSec)), 0) : 0;
  const planGames = gamesInPlan(mode);

  const begin = async () => {
    const plan = await startSession(mode);
    navigate(BLOCK_INFO[plan.blocks[plan.current].kind].route);
  };

  return (
    <Card>
      <div className="mb-3 flex items-center gap-3">
        <h2 className="flex-1 text-lg font-extrabold">جلسة اليوم</h2>
        <span className="text-sm text-mute">{MODE_NAME[mode]}</span>
      </div>
      <Segmented<SessionMode>
        label="مدة الجلسة"
        value={mode}
        onChange={(v) => void updateSettings({ sessionMode: v })}
        options={[
          { value: 30, label: '30 دقيقة' },
          { value: 60, label: '60 دقيقة' },
          { value: 180, label: '3 ساعات' },
        ]}
      />

      <ol className="mt-3 space-y-1.5">
        {blocks.map((b, i) => {
          const Icon = BLOCK_ICON[b.kind];
          const info = BLOCK_INFO[b.kind];
          const current = started && !done && i === log.current;
          const title = b.kind === 'play' && planGames === 1 ? `مباراة ${isolate('10+0')}` : info.title;
          return (
            <li key={`${b.kind}-${i}`}>
              <button
                type="button"
                disabled={!started || done}
                onClick={() => {
                  const target = goToBlock(i);
                  if (target) navigate(BLOCK_INFO[target.kind].route);
                }}
                className={cx('flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-start', current ? 'bg-brand/16' : 'bg-black/18', started && !done && 'hover:bg-white/8')}
              >
                <span className={cx('grid size-9 shrink-0 place-items-center rounded-lg', b.done ? 'bg-brand text-white' : current ? 'bg-brand/30 text-brand-hi' : 'bg-white/8 text-soft')}>
                  {b.done ? <Check size={20} aria-label="تم" /> : <Icon size={20} aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cx('block leading-tight font-bold', b.done && 'text-mute line-through')}>{title}</span>
                  <span className="block truncate text-xs text-mute">
                    {b.kind === 'play' && gamesToday > 0 ? `لعبت ${Math.min(gamesToday, 9)} من ${planGames} اليوم` : b.swapped ? 'يوم النهايات الأسبوعي بدل التكتيك' : info.text}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-bold text-mute">{minutes(b.targetSec)}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {started && !done && <ProgressBar value={spent / Math.max(1, total)} className="mt-3" />}
      {done ? (
        <div className="mt-4 rounded-xl bg-brand/16 px-3 py-3 text-center">
          <p className="flex items-center justify-center gap-2 font-bold">
            <CircleCheckBig size={22} className="text-brand" aria-hidden /> أنهيت جلسة اليوم. أراك غدًا.
          </p>
          {!countsForStreak(log) && <p className="mt-1 text-sm text-soft">تدرّب 10 دقائق في اليوم على الأقل ليُحسب ضمن أيامك المتتالية.</p>}
        </div>
      ) : (
        <Button variant="primary" size="lg" block icon={Play} className="mt-4" onClick={() => void begin()}>
          {started ? 'أكمل الجلسة' : 'ابدأ الجلسة'}
        </Button>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */

function StageCard({ rating }: { rating: number }) {
  const stage = stageOf(rating);
  return (
    <Link to="/roadmap" className="card block p-4 transition-colors hover:bg-[#2b2926]">
      <div className="flex items-center gap-3">
        <span className="num grid size-12 shrink-0 place-items-center rounded-xl bg-gold text-2xl font-extrabold text-[#302e2b]" aria-label={`المرحلة ${stage.id}`}>
          {stage.id}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block leading-tight font-extrabold">المرحلة {['الأولى', 'الثانية', 'الثالثة', 'الرابعة'][stage.id - 1]}: {stage.title}</span>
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
