import { ChevronLeft, CircleCheckBig, Lock, LockOpen, Sprout, TrendingUp } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useTrainingData } from '@/components/dashboard/data';
import { Button, Card, Chip, cx, PageTitle, ProgressBar, Spinner } from '@/components/ui';
import type { ProgressRecord } from '@/db/dojoDb';
import { gatesFor, openRatingFor, STAGES, stageOf } from '@/lib/roadmap';
import { contentRating, openContent, useProfile } from '@/lib/settings';

export default function RoadmapPage() {
  const profile = useProfile();
  const data = useTrainingData();
  const gates = useMemo(() => {
    if (!data) return [];
    const strategyDone = new Set(data.progress.filter((p) => !p.deletedAt && p.kind === 'strategy' && p.score >= 1 && p.ref).map((p) => p.ref)).size;
    return gatesFor({ profile, ...data, strategyDone });
  }, [data, profile]);
  if (!data) return <Spinner />;
  const stage = stageOf(profile.rating);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 lg:p-6">
      <PageTitle title="خارطة الطريق" subtitle="من المبتدئ إلى 2500، ولكل مرحلة شروط واضحة" />

      <Card title={`${stage.name}: ${stage.title}`} action={<Chip tone="gold">{gates.filter((g) => g.done).length} من {gates.length}</Chip>}>
        <p className="mb-3 text-soft">{stage.focus}</p>
        <ul className="space-y-1">
          {gates.map((g) => (
            <li key={g.label}>
              <Link to={g.link} className="flex min-h-13 items-center gap-3 rounded-lg px-2 hover:bg-white/6">
                {g.done ? <CircleCheckBig size={22} className="shrink-0 text-brand" aria-label="تحقق" /> : <span className="size-[22px] shrink-0 rounded-full border-2 border-white/25" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{g.label}</span>
                    <span className="num shrink-0 text-sm text-mute">
                      <b className="text-ink">{g.current}</b> / {g.target}
                    </span>
                  </span>
                  <ProgressBar value={g.done ? 1 : g.progress} tone={g.done ? 'brand' : 'gold'} className="mt-1 h-1.5!" />
                </span>
                <ChevronLeft size={18} className="shrink-0 text-mute" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-mute">متوسط الأخطاء والدقة يُحسبان بعد خمس مباريات مُراجعة على الأقل.</p>
      </Card>

      <RatingHistory rows={data.progress} />

      <ol className="space-y-3">
        {STAGES.map((s) => {
          const passed = profile.rating >= s.to;
          const current = s.id === stage.id;
          const ahead = !passed && !current;
          const opened = contentRating(profile) >= openRatingFor(s);
          return (
            <li key={s.id} className={cx('card flex gap-4 p-4', current && 'ring-2 ring-gold')}>
              <span className={cx('num grid size-11 shrink-0 place-items-center rounded-xl text-xl font-extrabold', passed ? 'bg-brand' : current ? 'bg-gold text-[#302e2b]' : 'bg-white/10 text-soft')}>
                {passed ? <CircleCheckBig size={24} aria-label="اكتملت" /> : current ? s.id || <Sprout size={24} aria-hidden /> : opened ? <LockOpen size={20} aria-hidden /> : <Lock size={20} aria-hidden />}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="leading-tight font-extrabold">
                  {s.title}{' '}
                  <bdi dir="ltr" className="num text-sm font-bold text-mute">
                    {s.from}–{s.to}
                  </bdi>
                </h2>
                <p className="mt-0.5 text-sm text-soft">{s.focus}</p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {s.habits.map((h) => (
                    <li key={h}>
                      <Chip>{h}</Chip>
                    </li>
                  ))}
                </ul>
                {ahead && s.id >= 2 && (
                  opened ? (
                    <p className="mt-3 text-sm font-semibold text-brand-hi">محتوى هذه المرحلة مفتوح عندك.</p>
                  ) : (
                    <Button size="sm" icon={LockOpen} className="mt-3" onClick={() => void openContent(openRatingFor(s))}>
                      افتح محتواها الآن
                    </Button>
                  )
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Rating after each strict game. One series, so the title names it and there is no legend. */
function RatingHistory({ rows }: { rows: ProgressRecord[] }) {
  const points = useMemo(
    () =>
      rows
        .filter((r) => !r.deletedAt && r.kind === 'rating')
        .sort((a, b) => a.at - b.at)
        .slice(-60)
        .map((r, i) => ({ game: i + 1, rating: r.score, date: new Date(r.at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }) })),
    [rows],
  );
  if (points.length < 2) return null;
  const values = points.map((p) => p.rating);
  const lo = Math.floor((Math.min(...values) - 20) / 50) * 50;
  const hi = Math.ceil((Math.max(...values) + 20) / 50) * 50;
  return (
    <Card title="تقييمك بعد كل مباراة صارمة" icon={TrendingUp}>
      <div dir="ltr" className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 6, right: 10, bottom: 0, left: -14 }}>
            <CartesianGrid stroke="#3a3835" vertical={false} />
            <XAxis dataKey="game" tick={{ fill: '#a9a59f', fontSize: 12 }} tickLine={false} axisLine={{ stroke: '#4a4743' }} minTickGap={24} />
            <YAxis domain={[lo, hi]} tick={{ fill: '#a9a59f', fontSize: 12 }} tickLine={false} axisLine={false} width={52} />
            <Tooltip
              cursor={{ stroke: '#a9a59f' }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof points)[number] | undefined;
                return active && p ? (
                  <div dir="rtl" className="rounded-lg bg-[#171614] px-3 py-2 text-sm shadow-xl">
                    <div className="num font-extrabold">{p.rating}</div>
                    <div className="text-xs text-mute">{p.date}</div>
                  </div>
                ) : null;
              }}
            />
            <Line dataKey="rating" stroke="#81b64c" strokeWidth={2} dot={points.length <= 20 ? { r: 4, fill: '#81b64c', stroke: '#21201d', strokeWidth: 2 } : false} activeDot={{ r: 5 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
