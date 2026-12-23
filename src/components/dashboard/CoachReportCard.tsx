import { Check, ChevronLeft, Clock, Download, Layers, LoaderCircle, Sparkles, Target, TrendingUp, Trophy } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { Button, Card, cx, ProgressBar } from '@/components/ui';
import { useAnalysisQueue } from '@/lib/analysisQueue';
import type { CoachReport } from '@/lib/coachReport';
import { useSettings } from '@/lib/settings';

/** Personal coach report from serious games (protected against 3-min blitz distortion) + calendar-free 7-session cycle. */
export function CoachReportCard({
  report,
  showCycle = true,
  selectedStep,
  onSelectStep,
}: {
  report: CoachReport;
  showCycle?: boolean;
  selectedStep?: number;
  onSelectStep?: (stepIndex: number) => void;
}) {
  const navigate = useNavigate();
  const settings = useSettings();
  const queue = useAnalysisQueue();
  const hasAccount = Boolean(settings.chesscomUser || settings.lichessUser);

  const paceNote =
    report.excludedFastGames > 0
      ? report.analysedGames > 0
        ? `تم استبعاد ${countNoun(report.excludedFastGames, 'مباراة سريعة واحدة', 'مباراتين سريعتين', 'مباريات سريعة', 'مباراة سريعة')} (3 دقائق/بولت) تلقائيًا — تشخيصك مبني على مبارياتك الهادئة فقط.`
        : `تم استبعاد ${countNoun(report.excludedFastGames, 'مباراة سريعة واحدة', 'مباراتين سريعتين', 'مباريات سريعة', 'مباراة سريعة')} (3 دقائق/بولت) حتى لا تعطيك تشخيصًا خاطئًا. العب 3 مباريات 10+0 أو 10+5 (هنا أو على Chess.com) ليظهر تقريرك الدقيق.`
      : null;

  const cycleStrip = showCycle ? (
    <div className="mt-3 rounded-xl bg-black/20 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-extrabold text-soft">
          <Layers size={14} className="text-brand-hi" aria-hidden />
          دورة التدريب المتتابعة · الدورة {report.cycleNumber}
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
        {report.cycleSchedule.map((step) => {
          const active = selectedStep !== undefined ? selectedStep === step.stepIndex : step.current;
          const inner = (
            <>
              <span className={cx('inline-flex items-center gap-0.5 text-[11px] font-bold', active ? 'text-brand-hi' : step.done ? 'text-brand' : step.current ? 'text-gold' : 'text-mute')}>
                {step.done && <Check size={11} strokeWidth={3} aria-label="تم" />}
                {step.current ? 'الآن' : step.stepNumber}
              </span>
              <span
                className={cx(
                  'mt-1 size-1.5 rounded-full',
                  step.tag === 'weakness' ? 'bg-gold' : step.tag === 'strength' ? 'bg-brand' : 'bg-white/30',
                )}
                aria-hidden
              />
              <span className={cx('mt-0.5 line-clamp-1 text-[10px] font-semibold', active ? 'text-ink' : 'text-soft')}>{step.label}</span>
            </>
          );
          return (
            <li key={step.stepIndex}>
              {onSelectStep ? (
                <button
                  type="button"
                  onClick={() => onSelectStep(step.stepIndex)}
                  aria-pressed={active}
                  title={`${step.stepName}: ${step.label}`}
                  className={cx(
                    'flex w-full flex-col items-center rounded-lg px-1 py-1.5 transition-colors',
                    active ? 'bg-raised-hi ring-1 ring-brand/70' : step.done ? 'bg-brand/12 hover:bg-brand/18' : 'bg-white/4 hover:bg-white/10',
                  )}
                >
                  {inner}
                </button>
              ) : (
                <div
                  className={cx('flex flex-col items-center rounded-lg px-1 py-1.5', active ? 'bg-raised-hi ring-1 ring-brand/60' : 'bg-white/4')}
                  title={`${step.stepName}: ${step.label}`}
                >
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-[11px] text-mute">
        تتقدّم الجلسة التالية فقط عند إنهائك للجلسة الحالية، وعند إتمام الـ 7 جلسات تبدأ دورة جديدة محدّثة تلقائيًا.
      </p>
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
              ? 'اربط أو افحص آخر 15 مباراة (رابيد أولًا) من حسابك ليحدّد المدرب نقطة ضعفك وقوتك ويبني دورتك التدريبية عليهما.'
              : 'اكتب اسم حسابك في Chess.com أو Lichess ليحلل المدرب مبارياتك الهادئة تلقائيًا، ويخبرك بنقطة ضعفك وقوتك ويخصّص لك دورتك التدريبية.'}
          </p>
          <Button variant="primary" size="sm" icon={hasAccount ? Sparkles : Download} onClick={() => navigate('/review')}>
            {hasAccount ? 'فحص 15 مباراة' : 'اربط Chess.com'}
          </Button>
        </div>
        {paceNote && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-black/20 px-3 py-2 text-xs leading-relaxed text-soft">
            <Clock size={14} className="mt-0.5 shrink-0 text-gold" aria-hidden />
            <span>{paceNote}</span>
          </p>
        )}
        {cycleStrip}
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
            <p className="mt-2 text-sm leading-relaxed text-mute">حلّل 3 مباريات هادئة أو أكثر لتحديد نقطة ضعفك الأدق وتخصيص التمارين لها.</p>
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

      {/* The third fact: good positions that got away. */}
      {report.compared.winning - report.compared.converted >= 3 && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-black/20 px-3 py-2.5 text-sm leading-relaxed text-soft">
          <Trophy size={17} className="mt-0.5 shrink-0 text-gold" aria-hidden />
          <span>
            كنت أفضل بوضوح في {countNoun(report.compared.winning, 'مباراة واحدة', 'مباراتين', 'مباريات', 'مباراة')} من {report.compared.games}، وكسبت منها {report.compared.converted || 'صفرًا'}. وأنت متقدم العب أبطأ: بادل القطع واسأل ماذا يهدد الخصم.
          </span>
        </p>
      )}

      {paceNote && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-black/20 px-3 py-2 text-xs leading-relaxed text-soft">
          <Clock size={14} className="mt-0.5 shrink-0 text-gold" aria-hidden />
          <span>{paceNote}</span>
        </p>
      )}

      {cycleStrip}
    </Card>
  );
}
