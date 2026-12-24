import { useLiveQuery } from 'dexie-react-hooks';
import { Crown, Dumbbell, History, Lock, Play, RotateCcw, ShieldCheck, Sparkles, Swords, Target, Trophy, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { MiniBoard } from '@/components/board/MiniBoard';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Card, Chip, cx, Modal, PageTitle, ProgressBar, Segmented, Toggle } from '@/components/ui';
import { countNoun, isolated } from '@/coach/arabic';
import { db } from '@/db/dojoDb';
import { warmUpEngine } from '@/engine/stockfishService';
import { BOT_MAX_ELO, BOT_MIN_ELO } from '@/engine/humanBot';
import { uid, type Color } from '@/lib/chessUtils';
import { setEngineResting, useAnalysisQueue } from '@/lib/analysisQueue';
import { pendingReview, saveFinishedGame, type SavedGame } from '@/lib/games';
import { recommendedBotElo } from '@/lib/level';
import { LEVELS } from '@/lib/rating';
import { getActiveAdaptive, useTrainingTimer } from '@/lib/session';
import { clampRating, guardActive, updateSettings, useProfile } from '@/lib/settings';
import { playSound } from '@/lib/soundManager';
import { buildThematicScenarios, scenarioOrientation, type ThematicScenario } from '@/lib/thematicPlay';
import { GameScreen } from './play/GameScreen';
import { clearLiveGame, readLiveGame, type LiveGame } from './play/liveGame';
import type { GameConfig, GameEndState, ResumeData } from './play/useGame';

/** Passed through router state by pages that hand a position to the arena. */
export interface PlayPreset {
  kind: 'opening' | 'position';
  title: string;
  playerColor: Color;
  startFen?: string;
  sans?: string[];
  /** Full-strength Stockfish instead of a calibrated bot. */
  fullStrength?: boolean;
  /** Skips the lobby and starts at the player's own level. */
  autoStart?: boolean;
  goalCard?: { badge: string; title: string; goals: string[] };
}

type Mode = 'thematic' | 'strict' | 'sparring';
type TimeChoice = 'none' | '5+3' | '10' | '10+5' | '15' | '30';
type ColorChoice = 'random' | 'w' | 'b';

const TIME: Record<Exclude<TimeChoice, 'none'>, { initialMs: number; incrementMs: number }> = {
  '5+3': { initialMs: 300_000, incrementMs: 3_000 },
  '10': { initialMs: 600_000, incrementMs: 0 },
  '10+5': { initialMs: 600_000, incrementMs: 5_000 },
  '15': { initialMs: 900_000, incrementMs: 10_000 },
  '30': { initialMs: 1_800_000, incrementMs: 0 },
};

const roundTo = (n: number, step: number) => Math.round(n / step) * step;

function botTitle(elo: number): string {
  if (elo < 700) return 'بوت المبتدئ';
  if (elo < 1000) return 'بوت الحديقة';
  if (elo < 1300) return 'بوت النادي';
  if (elo < 1500) return 'بوت الهواة';
  if (elo < 1800) return 'بوت المدينة';
  if (elo < 2100) return 'بوت الخبير';
  if (elo < 2300) return 'بوت الأستاذ';
  return 'بوت الأستاذ الدولي';
}

/** Coached, untimed game that picks up from an opening line or a position. */
function presetConfig(preset: PlayPreset, rating: number, guard: boolean): GameConfig {
  const elo = roundTo(clampRating(rating), 50);
  return {
    id: uid(),
    source: preset.kind,
    playerColor: preset.playerColor,
    botElo: preset.fullStrength ? null : elo,
    botName: preset.fullStrength ? 'Stockfish' : botTitle(elo),
    time: null,
    startFen: preset.startFen,
    presetSans: preset.sans,
    guard,
    evalBar: true,
    hints: true,
    premoves: true,
    timeCoach: false,
    rated: false,
    title: preset.title,
    goalCard: preset.goalCard,
  };
}

export default function PlayPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const profile = useProfile();
  const { settings } = profile;
  const preset = (location.state as { preset?: PlayPreset } | null)?.preset ?? null;
  const [running, setRunning] = useState<{ config: GameConfig; resume: ResumeData | null } | null>(() =>
    preset?.autoStart ? { config: presetConfig(preset, profile.rating, guardActive(settings, profile.rating)), resume: null } : null,
  );
  const [finished, setFinished] = useState<{ end: GameEndState; saved: SavedGame } | null>(null);
  const [resumable, setResumable] = useState<LiveGame | null>(() => readLiveGame());

  useEffect(warmUpEngine, []);
  useTrainingTimer('play', Boolean(running) && !finished);

  // The analysis of the finished game starts right away, and stops when a new game needs the engine.
  useEffect(() => {
    setEngineResting(Boolean(finished));
    return () => setEngineResting(false);
  }, [finished]);

  // The preset is used once. Without this, a refresh would restart the game instead of offering to resume it.
  useEffect(() => {
    if (preset?.autoStart) navigate('/play', { replace: true, state: null });
  }, [preset, navigate]);

  const launch = (config: GameConfig, resume: ResumeData | null = null) => {
    setFinished(null);
    setResumable(null);
    if (!resume) clearLiveGame();
    setRunning({ config, resume });
    playSound('gameStart');
  };

  const finish = (record: Parameters<typeof saveFinishedGame>[0], end: GameEndState) => {
    if (!running) return;
    void saveFinishedGame(record, end, running.config).then((saved) => setFinished({ end, saved }));
  };

  if (running) {
    return (
      <>
        <GameScreen key={running.config.id} config={running.config} resume={running.resume} onFinish={finish} />
        <ResultModal
          result={finished}
          onReview={() => finished && navigate(`/review/${finished.saved.record.id}`)}
          onNew={() => {
            setRunning(null);
            setFinished(null);
            if (preset) navigate('/play', { replace: true, state: null });
          }}
        />
      </>
    );
  }

  const resumeGame = (game: LiveGame) => {
    const elapsed = Math.max(0, Date.now() - game.savedAt);
    const bank = game.bank ? { ...game.bank } : null;
    // Only the player's own clock keeps running while closed, so closing during the bot's turn never flags the bot.
    const startTurn = game.config.startFen?.split(' ')[1] === 'b' ? 'b' : 'w';
    const toMove = game.sans.length % 2 === 0 ? startTurn : startTurn === 'w' ? 'b' : 'w';
    if (bank && toMove === game.config.playerColor) bank[toMove] = Math.max(1, bank[toMove] - elapsed);
    setResumable(null);
    launch({ ...game.config }, { sans: game.sans, moveTimes: game.moveTimes, bank });
  };

  const urlMode = params.get('mode');
  const initialMode: Mode = urlMode === 'sparring' ? 'sparring' : urlMode === 'strict' ? 'strict' : 'thematic';

  return (
    <Lobby
      key={`${preset?.title ?? 'lobby'}:${initialMode}`}
      preset={preset}
      initialMode={initialMode}
      rating={profile.rating}
      onLaunch={launch}
      resumable={resumable}
      onResume={resumeGame}
      onDiscard={() => {
        clearLiveGame();
        setResumable(null);
      }}
      guardDefault={guardActive(settings, profile.rating)}
    />
  );
}

/* ------------------------------------------------------------------ */

function ModeCard({ active, icon: Icon, title, text, points, onClick }: { active: boolean; icon: LucideIcon; title: string; text: string; points: string[]; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cx('card flex w-full flex-col gap-2 border-2 p-4 text-start transition-colors', active ? 'border-brand' : 'border-transparent hover:border-white/15')}
    >
      <span className="flex items-center gap-2.5">
        <Icon size={26} className={active ? 'text-brand' : 'text-mute'} aria-hidden />
        <span className="text-lg font-extrabold">{title}</span>
      </span>
      <span className="text-sm text-soft">{text}</span>
      <span className="flex flex-wrap gap-1.5">
        {points.map((p) => (
          <Chip key={p}>{p}</Chip>
        ))}
      </span>
    </button>
  );
}

function Lobby({
  preset,
  initialMode,
  rating,
  onLaunch,
  resumable,
  onResume,
  onDiscard,
  guardDefault,
}: {
  preset: PlayPreset | null;
  initialMode: Mode;
  rating: number;
  onLaunch: (config: GameConfig) => void;
  resumable: LiveGame | null;
  onResume: (game: LiveGame) => void;
  onDiscard: () => void;
  guardDefault: boolean;
}) {
  const navigate = useNavigate();
  const { settings } = useProfile();
  const [mode, setMode] = useState<Mode>(preset ? 'sparring' : initialMode);
  const botMatch = useLiveQuery(async () => recommendedBotElo(await db.games.toArray(), rating), [rating]);
  const matchedElo = botMatch?.elo ?? roundTo(clampRating(rating), 50);
  const [elo, setElo] = useState(matchedElo);
  const lastMatched = useRef(matchedElo);
  useEffect(() => {
    if (matchedElo !== lastMatched.current) {
      lastMatched.current = matchedElo;
      setElo(matchedElo);
    }
  }, [matchedElo]);
  const [full, setFull] = useState(Boolean(preset?.fullStrength));
  const [color, setColor] = useState<ColorChoice>(preset?.playerColor ?? 'random');
  const defaultStrictTime: TimeChoice = rating >= 1500 ? '15' : '10+5';
  const [time, setTime] = useState<TimeChoice>(preset || initialMode !== 'strict' ? 'none' : defaultStrictTime);
  const [guard, setGuard] = useState(guardDefault);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(null);
  const scenarios = useLiveQuery(() => buildThematicScenarios(getActiveAdaptive()), [rating]) ?? [];
  const chosenScenario: ThematicScenario | null = scenarios.find((s) => s.id === selectedScenarioId) ?? scenarios[0] ?? null;
  const locked = useLiveQuery(async () => (settings.antiTilt ? pendingReview() : null), [settings.antiTilt]);

  const pickMode = (next: Mode) => {
    setMode(next);
    if (next === 'strict') {
      setFull(false);
      if (time === 'none' || time === '5+3') setTime(defaultStrictTime);
    }
    if (next === 'sparring' || next === 'thematic') setTime('none');
  };

  const start = () => {
    if (mode === 'thematic' && !preset) {
      if (!chosenScenario) return;
      onLaunch({
        id: uid(),
        source: chosenScenario.kind === 'opening' ? 'opening' : 'position',
        playerColor: chosenScenario.playerColor,
        botElo: full ? null : elo,
        botName: full ? 'Stockfish' : botTitle(elo),
        time: time === 'none' ? null : TIME[time],
        startFen: chosenScenario.startFen,
        presetSans: chosenScenario.sans,
        guard,
        evalBar: true,
        hints: true,
        premoves: true,
        timeCoach: false,
        rated: false,
        title: `تطبيق عملي: ${isolated(chosenScenario.title)}`,
        goalCard: { badge: chosenScenario.badge, title: chosenScenario.title, goals: chosenScenario.goals },
        hideCaptured: chosenScenario.kind === 'endgame',
      });
      return;
    }
    const playerColor: Color = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
    const strict = mode === 'strict' && !preset;
    onLaunch({
      id: uid(),
      source: preset ? preset.kind : strict ? 'strict' : 'sparring',
      playerColor,
      botElo: full ? null : elo,
      botName: full ? 'Stockfish' : botTitle(elo),
      time: time === 'none' ? null : TIME[time],
      startFen: preset?.startFen,
      presetSans: preset?.sans,
      guard: !strict && guard,
      evalBar: !strict,
      hints: !strict,
      premoves: true,
      timeCoach: strict && settings.timeCoach,
      rated: strict,
      title: preset?.title ?? (strict ? 'اختبار صارم' : 'تدريب مع المدرب'),
      goalCard: preset?.goalCard,
    });
  };

  const blocked = mode === 'strict' && !preset && Boolean(locked);

  const startLabel = mode === 'thematic' && !preset ? 'ابدأ التطبيق من هذا الموقف' : 'ابدأ المباراة';
  const startDisabled = mode === 'thematic' && !preset && !chosenScenario;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 pb-6 lg:p-6">
      <PageTitle title={preset ? preset.title : 'العب'} subtitle={preset ? 'المباراة تبدأ من هذا الوضع مباشرة' : 'طبّق ما تعلّمته اليوم مباشرة، أو العب مباراة كاملة ضد بوتات ذكية من 500 إلى 2500'} />

      {resumable && !preset && (
        <Card className="border border-gold/40">
          <div className="flex flex-wrap items-center gap-3">
            <History size={26} className="text-gold" aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="font-bold">لديك مباراة لم تكتمل</div>
              <div className="text-sm text-mute">
                ضد {resumable.config.botName} بعد {countNoun(Math.ceil(resumable.sans.length / 2), 'نقلة واحدة', 'نقلتين', 'نقلات', 'نقلة')}
              </div>
            </div>
            <Button variant="primary" size="sm" onClick={() => onResume(resumable)}>
              أكملها
            </Button>
            <Button variant="ghost" size="sm" onClick={onDiscard}>
              احذفها
            </Button>
          </div>
        </Card>
      )}

      {!preset && (
        <div role="radiogroup" aria-label="نوع المباراة" className="grid gap-3 sm:grid-cols-3">
          <ModeCard
            active={mode === 'thematic'}
            icon={Sparkles}
            title="تطبيق ما تعلّمته"
            text="تبدأ مباشرة من موقف افتتاحك أو الميدل جيم أو خطأ Chess.com — بدون ملل!"
            points={['من قلب الموقف', 'هدف واضح', 'سريعة وممتعة']}
            onClick={() => pickMode('thematic')}
          />
          <ModeCard
            active={mode === 'strict'}
            icon={Target}
            title="اختبار صارم"
            text="مباراة كاملة من النقلة الأولى. النتيجة تغيّر تقييمك."
            points={['10+5 / 15+10', 'بدون تلميحات']}
            onClick={() => pickMode('strict')}
          />
          <ModeCard
            active={mode === 'sparring'}
            icon={Dumbbell}
            title="تدريب كامل"
            text="مباراة كاملة مع المدرب وحارس الأخطاء والتلميحات."
            points={['حارس الأخطاء', 'شريط التقييم']}
            onClick={() => pickMode('sparring')}
          />
        </div>
      )}

      {mode === 'thematic' && !preset && scenarios.length > 0 && (
        <Card title="اختر موقف التطبيق اليوم" icon={Sparkles}>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {scenarios.map((sc) => {
              const active = chosenScenario?.id === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setSelectedScenarioId(sc.id)}
                  className={cx(
                    'flex items-start gap-3 rounded-xl border-2 p-3 text-start transition-colors',
                    active ? 'border-brand bg-brand/10' : 'border-white/8 bg-black/20 hover:border-white/20',
                  )}
                >
                  <MiniBoard fen={sc.fen} orientation={scenarioOrientation(sc)} className="w-20 shrink-0 rounded-lg shadow-md" />
                  <span className="min-w-0 flex-1">
                    <span className="inline-block rounded-full bg-brand/20 px-2 py-0.5 text-[11px] font-extrabold text-brand-hi">{sc.badge}</span>
                    <span className="mt-1 block text-sm leading-snug font-extrabold text-ink">
                      <CoachText text={sc.title} />
                    </span>
                    <span className="mt-0.5 block text-xs text-mute">{sc.startMoveLabel}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {chosenScenario && (
            <div className="mt-3 rounded-xl bg-black/25 p-3">
              <p className="text-sm font-semibold text-soft">{chosenScenario.subtitle}</p>
              <ul className="mt-2 space-y-1 text-xs text-mute">
                {chosenScenario.goals.map((g, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-gold" aria-hidden />
                    <span>
                      <CoachText text={g} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}

      {blocked && locked ? (
        <Card className="border border-gold/40 text-center">
          <Lock size={34} className="mx-auto mb-2 text-gold" aria-hidden />
          <h2 className="text-lg font-extrabold">راجع مباراتك السابقة أولًا</h2>
          <p className="mx-auto mb-4 max-w-md text-soft">
            قفل التوتر يمنع بدء مباراة جديدة قبل أن تصحّح أخطاء المباراة السابقة. يمكنك إيقافه من الإعدادات.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" icon={RotateCcw} onClick={() => navigate(`/review/${locked.id}`)}>
              ابدأ المراجعة
            </Button>
            <Button variant="ghost" onClick={() => void updateSettings({ antiTilt: false })}>
              إيقاف القفل
            </Button>
          </div>
        </Card>
      ) : (
        <Card>
          <div className="space-y-5">
            <div>
              <div className="mb-1 flex items-baseline justify-between">
                <label htmlFor="elo" className="font-bold">
                  قوة الخصم
                </label>
                <span className="num text-2xl font-extrabold text-brand-hi">{full ? 'كامل القوة' : elo}</span>
              </div>
              <input
                id="elo"
                type="range"
                dir="ltr"
                min={BOT_MIN_ELO}
                max={BOT_MAX_ELO}
                step={50}
                value={elo}
                disabled={full}
                onChange={(e) => setElo(Number(e.target.value))}
                className="h-8 w-full accent-brand disabled:opacity-40"
              />
              {/* Each number sits exactly under its place on the slider. */}
              <div dir="ltr" className="num -mx-3 mb-1 flex justify-between" role="group" aria-label="أرقام سريعة">
                {LEVELS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={full}
                    aria-pressed={!full && elo === n}
                    onClick={() => setElo(n)}
                    className={cx('min-h-9 w-10 rounded-lg text-sm font-bold disabled:opacity-40', !full && elo === n ? 'text-brand-hi' : 'text-soft')}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-mute">
                <span>
                  {full
                    ? 'Stockfish بدون حدود'
                    : botMatch?.online
                      ? `${botTitle(elo)} · خصومك على Chess.com حول ${botMatch.online.theirs}`
                      : `${botTitle(elo)}${elo >= 1000 && elo <= 1400 ? `، مثل لاعب ${elo} على Chess.com` : ''}`}
                </span>
                <span className="num">تقييمك {rating}</span>
              </div>
              {!full && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {[
                    { label: 'أهدأ للتطبيق', value: Math.max(BOT_MIN_ELO, matchedElo - 100) },
                    { label: botMatch?.online ? 'بمستوى خصومك' : 'بمستواك', value: matchedElo },
                    { label: 'تحدٍّ أقوى', value: Math.min(BOT_MAX_ELO, matchedElo + 100) },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setElo(opt.value)}
                      className={cx(
                        'rounded-lg px-2.5 py-1 text-xs font-extrabold transition-colors',
                        elo === opt.value ? 'bg-brand/22 text-brand-hi ring-1 ring-brand/50' : 'bg-black/25 text-soft hover:bg-raised-hi hover:text-ink',
                      )}
                    >
                      {opt.label} <bdi className="num">({opt.value})</bdi>
                    </button>
                  ))}
                </div>
              )}
              {(preset || mode !== 'strict') && <Toggle checked={full} onChange={setFull} label="Stockfish بكامل قوته" />}
            </div>

            {!preset && mode !== 'thematic' && (
              <div>
                <div className="mb-1.5 font-bold">اللون</div>
                <Segmented
                  label="اللون"
                  value={color}
                  onChange={setColor}
                  options={[
                    { value: 'w', label: 'أبيض' },
                    { value: 'random', label: 'عشوائي' },
                    { value: 'b', label: 'أسود' },
                  ]}
                />
              </div>
            )}

            <div>
              <div className="mb-1.5 font-bold">الوقت</div>
              <Segmented<TimeChoice>
                label="الوقت"
                value={time}
                onChange={setTime}
                options={[
                  ...(mode !== 'strict' ? [{ value: 'none' as const, label: 'بدون وقت' }] : []),
                  ...(mode === 'thematic' ? [{ value: '5+3' as const, label: <bdi dir="ltr">5+3</bdi> }] : []),
                  ...(mode !== 'thematic' ? [{ value: '10' as const, label: <bdi dir="ltr">10+0</bdi> }] : []),
                  { value: '10+5' as const, label: <bdi dir="ltr">10+5</bdi> },
                  ...(mode !== 'thematic' ? [{ value: '15' as const, label: <bdi dir="ltr">15+10</bdi> }, { value: '30' as const, label: <bdi dir="ltr">30+0</bdi> }] : []),
                ]}
              />
              <p className="mt-1.5 text-sm text-mute">
                {mode === 'thematic'
                  ? 'ابدأ بدون وقت للتفكير الهادئ في خطة الموقف، أو اختر 5+3 / 10+5 لضغط عملي.'
                  : <>الزيادة (<bdi dir="ltr">10+5</bdi> أو <bdi dir="ltr">15+10</bdi>) تمنحك وقتًا لتطبيق فحص <bdi dir="ltr">CCA</bdi> والحساب بدون استعجال في النهايات.</>}
              </p>
            </div>

            {mode !== 'strict' && (
              <Toggle
                checked={guard}
                onChange={setGuard}
                label="حارس الأخطاء"
                hint="يفحص نقلتك في أقل من ثانيتين قبل أن تُلعب، وينبهك إن كانت خطأ كبيرًا."
              />
            )}

            <Button variant="primary" size="lg" block icon={Play} disabled={startDisabled} onClick={start} className="hidden lg:inline-flex">
              {startLabel}
            </Button>
          </div>
        </Card>
      )}

      {mode === 'strict' && !preset && !blocked && (
        <p className="flex items-center justify-center gap-2 text-sm text-mute">
          <ShieldCheck size={16} aria-hidden /> بعد المباراة تبدأ المراجعة بعقلك قبل المحرك
        </p>
      )}

      {!blocked && (
        <div className="sticky-foot sticky bottom-2 z-20 -mx-1 rounded-xl border border-white/10 bg-panel/95 p-2 shadow-2xl backdrop-blur-md lg:hidden">
          <Button variant="primary" size="lg" block icon={Play} disabled={startDisabled} onClick={start}>
            {startLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

const REASON: Record<GameEndState['termination'], string> = {
  checkmate: 'بكش مات',
  resign: 'بالانسحاب',
  time: 'بانتهاء الوقت',
  stalemate: 'بخنق الملك',
  repetition: 'بتكرار الوضع ثلاث مرات',
  fifty: 'بقاعدة الخمسين نقلة',
  material: 'لعدم كفاية القطع',
  agreement: 'بالاتفاق',
  import: '',
};

/** The game that just ended is being analysed; then how it went, without giving away where. */
function Checking({ id }: { id: string }) {
  const queue = useAnalysisQueue();
  const game = useLiveQuery(() => db.games.get(id), [id]);
  const mine = game?.analysis?.[game.playerColor === 'w' ? 'white' : 'black'];
  const serious = mine ? mine.badges.blunder + mine.badges.miss : 0;
  const share = queue.gameId === id ? queue.progress : 0;
  return (
    <div className="mt-4 rounded-xl bg-black/20 px-4 py-3" aria-live="polite">
      {mine ? (
        <p className="font-bold">
          دقتك <bdi dir="ltr" className="num text-brand-hi">{Math.round(mine.accuracy)}%</bdi>، {serious ? `و${countNoun(serious, 'خطأ واحد كبير', 'خطآن كبيران', 'أخطاء كبيرة', 'خطأ كبيرًا')}` : 'وبلا أخطاء كبيرة'}
        </p>
      ) : (
        <>
          <p className="mb-2 flex justify-between text-sm font-semibold text-soft">
            أفحص المباراة… <span className="num">{Math.round(share * 100)}%</span>
          </p>
          <ProgressBar value={share} />
        </>
      )}
    </div>
  );
}

function ResultModal({ result, onReview, onNew }: { result: { end: GameEndState; saved: SavedGame } | null; onReview: () => void; onNew: () => void }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => setHidden(false), [result]);
  if (!result) return null;
  const { end, saved } = result;
  const delta = saved.ratingAfter - saved.ratingBefore;
  const rated = saved.record.ratingAfter !== undefined;
  const title = end.outcome === 'win' ? 'فزت!' : end.outcome === 'loss' ? 'خسرت هذه المرة' : 'تعادل';
  const Icon = end.outcome === 'win' ? Trophy : end.outcome === 'loss' ? Swords : Crown;
  return (
    <>
      {hidden && (
        <div className="fixed inset-x-3 bottom-[calc(var(--nav-h)+var(--safe-b)+0.5rem)] z-30 mx-auto flex max-w-md gap-2 lg:bottom-4">
          <Button variant="primary" block onClick={onReview} disabled={saved.record.sans.length < 2}>
            راجع المباراة
          </Button>
          <Button block onClick={onNew}>
            مباراة جديدة
          </Button>
        </div>
      )}
      <Modal open={!hidden} onClose={() => setHidden(true)}>
        <div className="-mt-9 text-center">
          <span className={cx('mx-auto grid size-18 place-items-center rounded-full', end.outcome === 'win' ? 'bg-brand' : end.outcome === 'draw' ? 'bg-raised' : 'bg-[#5a2b2a]')}>
            <Icon size={38} aria-hidden />
          </span>
          <h2 className="mt-3 text-2xl font-extrabold">{title}</h2>
          <p className="text-mute">{REASON[end.termination]}</p>
          {rated && (
            <p className="num mt-3 text-lg font-bold">
              تقييمك {saved.ratingAfter}{' '}
              <span dir="ltr" className={delta >= 0 ? 'text-brand-hi' : 'text-danger-hi'}>
                ({delta >= 0 ? '+' : ''}
                {delta})
              </span>
            </p>
          )}
          <p className="mx-auto mt-3 max-w-xs text-sm text-soft">
            {end.outcome === 'loss' ? 'الخسارة أفضل درس عندك اليوم. صحّح أهم لحظتين وستعود أقوى.' : 'راجع اللحظات المهمة وهي ما زالت حاضرة في ذهنك.'}
          </p>
          {saved.record.queuedAt && <Checking id={saved.record.id} />}
          <div className="mt-5 space-y-2.5">
            <Button variant="primary" size="lg" block onClick={onReview} disabled={saved.record.sans.length < 2}>
              راجع المباراة
            </Button>
            <Button block onClick={onNew}>
              مباراة جديدة
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
