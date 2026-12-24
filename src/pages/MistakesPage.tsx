import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarClock, CircleCheckBig, Play, RotateCcw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { MiniBoard } from '@/components/board/MiniBoard';
import { CoachText } from '@/components/coach/CoachText';
import { Solver, type SolverResult } from '@/components/tactics/Solver';
import { Button, Card, Chip, EmptyState, IconButton, PageTitle, Segmented, Spinner, Stat } from '@/components/ui';
import { MOTIF_AR } from '@/coach/motifs';
import { db, softDelete, type MistakeCard } from '@/db/dojoDb';
import { sideOf, turnOf } from '@/lib/chessUtils';
import { dueCards, gradeCard, taskFromCard } from '@/lib/mistakes';
import { useTrainingTimer } from '@/lib/session';
import { dueLabel, isDue, isMastered } from '@/lib/srs';

type Filter = 'due' | 'learning' | 'mastered';

export default function MistakesPage() {
  const navigate = useNavigate();
  const cards = useLiveQuery(() => db.mistakeCards.filter((c) => !c.deletedAt).toArray(), []);
  const [queue, setQueue] = useState<MistakeCard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [picked, setFilter] = useState<Filter | null>(null);
  const [shown, setShown] = useState(12);
  useTrainingTimer('tactics', queue !== null);

  const groups = useMemo(() => {
    const list = cards ?? [];
    return {
      due: list.filter((c) => isDue(c.srs) && !isMastered(c.srs)).sort((a, b) => a.srs.dueAt - b.srs.dueAt),
      learning: list.filter((c) => !isDue(c.srs) && !isMastered(c.srs)).sort((a, b) => a.srs.dueAt - b.srs.dueAt),
      mastered: list.filter((c) => isMastered(c.srs)).sort((a, b) => (b.srs.lastAt ?? 0) - (a.srs.lastAt ?? 0)),
    };
  }, [cards]);

  const activeCard = queue ? (queue[index] ?? null) : null;
  const activeTask = useMemo(() => (activeCard ? taskFromCard(activeCard, index) : null), [activeCard, index]);

  if (!cards) return <Spinner />;

  if (queue) {
    if (!activeCard || !activeTask) {
      return (
        <div className="mx-auto max-w-lg p-4 pt-10">
          <EmptyState
            icon={CircleCheckBig}
            title="انتهت مراجعة اليوم"
            text="ما حللته صح سيبتعد عنك أيامًا، وما أخطأت فيه سيعود غدًا."
            action={
              <Button variant="primary" onClick={() => setQueue(null)}>
                العودة لبنك الأخطاء
              </Button>
            }
          />
        </div>
      );
    }
    return (
      <Solver
        key={`${activeCard.id}:${index}`}
        task={activeTask}
        antiGuess={false}
        onResult={(result: SolverResult) => void gradeCard(activeCard, result)}
        onNext={() => setIndex((i) => i + 1)}
        nextLabel={index + 1 < queue.length ? 'الخطأ التالي' : 'إنهاء'}
        extra={
          <Card>
            <div className="flex items-center justify-between text-sm text-mute">
              <span className="num">
                {index + 1} من {queue.length}
              </span>
              <Button size="sm" variant="ghost" onClick={() => navigate(`/review/${activeCard.gameId}?ply=${activeCard.ply}`)}>
                افتح المباراة
              </Button>
            </div>
          </Card>
        }
      />
    );
  }

  const filter = picked ?? (groups.due.length || !groups.learning.length ? 'due' : 'learning');
  const list = groups[filter];
  const begin = async () => {
    const due = (await dueCards()).filter((c) => !isMastered(c.srs));
    setIndex(0);
    setQueue(due.length ? due : groups.learning.slice(0, 10));
  };

  return (
    <div className="mx-auto w-full max-w-5xl p-4 lg:p-6">
      <PageTitle title="بنك الأخطاء" subtitle="كل خطأ فادح أو فرصة ضائعة تعود إليك بعد يوم، ثم 3، ثم 7، ثم 21 يومًا" />
      {cards.length === 0 ? (
        <EmptyState
          icon={RotateCcw}
          title="البنك فارغ الآن"
          text="العب مباراة ثم راجعها، أو استورد PGN من Chess.com. أخطاؤك الفادحة ستُحفظ هنا تلقائيًا."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" icon={Play} onClick={() => navigate('/play')}>
                العب مباراة
              </Button>
              <Button onClick={() => navigate('/review')}>استورد PGN</Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]">
            <div className="grid grid-cols-3 gap-2">
              <Stat label="مستحقة اليوم" value={groups.due.length} tone={groups.due.length ? 'gold' : undefined} />
              <Stat label="قيد التعلم" value={groups.learning.length} />
              <Stat label="أتقنتها" value={groups.mastered.length} tone="brand" />
            </div>
            <Button variant="primary" size="lg" icon={Play} onClick={() => void begin()} disabled={!groups.due.length && !groups.learning.length}>
              {groups.due.length ? `راجع ${groups.due.length} الآن` : 'تدرّب على القادم'}
            </Button>
          </div>
          <Segmented
            label="تصفية البطاقات"
            value={filter}
            onChange={(f) => {
              setFilter(f);
              setShown(12);
            }}
            options={[
              { value: 'due', label: 'اليوم' },
              { value: 'learning', label: 'القادمة' },
              { value: 'mastered', label: 'أتقنتها' },
            ]}
            className="mb-4"
          />
          {list.length === 0 && <p className="py-10 text-center text-mute">لا توجد بطاقات هنا.</p>}
          <ul className="grid gap-3 md:grid-cols-2">
            {list.slice(0, shown).map((c) => (
              <li key={c.id} className="card flex gap-3 p-3">
                <MiniBoard fen={c.fen} orientation={sideOf(turnOf(c.fen))} className="w-28 shrink-0 self-start" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    <Chip tone={c.kind === 'blunder' ? 'danger' : 'gold'}>{c.kind === 'blunder' ? 'خطأ فادح' : 'فرصة ضائعة'}</Chip>
                    <Chip>{MOTIF_AR[c.motif]}</Chip>
                  </div>
                  <p className="line-clamp-3 text-sm leading-snug text-soft">
                    <CoachText text={`لعبت {{${c.playedSan}}}. ${c.hint}`} />
                  </p>
                  <div className="mt-auto flex items-center gap-1 pt-1 text-xs text-mute">
                    <CalendarClock size={14} aria-hidden />
                    <span className="flex-1">{isMastered(c.srs) ? 'تم الإتقان' : dueLabel(c.srs)}</span>
                    <IconButton icon={Trash2} label="حذف البطاقة" size={16} className="size-9!" onClick={() => void softDelete('mistakeCards', c.id)} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {list.length > shown && (
            <Button className="mx-auto mt-4 flex" onClick={() => setShown((s) => s + 12)}>
              عرض المزيد
            </Button>
          )}
        </>
      )}
    </div>
  );
}
