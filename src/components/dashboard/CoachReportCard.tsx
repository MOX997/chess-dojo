import { Check, ChevronLeft, Clock, Download, GraduationCap, Layers, LoaderCircle, Sparkles, Swords, Target, TrendingUp, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Card, cx, ProgressBar } from '@/components/ui';
import { useAnalysisQueue } from '@/lib/analysisQueue';
import type { CoachReport } from '@/lib/coachReport';
import { markChecked } from '@/lib/newGames';
import { FetchGamesError, scanLinkedAccounts } from '@/lib/onlineGames';
import { clampRating, useSettings } from '@/lib/settings';

/** Personal coach report from serious games (protected against 3-min blitz distortion) + 3-pillar focus + 7-session cycle. */
export function CoachReportCard({
  report,
  showCycle = true,
  selectedStep,
  onSelectStep,
  onStartStep,
}: {
  report: CoachReport;
  showCycle?: boolean;
  selectedStep?: number;
  onSelectStep?: (stepIndex: number) => void;
  onStartStep?: (stepIndex: number) => void;
}) {
  const navigate = useNavigate();
  const settings = useSettings();
  const queue = useAnalysisQueue();
  const hasAccount = Boolean(settings.chesscomUser || settings.lichessUser);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanNote, setScanNote] = useState<{ text: string; bad?: boolean } | null>(null);

  const runDirectScan = async () => {
    if (!hasAccount) {
      navigate('/review');
      return;
    }
    if (scanBusy) return;
    setScanBusy(true);
    setScanNote(null);
    try {
      const { found, queued, level } = await scanLinkedAccounts(settings, 15, markChecked);
      const set = level ? `تم ضبط مستواك على ${level.mine} والبوت على ${level.theirs}. ` : '';
      setScanNote({
        text:
          set +
          (queued
            ? `بدأ تحليل ${countNoun(queued, 'مباراة', 'مباراتين', 'مباريات', 'مباراة')} لتحديث نقاط ضعفك وقوتك وخطتك.`
            : `آخر ${countNoun(found, 'مباراة', 'مباراتين', 'مباريات', 'مباراة')} محلّلة وتقريرك محدّث!`),
      });
    } catch (error) {
      setScanNote({ text: error instanceof FetchGamesError ? error.message : 'تعذر فحص المباريات الآن.', bad: true });
    } finally {
      setScanBusy(false);
    }
  };

  const botMatchElo = report.online ? Math.round(clampRating(report.online.theirs) / 50) * 50 : null;
  const batchProgress = queue.gameId ? (queue.done + queue.progress) / Math.max(1, queue.total) : 0;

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
            <span className="size-2 rounded-full bg-[#4fa9e2]" aria-hidden /> تعليم جديد
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-brand" aria-hidden /> قوتك
          </span>
        </span>
      </div>
      <div className="-mx-1 overflow-x-auto px-1 pb-0.5">
        <ol className="grid min-w-[20.5rem] grid-cols-7 gap-1 text-center">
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
                    step.tag === 'weakness' ? 'bg-gold' : step.tag === 'strength' ? 'bg-brand' : 'bg-[#4fa9e2]',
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
                    title={`${step.stepName}: ${step.title}`}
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
                    title={`${step.stepName}: ${step.title}`}
                  >
                    {inner}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
      {(() => {
        const picked = report.cycleSchedule[selectedStep ?? report.currentStep] ?? report.cycleSchedule[0];
        if (!picked) return null;
        return (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-ink">
                <span className="text-brand-hi">{picked.stepName}</span>
                <span>·</span>
                <span>{picked.title}</span>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-soft">{picked.goal}</p>
            </div>
            {onStartStep && (
              <Button size="sm" variant={picked.current ? 'primary' : 'soft'} onClick={() => onStartStep(picked.stepIndex)}>
                {picked.current ? 'ابدأ الآن' : `ابدأ ${picked.stepName}`}
              </Button>
            )}
          </div>
        );
      })()}
      <p className="mt-2 text-[11px] text-mute">
        كل جلسة تبني على ما قبلها، ولا تنتقل للتالية إلا عند إنهاء الحالية — غيابك أيامًا لا يُفوّت أي محور.
      </p>
    </div>
  ) : null;

  const queueBanner = queue.gameId ? (
    <div className="mb-3 rounded-xl bg-brand/10 px-3 py-2">
      <div className="mb-1 flex items-center justify-between text-xs font-bold text-brand-hi">
        <span className="inline-flex items-center gap-1.5">
          <LoaderCircle size={13} className="animate-spin" aria-hidden />
          جارٍ فحص مبارياتك ({Math.min(queue.done + 1, Math.max(1, queue.total))} من {Math.max(1, queue.total)})
        </span>
        <span className="num">{Math.round(batchProgress * 100)}%</span>
      </div>
      <ProgressBar value={batchProgress} />
    </div>
  ) : null;

  if (report.analysedGames === 0 && !report.weakness && !report.strength) {
    return (
      <Card
        title="تقرير المدرب وخطتك"
        icon={Sparkles}
        action={
          <Button variant="primary" size="sm" icon={scanBusy ? LoaderCircle : hasAccount ? Sparkles : Download} disabled={scanBusy} onClick={() => void runDirectScan()}>
            {scanBusy ? 'جارٍ الجلب…' : hasAccount ? 'فحص 15 مباراة' : 'اربط Chess.com'}
          </Button>
        }
      >
        {queueBanner}
        <p className="text-sm leading-relaxed text-soft">
          {hasAccount
            ? 'اضغط «فحص 15 مباراة» ليحلّل المدرب مبارياتك الهادئة ويضبط مستواك ومستوى البوت ويحدّد نقطة ضعفك وقوتك.'
            : 'اربط حسابك في Chess.com أو Lichess ليحدّد المدرب مستواك ومستوى البوت تلقائيًا، ويصنع لك خطة مركّزة على ضعفك وقوتك.'}
        </p>
        {scanNote && (
          <p role="status" className={cx('mt-2 text-xs font-semibold', scanNote.bad ? 'text-[#ff9d98]' : 'text-brand-hi')}>
            {scanNote.text}
          </p>
        )}
        {report.nextToLearn && (
          <div className="mt-3 flex flex-col rounded-xl border border-[#4fa9e2]/30 bg-[#4fa9e2]/10 p-3.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#7ec3f0]">
              <GraduationCap size={16} aria-hidden />
              <span>تعليمك الجديد لك الآن</span>
            </div>
            <h3 className="mt-1.5 text-base font-black text-ink">
              <CoachText text={report.nextToLearn.title} />
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-soft">
              <CoachText text={report.nextToLearn.detail} />
            </p>
            <Link
              to={report.nextToLearn.route}
              className="mt-3 inline-flex items-center justify-between rounded-lg bg-[#4fa9e2]/20 px-3 py-2 text-sm font-extrabold text-ink transition-colors hover:bg-[#4fa9e2]/30"
            >
              <span>{report.nextToLearn.actionLabel}</span>
              <ChevronLeft size={17} className="text-[#7ec3f0]" aria-hidden />
            </Link>
          </div>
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

  return (
    <Card
      title="تقرير المدرب من مبارياتك"
      icon={Sparkles}
      action={
        <div className="flex items-center gap-2">
          <span className="num text-xs font-semibold text-mute">
            {countNoun(report.analysedGames, 'مباراة محللة', 'مباراتان محللتان', 'مباريات محللة', 'مباراة محللة')}
          </span>
          {(hasAccount || report.analysedGames < 5) && (
            <button
              type="button"
              disabled={scanBusy}
              onClick={() => void runDirectScan()}
              className="inline-flex items-center gap-1 rounded-lg bg-brand/16 px-2.5 py-1 text-xs font-extrabold text-brand-hi transition-colors hover:bg-brand/26 disabled:opacity-55"
            >
              {scanBusy ? <LoaderCircle size={12} className="animate-spin" aria-hidden /> : hasAccount ? <Sparkles size={12} aria-hidden /> : <Download size={12} aria-hidden />}
              <span>{scanBusy ? 'جارٍ الفحص…' : hasAccount ? 'فحص 15 مباراة' : 'اربط Chess.com'}</span>
            </button>
          )}
        </div>
      }
    >
      {queueBanner}

      {scanNote && (
        <p role="status" className={cx('mb-3 rounded-xl bg-black/20 px-3 py-2 text-xs font-semibold', scanNote.bad ? 'text-[#ff9d98]' : 'text-brand-hi')}>
          {scanNote.text}
        </p>
      )}

      {/* Live level & bot calibration bar directly from scanned Chess.com Rapid games */}
      {report.online && botMatchElo !== null && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-semibold text-soft">
            <span className="inline-flex items-center gap-1 font-extrabold text-ink">
              <Swords size={14} className="text-brand-hi" aria-hidden />
              مستواك <bdi className="num text-brand-hi">{report.online.mine}</bdi>
            </span>
            <span className="text-mute">·</span>
            <span>
              متوسط خصومك <bdi className="num font-bold text-ink">{report.online.theirs}</bdi>
            </span>
            <span className="text-mute">·</span>
            <span>
              البوت مضبوط على <bdi className="num font-extrabold text-gold">{botMatchElo}</bdi>
            </span>
          </span>
          <Link to="/play" className="font-extrabold text-brand-hi hover:underline">
            العب ضد البوت ←
          </Link>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        {/* 1. Weakness to fix first */}
        <div className="flex flex-col rounded-xl border border-gold/25 bg-gold/8 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold text-gold">
            <Target size={16} aria-hidden />
            <span>نقطة ضعفك — أصلحها أولًا</span>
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
            <p className="mt-2 text-sm leading-relaxed text-mute">افحص 10+ مباريات هادئة ليقارنك المدرب بخصومك ويحدّد نقطة ضعفك بدقة.</p>
          )}
        </div>

        {/* 2. Strength to grow into a weapon */}
        <div className="flex flex-col rounded-xl border border-brand/25 bg-brand/8 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold text-brand-hi">
            <TrendingUp size={16} aria-hidden />
            <span>نقطة قوتك — نمِّها لسلاحك</span>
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
            <p className="mt-2 text-sm leading-relaxed text-mute">أضف بضع مباريات محللة ليكتشف المدرب أقوى نقطة عندك ويقترح كيف تطوّرها.</p>
          )}
        </div>

        {/* 3. Next NEW concept tailored to the player's level */}
        <div className="flex flex-col rounded-xl border border-[#4fa9e2]/30 bg-[#4fa9e2]/8 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#7ec3f0]">
            <GraduationCap size={16} aria-hidden />
            <span>تعليمك الجديد لك</span>
          </div>
          {report.nextToLearn ? (
            <>
              <h3 className="mt-1.5 text-base font-black text-ink">
                <CoachText text={report.nextToLearn.title} />
              </h3>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-soft">
                <CoachText text={report.nextToLearn.detail} />
              </p>
              <Link
                to={report.nextToLearn.route}
                className="mt-3 inline-flex items-center justify-between rounded-lg bg-[#4fa9e2]/20 px-3 py-2 text-sm font-extrabold text-ink transition-colors hover:bg-[#4fa9e2]/30"
              >
                <span>{report.nextToLearn.actionLabel}</span>
                <ChevronLeft size={17} className="text-[#7ec3f0]" aria-hidden />
              </Link>
            </>
          ) : (
            <p className="mt-2 text-sm leading-relaxed text-mute">أكمل جلستك التالية ليفتح لك المدرب الدرس الجديد المناسب لمستواك.</p>
          )}
        </div>
      </div>

      {/* The conversion fact: good positions that got away. */}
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
