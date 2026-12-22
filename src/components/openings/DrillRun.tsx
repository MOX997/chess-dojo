import { ChevronRight, CircleCheckBig, Repeat, RotateCcw, Shuffle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { CoachText } from '@/components/coach/CoachText';
import { Button, cx, EmptyState, IconButton, Spinner } from '@/components/ui';
import { DRILL_PASS, dueLines, findLine, findOpening, knownLines, openingProgress, progressOf, type OpeningProgress } from '@/lib/openings';
import { DrillBoard } from './DrillBoard';
import { Ring } from './parts';

const RUN_LENGTH = 5;

function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Several lines in a row: everything due today, or a surprise mix. In a mix the line's name stays
 * hidden, because in a real game nobody announces which variation is coming.
 */
export function DrillRun({ set }: { set: string }) {
  const navigate = useNavigate();
  const [round, setRound] = useState(0);
  const [plan, setPlan] = useState<{ ids: string[]; progress: Map<string, OpeningProgress> } | null>(null);
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [scores, setScores] = useState<Record<string, number>>({});
  const opening = findOpening(set);
  const due = set === 'due';

  useEffect(() => {
    let live = true;
    void openingProgress().then((progress) => {
      if (!live) return;
      const mine = opening ? new Set(opening.lines.map((l) => l.id)) : null;
      const ids = due ? dueLines(progress).filter((id) => findLine(id)) : shuffled(knownLines(progress, opening ? [opening] : undefined)).slice(0, RUN_LENGTH);
      setPlan({ ids: mine ? ids.filter((id) => mine.has(id)) : ids, progress });
      setIndex(0);
      setAttempt(0);
      setScores({});
    });
    return () => {
      live = false;
    };
  }, [due, opening, round]);

  const id = plan?.ids[index];
  const found = findLine(id);
  const queue = useMemo(
    () => ({
      last: plan ? index >= plan.ids.length - 1 : true,
      onScore: (score: number) => id && setScores((s) => ({ ...s, [id]: Math.max(s[id] ?? 0, score) })),
      onNext: () => {
        setIndex((i) => i + 1);
        setAttempt(0);
      },
    }),
    [plan, index, id],
  );

  if (!plan) return <Spinner />;
  const back = opening ? `/openings/${opening.id}` : '/openings';
  if (!plan.ids.length) {
    return (
      <div className="mx-auto max-w-lg p-4 pt-10">
        <EmptyState
          icon={due ? CircleCheckBig : Shuffle}
          title={due ? 'لا شيء مستحق اليوم' : 'تعلّم خطًا أولًا'}
          text={due ? 'كل خطوطك محفوظة حتى موعدها التالي.' : 'الاختبار المختلط يسأل عن الخطوط التي شاهدت شرحها فقط.'}
          action={
            <Button variant="primary" onClick={() => navigate(back)}>
              الافتتاحيات
            </Button>
          }
        />
      </div>
    );
  }

  if (!found) {
    const list = plan.ids.map((lineId) => ({ lineId, ...findLine(lineId)!, score: scores[lineId] ?? 0 }));
    const passed = list.filter((l) => l.score >= DRILL_PASS).length;
    const mean = list.reduce((n, l) => n + l.score, 0) / list.length;
    return (
      <div className="mx-auto w-full max-w-xl p-4 lg:p-6">
        <section className="card p-5 text-center">
          <div className="flex justify-center">
            <Ring value={mean} size={132} stroke={11} color={mean >= DRILL_PASS ? 'var(--color-brand)' : 'var(--color-gold)'} label={`متوسط ${Math.round(mean * 100)}%`}>
              <span className="num block text-3xl font-black">{Math.round(mean * 100)}%</span>
            </Ring>
          </div>
          <h1 className="mt-3 text-xl font-extrabold">{passed === list.length ? 'ممتاز. كل الخطوط ثابتة' : `نجحت في ${passed} من ${list.length}`}</h1>
          <p className="text-soft">{passed === list.length ? 'ستعود إليك بعد فترة أطول.' : 'الخطوط التي تعثرت فيها تعود إليك غدًا.'}</p>
          <ul className="mt-4 space-y-2 text-start">
            {list.map((l) => (
              <li key={l.lineId}>
                <button type="button" onClick={() => navigate(`/openings/${l.lineId}`)} className="flex min-h-13 w-full items-center gap-3 rounded-xl bg-black/20 px-3 py-2 text-start hover:bg-white/6">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">
                      <CoachText text={l.line.title} />
                    </span>
                    <span className="block truncate text-xs text-mute">
                      <CoachText text={l.opening.title} />
                    </span>
                  </span>
                  <span className={cx('num font-extrabold', l.score >= DRILL_PASS ? 'text-brand-hi' : 'text-gold')}>{Math.round(l.score * 100)}%</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex gap-2.5">
            <Button variant="primary" block onClick={() => navigate(back)}>
              تم
            </Button>
            {!due && (
              <Button block icon={RotateCcw} onClick={() => setRound((r) => r + 1)}>
                خمسة أخرى
              </Button>
            )}
          </div>
        </section>
      </div>
    );
  }

  const Icon = due ? Repeat : Shuffle;
  const title = (
    <div className="flex items-center gap-1">
      <IconButton icon={ChevronRight} label="إنهاء الاختبار" onClick={() => navigate(back)} className="-ms-2" />
      <div className="min-w-0 flex-1">
        <h1 className="flex items-center gap-1.5 truncate leading-tight font-extrabold">
          <Icon size={18} className="shrink-0 text-gold" aria-hidden />
          {due ? 'مراجعة المستحق' : 'اختبار مختلط'}
        </h1>
        <p className="truncate text-sm text-mute">
          <CoachText text={due ? `${found.opening.title}: ${found.line.title}` : `${found.opening.side === 'w' ? 'أنت بالأبيض' : 'أنت بالأسود'}. تابع نقلات الخصم.`} />
        </p>
      </div>
      <span className="flex shrink-0 gap-1" role="img" aria-label={`${index + 1} من ${countNoun(plan.ids.length, 'خط واحد', 'خطين', 'خطوط', 'خطًا')}`}>
        {plan.ids.map((lineId, i) => (
          <span key={lineId} className={cx('size-2.5 rounded-full', i === index ? 'bg-gold' : i < index ? ((scores[lineId] ?? 0) >= DRILL_PASS ? 'bg-brand' : 'bg-m-mistake') : 'bg-white/18')} />
        ))}
      </span>
    </div>
  );
  return (
    <DrillBoard
      key={`${id}-${attempt}`}
      opening={found.opening}
      line={found.line}
      progress={progressOf(plan.progress, found.line.id)}
      title={title}
      tabs={null}
      restart={() => setAttempt((a) => a + 1)}
      onLearn={() => navigate(`/openings/${found.line.id}`)}
      queue={queue}
    />
  );
}
