import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, CircleCheckBig, Lightbulb, Play, RotateCcw, Timer, TriangleAlert, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { MiniBoard } from '@/components/board/MiniBoard';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Card, Chip, cx, IconButton, Modal, PageTitle, ProgressBar, Toggle } from '@/components/ui';
import { warmUpEngine } from '@/engine/stockfishService';
import { sideOf, uid } from '@/lib/chessUtils';
import { ENDGAMES, endgameProgress, GOAL_TEXT, judgeEndgame, positionKeyOf, recordEndgame, TIER_INFO, tierCompletion, type EndgameDrill } from '@/lib/endgames';
import { useTrainingTimer } from '@/lib/session';
import { useProfile } from '@/lib/settings';
import { playSound } from '@/lib/soundManager';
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

function DrillList({ progress }: { progress: typeof NO_PROGRESS }) {
  const navigate = useNavigate();
  const { rating } = useProfile();
  const suggested = rating < 1500 ? 1 : rating < 1800 ? 2 : 3;
  return (
    <div className="mx-auto w-full max-w-5xl p-4 lg:p-6">
      <PageTitle title="معمل النهايات" subtitle="العب كل وضع ضد Stockfish بكامل قوته حتى يصبح سهلًا" />
      {([1, 2, 3] as const).map((tier) => {
        const share = tierCompletion(progress, tier);
        return (
          <section key={tier} className="mb-7">
            <div className="mb-3 flex items-center gap-3">
              <h2 className="text-lg font-extrabold whitespace-nowrap">
                {TIER_INFO[tier].title}{' '}
                <bdi dir="ltr" className="num text-sm font-bold text-mute">
                  {TIER_INFO[tier].range}
                </bdi>
              </h2>
              {tier === suggested && (
                <Chip tone="brand" className="shrink-0">
                  <span className="sm:hidden">مستواك</span>
                  <span className="hidden sm:inline">مناسب لمستواك</span>
                </Chip>
              )}
              <ProgressBar value={share} className="ms-auto w-24 min-w-10 shrink" />
              <span className="num w-10 text-end text-sm font-bold text-mute">{Math.round(share * 100)}%</span>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ENDGAMES.filter((d) => d.tier === tier).map((d) => {
                const solved = d.positions.filter((_, i) => progress.get(positionKeyOf(d, i))?.solved).length;
                return (
                  <li key={d.id}>
                    <button type="button" onClick={() => navigate(`/endgames/${d.id}`)} className="card flex h-full w-full gap-3 p-3 text-start transition-colors hover:bg-[#2b2926]">
                      <MiniBoard fen={d.positions[0].fen} orientation={sideOf(d.positions[0].side)} className="w-22 shrink-0 self-start" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="leading-snug font-bold">{d.title}</span>
                        <span className="mt-auto flex items-center gap-1.5 pt-2 text-sm text-mute">
                          {solved === d.positions.length ? <CircleCheckBig size={17} className="text-brand" aria-hidden /> : null}
                          <span className="num">
                            {solved}/{d.positions.length}
                          </span>
                          أوضاع
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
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
      <p className="text-[15px] leading-relaxed text-soft">{drill.idea}</p>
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
  const firstOpen = drill.positions.findIndex((_, i) => !progress.get(positionKeyOf(drill, i))?.solved);
  const [index, setIndex] = useState<number | null>(null);
  const [scramble, setScramble] = useState(false);
  const [game, setGame] = useState<GameConfig | null>(null);
  const [end, setEnd] = useState<GameEndState | null>(null);
  const selected = index ?? Math.max(0, firstOpen);
  const position = drill.positions[selected];
  useTrainingTimer('endgames');

  const start = (at: number) => {
    const p = drill.positions[at];
    setIndex(at);
    setEnd(null);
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
    const reason = goal?.reason ?? (end.termination === 'time' ? 'انتهى الوقت.' : end.termination === 'resign' ? 'أوقفت المحاولة.' : '');
    return { success, reason };
  }, [end, position.goal]);

  const finish = (_: unknown, state: GameEndState) => {
    setEnd(state);
    const success = state.goal ? state.goal.success : position.goal === 'draw' ? state.outcome === 'draw' : state.outcome === 'win';
    if (state.termination !== 'resign') void recordEndgame(positionKeyOf(drill, selected), success, scramble);
    playSound(success ? 'puzzleCorrect' : 'puzzleWrong');
  };

  if (game) {
    const last = selected + 1 >= drill.positions.length;
    return (
      <>
        <GameScreen key={game.id} config={game} resume={null} onFinish={finish} extra={<Guide drill={drill} note={position.note ?? GOAL_TEXT[position.goal]} compact />} />
        <Modal open={Boolean(result)} onClose={() => setGame(null)}>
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
          </Card>
        </div>
      </div>
    </div>
  );
}
