import { CalendarRange, ChevronLeft, Download, LoaderCircle, Sparkles, Target, TrendingUp } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { Button, Card, cx, ProgressBar } from '@/components/ui';
import { useAnalysisQueue } from '@/lib/analysisQueue';
import type { CoachReport } from '@/lib/coachReport';
import { useSettings } from '@/lib/settings';

/** Personal coach report from Chess.com / Lichess & local games: weakness to fix, strength to sharpen, and interactive 7-day sequence. */
export function CoachReportCard({
  report,
  showWeek = true,
  selectedDay,
  onSelectDay,
}: {
  report: CoachReport;
  showWeek?: boolean;
  selectedDay?: number;
  onSelectDay?: (dayIndex: number) => void;
}) {
  const navigate = useNavigate();
  const settings = useSettings();
  const queue = useAnalysisQueue();
  const hasAccount = Boolean(settings.chesscomUser || settings.lichessUser);

  const weekStrip = showWeek ? (
    <div className="mt-3 rounded-xl bg-black/20 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-extrabold text-soft">
          <CalendarRange size={14} className="text-brand-hi" aria-hidden />
          خطة الأسبوع بالتوالي {onSelectDay ? '(اضغط أي يوم لتدريبه الآن)' : ''}
        </span>
        <span className="flex items-center gap-2.5 text-[11px] text-mute">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-gold" aria-hidden /> ضعفك
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-brand" aria-hidden /> قوتك
          </span>
        </span>
      </div>
      <ol className="grid grid-cols-7 gap-1 text-center">
        {report.weekSchedule.map((day) => {
          const active = selectedDay !== undefined ? selectedDay === day.dayIndex : day.today;
          const inner = (
            <>
              <span className={cx('text-[11px] font-bold', active ? 'text-brand-hi' : day.today ? 'text-gold' : 'text-mute')}>{day.today ? 'اليوم' : day.dayName}</span>
              <span
                className={cx(
                  'mt-1 size-1.5 rounded-full',
                  day.tag === 'weakness' ? 'bg-gold' : day.tag === 'strength' ? 'bg-brand' : 'bg-white/30',
                )}
                aria-hidden
              />
              <span className={cx('mt-0.5 line-clamp-1 text-[10px] font-semibold', active ? 'text-ink' : 'text-soft')}>{day.label}</span>
            </>
          );
          return (
            <li key={day.dayIndex}>
              {onSelectDay ? (
                <button
                  type="button"
                  onClick={() => onSelectDay(day.dayIndex)}
                  aria-pressed={active}
                  title={`${day.dayName}: ${day.label}`}
                  className={cx(
                    'flex w-full flex-col items-center rounded-lg px-1 py-1.5 transition-colors',
                    active ? 'bg-raised-hi ring-1 ring-brand/70' : 'bg-white/4 hover:bg-white/10',
                  )}
                >
                  {inner}
                </button>
              ) : (
                <div
                  className={cx('flex flex-col items-center rounded-lg px-1 py-1.5', active ? 'bg-raised-hi ring-1 ring-brand/60' : 'bg-white/4')}
                  title={`${day.dayName}: ${day.label}`}
                >
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  ) : null;

  if (report.analysedGames === 0 && !report.weakness && !report.strength) {
    return (
      <Card
        title="تقرير المدرب من مبارياتك"
        icon={Sparkles}
        action={
          queue.gameId && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-hi">
              <LoaderCircle size={14} className="animate-spin" aria-hidden /> جاري التحليل…
            </span>
          )
        }
      >
        {queue.gameId && <ProgressBar value={queue.progress} className="mb-3" />}
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-sm leading-relaxed text-soft">
            {hasAccount
              ? 'اربط أو افحص آخر 15 مباراة من حسابك ليحدّد المدرب نقطة ضعفك (لعلاجها) ونقطة قوتك (لتنميتها) ويبني خطتك اليومية عليهما.'
              : 'اكتب اسم حسابك في Chess.com أو Lichess ليحلل المدرب مبارياتك تلقائيًا، ويخبرك بنقطة ضعفك وقوتك ويخصّص لك الخطة اليومية.'}
          </p>
          <Button variant="primary" size="sm" icon={hasAccount ? Sparkles : Download} onClick={() => navigate('/review')}>
            {hasAccount ? 'فحص 15 مباراة' : 'اربط Chess.com'}
          </Button>
        </div>
        {weekStrip}
      </Card>
    );
  }

  return (
    <Card
      title="تقرير المدرب من مبارياتك"
      icon={Sparkles}
      action={
        <div className="flex items-center gap-2">
          {queue.gameId ? (
            <span className="num inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-bold text-brand-hi">
              <LoaderCircle size={13} className="animate-spin" aria-hidden />
              تحليل {Math.round(queue.progress * 100)}%
            </span>
          ) : (
            <span className="num text-xs font-semibold text-mute">
              {countNoun(report.analysedGames, 'مباراة محللة', 'مباراتان محللتان', 'مباريات محللة', 'مباراة محللة')}
            </span>
          )}
          {hasAccount && report.analysedGames < 12 && (
            <Link to="/review" className="text-xs font-bold text-brand-hi hover:underline">
              فحص 15 مباراة
            </Link>
          )}
        </div>
      }
    >
      {queue.gameId && <ProgressBar value={queue.progress} className="mb-3" />}

      <div className="grid gap-3 sm:grid-cols-2">
        {/* 1. Weakness to fix first */}
        <div className="flex flex-col rounded-xl border border-gold/25 bg-gold/8 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold text-gold">
            <Target size={16} aria-hidden />
            <span>نقطة ضعفك الأهم — أصلحها أولًا</span>
          </div>
          {report.weakness ? (
            <>
              <h3 className="mt-1.5 text-base font-black text-ink">{report.weakness.title}</h3>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-soft">{report.weakness.detail}</p>
              <Link
                to={report.weakness.route}
                className="mt-3 inline-flex items-center justify-between rounded-lg bg-gold/18 px-3 py-2 text-sm font-extrabold text-ink transition-colors hover:bg-gold/28"
              >
                <span>{report.weakness.actionLabel}</span>
                <ChevronLeft size={17} className="text-gold" aria-hidden />
              </Link>
            </>
          ) : (
            <p className="mt-2 text-sm leading-relaxed text-mute">حلّل 3 مباريات أو أكثر لتحديد نقطة ضعفك الأدق وتخصيص التمارين لها.</p>
          )}
        </div>

        {/* 2. Strength to grow into a weapon */}
        <div className="flex flex-col rounded-xl border border-brand/25 bg-brand/8 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold text-brand-hi">
            <TrendingUp size={16} aria-hidden />
            <span>نقطة قوتك الأبرز — نمِّها لسلاحك</span>
          </div>
          {report.strength ? (
            <>
              <h3 className="mt-1.5 text-base font-black text-ink">{report.strength.title}</h3>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-soft">{report.strength.detail}</p>
              <Link
                to={report.strength.route}
                className="mt-3 inline-flex items-center justify-between rounded-lg bg-brand/18 px-3 py-2 text-sm font-extrabold text-ink transition-colors hover:bg-brand/28"
              >
                <span>{report.strength.actionLabel}</span>
                <ChevronLeft size={17} className="text-brand-hi" aria-hidden />
              </Link>
            </>
          ) : (
            <p className="mt-2 text-sm leading-relaxed text-mute">أضف بضع مباريات محللة ليكتشف المدرب أقوى نقطة عندك ويقترح لك كيف تطوّرها.</p>
          )}
        </div>
      </div>

      {weekStrip}
    </Card>
  );
}
