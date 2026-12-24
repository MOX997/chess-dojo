import { useEffect } from 'react';
import { dayId, db, type BlockKind, type DailyLog, type SessionBlock, type SessionMode } from '@/db/dojoDb';
import type { AdaptiveHints } from './coachReport';
import { needsBoardDrill } from './rating';
import { getProfile, getSettings, normalizeSessionMode } from './settings';
import { createStore, useStore } from './store';

/* ------------------------------------------------------------------ */
/* Plans                                                               */
/* ------------------------------------------------------------------ */

/** Keeps "10+0" in reading order inside Arabic text. */
export const isolate = (text: string): string => `\u2066${text}\u2069`;

export const BLOCK_INFO: Record<BlockKind, { title: string; route: string; text: string }> = {
  vision: { title: 'رؤية الرقعة والقطع المعلّقة', route: '/vision', text: 'المربعات والقطع المهددة' },
  tactics: { title: 'تكتيك وحساب + بنك الأخطاء', route: '/tactics?daily=1', text: 'احسب رد الخصم قبل أن تلعب' },
  calculation: { title: 'مدرّب الحساب والتصوّر', route: '/calculation', text: 'احسب 2–4 نقلات في ذهنك بدون تحريك القطع' },
  strategy: { title: 'الاستراتيجية ووسط المباراة', route: '/strategy', text: 'ضع خطة بعد الافتتاح وحوّل الأفضلية' },
  endgames: { title: 'معمل النهايات', route: '/endgames', text: 'تثبيت النهايات الأساسية ضد Stockfish' },
  openings: { title: 'تدريب الافتتاحيات', route: '/openings', text: 'الأفكار قبل الحفظ' },
  masters: { title: 'مباريات الأساتذة', route: '/masters', text: 'تعلّم التفكير العميق من أعظم المباريات' },
  play: { title: 'تطبيق عملي (مباراة موجّهة)', route: '/play?mode=thematic', text: 'تبدأ مباشرة من موقف ما تعلّمته اليوم ضد البوت' },
  review: { title: 'مراجعة بعقلك أولًا', route: '/review', text: 'صحّح أخطاءك قبل أن ترى المحرك' },
};

/** One word per block, for the row of steps and the week. */
export const BLOCK_SHORT: Record<BlockKind, string> = {
  vision: 'معلّقة',
  tactics: 'تكتيك',
  calculation: 'حساب',
  strategy: 'خطط',
  endgames: 'نهايات',
  openings: 'افتتاح',
  masters: 'أساتذة',
  play: 'تطبيق',
  review: 'مراجعة',
};

/** "مباراة تطبيقية" or "مباراتان تطبيقيتان", and the plain title for every other block. */
export const blockTitle = (b: Pick<SessionBlock, 'kind' | 'games'>): string =>
  b.kind === 'play' ? (b.games === 1 ? 'مباراة تطبيقية لما تعلّمته' : 'مباراتان تطبيقيتان لما تعلّمته') : BLOCK_INFO[b.kind].title;

type PlanRow = readonly [kind: BlockKind, minutes: number];

/** Default balanced plans (30 / 60 / 90m): natural game flow (opening → tactics → middlegame/endgame → play → review). */
const PLANS: Record<SessionMode, PlanRow[]> = {
  30: [
    ['tactics', 8],
    ['openings', 7],
    ['play', 10],
    ['review', 5],
  ],
  60: [
    ['openings', 8],
    ['tactics', 14],
    ['endgames', 10],
    ['play', 18],
    ['review', 10],
  ],
  90: [
    ['openings', 12],
    ['tactics', 18],
    ['strategy', 14],
    ['endgames', 14],
    ['play', 20],
    ['review', 12],
  ],
};

/** Up to 600: starts with a focused board-vision drill and gradually adds endgames/openings. */
const FIRST_PLANS: Record<SessionMode, PlanRow[]> = {
  30: [
    ['vision', 4],
    ['tactics', 9],
    ['play', 12],
    ['review', 5],
  ],
  60: [
    ['vision', 5],
    ['tactics', 17],
    ['endgames', 8],
    ['play', 20],
    ['review', 10],
  ],
  90: [
    ['vision', 7],
    ['tactics', 23],
    ['openings', 12],
    ['endgames', 14],
    ['play', 22],
    ['review', 12],
  ],
};

/**
 * Extra sessions after the daily one. Each round focuses on different pillars so consecutive
 * sessions cover openings, endgames, strategy, calculation, and master games.
 */
const EXTRA_PLANS: readonly (readonly PlanRow[])[] = [
  [
    ['openings', 14],
    ['endgames', 16],
    ['play', 20],
    ['review', 10],
  ],
  [
    ['strategy', 16],
    ['calculation', 16],
    ['play', 18],
    ['review', 10],
  ],
  [
    ['tactics', 16],
    ['masters', 14],
    ['play', 20],
    ['review', 10],
  ],
];
const EXTRA_SCALE: Record<SessionMode, number> = { 30: 0.5, 60: 1, 90: 1.5 };

export const MODE_NAME: Record<SessionMode, string> = { 30: 'سريعة', 60: 'أساسية', 90: 'عميقة' };

/** Games that belong to the play block of each plan. */
export const gamesInPlan = (mode: SessionMode): number => (normalizeSessionMode(mode) === 30 ? 1 : 2);

function pickDistinct(preferred: BlockKind, fallback: BlockKind, used: ReadonlySet<BlockKind>): BlockKind {
  if (!used.has(preferred) && preferred !== 'play' && preferred !== 'review') return preferred;
  if (!used.has(fallback) && fallback !== 'play' && fallback !== 'review') return fallback;
  const order: BlockKind[] = ['strategy', 'endgames', 'calculation', 'openings', 'masters', 'vision'];
  return order.find((k) => !used.has(k)) ?? fallback;
}

export function planFor(mode: SessionMode, endgameDay: boolean, rating: number, adaptive?: AdaptiveHints): SessionBlock[] {
  const safeMode = normalizeSessionMode(mode);
  const beginner = needsBoardDrill(rating);
  const base = (beginner ? FIRST_PLANS : PLANS)[safeMode];

  // For 600+ players, adapt the rotating skill block to the Coach Report (Chess.com weaknesses/strengths)
  // while keeping exact durations and zero duplicate blocks.
  const rows: PlanRow[] = base.map(([kind, minutes]) => [kind, minutes]);
  if (!beginner && adaptive) {
    if (safeMode === 30) {
      // Slot 1 (7m) follows the Coach Report's 7-day sequence (which already schedules endgames on Wednesday + weakness days).
      const chosen = pickDistinct(adaptive.focusKind, 'openings', new Set<BlockKind>(['tactics']));
      rows[1] = [chosen, rows[1][1]];
    } else if (safeMode === 60) {
      // Slot 2 (10m) follows the Coach Report across endgames, strategy, calculation, vision, masters.
      // On the Openings session (1000+), pair Openings directly with Middlegame Strategy so the player learns what comes AFTER the opening!
      if (adaptive.focusKind === 'openings') {
        if (rating >= 1000) rows.splice(0, 3, ['openings', 10], ['strategy', 10], ['tactics', 12]);
        else rows.splice(0, 3, ['openings', rows[0][1] + rows[2][1]], rows[1]);
      } else {
        rows[2] = [pickDistinct(adaptive.focusKind, 'endgames', new Set<BlockKind>(['tactics', 'openings'])), rows[2][1]];
      }
    } else {
      // 90m already has openings (0), tactics (1), strategy (2), endgames (3).
      // On Openings session keep Strategy paired beside it; on Endgames boost Endgames and rotate slot 2.
      if (adaptive.focusKind === 'openings') {
        rows[0] = ['openings', 16];
        rows[2] = ['strategy', 12];
        rows[3] = ['endgames', 12];
      } else {
        const own = rows.findIndex(([kind]) => kind === adaptive.focusKind && kind === 'endgames');
        const half = own >= 0 ? rows[2][1] / 2 : 0;
        if (own >= 0) rows[own] = [rows[own][0], rows[own][1] + half];
        rows[2] = [pickDistinct(own >= 0 ? adaptive.extraKind : adaptive.focusKind, 'strategy', new Set<BlockKind>(['tactics', 'openings', 'endgames'])), rows[2][1] - half];
      }
    }
  } else if (adaptive && (adaptive.focusKind === 'openings' || adaptive.focusKind === 'endgames')) {
    // Beginners keep their own plan, and the session's pillar still gets its place in it.
    const focus = adaptive.focusKind;
    if (safeMode === 30) rows.splice(0, 2, [focus, 6], ['tactics', 7]);
    else if (safeMode === 60) rows[2] = [focus, rows[2][1]];
    else rows.splice(2, 2, ['openings', focus === 'openings' ? 18 : 8], ['endgames', focus === 'endgames' ? 18 : 8]);
  } else if (!beginner && endgameDay && safeMode === 30) {
    rows[1] = ['endgames', rows[1][1]];
  }

  return rows.map(([kind, minutes], idx) => {
    const swapped = endgameDay && !adaptive && idx === 1 && safeMode === 30;
    return {
      kind,
      targetSec: minutes * 60,
      spentSec: 0,
      done: false,
      ...(swapped ? { swapped: true } : {}),
      ...(kind === 'play' ? { games: gamesInPlan(safeMode) } : {}),
    };
  });
}

/** Blocks of session number `round` of the day. When an adaptive cycle step is provided, every session follows the 7-step cycle. */
export function planForRound(mode: SessionMode, round: number, endgameDay: boolean, rating: number, adaptive?: AdaptiveHints): SessionBlock[] {
  const safeMode = normalizeSessionMode(mode);
  if (round <= 1 || adaptive) return planFor(safeMode, endgameDay, rating, adaptive);
  const plan = EXTRA_PLANS[(round - 2) % EXTRA_PLANS.length];
  return plan.map(([kind, minutes]) => ({
    kind,
    targetSec: Math.round(minutes * EXTRA_SCALE[safeMode]) * 60,
    spentSec: 0,
    done: false,
    ...(kind === 'play' ? { games: safeMode === 90 ? 2 : 1 } : {}),
  }));
}

export const roundOf = (log: Pick<DailyLog, 'round'> | null): number => log?.round ?? 1;

/** Sessions finished today, the daily one included. */
export const sessionsDone = (log: Pick<DailyLog, 'round' | 'completed'> | null): number => (log ? roundOf(log) - 1 + (log.completed ? 1 : 0) : 0);

/** Normal (non-replay) 7-step cycle sessions completed in this log (backward-compatible with older logs). */
export const cycleCreditsOf = (log: Pick<DailyLog, 'round' | 'completed' | 'cycleCredits' | 'deletedAt'> | null): number => {
  if (!log || log.deletedAt) return 0;
  return typeof log.cycleCredits === 'number' ? log.cycleCredits : sessionsDone(log);
};

/** Weeks run Saturday to Friday. */
export function weekStart(at: number): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7));
  return d.getTime();
}

/** Once a week tactics become endgames: on the first training day from Wednesday onwards. */
export function isEndgameDay(now: number, logs: readonly Pick<DailyLog, 'id' | 'blocks' | 'endgameDay'>[]): boolean {
  const start = weekStart(now);
  const today = dayId(now);
  const doneThisWeek = logs.some((l) => l.id !== today && l.id >= dayId(start) && (l.endgameDay || l.blocks.some((b) => b.swapped)));
  if (doneThisWeek) return false;
  const dayIndex = (new Date(now).getDay() + 1) % 7; // Saturday = 0 … Friday = 6
  return dayIndex >= 4;
}

/** Skipping through the plan is not training: a day counts once ten minutes were really trained. */
export const STREAK_SECONDS = 600;
export const countsForStreak = (log: Pick<DailyLog, 'totalSec' | 'deletedAt'>): boolean => !log.deletedAt && log.totalSec >= STREAK_SECONDS;

export function streakOf(logs: readonly DailyLog[], now = Date.now()): { current: number; best: number } {
  const days = new Set(logs.filter(countsForStreak).map((l) => l.id));
  const back = (from: Date) => {
    let n = 0;
    const d = new Date(from);
    while (days.has(dayId(d.getTime()))) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  };
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  // Today not trained yet does not break the chain.
  const current = days.has(dayId(now)) ? back(today) : back(yesterday);
  let best = 0;
  for (const id of days) {
    const [y, m, d] = id.split('-').map(Number);
    const next = new Date(y, m - 1, d + 1);
    if (!days.has(dayId(next.getTime()))) best = Math.max(best, back(new Date(y, m - 1, d)));
  }
  return { current, best: Math.max(best, current) };
}

/* ------------------------------------------------------------------ */
/* Live session                                                        */
/* ------------------------------------------------------------------ */

interface SessionState {
  log: DailyLog | null;
  /** The guided session is under way (as opposed to free training). */
  running: boolean;
}

export const sessionStore = createStore<SessionState>({ log: null, running: false });
export const useSession = (): SessionState => useStore(sessionStore, (s) => s);
export const useSessionRunning = (): boolean => useStore(sessionStore, (s) => s.running);

let dirtySeconds = 0;
let activeAdaptive: AdaptiveHints | undefined;

export const setActiveAdaptive = (hints: AdaptiveHints | undefined): void => {
  activeAdaptive = hints;
};
export const getActiveAdaptive = (): AdaptiveHints | undefined => activeAdaptive;

async function save(log: DailyLog): Promise<void> {
  dirtySeconds = 0;
  await db.dailyLogs.put(log);
}

function commit(log: DailyLog, running?: boolean): void {
  const stamped = { ...log, updatedAt: Date.now() };
  sessionStore.set({ log: stamped, ...(running === undefined ? {} : { running }) });
  void save(stamped);
}

function emptyLog(mode: SessionMode, endgameDay: boolean, adaptive?: AdaptiveHints): DailyLog {
  const safeMode = normalizeSessionMode(mode);
  return {
    id: dayId(),
    mode: safeMode,
    blocks: planFor(safeMode, endgameDay, getProfile().rating, adaptive ?? activeAdaptive),
    current: 0,
    totalSec: 0,
    completed: false,
    gameIds: [],
    updatedAt: Date.now(),
  };
}

/** A plan made before the player outgrew the board drill, or by a version that gave it to everyone. */
export function withoutBoardDrill(log: DailyLog, rating: number): DailyLog {
  const normalizedMode = normalizeSessionMode(log.mode);
  const baseLog = normalizedMode === log.mode ? log : { ...log, mode: normalizedMode };
  if (needsBoardDrill(rating) || !baseLog.blocks.some((b) => b.kind === 'vision' && !b.done && b.targetSec <= 5 * 60)) return baseLog;
  // Keep intentional 7–14m vision blocks scheduled by the Coach Report for hanging-piece weakness!
  if (baseLog.blocks.some((b) => b.kind === 'vision' && b.targetSec >= 6 * 60)) return baseLog;
  const here = baseLog.blocks[baseLog.current];
  const droppedSec = baseLog.blocks.filter((b) => b.kind === 'vision' && !b.done).reduce((sum, b) => sum + b.targetSec, 0);
  const kept = baseLog.blocks.filter((b) => b.kind !== 'vision' || b.done);
  // Redistribute dropped vision minutes back into tactics/review so a 30m session stays 30m, not 27m.
  const tacticsIdx = kept.findIndex((b) => b.kind === 'tactics' || b.kind === 'endgames');
  const reviewIdx = kept.findIndex((b) => b.kind === 'review');
  const blocks = kept.map((b, i) => {
    if (droppedSec <= 0) return b;
    if (i === tacticsIdx && reviewIdx >= 0) return { ...b, targetSec: b.targetSec + Math.round((droppedSec * 2) / 3) };
    if (i === reviewIdx && tacticsIdx >= 0) return { ...b, targetSec: b.targetSec + (droppedSec - Math.round((droppedSec * 2) / 3)) };
    if (i === tacticsIdx || (tacticsIdx < 0 && i === reviewIdx)) return { ...b, targetSec: b.targetSec + droppedSec };
    return b;
  });
  const current = kept.includes(here) ? kept.indexOf(here) : blocks.findIndex((b) => !b.done);
  return { ...baseLog, blocks, current: Math.max(0, current), completed: baseLog.completed || blocks.every((b) => b.done) };
}

export async function loadToday(): Promise<void> {
  const log = await db.dailyLogs.get(dayId());
  sessionStore.set({ log: log && !log.deletedAt ? withoutBoardDrill(log, getProfile().rating) : null, running: false });
}

/** The log changed underneath, by a sync for one. A session that is running keeps running. */
export async function reloadToday(): Promise<void> {
  const before = sessionStore.get();
  await loadToday();
  const { log } = sessionStore.get();
  if (before.running && log && log.id === before.log?.id && !log.completed) sessionStore.set({ running: true });
}

async function endgameDayNow(): Promise<boolean> {
  const recent = await db.dailyLogs.where('id').aboveOrEqual(dayId(weekStart(Date.now()))).toArray();
  return isEndgameDay(Date.now(), recent);
}

/** The plan that would start now: the daily session, or the next extra one once that is finished. */
export async function previewPlan(mode: SessionMode, adaptive?: AdaptiveHints): Promise<SessionBlock[]> {
  const safeMode = normalizeSessionMode(mode);
  const { log } = sessionStore.get();
  const today = log?.id === dayId() ? log : null;
  return planForRound(safeMode, today?.completed ? roundOf(today) + 1 : roundOf(today), await endgameDayNow(), getProfile().rating, adaptive ?? activeAdaptive);
}

export async function startSession(mode: SessionMode, adaptive?: AdaptiveHints, startAt?: number): Promise<DailyLog> {
  const safeMode = normalizeSessionMode(mode);
  const hints = adaptive ?? activeAdaptive;
  if (adaptive) activeAdaptive = adaptive;
  const { log } = sessionStore.get();
  const hasProgress = Boolean(log && (log.current > 0 || log.blocks.some((b) => b.done || b.spentSec > 0)));
  // A replay in progress is another step of the cycle: finishing it would not count for this one.
  if (log && log.id === dayId() && normalizeSessionMode(log.mode) === safeMode && !log.completed && !log.isReplay && log.blocks.length && hasProgress) {
    const nextCurrent = startAt !== undefined && log.blocks[startAt] ? startAt : log.current;
    const targetLog = nextCurrent === log.current ? log : { ...log, current: nextCurrent };
    commit(targetLog, true);
    return targetLog;
  }
  const endgameDay = await endgameDayNow();
  const fresh = emptyLog(safeMode, endgameDay, hints);
  if (log?.id === fresh.id) {
    // Finishing a session opens the next one. Switching mode or starting after free play refreshes the blocks.
    const round = log.completed ? roundOf(log) + 1 : roundOf(log);
    fresh.round = round;
    fresh.blocks = planForRound(safeMode, round, endgameDay, getProfile().rating, hints);
    // The time already trained and the games already played today stay counted.
    fresh.totalSec = log.totalSec;
    fresh.gameIds = log.gameIds;
    fresh.gamesBefore = log.completed ? log.gameIds.length : log.gamesBefore;
    fresh.endgameDay = log.endgameDay || log.blocks.some((b) => b.swapped);
    fresh.cycleCredits = cycleCreditsOf(log);
    fresh.isReplay = false;
  }
  if (startAt !== undefined && fresh.blocks[startAt]) fresh.current = startAt;
  commit(fresh, true);
  return fresh;
}

/** Starts a specific step from the 7-session cycle (e.g. replaying an earlier step) without losing streak, stats, or skipping the real next step. */
export async function startDayPlan(mode: SessionMode, adaptive?: AdaptiveHints, isReplay = true, startAt?: number): Promise<DailyLog> {
  const safeMode = normalizeSessionMode(mode);
  const hints = adaptive ?? activeAdaptive;
  if (adaptive) activeAdaptive = adaptive;
  const { log } = sessionStore.get();
  const endgameDay = await endgameDayNow();
  const fresh = emptyLog(safeMode, endgameDay, hints);
  fresh.blocks = planFor(safeMode, false, getProfile().rating, hints);
  fresh.isReplay = isReplay;
  if (log?.id === fresh.id) {
    fresh.round = log.completed ? roundOf(log) + 1 : roundOf(log);
    fresh.totalSec = log.totalSec;
    fresh.gameIds = log.gameIds;
    fresh.gamesBefore = log.gameIds.length;
    fresh.endgameDay = log.endgameDay || log.blocks.some((b) => b.swapped);
    fresh.cycleCredits = cycleCreditsOf(log);
  }
  if (startAt !== undefined && fresh.blocks[startAt]) fresh.current = startAt;
  commit(fresh, true);
  return fresh;
}

export const pauseSession = (): void => sessionStore.set({ running: false });

/** Marks the current block done and moves on. Returns the next block, or null when the session is complete. */
export function nextBlock(): SessionBlock | null {
  const { log } = sessionStore.get();
  if (!log) return null;
  const blocks = log.blocks.map((b, i) => (i === log.current ? { ...b, done: true } : b));
  const next = blocks.findIndex((b) => !b.done);
  const finished = next < 0;
  const prevCredits = cycleCreditsOf(log);
  const cycleCredits = finished && !log.completed && !log.isReplay ? prevCredits + 1 : prevCredits;
  const completed = log.isReplay ? log.completed : finished;
  commit({ ...log, blocks, current: finished ? log.current : next, completed, cycleCredits }, !finished);
  return finished ? null : blocks[next];
}

export function goToBlock(index: number): SessionBlock | null {
  const { log } = sessionStore.get();
  if (!log?.blocks[index]) return null;
  commit({ ...log, current: index }, true);
  return log.blocks[index];
}

export function recordSessionGame(id: string): void {
  const { log } = sessionStore.get();
  const base = log?.id === dayId() ? log : null;
  if (!base) {
    void endgameDayNow().then((day) => commit({ ...emptyLog(getSettings().sessionMode, day), gameIds: [id] }));
    return;
  }
  if (!base.gameIds.includes(id)) commit({ ...base, gameIds: [...base.gameIds, id] });
}

function tick(kind: BlockKind): void {
  const { log, running } = sessionStore.get();
  const today = dayId();
  if (!log || log.id !== today) {
    if (log && dirtySeconds > 0) void save(log);
    // Free training without a plan still counts towards the day. A new day starts a new row.
    void endgameDayNow().then((day) => {
      if (sessionStore.get().log?.id === today) return;
      commit({ ...emptyLog(getSettings().sessionMode, day), totalSec: 1 }, false);
    });
    return;
  }
  const current = log.blocks[log.current];
  const matches = running && current && !current.done && current.kind === kind;
  const next: DailyLog = {
    ...log,
    totalSec: log.totalSec + 1,
    blocks: matches ? log.blocks.map((b, i) => (i === log.current ? { ...b, spentSec: b.spentSec + 1 } : b)) : log.blocks,
    updatedAt: Date.now(),
  };
  sessionStore.set({ log: next });
  if (++dirtySeconds >= 10) void save(next);
}

/** Every training page calls this. Time is counted only while the page is visible. */
export function useTrainingTimer(kind: BlockKind, active = true): void {
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') tick(kind);
    }, 1000);
    const flush = () => {
      const { log } = sessionStore.get();
      if (log && dirtySeconds > 0) void save(log);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [kind, active]);
}

export function formatMinutes(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return `${m}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
