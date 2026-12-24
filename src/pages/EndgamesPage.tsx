import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, CircleCheckBig, Eye, Lightbulb, Play, RotateCcw, Sparkles, Timer, TriangleAlert, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { MiniBoard } from '@/components/board/MiniBoard';
import { CoachText } from '@/components/coach/CoachText';
import { EndgameDemo } from '@/components/endgames/EndgameDemo';
import { colorWash, Ring } from '@/components/openings/parts';
import { Button, Card, Chip, cx, IconButton, Modal, PageTitle, Toggle } from '@/components/ui';
import { warmUpEngine } from '@/engine/stockfishService';
import { sideOf, uid } from '@/lib/chessUtils';
import { endgameDemo } from '@/lib/endgameDemo';
import { dueEndgames, ENDGAMES, endgameProgress, GOAL_TEXT, judgeEndgame, positionKeyOf, recordEndgame, TIER_INFO, tierCompletion, type EndgameDrill } from '@/lib/endgames';
import { nextEndgame } from '@/lib/plan';
import { useTrainingTimer } from '@/lib/session';
import { useProfile } from '@/lib/settings';
import { playSound } from '@/lib/soundManager';
import { dueLabel, isDue } from '@/lib/srs';
import { GameScreen } from './play/GameScreen';
import type { GameConfig, GameEndState } from './play/useGame';

const NO_PROGRESS: Awaited<ReturnType<typeof endgameProgress>> = new Map();

export default function EndgamesPage() {
  const { drillId } = useParams();
  const progress = useLiveQuery(endgameProgress, []) ?? NO_PROGRESS;
  const drill = ENDGAMES.find((d) => d.id === drillId);
  useEffect(warmUpEngine, []);
  return drill ? <DrillPage key={drill.id} drill={drill} progress={progress} /> : <DrillList progress={progress} />;
}

/* ------------------------------------------------------------------ */

const TIER_COLOR: Record<1 | 2 | 3, string> = { 1: '#81b64c', 2: '#5b9bd5', 3: '#a48be0' };
const POSITIONS: [one: string, two: string, few: string, many: string] = ['وضع واحد', 'وضعان', 'أوضاع', 'وضعًا'];

const solvedIn = (progress: typeof NO_PROGRESS, d: EndgameDrill): boolean[] => d.positions.map((_, i) => Boolean(progress.get(positionKeyOf(d, i))?.solved));

function DrillList({ progress }: { progress: typeof NO_PROGRESS }) {
  const { rating } = useProfile();
  const suggested = rating < 1500 ? 1 : rating < 2000 ? 2 : 3;
  const due = dueEndgames(progress);
  const next = due[0]?.drill ?? nextEndgame(progress, rating);
  return (
    <div className="mx-auto w-full max-w-6xl p-4 lg:p-6">
      <PageTitle title="معمل النهايات" subtitle="العب كل وضع ضد Stockfish بكامل قوته، وتعود النهايات للمراجعة المتباعدة حتى تثبت" />
      {next && <NextDrill drill={next} progress={progress} dueCount={due.length} />}
      {([1, 2, 3] as const).map((tier) => {
        const share = tierCompletion(progress, tier);
        return (
          <section key={tier} className="mt-6">
            <div className="mb-3 flex items-center gap-3">
              <Ring value={share} size={42} stroke={4} color={TIER_COLOR[tier]} label={`${Math.round(share * 100)}%`}>
                <span className="num text-[11px] font-extrabold">{Math.round(share * 100)}%</span>
              </Ring>
              <h2 className="text-lg leading-tight font-extrabold">
                {TIER_INFO[tier].title}{' '}
                <bdi dir="ltr" className="num text-sm font-bold text-mute">
                  {TIER_INFO[tier].range}
                </bdi>
              </h2>
              {tier === suggested && (
                <Chip tone="brand" className="shrink-0">
                  مستواك
                </Chip>
              )}
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {ENDGAMES.filter((d) => d.tier === tier).map((d) => (
                <li key={d.id}>
                  <DrillCard drill={d} solved={solvedIn(progress, d)} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** The drill that is worth the most now, with one button. */
function NextDrill({ drill, progress, dueCount }: { drill: EndgameDrill; progress: typeof NO_PROGRESS; dueCount: number }) {
  const navigate = useNavigate();
  const solved = solvedIn(progress, drill);
  const dueIdx = drill.positions.findIndex((_, i) => {
    const s = progress.get(positionKeyOf(drill, i))?.srs;
    return Boolean(s && isDue(s));
  });
  const at = dueIdx >= 0 ? dueIdx : Math.max(0, solved.indexOf(false));
  const left = solved.filter((s) => !s).length;
  const total = ENDGAMES.reduce((n, d) => n + d.positions.length, 0);
  const done = [...progress.values()].filter((p) => p.solved).length;
  const color = TIER_COLOR[drill.tier];
  const start = (
    <Button variant="primary" size="lg" icon={Play} className="max-sm:w-full" onClick={() => navigate(`/endgames/${drill.id}`)}>
      {dueIdx >= 0 ? 'راجع الآن' : solved.some(Boolean) ? 'أكمل التمرين' : 'ابدأ التمرين'}
    </Button>
  );
  return (
    <section className="card relative overflow-hidden" style={colorWash(color, 30)}>
      <div className="flex items-stretch gap-4 p-4 sm:gap-5 lg:p-5">
        <MiniBoard fen={drill.positions[at].fen} orientation={sideOf(drill.positions[at].side)} className="w-28 shrink-0 self-start rounded-xl shadow-xl ring-1 ring-black/40 sm:w-44 lg:w-52" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-gold">
            <Sparkles size={16} aria-hidden /> {dueCount > 0 ? `مراجعة مستحقة اليوم (${dueCount})` : 'النهاية التالية'}
          </span>
          <h2 className="mt-1 text-lg leading-snug font-extrabold text-balance sm:text-2xl">{drill.title}</h2>
          <p className="mt-1 line-clamp-3 text-sm text-soft sm:line-clamp-none sm:text-base">
            <CoachText text={drill.idea} />
          </p>
          <div className="mt-auto hidden items-center gap-4 pt-3 sm:flex">
            {start}
            <span className="text-sm text-mute">{dueIdx >= 0 ? 'تثبيت بالمراجعة المتباعدة' : `باقي ${countNoun(left, ...POSITIONS)}`}</span>
          </div>
        </div>
        <div className="hidden flex-col items-center justify-center gap-2 border-s border-white/8 ps-5 lg:flex">
          <Ring value={done / total} size={116} stroke={10} label={`حللت ${done} من ${total}`}>
            <span className="num block text-3xl font-black">{done}</span>
            <span className="mt-1 block text-xs text-mute">من {countNoun(total, ...POSITIONS)}</span>
          </Ring>
          <span className="text-sm font-bold text-soft">حللتها</span>
        </div>
      </div>
      <div className="px-4 pb-4 sm:hidden">{start}</div>
      <div className="flex items-center gap-3 border-t border-white/7 px-4 py-2.5 lg:hidden">
        <span className="text-sm text-soft">
          حللت <b className="num text-ink">{done}</b> من {countNoun(total, ...POSITIONS)}
        </span>
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/35">
          <span className="block h-full rounded-full bg-brand" style={{ width: `${(done / total) * 100}%` }} />
        </span>
      </div>
    </section>
  );
}

function DrillCard({ drill, solved }: { drill: EndgameDrill; solved: boolean[] }) {
  const count = solved.filter(Boolean).length;
  const all = count === solved.length;
  const color = TIER_COLOR[drill.tier];
  return (
    <Link
      to={`/endgames/${drill.id}`}
      className="card group relative flex h-full gap-3.5 overflow-hidden p-3 ps-4 transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-2xl active:translate-y-0"
      style={colorWash(color, 14)}
    >
      <span className="absolute inset-y-0 start-0 w-1" style={{ background: color }} aria-hidden />
      <MiniBoard fen={drill.positions[0].fen} orientation={sideOf(drill.positions[0].side)} className="w-22 shrink-0 self-start rounded-lg shadow-lg ring-1 ring-black/40" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-start gap-2 leading-snug font-extrabold">
          <span className="flex-1">{drill.title}</span>
          {all && <CircleCheckBig size={19} className="mt-0.5 shrink-0 text-brand" aria-hidden />}
        </span>
        <span className="mt-auto flex items-center gap-2.5 pt-2" role="img" aria-label={`حللت ${count} من ${solved.length}`}>
          <span className="flex flex-1 gap-1">
            {solved.map((s, i) => (
              <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: s ? color : 'rgb(255 255 255 / 0.14)' }} />
            ))}
          </span>
          <span className="num text-xs font-bold text-soft">
            {count}/{solved.length}
          </span>
        </span>
      </span>
    </Link>
  );
}

/* ------------------------------------------------------------------ */

function Guide({ drill, note, compact }: { drill: EndgameDrill; note?: string; compact?: boolean }) {
  const [open, setOpen] = useState(!compact);
  return (
    <Card>
      <h2 className="mb-1 font-extrabold">{drill.title}</h2>
      {note && (
        <p className="mb-2 rounded-lg bg-gold/15 px-3 py-2 text-sm font-semibold">
          <CoachText text={note} />
        </p>
      )}
      <p className="text-[15px] leading-relaxed text-soft">
        <CoachText text={drill.idea} />
      </p>
      {open ? (
        <>
          <ol className="mt-3 space-y-2">
            {drill.steps.map((s, i) => (
              <li key={i} className="flex gap-2.5 text-[15px] leading-relaxed">
                <span className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand/20 text-sm font-extrabold text-brand-hi">{i + 1}</span>
                <span>
                  <CoachText text={s} />
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 flex gap-2 rounded-lg bg-danger/18 px-3 py-2 text-sm leading-relaxed">
            <TriangleAlert size={18} className="mt-0.5 shrink-0 text-danger-hi" aria-hidden />
            <span>
              <CoachText text={drill.trap} />
            </span>
          </p>
        </>
      ) : (
        <Button size="sm" variant="ghost" icon={Lightbulb} className="mt-1 -ms-3" onClick={() => setOpen(true)}>
          خطوات الحل
        </Button>
      )}
    </Card>
  );
}

function DrillPage({ drill, progress }: { drill: EndgameDrill; progress: typeof NO_PROGRESS }) {
  const navigate = useNavigate();
  const firstDue = drill.positions.findIndex((_, i) => {
    const s = progress.get(positionKeyOf(drill, i))?.srs;
    return Boolean(s && isDue(s));
  });
  const firstOpen = firstDue >= 0 ? firstDue : drill.positions.findIndex((_, i) => !progress.get(positionKeyOf(drill, i))?.solved);
  const [index, setIndex] = useState<number | null>(null);
  const [scramble, setScramble] = useState(false);
  const [game, setGame] = useState<GameConfig | null>(null);
  const [end, setEnd] = useState<GameEndState | null>(null);
  const [modalHidden, setModalHidden] = useState(false);
  const selected = index ?? Math.max(0, firstOpen);
  const position = drill.positions[selected];
  const demo = useMemo(() => endgameDemo(drill, selected), [drill, selected]);
  const [watching, setWatching] = useState(false);
  useTrainingTimer('endgames');

  const start = (at: number) => {
    const p = drill.positions[at];
    setIndex(at);
    setEnd(null);
    setModalHidden(false);
    setWatching(false);
    setGame({
      id: uid(),
      source: 'endgame',
      playerColor: p.side,
      botElo: null,
      botName: 'Stockfish',
      time: scramble ? { initialMs: 30_000, incrementMs: 0 } : null,
      startFen: p.fen,
      guard: false,
      evalBar: false,
      hints: false,
      premoves: true,
      timeCoach: false,
      rated: false,
      title: drill.title,
      stopWhen: (chess, player) => judgeEndgame(p.goal, chess, player),
    });
    playSound('gameStart');
  };

  const result = useMemo(() => {
    if (!end) return null;
    const goal = end.goal;
    const success = goal ? goal.success : position.goal === 'draw' ? end.outcome === 'draw' : end.outcome === 'win';
    const reason =
      goal?.reason ??
      (end.termination === 'time'
        ? success
          ? 'انتهى وقت الخصم.'
          : 'انتهى وقتك.'
        : end.termination === 'resign'
          ? 'أوقفت المحاولة.'
          : '');
    return { success, reason };
  }, [end, position.goal]);

  const finish = (_: unknown, state: GameEndState) => {
    setEnd(state);
    setModalHidden(false);
    const success = state.goal ? state.goal.success : position.goal === 'draw' ? state.outcome === 'draw' : state.outcome === 'win';
    if (state.termination !== 'resign') void recordEndgame(positionKeyOf(drill, selected), success, scramble);
    playSound(success ? 'puzzleCorrect' : 'puzzleWrong');
  };

  const watch = () => {
    setIndex(selected);
    setGame(null);
    setWatching(true);
  };

  if (watching && demo) return <EndgameDemo key={selected} drill={drill} position={position} demo={demo} onTry={() => start(selected)} onBack={() => setWatching(false)} />;
  if (game) {
    const last = selected + 1 >= drill.positions.length;
    return (
      <>
        <GameScreen key={game.id} config={game} resume={null} onFinish={finish} extra={<Guide drill={drill} note={position.note ?? GOAL_TEXT[position.goal]} compact />} />
        {result && modalHidden && (
          <div className="fixed inset-x-3 bottom-[calc(var(--nav-h)+var(--safe-b)+0.5rem)] z-30 mx-auto flex max-w-md gap-2 lg:bottom-4">
            {result.success && !last && (
              <Button variant="primary" block onClick={() => start(selected + 1)}>
                الوضع التالي
              </Button>
            )}
            <Button variant={result.success && !last ? 'soft' : 'primary'} block icon={RotateCcw} onClick={() => start(selected)}>
              أعد الوضع
            </Button>
            <Button block onClick={() => setGame(null)}>
              رجوع
            </Button>
          </div>
        )}
        <Modal open={Boolean(result) && !modalHidden} onClose={() => setModalHidden(true)}>
          {result && (
            <div className="-mt-9 text-center">
              <span className={cx('mx-auto grid size-18 place-items-center rounded-full', result.success ? 'bg-brand' : 'bg-[#5a2b2a]')}>
                {result.success ? <Trophy size={38} aria-hidden /> : <RotateCcw size={36} aria-hidden />}
              </span>
              <h2 className="mt-3 text-2xl font-extrabold">{result.success ? 'أتقنت الوضع' : 'حاول مرة أخرى'}</h2>
              <p className="mt-1 text-soft">{result.reason}</p>
              {!result.success && (
                <p className="mt-3 rounded-lg bg-black/25 px-3 py-2 text-sm">
                  <CoachText text={drill.trap} />
                </p>
              )}
              <div className="mt-5 space-y-2.5">
                {result.success && !last && (
                  <Button variant="primary" size="lg" block onClick={() => start(selected + 1)}>
                    الوضع التالي
                  </Button>
                )}
                <Button variant={result.success && !last ? 'soft' : 'primary'} size="lg" block icon={RotateCcw} onClick={() => start(selected)}>
                  أعد نفس الوضع
                </Button>
                {!result.success && demo && (
                  <Button size="lg" block icon={Eye} onClick={watch}>
                    شاهد الطريقة
                  </Button>
                )}
                <Button variant="ghost" block onClick={() => (last && result.success ? navigate('/endgames') : setGame(null))}>
                  {last && result.success ? 'كل النهايات' : 'العودة للشرح'}
                </Button>
              </div>
            </div>
          )}
        </Modal>
      </>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl p-4 lg:p-6">
      <div className="mb-3 flex items-center gap-1">
        <IconButton icon={ChevronRight} label="كل النهايات" onClick={() => navigate('/endgames')} className="-ms-2" />
        <span className="text-sm font-bold text-mute">
          {TIER_INFO[drill.tier].title}{' '}
          <bdi dir="ltr" className="num">
            {TIER_INFO[drill.tier].range}
          </bdi>
        </span>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
        <Guide drill={drill} />
        <div className="space-y-4">
          <Card>
            <h2 className="mb-2 font-bold">اختر الوضع</h2>
            <ul className="grid grid-cols-3 gap-2">
              {drill.positions.map((p, i) => {
                const stat = progress.get(positionKeyOf(drill, i));
                return (
                  <li key={i}>
                    <button
                      type="button"
                      aria-pressed={selected === i}
                      aria-label={`الوضع ${i + 1}${stat?.solved ? '، تم حله' : ''}`}
                      onClick={() => setIndex(i)}
                      className={cx('relative w-full rounded-lg border-3 p-0.5', selected === i ? 'border-brand' : 'border-transparent')}
                    >
                      <MiniBoard fen={p.fen} orientation={sideOf(p.side)} />
                      {stat?.solved && <CircleCheckBig size={22} className="absolute -top-1.5 -start-1.5 rounded-full bg-card text-brand" aria-hidden />}
                      {stat?.scramble && <Timer size={18} className="absolute -bottom-1 -start-1 rounded-full bg-card text-gold" aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-sm font-semibold">
              {GOAL_TEXT[position.goal]}، وأنت {position.side === 'w' ? 'الأبيض' : 'الأسود'}.
            </p>
            {progress.get(positionKeyOf(drill, selected))?.srs && (
              <p className={cx('mt-1 text-xs font-bold', isDue(progress.get(positionKeyOf(drill, selected))!.srs!) ? 'text-gold' : 'text-mute')}>
                {isDue(progress.get(positionKeyOf(drill, selected))!.srs!)
                  ? 'مراجعة هذا الوضع مستحقة اليوم'
                  : `المراجعة القادمة: ${dueLabel(progress.get(positionKeyOf(drill, selected))!.srs!)}`}
              </p>
            )}
            {position.note && (
              <p className="mt-1 text-sm text-gold">
                <CoachText text={position.note} />
              </p>
            )}
            <div className="mt-3 border-t border-white/8 pt-2">
              <Toggle checked={scramble} onChange={setScramble} label="تحدي 30 ثانية" hint="ساعتك 30 ثانية فقط. استخدم النقلات المسبقة." />
            </div>
            <Button variant="primary" size="lg" block icon={Play} className="mt-3" onClick={() => start(selected)}>
              ابدأ ضد Stockfish
            </Button>
            {demo && (
              <Button block icon={Eye} className="mt-2.5" onClick={watch}>
                شاهد الطريقة أولًا
              </Button>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
