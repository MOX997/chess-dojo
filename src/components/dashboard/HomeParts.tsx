import { BookOpen, Castle, Check, ChevronLeft, Download, Flame, GraduationCap, History, RotateCcw, Swords, Target, type LucideIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { MOTIF_AR } from '@/coach/motifs';
import type { TrainingData } from '@/components/dashboard/data';
import { useBadges } from '@/components/layout/badges';
import { PAGE_COLOR } from '@/components/layout/icons';
import { LogoIcon } from '@/components/layout/Logo';
import { RankStrip } from '@/components/stats/Rank';
import { cx } from '@/components/ui';
import { dayId } from '@/db/dojoDb';
import { LESSONS_UP_TO, nextLesson, useLessonProgress } from '@/lib/lessons';
import { LEVELS } from '@/lib/rating';
import { stageOf, weekActivity } from '@/lib/roadmap';
import { STREAK_SECONDS } from '@/lib/session';
import { useProfile } from '@/lib/settings';
import type { Skill } from '@/lib/skills';
import { readLiveGame } from '@/pages/play/liveGame';
import { DEFAULT_PLAYER } from '@/lib/brand';

/** One-letter Arabic weekday for "2026-12-22". */
const weekday = (id: string): string => {
  const [y, m, d] = id.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('ar-EG', { weekday: 'narrow' });
};

const hoursText = (min: number): string => (min < 60 ? countNoun(min, 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة') : `${(min / 60).toFixed(min % 60 && min < 600 ? 1 : 0)} ساعة`);

/** Who is playing, how the week went, and the rank it has earned. */
export function Greeting({ data, streak }: { data: TrainingData; streak: number }) {
  const { name } = useProfile();
  const hour = new Date().getHours();
  const hello = hour >= 4 && hour < 12 ? 'صباح الخير' : 'مساء الخير';
  const ids = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - 6 + i);
        return dayId(d.getTime());
      }),
    [],
  );
  const days = weekActivity(data.logs, ids);
  const total = days.reduce((n, d) => n + d.minutes, 0);
  return (
    <header className="mb-4 gap-x-8 lg:mb-5 lg:flex lg:items-end">
      <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl leading-tight font-black lg:text-3xl">{name && name !== DEFAULT_PLAYER ? `${hello} يا ${name}` : hello}</h1>
          <RankStrip seconds={data.logs.reduce((n, l) => n + (l.deletedAt ? 0 : l.totalSec), 0)} />
        </div>
        <div className="flex shrink-0 flex-col items-center rounded-2xl bg-card px-3.5 py-1.5 lg:hidden" aria-label={`${streak} يوم متتالٍ`}>
          <StreakCount streak={streak} />
        </div>
      </div>
      <div className="mt-3 flex items-center gap-4 lg:mt-0">
        <ol className="grid flex-1 grid-cols-7 lg:flex lg:gap-2" aria-label={`نشاط آخر سبعة أيام: ${hoursText(total)}`}>
          {days.map((d, i) => {
            const share = Math.min(1, (d.minutes * 60) / STREAK_SECONDS);
            const today = i === 6;
            return (
              <li key={d.id} className="flex flex-col items-center gap-0.5" title={`${d.id}: ${d.minutes} دقيقة`}>
                <span
                  className={cx('grid size-9 place-items-center rounded-full', d.counted && 'bg-brand text-white', today && !d.counted && 'ring-2 ring-gold/70')}
                  style={d.counted ? undefined : { background: `conic-gradient(rgb(129 182 76 / 0.55) ${share * 360}deg, var(--color-card) 0)` }}
                >
                  {d.counted ? <Check size={18} strokeWidth={3} aria-hidden /> : <span className="num text-xs font-bold text-soft">{d.minutes > 0 ? d.minutes : ''}</span>}
                </span>
                <span className={cx('text-xs font-bold', today ? 'text-gold' : 'text-mute')}>{today ? 'اليوم' : weekday(d.id)}</span>
              </li>
            );
          })}
        </ol>
        <div className="hidden flex-col items-center rounded-2xl bg-card px-4 py-1.5 lg:flex" aria-label={`${streak} يوم متتالٍ`}>
          <StreakCount streak={streak} />
        </div>
      </div>
    </header>
  );
}

const StreakCount = ({ streak }: { streak: number }) => (
  <>
    <span className="flex items-center gap-1.5">
      <Flame size={22} className={streak ? 'text-gold' : 'text-mute'} aria-hidden />
      <span className="num text-2xl leading-8 font-black">{streak}</span>
    </span>
    <span className="text-[11px] leading-4 font-bold text-mute">أيام متتالية</span>
  </>
);

/** The whole road on one line, 500 to 2500, with the player standing on it. */
export function LevelPath({ rating }: { rating: number }) {
  const stage = stageOf(rating);
  const [low, high] = [LEVELS[0], LEVELS[LEVELS.length - 1]];
  const at = Math.max(0, Math.min(1, (rating - low) / (high - low))) * 100;
  const left = stage.to - rating;
  return (
    <Link to="/roadmap" className="card block p-4 transition-colors hover:bg-card-hi lg:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-extrabold">{left > 0 ? <>طريقك إلى <bdi className="num">{stage.to}</bdi></> : 'وصلت إلى القمة'}</h2>
        {left > 0 && <span className="num text-sm font-bold text-gold">باقي {left} نقطة</span>}
      </div>
      <div className="relative mx-4 mt-13 mb-9 h-2 rounded-full bg-black/40" role="img" aria-label={`تقييمك ${rating} على طريق من ${low} إلى ${high}`}>
        <span className="absolute inset-y-0 start-0 rounded-full bg-gold" style={{ width: `${at}%` }} />
        {LEVELS.map((n, i) => {
          const reached = rating >= n;
          return (
            <span key={n} className="absolute top-1/2" style={{ insetInlineStart: `${i * 25}%` }}>
              <span className={cx('absolute size-4 translate-x-1/2 -translate-y-1/2 rounded-full border-[3px]', reached ? 'border-gold bg-gold' : 'border-raised-hi bg-card')} />
              <span className={cx('num absolute top-3 translate-x-1/2 text-sm font-extrabold', n === stage.to ? 'text-gold' : reached ? 'text-ink' : 'text-mute')}>{n}</span>
            </span>
          );
        })}
        <span className="absolute bottom-1.5 flex translate-x-1/2 flex-col items-center" style={{ insetInlineStart: `${at}%` }}>
          <LogoIcon size={42} aria-hidden />
        </span>
      </div>
      <p className="text-sm leading-snug text-soft">
        <b className="text-ink">{stage.title}:</b> {stage.focus}
      </p>
    </Link>
  );
}

interface Item {
  to: string;
  icon: LucideIcon;
  color: string;
  title: string;
  text: string;
}

/** Only what really waits: nothing here is a plain menu link. */
export function Waiting({ data, weak }: { data: TrainingData; weak: Skill | null }) {
  const badges = useBadges();
  const { settings, rating } = useProfile();
  const lessons = useLessonProgress();
  const live = readLiveGame();
  const items: Item[] = [];
  if (live) items.push({ to: '/play', icon: Swords, color: PAGE_COLOR.play, title: 'مباراة لم تكتمل', text: `ضد ${live.config.botName}. أكملها من حيث توقفت.` });
  if (data.dueCards) items.push({ to: '/mistakes', icon: RotateCcw, color: PAGE_COLOR.mistakes, title: countNoun(data.dueCards, 'خطأ واحد مستحق', 'خطآن مستحقان', 'أخطاء مستحقة', 'خطأ مستحقًا'), text: 'من مبارياتك. حلّها قبل أن تتكرر.' });
  const lines = badges['/openings'] ?? 0;
  if (lines) items.push({ to: '/openings/run?set=due', icon: BookOpen, color: PAGE_COLOR.openings, title: countNoun(lines, 'خط افتتاح مستحق', 'خطا افتتاح مستحقان', 'خطوط افتتاح مستحقة', 'خط افتتاح مستحقًا'), text: 'دقيقة لكل خط تكفي ليبقى في ذاكرتك.' });
  const endDue = badges['/endgames'] ?? 0;
  if (endDue) items.push({ to: '/endgames', icon: Castle, color: PAGE_COLOR.endgames, title: countNoun(endDue, 'نهاية مستحقة للمراجعة', 'نهايتان مستحقتان للمراجعة', 'نهايات مستحقة للمراجعة', 'نهاية مستحقة للمراجعة'), text: 'راجعها ضد Stockfish لتبقى راسخة في ذاكرتك.' });
  const games = badges['/review'] ?? 0;
  if (games) items.push({ to: '/review', icon: History, color: PAGE_COLOR.review, title: countNoun(games, 'مباراة تنتظر المراجعة', 'مباراتان تنتظران المراجعة', 'مباريات تنتظر المراجعة', 'مباراة تنتظر المراجعة'), text: 'صحّح أخطاءك بنفسك قبل أن ترى الحل.' });
  if (!settings.chesscomUser && !settings.lichessUser) items.push({ to: '/review', icon: Download, color: PAGE_COLOR.stats, title: 'هات مبارياتك', text: 'اكتب اسمك في Chess.com أو Lichess، ونحلل آخر مبارياتك.' });
  const lesson = nextLesson(lessons);
  if (lesson && (rating < LESSONS_UP_TO || lessons.size)) items.push({ to: `/lessons/${lesson.motif}`, icon: GraduationCap, color: PAGE_COLOR.lessons, title: `الدرس التالي: ${MOTIF_AR[lesson.motif]}`, text: 'فكرة واحدة تلعبها بنفسك، ثم ستة ألغاز عليها.' });
  if (weak) items.push({ to: weak.link, icon: Target, color: PAGE_COLOR.review, title: `نقطة ضعفك: ${weak.name}`, text: 'هنا ترفع مستواك أسرع من أي مكان آخر.' });
  if (!items.length) return null;
  return (
    <section aria-label="ينتظرك">
      <h2 className="mb-2 px-1 text-lg font-extrabold">ينتظرك</h2>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.title}>
            <Link to={item.to} className="card group flex min-h-17 items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-card-hi">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${item.color} 22%, transparent)`, color: item.color }}>
                <item.icon size={22} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block leading-tight font-extrabold">{item.title}</span>
                <span className="block text-sm leading-snug text-mute">{item.text}</span>
              </span>
              <ChevronLeft size={20} className="shrink-0 text-mute transition-transform group-hover:-translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
