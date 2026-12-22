import { useEffect } from 'react';
import { dayId, db, type BlockKind, type DailyLog, type SessionBlock, type SessionMode } from '@/db/dojoDb';
import { needsBoardDrill } from './rating';
import { getProfile, getSettings } from './settings';
import { createStore, useStore } from './store';

/* ------------------------------------------------------------------ */
/* Plans                                                               */
/* ------------------------------------------------------------------ */

/** Keeps "10+0" in reading order inside Arabic text. */
export const isolate = (text: string): string => `\u2066${text}\u2069`;

export const BLOCK_INFO: Record<BlockKind, { title: string; route: string; text: string }> = {
  vision: { title: 'رؤية الرقعة والقطع المعلّقة', route: '/vision', text: 'المربعات والقطع المهددة' },
  tactics: { title: 'تكتيك وحساب + بنك الأخطاء', route: '/tactics?daily=1', text: 'احسب رد الخصم قبل أن تلعب' },
  endgames: { title: 'معمل النهايات', route: '/endgames', text: 'بديل التكتيك مرة كل أسبوع' },
  openings: { title: 'تدريب الافتتاحيات', route: '/openings', text: 'الأفكار قبل الحفظ' },
  play: { title: `مباراتان ${isolate('10+5')}`, route: '/play?mode=strict', text: 'تركيز كامل بدون مساعدة وبزيادة وقت' },
  review: { title: 'مراجعة بعقلك أولًا', route: '/review', text: 'صحّح أخطاءك قبل أن ترى المحرك' },
};

/** "مباراة 10+5" or "مباراتان 10+5", and the plain title for every other block. */
export const blockTitle = (b: Pick<SessionBlock, 'kind' | 'games'>): string => (b.kind === 'play' && b.games === 1 ? `مباراة ${isolate('10+5')}` : BLOCK_INFO[b.kind].title);

type PlanRow = readonly [kind: BlockKind, minutes: number];

const PLANS: Record<SessionMode, PlanRow[]> = {
  30: [
    ['tactics', 12],
    ['play', 12],
    ['review', 6],
  ],
  60: [
    ['openings', 8],
    ['tactics', 20],
    ['play', 22],
    ['review', 10],
  ],
  180: [
    ['tactics', 45],
    ['openings', 30],
    ['endgames', 25],
    ['play', 50],
    ['review', 30],
  ],
};

/** Up to 600: a few minutes on the squares first, and no openings to remember yet. */
const FIRST_PLANS: Record<SessionMode, PlanRow[]> = {
  30: [
    ['vision', 3],
    ['tactics', 10],
    ['play', 12],
    ['review', 5],
  ],
  60: [
    ['vision', 5],
    ['tactics', 20],
    ['play', 25],
    ['review', 10],
  ],
  180: [
    ['vision', 10],
    ['tactics', 40],
    ['openings', 25],
    ['endgames', 25],
    ['play', 50],
    ['review', 30],
  ],
};

/**
 * Sessions after the daily one. Each starts with what the last one left out, so three in a row
 * cover openings, endgames and calculation before the circle starts again.
 */
const EXTRA_PLANS: readonly (readonly PlanRow[])[] = [
  [
    ['openings', 20],
    ['endgames', 20],
    ['play', 12],
    ['review', 8],
  ],
  [
    ['tactics', 25],
    ['openings', 15],
    ['play', 12],
    ['review', 8],
  ],
  [
    ['endgames', 20],
    ['tactics', 20],
    ['play', 12],
    ['review', 8],
  ],
];
const EXTRA_SCALE: Record<SessionMode, number> = { 30: 0.5, 60: 1, 180: 2 };

export const MODE_NAME: Record<SessionMode, string> = { 30: 'سريعة', 60: 'أساسية', 180: 'عميقة' };

/** Games that belong to the play block of each plan. */
export const gamesInPlan = (mode: SessionMode): number => (mode === 30 ? 1 : 2);

export function planFor(mode: SessionMode, endgameDay: boolean, rating: number): SessionBlock[] {
  return (needsBoardDrill(rating) ? FIRST_PLANS : PLANS)[mode].map(([kind, minutes]) => {
    const swapped = endgameDay && kind === 'tactics' && mode !== 180;
    return {
      kind: swapped ? 'endgames' : kind,
      targetSec: minutes * 60,
      spentSec: 0,
      done: false,
      ...(swapped ? { swapped: true } : {}),
      ...(kind === 'play' ? { games: gamesInPlan(mode) } : {}),
    };
  });
}

/** Blocks of session number `round` of the day. Round 1 is the daily session. */
export function planForRound(mode: SessionMode, round: number, endgameDay: boolean, rating: number): SessionBlock[] {
  if (round <= 1) return planFor(mode, endgameDay, rating);
  const plan = EXTRA_PLANS[(round - 2) % EXTRA_PLANS.length];
  return plan.map(([kind, minutes]) => ({
    kind,
    targetSec: Math.round(minutes * EXTRA_SCALE[mode]) * 60,
    spentSec: 0,
    done: false,
    ...(kind === 'play' ? { games: mode === 180 ? 2 : 1 } : {}),
  }));
}

export const roundOf = (log: Pick<DailyLog, 'round'> | null): number => log?.round ?? 1;

/** Sessions finished today, the daily one included. */
export const sessionsDone = (log: Pick<DailyLog, 'round' | 'completed'> | null): number => (log ? roundOf(log) - 1 + (log.completed ? 1 : 0) : 0);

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

let dirtySeconds = 0;

async function save(log: DailyLog): Promise<void> {
  dirtySeconds = 0;
  await db.dailyLogs.put(log);
}

function commit(log: DailyLog, running?: boolean): void {
  const stamped = { ...log, updatedAt: Date.now() };
  sessionStore.set({ log: stamped, ...(running === undefined ? {} : { running }) });
  void save(stamped);
}

function emptyLog(mode: SessionMode, endgameDay: boolean): DailyLog {
  return {
    id: dayId(),
    mode,
    blocks: planFor(mode, endgameDay, getProfile().rating),
    current: 0,
    totalSec: 0,
    completed: false,
    gameIds: [],
    updatedAt: Date.now(),
  };
}

/** A plan made before the player outgrew the board drill, or by a version that gave it to everyone. */
export function withoutBoardDrill(log: DailyLog, rating: number): DailyLog {
  if (needsBoardDrill(rating) || !log.blocks.some((b) => b.kind === 'vision' && !b.done)) return log;
  const here = log.blocks[log.current];
  const droppedSec = log.blocks.filter((b) => b.kind === 'vision' && !b.done).reduce((sum, b) => sum + b.targetSec, 0);
  const kept = log.blocks.filter((b) => b.kind !== 'vision' || b.done);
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
  return { ...log, blocks, current: Math.max(0, current), completed: log.completed || blocks.every((b) => b.done) };
}

export async function loadToday(): Promise<void> {
  const log = await db.dailyLogs.get(dayId());
  sessionStore.set({ log: log && !log.deletedAt ? withoutBoardDrill(log, getProfile().rating) : null, running: false });
}

async function endgameDayNow(): Promise<boolean> {
  const recent = await db.dailyLogs.where('id').aboveOrEqual(dayId(weekStart(Date.now()))).toArray();
  return isEndgameDay(Date.now(), recent);
}

/** The plan that would start now: the daily session, or the next extra one once that is finished. */
export async function previewPlan(mode: SessionMode): Promise<SessionBlock[]> {
  const { log } = sessionStore.get();
  const today = log?.id === dayId() ? log : null;
  return planForRound(mode, today?.completed ? roundOf(today) + 1 : roundOf(today), await endgameDayNow(), getProfile().rating);
}

export async function startSession(mode: SessionMode): Promise<DailyLog> {
  const { log } = sessionStore.get();
  if (log && log.id === dayId() && log.mode === mode && !log.completed && log.blocks.length) {
    commit(log, true);
    return log;
  }
  const endgameDay = await endgameDayNow();
  const fresh = emptyLog(mode, endgameDay);
  if (log?.id === fresh.id) {
    // Finishing a session opens the next one. Switching mode half-way restarts the same one.
    const round = log.completed ? roundOf(log) + 1 : roundOf(log);
    fresh.round = round;
    fresh.blocks = planForRound(mode, round, endgameDay, getProfile().rating);
    // The time already trained and the games already played today stay counted.
    fresh.totalSec = log.totalSec;
    fresh.gameIds = log.gameIds;
    fresh.gamesBefore = log.completed ? log.gameIds.length : log.gamesBefore;
    fresh.endgameDay = log.endgameDay || log.blocks.some((b) => b.swapped);
  }
  commit(fresh, true);
  return fresh;
}

export const pauseSession = (): void => sessionStore.set({ running: false });

/** Marks the current block done and moves on. Returns the next block, or null when the day is complete. */
export function nextBlock(): SessionBlock | null {
  const { log } = sessionStore.get();
  if (!log) return null;
  const blocks = log.blocks.map((b, i) => (i === log.current ? { ...b, done: true } : b));
  const next = blocks.findIndex((b) => !b.done);
  const completed = next < 0;
  commit({ ...log, blocks, current: completed ? log.current : next, completed }, !completed);
  return completed ? null : blocks[next];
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
