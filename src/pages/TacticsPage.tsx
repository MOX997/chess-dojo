import { useLiveQuery } from 'dexie-react-hooks';
import { FileUp, Flame, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button, Card, Chip, IconButton, Modal, Spinner, Stat, Toggle } from '@/components/ui';
import { Solver, type SolverResult, type SolverTask } from '@/components/tactics/Solver';
import { isTacticMotif, MOTIF_AR, TACTIC_MOTIFS, type TacticMotif } from '@/coach/motifs';
import { countNoun } from '@/coach/arabic';
import { db, logProgress, type MistakeCard } from '@/db/dojoDb';
import { dueCards, gradeCard, taskFromCard } from '@/lib/mistakes';
import { importPuzzleFile, loadPuzzles, pickPuzzle, puzzlesComingBack, weaknessWeights, type MotifWeights, type Puzzle } from '@/lib/puzzles';
import { nextRating, PUZZLE_K } from '@/lib/rating';
import { useTrainingTimer } from '@/lib/session';
import { antiGuessActive, antiGuessMode, getProfile, updateProfile, updateSettings, useProfile } from '@/lib/settings';
import { startOfDay } from '@/lib/srs';

type Current = { kind: 'puzzle'; puzzle: Puzzle; again: boolean; task: SolverTask } | { kind: 'card'; card: MistakeCard; task: SolverTask };

/** Every third task is something missed before, from the player's own games first, as long as any is due. */
const BACK_EVERY = 3;

function taskFromPuzzle(puzzle: Puzzle, again: boolean): SolverTask {
  return {
    key: `${puzzle.id}:${Date.now()}`,
    fen: puzzle.fen,
    setup: puzzle.moves[0],
    solution: puzzle.moves.slice(1),
    motifs: puzzle.motifs,
    heading: (
      <>
        <span>{again ? 'أخطأت فيه من قبل، وها هو يعود' : 'لغز'}</span>
        <bdi dir="ltr" className="num font-bold">
          {puzzle.rating}
        </bdi>
      </>
    ),
    prompt: 'ابحث عن أقوى نقلة، واحسب رد الخصم قبل أن تلعب.',
  };
}

export default function TacticsPage() {
  const [params] = useSearchParams();
  const daily = params.get('daily') === '1';
  const profile = useProfile();
  const { settings } = profile;
  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(null);
  const [current, setCurrent] = useState<Current | null>(null);
  const puzzleParam = params.get('puzzle');
  const waiting = useRef(puzzleParam);
  const serveSeq = useRef(0);
  const asked = params.get('motif') ?? '';
  const topic = isTacticMotif(asked) ? asked : null;
  const [motif, setMotif] = useState<TacticMotif | null>(topic);
  useEffect(() => setMotif(topic), [topic]);
  const [panel, setPanel] = useState(false);
  const [change, setChange] = useState<number | null>(null);
  const [solveStreak, setSolveStreak] = useState(0);
  const weights = useRef<MotifWeights>({});
  const served = useRef(0);
  const seen = useRef(new Set<string>());
  const back = useRef<string[]>([]);

  useTrainingTimer('tactics');

  const today = useLiveQuery(async () => {
    const since = startOfDay(Date.now());
    const rows = await db.progressRecords.where('[kind+at]').between(['puzzle', since], ['puzzle', Infinity]).toArray();
    return { count: rows.length, clean: rows.filter((r) => r.score === 1).length };
  }, []);

  const serve = useCallback(
    async (list: Puzzle[], only: TacticMotif | null) => {
      const seq = ++serveSeq.current;
      setChange(null);
      served.current++;
      const give = (puzzle: Puzzle | null | undefined) => {
        if (!puzzle || seq !== serveSeq.current) return false;
        const again = back.current.includes(puzzle.id);
        back.current = back.current.filter((id) => id !== puzzle.id);
        seen.current.add(puzzle.id);
        setCurrent({ kind: 'puzzle', puzzle, again, task: taskFromPuzzle(puzzle, again) });
        return true;
      };
      // The one shown on the home page comes first, then the choice is free.
      const shown = waiting.current;
      waiting.current = null;
      if (shown && give(list.find((p) => p.id === shown))) return;
      if (!only && ((daily && served.current === 1) || served.current % BACK_EVERY === 0)) {
        const [card] = await dueCards();
        if (seq !== serveSeq.current) return;
        if (card) {
          setCurrent({ kind: 'card', card, task: taskFromCard(card, served.current) });
          return;
        }
        if (give(list.find((p) => back.current.includes(p.id)))) return;
      }
      give(pickPuzzle(list, { target: getProfile().tacticsRating, exclude: seen.current, weights: weights.current, motif: only }));
    },
    [daily],
  );

  // If navigated to /tactics?puzzle=... while already mounted on /tactics, load that puzzle.
  useEffect(() => {
    if (!puzzleParam || !puzzles) return;
    if (current?.kind === 'puzzle' && current.puzzle.id === puzzleParam) return;
    waiting.current = puzzleParam;
    void serve(puzzles, motif);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzleParam]);

  useEffect(() => {
    let live = true;
    void (async () => {
      const [list, w, recent] = await Promise.all([loadPuzzles(), weaknessWeights(), db.progressRecords.where('kind').equals('puzzle').reverse().sortBy('at')]);
      if (!live) return;
      weights.current = w;
      seen.current = new Set(recent.slice(0, 250).map((r) => r.ref ?? ''));
      back.current = puzzlesComingBack(recent);
      setPuzzles(list);
      await serve(list, topic);
    })();
    return () => {
      live = false;
    };
  }, [serve, topic]);

  const onResult = (result: SolverResult) => {
    if (!current) return;
    setSolveStreak((s) => (result.score === 1 ? s + 1 : 0));
    if (current.kind === 'card') {
      void gradeCard(current.card, result);
      return;
    }
    const { puzzle, again } = current;
    // A puzzle seen before says nothing new about the player's strength.
    if (!again) {
      const before = getProfile().tacticsRating;
      const after = nextRating(before, puzzle.rating, result.score, PUZZLE_K);
      setChange(after - before);
      void updateProfile({ tacticsRating: after });
    }
    void logProgress({ kind: 'puzzle', ref: puzzle.id, score: result.score, motif: puzzle.motifs[0], data: { rating: puzzle.rating, foresaw: result.foresaw } });
  };

  if (!puzzles || !current) return <Spinner label="نحضّر الألغاز المناسبة لمستواك" />;

  return (
    <>
      <Solver
        key={current.task.key}
        task={current.task}
        antiGuess={antiGuessActive(settings) && current.kind === 'puzzle'}
        onResult={onResult}
        onNext={() => void serve(puzzles, motif)}
        extra={
          <Card>
            <div className="grid grid-cols-3 gap-2">
              <Stat
                label="تقييم التكتيك"
                value={
                  <>
                    {profile.tacticsRating}
                    {change !== null && change !== 0 && (
                      <small dir="ltr" className={`ms-1.5 inline-block rounded px-1 align-middle text-xs leading-5 ${change > 0 ? 'bg-brand/20 text-brand-hi' : 'bg-danger/25 text-[#ff9d98]'}`}>
                        {change > 0 ? '+' : ''}
                        {change}
                      </small>
                    )}
                  </>
                }
              />
              <Stat label="حللت اليوم" value={today?.count ?? 0} />
              <Stat label="من أول مرة" value={today?.count ? `${Math.round((today.clean / today.count) * 100)}%` : '—'} />
            </div>
            {solveStreak >= 2 && (
              <div className="mt-2.5 flex items-center justify-center gap-1.5 rounded-lg bg-gold/15 px-3 py-1.5 text-sm font-extrabold text-gold">
                <Flame size={16} aria-hidden />
                <span>سلسلة رائعة: {countNoun(solveStreak, 'لغز واحد متتالٍ', 'لغزان متتاليان', 'ألغاز متتالية', 'لغزًا متتاليًا')} بدون خطأ!</span>
              </div>
            )}
            <div className="mt-3 flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm text-mute">
                {motif ? `موضوع واحد: ${MOTIF_AR[motif]}` : daily ? 'جلسة اليوم: أخطاؤك المستحقة أولًا ثم نقاط ضعفك' : 'كل المواضيع، والتركيز على نقاط ضعفك'}
              </span>
              <IconButton icon={SlidersHorizontal} label="خيارات التكتيك" onClick={() => setPanel(true)} className="bg-raised" />
            </div>
          </Card>
        }
      />
      <OptionsModal
        open={panel}
        onClose={() => setPanel(false)}
        motif={motif}
        total={puzzles.length}
        antiGuess={antiGuessMode(settings.antiGuess) === 'on'}
        onMotif={(m) => {
          setMotif(m);
          setPanel(false);
          void serve(puzzles, m);
        }}
        onImported={async () => setPuzzles(await loadPuzzles())}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */

function OptionsModal({
  open,
  onClose,
  motif,
  total,
  antiGuess,
  onMotif,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  motif: TacticMotif | null;
  total: number;
  antiGuess: boolean;
  onMotif: (motif: TacticMotif | null) => void;
  onImported: () => Promise<void>;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ tone: 'plain' | 'brand' | 'danger'; text: string } | null>(null);

  const load = async (f: File | undefined) => {
    if (!f) return;
    if (/\.(zst|gz|bz2|zip)$/i.test(f.name)) {
      setStatus({ tone: 'danger', text: 'الملف مضغوط. فك الضغط أولًا ثم اختر ملف CSV نفسه.' });
      return;
    }
    setStatus({ tone: 'plain', text: 'جارٍ القراءة…' });
    try {
      const n = await importPuzzleFile(f, { minRating: 400, maxRating: 2600, limit: 5000, onProgress: (k) => setStatus({ tone: 'plain', text: `تم فحص ${k} لغزًا…` }) });
      await onImported();
      setStatus(
        n
          ? { tone: 'brand', text: `أُضيف ${countNoun(n, 'لغز واحد', 'لغزان', 'ألغاز', 'لغزًا')} إلى مكتبتك.` }
          : { tone: 'danger', text: 'لم أجد ألغازًا صالحة بين 400 و2600 في هذا الملف.' },
      );
    } catch {
      setStatus({ tone: 'danger', text: 'تعذر قراءة الملف. استخدم ملف CSV أو JSON من قاعدة ألغاز Lichess.' });
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="خيارات التكتيك">
      <div className="space-y-5">
        <div>
          <Toggle
            checked={antiGuess}
            onChange={(value) => void updateSettings({ antiGuess: value ? 'on' : 'off' })}
            label="توقّع رد الخصم يدويًا (منع التخمين)"
            hint="مغلق افتراضيًا حتى يردّ الخصم تلقائيًا. فعّله فقط إذا أردت تحريك رد الخصم بنفسك."
          />
        </div>
        <div>
          <h3 className="mb-2 font-bold">الموضوع</h3>
          <div className="flex flex-wrap gap-2">
            {[null, ...TACTIC_MOTIFS].map((m) => (
              <button
                key={m ?? 'all'}
                type="button"
                aria-pressed={motif === m}
                onClick={() => onMotif(m)}
                className={`min-h-10 rounded-full px-3.5 text-sm font-bold ${motif === m ? 'bg-brand text-white' : 'bg-raised text-soft'}`}
              >
                {m ? MOTIF_AR[m] : 'الكل'}
              </button>
            ))}
          </div>
        </div>
        <div className="border-t border-white/8 pt-4">
          <div className="mb-1 flex items-center gap-2">
            <h3 className="flex-1 font-bold">مكتبة الألغاز</h3>
            <Chip>
              <span className="num">{total}</span> لغز
            </Chip>
          </div>
          <p className="mb-3 text-sm text-mute">
            أضف ألغازًا من قاعدة Lichess المفتوحة (<bdi dir="ltr">database.lichess.org</bdi>) بصيغة CSV أو JSON. يُحفظ حتى 5000 لغز في كل مرة.
          </p>
          <Button icon={FileUp} block onClick={() => file.current?.click()}>
            استيراد ملف ألغاز
          </Button>
          <input ref={file} type="file" accept=".csv,.json,.txt,text/csv,application/json" className="hidden" onChange={(e) => void load(e.target.files?.[0])} />
          {status && <p className={`mt-2 text-sm font-semibold ${status.tone === 'brand' ? 'text-brand-hi' : status.tone === 'danger' ? 'text-danger-hi' : 'text-soft'}`}>{status.text}</p>}
        </div>
      </div>
    </Modal>
  );
}
