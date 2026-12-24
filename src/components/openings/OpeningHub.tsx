import { ChevronDown, ChevronLeft, Compass, Dumbbell, GraduationCap, Repeat, ShieldQuestion, Shuffle, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { MiniBoard } from '@/components/board/MiniBoard';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Chip, cx, PageTitle, Segmented } from '@/components/ui';
import { sideOf } from '@/lib/chessUtils';
import { dueLines, findLine, knownLines, linePosition, nextLine, portrait, REPERTOIRE, summarise, type Opening, type OpeningSummary, type useOpeningProgress } from '@/lib/openings';
import { contentRating, useProfile } from '@/lib/settings';
import { trapsFor } from '@/lib/traps';
import { accentWash, accentOf, Ring, Segments, SideTag } from './parts';
import { TrapBanner } from './TrapParts';

type Progress = ReturnType<typeof useOpeningProgress>;
type SideFilter = 'all' | 'w' | 'b';

const LINES: [one: string, two: string, few: string, many: string] = ['خط واحد', 'خطان', 'خطوط', 'خطًا'];

/** All openings at a glance: what to do next on top, then one card per opening. */
export function OpeningHub({ progress }: { progress: Progress }) {
  const profile = useProfile();
  const rating = contentRating(profile);
  const [side, setSide] = useState<SideFilter>('all');
  const rows = useMemo(() => REPERTOIRE.map((opening) => ({ opening, summary: summarise(opening, progress, rating) })), [progress, rating]);
  const passed = rows.reduce((n, r) => n + r.summary.passed, 0);
  const total = rows.reduce((n, r) => n + r.summary.total, 0);

  return (
    <div className="mx-auto w-full max-w-6xl p-4 lg:p-6">
      <PageTitle title="الافتتاحيات" subtitle="افهم الفكرة، اختبر نفسك، ثم أكمل المباراة ضد البوت" />
      <NextUp progress={progress} rating={rating} passed={passed} total={total} />
      <OutOfBookGuide />
      <TrapBanner traps={trapsFor(null, rating)} />
      <div className="mt-6 mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="flex-1 text-lg font-extrabold whitespace-nowrap">افتتاحياتك</h2>
        <Segmented<SideFilter>
          label="اللون"
          value={side}
          onChange={setSide}
          className="w-full sm:w-80"
          options={[
            { value: 'all', label: 'الكل' },
            { value: 'w', label: 'بالأبيض' },
            { value: 'b', label: 'بالأسود' },
          ]}
        />
      </div>
      <ul className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {rows
          .filter((r) => side === 'all' || r.opening.side === side)
          .map((r) => (
            <li key={r.opening.id}>
              <OpeningCard {...r} progress={progress} rating={rating} />
            </li>
          ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function NextUp({ progress, rating, passed, total }: { progress: Progress; rating: number; passed: number; total: number }) {
  const navigate = useNavigate();
  const due = dueLines(progress).filter((id) => findLine(id));
  const known = knownLines(progress);
  const next = nextLine(progress, rating);
  const pick = due.length ? findLine(due[0])! : next;
  const shown = pick ?? { opening: REPERTOIRE[0], line: REPERTOIRE[0].lines[0] };
  const tested = next?.status === 'learned' || next?.status === 'trying';

  const view = due.length
    ? {
        icon: Repeat,
        label: 'موعد المراجعة',
        title: countNoun(due.length, 'خط واحد يعود إليك اليوم', 'خطان يعودان إليك اليوم', 'خطوط تعود إليك اليوم', 'خطًا يعود إليك اليوم'),
        text: 'مراجعة قصيرة الآن تثبّت الخط في ذاكرتك أسابيع.',
        action: { text: 'راجعها الآن', icon: Repeat, to: '/openings/run?set=due' },
      }
    : next
      ? {
          icon: Sparkles,
          label: next.status === 'new' ? 'الدرس التالي' : 'أكمل ما بدأته',
          title: null,
          text: next.status === 'new' ? 'شاهد الفكرة بالأسهم، ثم العبها وحدك.' : 'اختبرها بدون أسهم. النجاح من 85%.',
          action: tested ? { text: 'اختبر نفسك', icon: Dumbbell, to: `/openings/${next.line.id}?mode=drill` } : { text: 'ابدأ الشرح', icon: GraduationCap, to: `/openings/${next.line.id}` },
        }
      : {
          icon: Sparkles,
          label: 'أنهيت كل الخطوط المفتوحة',
          title: 'حافظ عليها باختبار مختلط',
          text: 'خطوط عشوائية من كل افتتاحياتك، كما تأتيك في المباريات.',
          action: { text: 'ابدأ الاختبار', icon: Shuffle, to: '/openings/run?set=mix' },
        };

  return (
    <section className="card relative overflow-hidden" style={accentWash(shown.opening, 30)}>
      <div className="flex items-stretch gap-4 p-4 sm:gap-5 lg:p-5">
        <MiniBoard fen={linePosition(shown.line)} orientation={sideOf(shown.opening.side)} className="w-28 shrink-0 self-start rounded-xl shadow-xl ring-1 ring-black/40 sm:w-44 lg:w-52" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-gold">
            <view.icon size={16} aria-hidden /> {view.label}
          </span>
          <h2 className="mt-1 text-lg leading-snug font-extrabold text-balance sm:text-2xl">{view.title ?? <CoachText text={shown.opening.title} />}</h2>
          <p className="mt-0.5 font-semibold text-soft sm:text-lg">
            <CoachText text={due.length ? `${shown.opening.title}: ${shown.line.title}${due.length > 1 ? '، وغيره' : ''}` : view.title ? '' : shown.line.title} />
          </p>
          <p className="mt-1 hidden text-mute sm:block">{view.text}</p>
          <div className="mt-auto hidden flex-wrap gap-2.5 pt-3 sm:flex">
            <Button variant="primary" size="lg" icon={view.action.icon} onClick={() => navigate(view.action.to)}>
              {view.action.text}
            </Button>
            {known.length > 1 && view.action.icon !== Shuffle && (
              <Button size="lg" icon={Shuffle} onClick={() => navigate('/openings/run?set=mix')}>
                اختبار مختلط
              </Button>
            )}
          </div>
        </div>
        <div className="hidden flex-col items-center justify-center gap-2 border-s border-white/8 ps-5 lg:flex">
          <Ring value={passed / total} size={116} stroke={10} label={`نجحت في ${passed} من ${total}`}>
            <span className="num block text-3xl font-black">{passed}</span>
            <span className="mt-1 block text-xs text-mute">من {countNoun(total, ...LINES)}</span>
          </Ring>
          <span className="text-sm font-bold text-soft">نجحت فيها</span>
        </div>
      </div>
      <div className="flex gap-2 px-4 pb-4 sm:hidden">
        <Button variant="primary" className="flex-1" icon={view.action.icon} onClick={() => navigate(view.action.to)}>
          {view.action.text}
        </Button>
        {known.length > 1 && view.action.icon !== Shuffle && (
          <Button icon={Shuffle} onClick={() => navigate('/openings/run?set=mix')}>
            مختلط
          </Button>
        )}
      </div>
      <div className="flex items-center gap-3 border-t border-white/7 px-4 py-2.5 lg:hidden">
        <span className="text-sm text-soft">
          نجحت في <b className="num text-ink">{passed}</b> من {countNoun(total, ...LINES)}
        </span>
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/35">
          <span className="block h-full rounded-full bg-brand" style={{ width: `${(passed / total) * 100}%` }} />
        </span>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

function OutOfBookGuide() {
  const [open, setOpen] = useState(false);
  return (
    <section className="card mt-3.5 overflow-hidden border border-white/8">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-white/4"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gold/16 text-gold">
          <ShieldQuestion size={20} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-extrabold text-ink">ماذا تفعل إذا خرج الخصم عن الافتتاح؟</span>
          <span className="block text-xs text-mute">قاعدة الـ 4 خطوات السريعة للرد على أي نقلة غريبة + أين تهاجم بعدها</span>
        </span>
        <ChevronDown size={18} className={cx('shrink-0 text-mute transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div className="space-y-3 border-t border-white/8 bg-black/15 px-4 py-3.5 text-sm">
          <ol className="grid gap-2 sm:grid-cols-2">
            {[
              ['1. هل يوجد تهديد مباشر؟', 'إذا هاجم بيدقك أو قطعة غير محمية، احمِها بنقلة تطوير مثل Nc3 أو d3 بدل التراجع.'],
              ['2. هل يمكنك معاقبته بالتطوير؟', 'إذا أخرج وزيره مبكرًا أو لعب بيدقًا على الطرف (a6/h6)، خذ المركز بـ d4 واطرده بنقلة تطوير.'],
              ['3. كمّل الأساسيات الأربعة', 'المركز (e4+d4) ← تطوير الحصانين والفيلين ← التبييت المبكر ← توصيل القلعتين.'],
              ['4. لا تهاجم قبل التبييت', 'أكبر خطأ هو مطاردة خطأ الخصم قبل أن يأمن ملكك: التطوير السليم وفتح المركز يكسبان لك وحدهما.'],
            ].map(([head, body]) => (
              <li key={head} className="rounded-xl bg-card/80 p-3">
                <div className="font-extrabold text-brand-hi">{head}</div>
                <p className="mt-1 text-xs leading-relaxed text-soft">{body}</p>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand/10 px-3 py-2.5 text-xs">
            <span className="font-semibold text-soft">
              <b className="text-ink">وبعد النقلة 8:</b> اعرف أين وكيف تهاجم حسب موقع الملكين (مركز مفتوح / تبييت عكسي / 3 قطع على نقطة ضعف).
            </span>
            <Link to="/strategy/king-attack" className="inline-flex items-center gap-1 font-extrabold text-brand-hi hover:underline">
              <Compass size={14} aria-hidden /> درس الهجوم بعد الافتتاح ←
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */

function OpeningCard({ opening, summary, progress, rating }: { opening: Opening; summary: OpeningSummary; progress: Progress; rating: number }) {
  const next = nextLine(progress, rating, [opening]);
  const done = summary.passed === summary.total;
  return (
    <Link
      to={`/openings/${opening.id}`}
      className="card group relative flex h-full flex-col overflow-hidden transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-2xl active:translate-y-0"
      style={accentWash(opening)}
    >
      <span className="absolute inset-y-0 start-0 w-1" style={{ background: accentOf(opening) }} aria-hidden />
      <div className="flex gap-3.5 p-3 ps-4 sm:p-3.5 sm:ps-4.5">
        <MiniBoard fen={portrait(opening)} orientation={sideOf(opening.side)} className="w-22 shrink-0 self-start rounded-lg shadow-lg ring-1 ring-black/40 sm:w-27" />
        <div className="flex min-w-0 flex-1 flex-col">
          <SideTag opening={opening} />
          <h3 className="mt-1 text-[1.05rem] leading-snug font-extrabold">
            <CoachText text={opening.title} />
          </h3>
          <span dir="ltr" className="truncate text-end text-xs text-mute">
            {opening.en}
          </span>
          <span className="mt-auto flex items-center gap-2.5 pt-2">
            <Segments statuses={summary.statuses} className="flex-1" />
            <span className="num text-xs font-bold text-soft">
              {summary.passed}/{summary.total}
            </span>
          </span>
        </div>
      </div>
      <div className="mt-auto flex items-center gap-2 border-t border-white/7 bg-black/18 py-2 ps-4.5 pe-3 text-sm">
        {summary.due > 0 ? <Chip tone="gold">مراجعة {summary.due}</Chip> : <span className="shrink-0 text-mute">{done ? 'أتممتها' : next ? 'التالي' : 'الباقي'}:</span>}
        <span className="min-w-0 flex-1 truncate font-semibold text-soft">{next ? <CoachText text={next.line.title} /> : done ? 'حافظ عليها بالمراجعة' : 'خطوط العمق'}</span>
        <ChevronLeft size={18} className={cx('shrink-0 text-mute transition-transform group-hover:-translate-x-0.5')} aria-hidden />
      </div>
    </Link>
  );
}
