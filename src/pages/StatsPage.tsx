import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarDays, ChartNoAxesCombined, ChevronLeft, Dumbbell, Map as MapIcon, Target } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { countNoun } from '@/coach/arabic';
import { MOTIF_AR } from '@/coach/motifs';
import { CoachReportCard } from '@/components/dashboard/CoachReportCard';
import { Better, RankCard } from '@/components/stats/Rank';
import { Button, Card, cx, EmptyState, PageTitle, Spinner } from '@/components/ui';
import { dayId, db } from '@/db/dojoDb';
import type { Phase } from '@/lib/chessUtils';
import { buildCoachReport, type CoachReport } from '@/lib/coachReport';
import { endgameProgress } from '@/lib/endgames';
import { trainingCalendar, type CalendarDay, type Insights, type Trend } from '@/lib/insights';
import { openingProgress } from '@/lib/openings';
import { stageOf } from '@/lib/roadmap';
import { countsForStreak } from '@/lib/session';
import { useProfile } from '@/lib/settings';

const PHASE_AR: Record<Phase, string> = { opening: 'الافتتاح', middlegame: 'وسط المباراة', endgame: 'النهاية' };
const PHASE_LINK: Record<Phase, string> = { opening: '/openings', middlegame: '/strategy', endgame: '/endgames' };
const shortDate = (at: number): string => new Date(at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' });

export default function StatsPage() {
  const navigate = useNavigate();
  const profile = useProfile();
  const data = useLiveQuery(async () => {
    const [games, cards, logs, progress, endgames, openings] = await Promise.all([
      db.games.toArray(),
      db.mistakeCards.toArray(),
      db.dailyLogs.toArray(),
      db.progressRecords.toArray(),
      endgameProgress(),
      openingProgress(),
    ]);
    return {
      games: games.filter((g) => !g.deletedAt),
      cards: cards.filter((c) => !c.deletedAt),
      logs: logs.filter((l) => !l.deletedAt),
      progress,
      endgames,
      openings,
    };
  }, []);
  const report = useMemo(() => (data ? buildCoachReport({ profile, ...data }) : null), [data, profile]);
  if (!data || !report) return <Spinner />;
  const { logs } = data;
  const { insights } = report;
  const seconds = logs.reduce((n, l) => n + l.totalSec, 0);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4 lg:p-6">
      <PageTitle title="تقدّمك" subtitle="رتبتك، نقاط ضعفك وقوتك، وأين تكسب وتخسر النقاط" />
      <RankCard seconds={seconds} />
      {insights.games > 0 && <CoachReportCard report={report} showCycle={false} />}

      <Link to="/roadmap" className="card flex min-h-16 items-center gap-3 px-4 transition-colors hover:bg-card-hi">
        <MapIcon size={24} className="shrink-0 text-brand" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold">خارطة الطريق</span>
          <span className="block truncate text-sm text-mute">
            {stageOf(profile.rating).name}: {stageOf(profile.rating).title}، وشروط الانتقال إلى ما بعدها
          </span>
        </span>
        <ChevronLeft size={20} className="text-mute" aria-hidden />
      </Link>

      {insights.games === 0 ? (
        <EmptyState
          icon={ChartNoAxesCombined}
          title="الأرقام تبدأ من أول مباراة"
          text="اكتب اسمك في Chess.com أو Lichess، وسأحلل آخر مبارياتك وأخبرك أين تخسر النقاط."
          action={
            <Button variant="primary" onClick={() => navigate('/review')}>
              هات مبارياتي
            </Button>
          }
        />
      ) : (
        <Numbers insights={insights} />
      )}
      {insights.games === 0 ? (
        <Calendar logs={logs} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <Leaks insights={insights} habits={report.habits} />
            <Openings insights={insights} />
          </div>
          <div className="space-y-4">
            <AccuracyChart insights={insights} />
            <Phases insights={insights} />
            <Calendar logs={logs} />
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Tile({ label, value, trend, lowerIsBetter, unit }: { label: string; value: string; trend?: Trend; lowerIsBetter?: boolean; unit?: string }) {
  const delta = trend && trend.before !== null ? trend.now - trend.before : null;
  const digits = lowerIsBetter ? 1 : 0;
  const shown = delta === null ? 0 : Number(delta.toFixed(digits));
  const good = lowerIsBetter ? shown < 0 : shown > 0;
  return (
    <div className="card px-4 py-3">
      <div className="text-sm text-mute">{label}</div>
      <div className="num mt-0.5 text-2xl font-black">{value}</div>
      <div className="mt-0.5 min-h-5 text-xs font-semibold text-soft">
        {delta === null ? (
          <span className="text-mute">{unit}</span>
        ) : shown === 0 ? (
          <span className="text-mute">ثابت</span>
        ) : (
          <>
            <Better up={good} /> <bdi className="num">{Math.abs(shown).toFixed(digits)}</bdi> {good ? 'أفضل' : 'أضعف'} من العشر قبلها
          </>
        )}
      </div>
    </div>
  );
}

function Numbers({ insights }: { insights: Insights }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile label="مباريات محللة" value={String(insights.games)} unit="هنا وفي المواقع" />
      <Tile label="النقاط" value={`${Math.round(insights.score * 100)}%`} unit="الفوز 1، والتعادل نصف" />
      <Tile label="الدقة في آخر 10" value={`${Math.round(insights.accuracy.now)}%`} trend={insights.accuracy} unit="كلما زادت كان أفضل" />
      <Tile label="أخطاء فادحة في المباراة" value={insights.blunders.now.toFixed(1)} trend={insights.blunders} lowerIsBetter unit="كلما قلّت كان أفضل" />
    </div>
  );
}

/** One series, so the title names it and no legend is needed. */
function AccuracyChart({ insights }: { insights: Insights }) {
  const navigate = useNavigate();
  const points = insights.series.map((p, i) => ({ ...p, n: i + 1 }));
  // Evenly spaced labels that always include the latest game.
  const step = Math.ceil(points.length / 8);
  const ticks = points.map((p) => p.n).filter((n) => (points.length - n) % step === 0);
  const low = Math.max(0, Math.floor((Math.min(...points.map((p) => p.accuracy)) - 8) / 10) * 10);
  return (
    <Card title="دقتك مباراة بعد مباراة" icon={ChartNoAxesCombined}>
      {points.length < 3 ? (
        <p className="py-6 text-center text-mute">يظهر الخط بعد ثلاث مباريات محللة.</p>
      ) : (
        <div dir="ltr" className="h-52" role="img" aria-label={points.map((p) => `${p.accuracy}%`).join('، ')}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
              <CartesianGrid stroke="#3a3835" vertical={false} />
              <XAxis dataKey="n" ticks={ticks} interval={0} tick={{ fill: '#a9a59f', fontSize: 12 }} tickLine={false} axisLine={{ stroke: '#4a4743' }} />
              <YAxis domain={[low, 100]} tickCount={5} tick={{ fill: '#a9a59f', fontSize: 12 }} tickLine={false} axisLine={false} width={50} />
              <Tooltip
                cursor={{ stroke: '#a9a59f' }}
                content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as (typeof points)[number] | undefined;
                  return active && p ? (
                    <div dir="rtl" className="rounded-lg bg-[#171614] px-3 py-2 text-sm shadow-xl">
                      <div className="num font-extrabold">{p.accuracy}%</div>
                      <div className="text-xs text-mute">
                        ضد {p.opponent}، {shortDate(p.at)}
                      </div>
                    </div>
                  ) : null;
                }}
              />
              <Line dataKey="accuracy" stroke="#81b64c" strokeWidth={2} dot={points.length <= 20 ? { r: 4, fill: '#81b64c', stroke: '#21201d', strokeWidth: 2 } : false} activeDot={{ r: 6, onClick: (_, e) => navigate(`/review/${(e as unknown as { payload: { id: string } }).payload.id}`) }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

function BarRow({ label, share, value, color, action }: { label: ReactNode; share: number; value: string; color: string; action?: ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <span className="w-26 shrink-0 text-sm leading-tight font-semibold sm:w-32">{label}</span>
      <span className="h-3 min-w-0 flex-1 rounded-e-[4px] bg-black/25">
        <span className="block h-full rounded-e-[4px]" style={{ width: `${Math.max(2, share * 100)}%`, background: color }} />
      </span>
      <span className="num w-10 shrink-0 text-end font-extrabold">{value}</span>
      {action}
    </li>
  );
}

function Leaks({ insights, habits }: { insights: Insights; habits: CoachReport['habits'] }) {
  const navigate = useNavigate();
  // Until there are enough games to compare with the opponents, the kinds of mistakes in the bank are shown.
  const rows = habits.length
    ? habits.map((h) => ({ ...h, count: h.mine }))
    : insights.motifs.map((m) => ({
        title: MOTIF_AR[m.motif],
        count: m.count,
        theirs: null,
        route: m.trainable ? `/tactics?motif=${m.motif}` : m.motif === 'threat' ? '/calculation?tab=candidates&focus=threat' : '/mistakes',
      }));
  const top = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card title="أين تخسر النقاط" icon={Target}>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-mute">لا أخطاء فادحة مسجلة حتى الآن.</p>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <BarRow
              key={r.title}
              label={
                <>
                  {r.title}
                  {r.theirs !== null && (
                    <span className="block text-xs font-normal text-mute">
                      خصومك <span className="num">{r.theirs}</span>
                    </span>
                  )}
                </>
              }
              share={r.count / top}
              value={String(r.count)}
              color="#e58f2a"
              action={
                <button
                  type="button"
                  onClick={() => navigate(r.route)}
                  className="grid size-9 shrink-0 place-items-center rounded-lg bg-raised text-soft hover:text-ink"
                  aria-label={`تدرّب على ${r.title}`}
                  title="تدرّب عليها"
                >
                  <Dumbbell size={17} aria-hidden />
                </button>
              }
            />
          ))}
        </ul>
      )}
    </Card>
  );
}

function Phases({ insights }: { insights: Insights }) {
  const measured = insights.phases.filter((p) => p.moves >= 8);
  const weakest = measured.length > 1 ? measured.reduce((a, b) => (b.accuracy < a.accuracy ? b : a)) : null;
  const strongest = measured.length > 1 ? measured.reduce((a, b) => (b.accuracy > a.accuracy ? b : a)) : null;
  return (
    <Card title="دقتك في كل مرحلة">
      <ul className="space-y-3">
        {insights.phases.map((p) => (
          <BarRow key={p.phase} label={PHASE_AR[p.phase]} share={p.accuracy / 100} value={p.moves ? `${Math.round(p.accuracy)}%` : '—'} color="#81b64c" />
        ))}
      </ul>
      {strongest && (!weakest || strongest.phase !== weakest.phase) && (
        <div className="mt-3 rounded-xl bg-brand/12 px-3 py-2 text-sm text-soft">
          الأقوى الآن: <b className="text-brand-hi">{PHASE_AR[strongest.phase]}</b> ({Math.round(strongest.accuracy)}%).
        </div>
      )}
      {weakest && (
        <Link to={PHASE_LINK[weakest.phase]} className="mt-2.5 flex items-center gap-2 rounded-xl bg-gold/12 px-3 py-2.5 text-sm">
          <span className="flex-1">
            الأضعف الآن: <b>{PHASE_AR[weakest.phase]}</b>. ابدأ تدريبه.
          </span>
          <ChevronLeft size={18} className="text-gold" aria-hidden />
        </Link>
      )}
    </Card>
  );
}

function Openings({ insights }: { insights: Insights }) {
  return (
    <Card title="نتائج افتتاحياتك">
      {insights.openings.length === 0 ? (
        <p className="py-6 text-center text-mute">تظهر بعد مباريات فيها افتتاح معروف.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-mute">
                <th className="px-1.5 pb-1.5 text-start font-semibold">الافتتاح</th>
                <th className="px-1.5 pb-1.5 font-semibold">مباريات</th>
                <th className="px-1.5 pb-1.5 font-semibold">النقاط</th>
                <th className="px-1.5 pb-1.5 text-end font-semibold">الدقة</th>
              </tr>
            </thead>
            <tbody>
              {insights.openings.map((o) => (
                <tr key={`${o.name}${o.color}`} className="border-t border-white/7">
                  <td className="px-1.5 py-2">
                    <span className="flex items-center gap-2 font-semibold">
                      <span className={cx('size-3 shrink-0 rounded-[3px] border', o.color === 'w' ? 'border-white bg-[#f4f1ea]' : 'border-white/45 bg-[#2a2826]')} role="img" aria-label={o.color === 'w' ? 'بالأبيض' : 'بالأسود'} />
                      <span className="leading-tight">{o.name}</span>
                    </span>
                  </td>
                  <td className="num px-1.5 py-2 text-center text-soft">{o.games}</td>
                  <td className={cx('num px-1.5 py-2 text-center font-extrabold', o.games >= 3 && (o.score >= 0.55 ? 'text-brand-hi' : o.score <= 0.4 ? 'text-[#ff9d98]' : ''))}>{Math.round(o.score * 100)}%</td>
                  <td className="num px-1.5 py-2 text-end text-soft">{Math.round(o.accuracy)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */

const LEVELS: [minutes: number, color: string][] = [
  [60, '#a3d160'],
  [30, '#81b64c'],
  [10, '#5b8236'],
  [1, '#3d5528'],
];
const tint = (day: CalendarDay): string => (day.future ? 'transparent' : (LEVELS.find(([m]) => day.minutes >= m)?.[1] ?? 'rgb(255 255 255 / 0.06)'));

function Calendar({ logs }: { logs: Parameters<typeof trainingCalendar>[0] }) {
  const weeks = useMemo(() => trainingCalendar(logs, 18), [logs]);
  const month = useMemo(() => {
    const since = dayId(Date.now() - 30 * 86_400_000);
    return logs.filter((l) => l.id >= since && countsForStreak(l)).length;
  }, [logs]);
  return (
    <Card title="أيام التدريب" icon={CalendarDays} action={<span className="text-sm text-mute">{month ? `${countNoun(month, 'يوم واحد', 'يومان', 'أيام', 'يومًا')} في آخر شهر` : ''}</span>}>
      <div className="flex max-w-xl gap-[3px] sm:gap-1" role="img" aria-label={`تدربت ${month} يومًا في آخر ثلاثين يومًا`}>
        {weeks.map((week, w) => (
          <div key={week[0].id} className={cx('flex flex-1 flex-col gap-[3px] sm:gap-1', w < 5 && 'max-[420px]:hidden')}>
            {week.map((day) => (
              <span key={day.id} title={day.future ? undefined : `${day.id}: ${day.minutes} دقيقة`} className="aspect-square rounded-[4px]" style={{ background: tint(day) }} />
            ))}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5 text-xs text-mute">
        أقل
        {[...LEVELS].reverse().map(([m, c]) => (
          <span key={m} className="size-3 rounded-[3px]" style={{ background: c }} aria-hidden />
        ))}
        أكثر من ساعة
      </div>
    </Card>
  );
}
