import { describe, expect, it } from 'vitest';
import type { DailyLog, GameRecord } from '@/db/dojoDb';
import { gameK, LEVELS, nextRating } from '@/lib/rating';
import { gatesFor, recentStats, stageOf, stageProgress, STAGES } from '@/lib/roadmap';
import { countsForStreak, gamesInPlan, isEndgameDay, planFor, streakOf, weekStart } from '@/lib/session';
import { computeSkills, fromRating, strongestSkill, timeScore, weakestSkill } from '@/lib/skills';

const minutes = (mode: 30 | 60 | 90, day = false, rating = 1200) => planFor(mode, day, rating).map((b) => [b.kind, b.targetSec / 60]);
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 20).getTime();
const log = (id: string, patch: Partial<DailyLog> = {}): DailyLog => ({ id, mode: 60, blocks: [], current: 0, totalSec: 1200, completed: false, gameIds: [], updatedAt: 0, ...patch });

describe('daily session', () => {
  it('has realistic 30, 60 and 90-minute routines covering all core pillars', () => {
    expect(minutes(30)).toEqual([['tactics', 8], ['openings', 7], ['play', 10], ['review', 5]]);
    expect(minutes(60)).toEqual([['openings', 8], ['tactics', 14], ['endgames', 10], ['play', 18], ['review', 10]]);
    expect(minutes(90)).toEqual([['openings', 12], ['tactics', 18], ['strategy', 14], ['endgames', 14], ['play', 20], ['review', 12]]);
    expect(minutes(60, false, 600)).toEqual([['vision', 5], ['tactics', 17], ['endgames', 8], ['play', 20], ['review', 10]]);
    for (const mode of [30, 60, 90] as const) {
      for (const rating of [500, 600, 601, 2000]) {
        const plan = planFor(mode, false, rating);
        expect(plan.reduce((s, b) => s + b.targetSec, 0)).toBe(mode * 60);
        expect(plan.some((b) => b.kind === 'vision'), `${mode}/${rating}`).toBe(rating <= 600);
      }
    }
    expect(gamesInPlan(60)).toBe(2);
  });

  it('swaps the 30-minute skill slot to endgames on endgame day', () => {
    expect(minutes(30, true)[1]).toEqual(['endgames', 7]);
    const wednesday = at(2026, 12, 23);
    expect(isEndgameDay(at(2026, 12, 21), [])).toBe(false); // Monday
    expect(isEndgameDay(wednesday, [])).toBe(true);
    const done = [log('2026-12-23', { blocks: planFor(30, true, 1200) })];
    expect(isEndgameDay(at(2026, 12, 24), done)).toBe(false); // already had this week's
    expect(isEndgameDay(at(2026, 12, 30), done)).toBe(true); // a new week
    expect(new Date(weekStart(wednesday)).getDay()).toBe(6); // weeks start on Saturday
  });

  it('counts a streak in real training days', () => {
    const now = at(2026, 12, 22);
    const days = ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'].map((d) => log(d));
    expect(streakOf(days, now)).toEqual({ current: 4, best: 4 }); // today is still open
    expect(streakOf([...days, log('2026-12-22')], now).current).toBe(5);
    expect(streakOf(days.slice(0, 2), now)).toEqual({ current: 0, best: 2 });
    expect(countsForStreak(log('x', { completed: true, totalSec: 12 }))).toBe(false); // skipping through is not training
    expect(streakOf([log('2026-12-31'), log('2027-01-01')], at(2027, 1, 1)).current).toBe(2);
  });
});

describe('ratings and roadmap', () => {
  it('move by the Elo rule', () => {
    expect(nextRating(1200, 1200, 1, 20)).toBe(1210);
    expect(nextRating(1200, 1600, 0, 20)).toBeGreaterThanOrEqual(1198);
    expect(gameK(3)).toBeGreaterThan(gameK(40));
  });

  it('has joined stages from the first game to 2500', () => {
    expect(STAGES.map((s) => [s.from, s.to])).toEqual(LEVELS.slice(1).map((to, i) => [LEVELS[i], to]));
    expect(LEVELS).toEqual([500, 1000, 1500, 2000, 2500]);
    expect([300, 500, 999, 1000, 1499, 1500, 1999, 2000, 2600].map((r) => stageOf(r).id)).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3]);
    expect(stageProgress(1250)).toBe(0.5);
    expect(stageProgress(400)).toBe(0); // a player who started below the first number
  });

  it('needs five analysed games before judging accuracy', () => {
    const empty = { profile: { rating: 1200, tacticsRating: 1200 }, games: [], endgames: new Map(), openings: new Map(), bestCoordinates: 0 };
    const gates = gatesFor(empty);
    expect(gates).toHaveLength(7);
    expect(gates.map((g) => g.link)).toContain('/strategy');
    // Naming squares is asked of a beginner only.
    expect(gatesFor({ ...empty, profile: { rating: 600, tacticsRating: 600 } }).map((g) => g.link)).toContain('/vision');
    expect(gates.some((g) => g.link === '/vision')).toBe(false);
    expect(gates.every((g) => !g.done && g.progress >= 0 && g.progress <= 1)).toBe(true);
    expect(recentStats([])).toEqual({ analysed: 0, blundersPerGame: 0, accuracy: 0 });
  });
});

describe('skill radar', () => {
  const game = (moveTimes: number[], patch: Partial<GameRecord> = {}) => ({ moveTimes, playerColor: 'w' as const, startFen: undefined, timeControl: '600+0', termination: 'checkmate' as const, outcome: 'win' as const, ...patch });
  it('has six axes that start as estimates from the rating', () => {
    const skills = computeSkills({ profile: { rating: 1240, tacticsRating: 1240 }, games: [], progress: [], endgames: new Map(), openings: new Map() });
    expect(skills.map((s) => s.name)).toEqual(['التكتيك', 'تجنب الأخطاء', 'الافتتاحيات', 'وسط المباراة', 'النهايات', 'إدارة الوقت']);
    expect(skills.every((s) => !s.measured && s.value === Math.round(fromRating(1240)))).toBe(true);
    expect(weakestSkill(skills)).toBeNull();
    // One good measurement among estimates is a strength, one bad one a weakness.
    const only = (id: string, value: number) => skills.map((s) => (s.id === id ? { ...s, measured: true, value } : s));
    expect(weakestSkill(only('time', 97))).toBeNull();
    expect(strongestSkill(only('time', 97))?.id).toBe('time');
    expect(weakestSkill(only('endgames', 5))?.id).toBe('endgames');
    expect(strongestSkill(only('endgames', 5))).toBeNull();
    expect(fromRating(2500)).toBe(100);
  });
  it('rewards steady clock use and punishes flagging', () => {
    const steady = timeScore(game(Array(60).fill(9_000)))!;
    const flagged = timeScore(game([...Array(20).fill(25_000), ...Array(30).fill(4_000)], { termination: 'time', outcome: 'loss' }))!;
    expect(steady).toBeGreaterThan(85);
    expect(flagged).toBeLessThan(steady - 35);
    expect(timeScore(game([1, 2, 3]))).toBeNull();
  });
});
