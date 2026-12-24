import { useLiveQuery } from 'dexie-react-hooks';
import { Crosshair, Grid3x3, Play, ScanSearch, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { BoardLayout, showBoard } from '@/components/board/BoardLayout';
import { ChessBoard, type SquareMark } from '@/components/board/ChessBoard';
import { Button, Card, cx, PageTitle, ProgressBar, Segmented, Stat } from '@/components/ui';
import { db, logProgress, type ProgressKind } from '@/db/dojoDb';
import { PIECE_AR } from '@/coach/arabic';
import { START_FEN, turnOf, type PieceSymbol, type Side, type Square } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { useHotkeys } from '@/lib/hooks';
import { needsBoardDrill } from '@/lib/rating';
import { useTrainingTimer } from '@/lib/session';
import { useProfile } from '@/lib/settings';
import { playSound } from '@/lib/soundManager';

type Tab = 'coords' | 'colors' | 'hanging';

const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';
const randomSquare = (not?: string): Square => {
  for (;;) {
    const s = `${'abcdefgh'[Math.floor(Math.random() * 8)]}${1 + Math.floor(Math.random() * 8)}` as Square;
    if (s !== not) return s;
  }
};
export const isLightSquare = (s: string): boolean => (s.charCodeAt(0) - 97 + Number(s[1])) % 2 === 0;

export default function VisionPage() {
  // Beginners start on Coordinates; 1000+ players start on Hanging Pieces while keeping all 3 drills accessible.
  const beginner = needsBoardDrill(useProfile().rating);
  const [params] = useSearchParams();
  const asked = params.get('tab');
  const requested: Tab | null = asked === 'hanging' || asked === 'coords' || asked === 'colors' ? asked : null;
  const [tab, setTab] = useState<Tab>(requested ?? (beginner ? 'coords' : 'hanging'));
  useEffect(() => {
    if (requested) setTab(requested);
  }, [requested]);
  useTrainingTimer('vision');
  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="p-4 pb-2 lg:px-6 lg:pt-6">
        <PageTitle
          title={beginner ? 'رؤية الرقعة والقطع المعلّقة' : 'القطع المعلّقة ورؤية الرقعة'}
          subtitle="رادار سريع لاكتشاف القطع المهددة بدون حماية، مع تدريبات المربعات والألوان"
        />
        <Segmented
          label="نوع التمرين"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'hanging', label: 'القطع المعلّقة' },
            { value: 'coords', label: 'الإحداثيات' },
            { value: 'colors', label: 'لون المربع' },
          ]}
        />
      </div>
      {tab === 'hanging' && <HangingScanner />}
      {tab === 'coords' && <CoordinatesDrill />}
      {tab === 'colors' && <ColorDrill />}
    </div>
  );
}

/* ------------------------------------------------------------------ */

/** Counts down with timestamps and reports the fraction left. */
function useCountdown(seconds: number, running: boolean, onEnd: () => void): number {
  const [left, setLeft] = useState(seconds);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (!running) {
      setLeft(seconds);
      return;
    }
    const began = performance.now();
    setLeft(seconds);
    const timer = setInterval(() => {
      const rest = seconds - (performance.now() - began) / 1000;
      if (rest <= 0) {
        clearInterval(timer);
        setLeft(0);
        end.current();
      } else setLeft(rest);
    }, 100);
    return () => clearInterval(timer);
  }, [seconds, running]);
  return Math.min(seconds, left);
}

function useHistory(kind: ProgressKind): { best: number; last: number | null; runs: number } {
  return (
    useLiveQuery(async () => {
      const rows = await db.progressRecords.where('kind').equals(kind).sortBy('at');
      return { best: Math.max(0, ...rows.map((r) => r.score)), last: rows.at(-1)?.score ?? null, runs: rows.length };
    }, [kind]) ?? { best: 0, last: null, runs: 0 }
  );
}

function DrillCard({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text: string; children: ReactNode }) {
  return (
    <Card>
      <div className="mb-3 flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand/16 text-brand">
          <Icon size={24} aria-hidden />
        </span>
        <div>
          <h2 className="font-extrabold">{title}</h2>
          <p className="text-sm leading-snug text-mute">{text}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Coordinates                                                         */
/* ------------------------------------------------------------------ */

const COORD_SECONDS = 60;

function CoordinatesDrill() {
  const history = useHistory('visionCoords');
  const [perspective, setPerspective] = useState<Side | 'random'>('white');
  const [orientation, setOrientation] = useState<Side>('white');
  const [running, setRunning] = useState(false);
  const [target, setTarget] = useState<Square>('e4');
  const [next, setNext] = useState<Square>('f7');
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [flash, setFlash] = useState<Record<string, SquareMark>>({});
  const [result, setResult] = useState<{ hits: number; misses: number } | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (flashTimer.current) clearTimeout(flashTimer.current); }, []);

  // Labels fade as the player improves: during the run, and from one day to the next.
  const startOpacity = history.best >= 28 ? 0 : history.best >= 18 ? 0.45 : 1;
  const opacity = running ? Math.max(0, startOpacity - hits * 0.05) : 1;

  const left = useCountdown(COORD_SECONDS, running, () => {
    setRunning(false);
    setResult({ hits, misses });
    playSound('gameEnd');
    void logProgress({ kind: 'visionCoords', score: hits, data: { misses, perspective } });
  });

  const begin = () => {
    const first = randomSquare();
    setTarget(first);
    setNext(randomSquare(first));
    setHits(0);
    setMisses(0);
    setResult(null);
    setOrientation(perspective === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : perspective);
    setRunning(true);
    showBoard();
    playSound('gameStart');
  };

  const tap = (square: Square) => {
    if (!running) return;
    if (square === target) {
      setHits((h) => h + 1);
      setFlash({ [square]: 'good' });
      playSound('premove');
      haptic('tap');
      setTarget(next);
      setNext(randomSquare(next));
      if (perspective === 'random' && (hits + 1) % 5 === 0) setOrientation((o) => (o === 'white' ? 'black' : 'white'));
    } else {
      setMisses((m) => m + 1);
      setFlash({ [square]: 'bad' });
      playSound('illegal');
      haptic('error');
    }
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash({}), 180);
  };

  return (
    <BoardLayout
      header
      board={
        <div className="relative">
          <ChessBoard fen={EMPTY} hidePieces orientation={orientation} onSquareTap={running ? tap : undefined} marks={flash} coordinates coordinatesOpacity={opacity} label="رقعة تدريب الإحداثيات" />
          {running && (
            <div dir="ltr" className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center gap-[4%]" aria-live="assertive">
              <span className="text-[clamp(4.5rem,24vw,9rem)] font-extrabold text-white drop-shadow-[0_3px_10px_rgb(0_0_0/0.75)] lg:text-[9rem]">{target}</span>
              <span className="text-[clamp(2rem,9vw,3.5rem)] font-bold text-white/55 drop-shadow-[0_2px_6px_rgb(0_0_0/0.7)]">{next}</span>
            </div>
          )}
        </div>
      }
      bottom={
        <div className="flex items-center gap-3 py-1">
          <ProgressBar value={left / COORD_SECONDS} tone={left < 10 && running ? 'danger' : 'brand'} className="flex-1" />
          <span className="num ltr w-10 text-end font-extrabold">{Math.ceil(left)}</span>
        </div>
      }
      side={
        <DrillCard icon={Crosshair} title="اضغط المربع المطلوب" text="يظهر اسم المربع فوق الرقعة. كلما تحسّنت اختفت الحروف والأرقام تدريجيًا.">
          {!running && (
            <div className="mb-4 space-y-3">
              {result && <p className="text-center font-semibold">{coordComment(result.hits)}</p>}
              <Segmented
                label="زاوية النظر"
                value={perspective}
                onChange={(p) => {
                  setPerspective(p);
                  if (p !== 'random') setOrientation(p);
                }}
                options={[
                  { value: 'white', label: 'من الأبيض' },
                  { value: 'black', label: 'من الأسود' },
                  { value: 'random', label: 'عشوائي' },
                ]}
              />
              <Button variant="primary" size="lg" block icon={Play} onClick={begin}>
                {result ? 'دقيقة أخرى' : 'ابدأ دقيقة'}
              </Button>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Stat label="صحيح" value={running ? hits : (result?.hits ?? 0)} tone="brand" />
            <Stat label="خطأ" value={running ? misses : (result?.misses ?? 0)} />
            <Stat label="أفضل دقيقة" value={history.best} tone="gold" />
          </div>
        </DrillCard>
      }
    />
  );
}

function coordComment(hits: number): string {
  if (hits >= 30) return 'سرعة ممتازة. جرّب الآن زاوية الأسود أو العشوائي.';
  if (hits >= 20) return 'جيد جدًا. هدفك التالي 30 في الدقيقة.';
  if (hits >= 12) return 'بداية قوية. هدفك التالي 20 في الدقيقة.';
  return 'الدقة قبل السرعة. كرّرها يوميًا وستلاحظ الفرق في أسبوع.';
}

/* ------------------------------------------------------------------ */
/* Square colour                                                       */
/* ------------------------------------------------------------------ */

function ColorDrill() {
  const history = useHistory('visionColor');
  const [running, setRunning] = useState(false);
  const [square, setSquare] = useState<Square>('e4');
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [mood, setMood] = useState<'good' | 'bad' | null>(null);
  const [ended, setEnded] = useState(false);

  const left = useCountdown(COORD_SECONDS, running, () => {
    setRunning(false);
    setEnded(true);
    playSound('gameEnd');
    void logProgress({ kind: 'visionColor', score: Math.max(0, hits - misses), data: { hits, misses } });
  });

  const begin = () => {
    setHits(0);
    setMisses(0);
    setEnded(false);
    setSquare(randomSquare());
    setRunning(true);
    playSound('gameStart');
  };

  const moodTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (moodTimer.current) clearTimeout(moodTimer.current); }, []);

  const answer = (light: boolean) => {
    if (!running) return;
    const ok = isLightSquare(square) === light;
    setMood(ok ? 'good' : 'bad');
    if (ok) setHits((h) => h + 1);
    else setMisses((m) => m + 1);
    playSound(ok ? 'premove' : 'illegal');
    haptic(ok ? 'tap' : 'error');
    setSquare(randomSquare(square));
    if (moodTimer.current) clearTimeout(moodTimer.current);
    moodTimer.current = setTimeout(() => setMood(null), 160);
  };
  useHotkeys((e) => {
    if (e.key === 'ArrowRight') answer(true);
    if (e.key === 'ArrowLeft') answer(false);
  }, running);

  return (
    <div className="mx-auto max-w-lg space-y-4 p-4">
      <div className={cx('card grid h-60 place-items-center transition-colors', mood === 'good' && 'bg-brand/25', mood === 'bad' && 'bg-danger/30')}>
        {running ? (
          <span dir="ltr" className="text-[7rem] leading-none font-extrabold" aria-live="assertive">
            {square}
          </span>
        ) : (
          <div className="px-6 text-center">
            <Grid3x3 size={42} className="mx-auto mb-2 text-brand" aria-hidden />
            <h2 className="text-lg font-extrabold">فاتح أم غامق؟</h2>
            <p className="text-sm text-mute">بدون رقعة أمامك. تذكّر: a1 غامق، وأي مربع يتغير لونه مع كل خطوة.</p>
          </div>
        )}
      </div>
      <div className="flex items-center gap-3">
        <ProgressBar value={left / COORD_SECONDS} tone={left < 10 && running ? 'danger' : 'brand'} className="flex-1" />
        <span className="num ltr w-10 text-end font-extrabold">{Math.ceil(left)}</span>
      </div>
      {running ? (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => answer(true)} className="h-24 rounded-xl bg-[#e6d3ab] text-xl font-extrabold text-[#3b2a17] active:scale-[0.98]">
            فاتح
          </button>
          <button type="button" onClick={() => answer(false)} className="h-24 rounded-xl bg-[#6f5133] text-xl font-extrabold text-white active:scale-[0.98]">
            غامق
          </button>
        </div>
      ) : (
        <Button variant="primary" size="lg" block icon={Play} onClick={begin}>
          {ended ? 'دقيقة أخرى' : 'ابدأ دقيقة'}
        </Button>
      )}
      <div className="grid grid-cols-3 gap-2">
        <Stat label="صحيح" value={hits} tone="brand" />
        <Stat label="خطأ" value={misses} />
        <Stat label="أفضل نتيجة" value={history.best} tone="gold" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hanging pieces                                                      */
/* ------------------------------------------------------------------ */

interface ScanPosition {
  fen: string;
  square: string;
  piece: string;
  color: string;
}

type ScanSpeed = 3 | 5 | 0;
const SCAN_ROUND = 10;

function HangingScanner() {
  const history = useHistory('visionHanging');
  const [pool, setPool] = useState<ScanPosition[]>([]);
  const [index, setIndex] = useState(-1);
  const [phase, setPhase] = useState<'idle' | 'look' | 'answer' | 'end'>('idle');
  const [speed, setSpeed] = useState<ScanSpeed>(3);
  const [hits, setHits] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    void import('@/data/hanging.json').then(({ default: data }) => setPool(data));
  }, []);

  const position = index >= 0 ? pool[index] : null;
  const roundSize = Math.min(SCAN_ROUND, pool.length);

  const settle = useCallback(
    (square: string | null) => {
      if (phase !== 'look' || !position) return;
      const ok = square === position.square;
      setPicked(square);
      setPhase('answer');
      if (ok) setHits((h) => h + 1);
      playSound(ok ? 'puzzleCorrect' : 'puzzleWrong');
      haptic(ok ? 'success' : 'error');
    },
    [phase, position],
  );

  const left = useCountdown(speed || 60, phase === 'look' && speed > 0, () => settle(null));

  const advance = () => {
    setPicked(null);
    if (index + 1 >= roundSize) {
      setPhase('end');
      playSound('gameEnd');
      void logProgress({ kind: 'visionHanging', score: hits, data: { of: roundSize } });
      return;
    }
    setIndex(index + 1);
    setPhase('look');
    showBoard();
  };

  const begin = () => {
    setPool((p) => [...p].sort(() => Math.random() - 0.5));
    setHits(0);
    setPicked(null);
    setIndex(0);
    setPhase('look');
    showBoard();
  };

  const marks = useMemo<Record<string, SquareMark>>(() => {
    if (phase !== 'answer' || !position) return {};
    return { ...(picked && picked !== position.square ? { [picked]: 'bad' as const } : {}), [position.square]: 'good' };
  }, [phase, picked, position]);

  const ok = picked !== null && picked === position?.square;

  return (
    <BoardLayout
      header
      board={
        <ChessBoard
          fen={position && phase !== 'end' ? position.fen : START_FEN}
          orientation={position && turnOf(position.fen) === 'b' ? 'black' : 'white'}
          onSquareTap={phase === 'look' ? settle : undefined}
          marks={marks}
          showCheck={false}
          label="رقعة البحث عن القطعة المعلّقة"
        />
      }
      bottom={
        <div className="flex items-center gap-3 py-1">
          <ProgressBar value={speed === 0 ? 1 : phase === 'look' ? left / speed : phase === 'answer' ? 0 : 1} tone="gold" className="flex-1" />
          <span className="num ltr w-14 text-end font-extrabold">{index < 0 ? '' : `${Math.min(index + 1, roundSize)}/${roundSize}`}</span>
        </div>
      }
      side={
        <DrillCard
          icon={ScanSearch}
          title="أين القطعة المعلّقة؟"
          text={speed ? `في كل وضع قطعة واحدة مهددة وغير محمية، من أي لون. عندك ${speed} ثوانٍ.` : 'في كل وضع قطعة واحدة مهددة وغير محمية، من أي لون. خذ وقتك.'}
        >
          <div className="mb-4">
            {phase === 'answer' && position && (
              <>
                <p className="mb-3 text-center font-bold">
                  {ok ? 'عين ممتازة!' : 'كانت هنا:'} {PIECE_AR[position.piece as PieceSymbol].the} على{' '}
                  <bdi dir="ltr" className="san">
                    {position.square}
                  </bdi>
                </p>
                <Button variant="primary" size="lg" block onClick={advance}>
                  {index + 1 >= roundSize ? 'النتيجة' : 'التالي'}
                </Button>
              </>
            )}
            {(phase === 'idle' || phase === 'end') && (
              <>
                {phase === 'end' && (
                  <p className="mb-3 text-center font-bold">
                    <span className="num">
                      {hits} من {roundSize}
                    </span>
                    . {hits >= 8 ? 'رادارك يعمل بقوة.' : 'مرّ بعينك على كل قطعة واسأل: من يحميها؟'}
                  </p>
                )}
                <div className="mb-3">
                  <Segmented<ScanSpeed>
                    label="الوقت لكل وضع"
                    value={speed}
                    onChange={setSpeed}
                    options={[
                      { value: 3, label: '3 ثوانٍ' },
                      { value: 5, label: '5 ثوانٍ' },
                      { value: 0, label: 'بلا عدّاد' },
                    ]}
                  />
                </div>
                <Button variant="primary" size="lg" block icon={Play} disabled={!pool.length} onClick={begin}>
                  {phase === 'end' ? 'جولة أخرى' : 'ابدأ الجولة'}
                </Button>
              </>
            )}
            {phase === 'look' && <p className="text-center text-soft">اضغط على القطعة مباشرة.</p>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="وجدتها" value={hits} tone="brand" />
            <Stat label="أفضل جولة" value={`${history.best}/${SCAN_ROUND}`} tone="gold" />
          </div>
        </DrillCard>
      }
    />
  );
}
