import type { GameRecord, ProgressRecord, UserProfile } from '@/db/dojoDb';
import { START_FEN, turnOf, type Phase } from './chessUtils';
import { tierCompletion } from './endgames';
import { REPERTOIRE, type OpeningProgress } from './openings';
import { gamePace, selectDiagnosticGames } from './timeControl';

export type SkillId = 'tactics' | 'blunders' | 'openings' | 'middlegame' | 'endgames' | 'time';

export interface Skill {
  id: SkillId;
  name: string;
  /** 0–100, where 100 is the level of a 2500 player. */
  value: number;
  /** False while there is not enough data; the value is then an estimate from the rating. */
  measured: boolean;
  link: string;
}

export const SKILL_NAME: Record<SkillId, string> = {
  tactics: 'التكتيك',
  blunders: 'تجنب الأخطاء',
  openings: 'الافتتاحيات',
  middlegame: 'وسط المباراة',
  endgames: 'النهايات',
  time: 'إدارة الوقت',
};

export const SKILL_LINK: Record<SkillId, string> = {
  tactics: '/tactics',
  blunders: '/mistakes',
  openings: '/openings',
  middlegame: '/strategy',
  endgames: '/endgames',
  time: '/play?mode=strict',
};

const clamp = (n: number, lo = 4, hi = 100): number => Math.max(lo, Math.min(hi, n));
/** 400 is 4, 1100 is 20 and 2500, where the journey ends, is 100. */
export const fromRating = (r: number): number => clamp(r < 1100 ? 4 + ((r - 400) / 700) * 16 : 20 + ((r - 1100) / 1400) * 80);
/** Accuracy only carries information between about 55% and 97%. */
const fromAccuracy = (a: number): number => clamp(((a - 55) / 42) * 100);

/** What the games show, lifted by finished training. Drills that were not done yet say nothing about the play. */
const lifted = (play: number, trained: number, share: number): number => play + Math.max(0, trained - play) * share;

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

const mySide = (g: GameRecord) => (g.playerColor === 'w' ? g.analysis!.white : g.analysis!.black);

function phaseScore(games: readonly GameRecord[], phase: Phase): number | null {
  const rows = games.map((g) => mySide(g).phases[phase]).filter((p): p is { accuracy: number; moves: number } => Boolean(p && p.moves >= 4));
  if (rows.length < 3) return null;
  const moves = rows.reduce((s, r) => s + r.moves, 0);
  return fromAccuracy(rows.reduce((s, r) => s + r.accuracy * r.moves, 0) / moves);
}

/** Clock discipline in one serious (Rapid/Classical) timed game, 0–100. Blitz/Bullet are skipped so fast scrambles never skew clock grades. */
export function timeScore(game: Pick<GameRecord, 'moveTimes' | 'playerColor' | 'startFen' | 'timeControl' | 'termination' | 'outcome'>): number | null {
  if (gamePace(game.timeControl) !== 'rapid') return null;
  const [base, inc] = game.timeControl.split('+').map(Number);
  if (!Number.isFinite(base) || base <= 0 || game.moveTimes.length < 20) return null;
  const first = turnOf(game.startFen ?? START_FEN);
  const mine = game.moveTimes.filter((_, i) => (i % 2 === 0) === (first === game.playerColor)).map((ms) => ms / 1000);
  let score = 100;
  if (game.termination === 'time' && game.outcome === 'loss') score -= 45;
  const opening = mine.slice(0, 10).reduce((a, b) => a + b, 0);
  score -= Math.min(20, Math.max(0, (opening - base * 0.2) / 6));
  score -= Math.min(20, mine.filter((t) => t > base * 0.15).length * 7);
  let left = base;
  let trouble = 0;
  mine.forEach((t, i) => {
    left += (inc || 0) - t;
    if (left < base * 0.05 && i < 45) trouble++;
  });
  score -= Math.min(25, trouble * 1.5);
  // Winning time by rushing is not discipline either.
  if (mine.length >= 20 && mean(mine) < 2.5) score -= 15;
  return clamp(score);
}

export interface SkillInput {
  profile: Pick<UserProfile, 'rating' | 'tacticsRating'>;
  games: readonly GameRecord[];
  progress: readonly ProgressRecord[];
  endgames: ReadonlyMap<string, { solved: boolean }>;
  openings: ReadonlyMap<string, OpeningProgress>;
}

export function computeSkills({ profile, games, progress, endgames, openings }: SkillInput): Skill[] {
  const base = fromRating(profile.rating);
  const live = games.filter((g) => !g.deletedAt).sort((a, b) => b.createdAt - a.createdAt);
  const diag = selectDiagnosticGames(live, { minPlies: 20, includeEndgames: true });
  const analysed = diag.games.slice(0, 12);

  const puzzles = progress.filter((p) => p.kind === 'puzzle').length;

  let blunders: number | null = null;
  if (analysed.length >= 3) {
    const per40 = mean(
      analysed.map((g) => {
        const s = mySide(g);
        return ((s.badges.blunder + s.badges.miss * 0.5 + s.badges.mistake * 0.35) / Math.max(10, g.sans.length / 2)) * 40;
      }),
    );
    blunders = clamp(100 * Math.exp(-0.32 * per40));
  }
  const scans = progress.filter((p) => p.kind === 'visionHanging').slice(-6);
  if (scans.length >= 2) {
    const eye = clamp(mean(scans.map((s) => s.score)) * 10);
    blunders = blunders === null ? eye * 0.5 + base * 0.5 : blunders * 0.8 + eye * 0.2;
  }

  const openLines = REPERTOIRE.flatMap((o) => o.lines).filter((l) => l.minRating <= Math.max(profile.rating, 1100));
  const mastery = (openLines.filter((l) => openings.get(l.id)?.passed).length / Math.max(1, openLines.length)) * 100;
  const openingPlay = phaseScore(analysed, 'opening');
  const drilled = [...openings.values()].some((p) => p.runs > 0);
  const openingValue = openingPlay !== null ? lifted(openingPlay, mastery, 0.3) : drilled ? base * 0.5 + mastery * 0.5 : null;

  const lab = tierCompletion(endgames, 1) * 40 + tierCompletion(endgames, 2) * 32 + tierCompletion(endgames, 3) * 28;
  const endPlay = phaseScore(analysed, 'endgame');
  const solvedAny = [...endgames.values()].some((e) => e.solved);
  const endValue = endPlay !== null ? lifted(endPlay, lab, 0.3) : solvedAny ? lab * 0.75 + base * 0.25 : null;

  const times = live
    .slice(0, 12)
    .map(timeScore)
    .filter((t): t is number => t !== null);

  const make = (id: SkillId, value: number | null): Skill => ({
    id,
    name: SKILL_NAME[id],
    value: Math.round(clamp(value ?? base)),
    measured: value !== null,
    link: SKILL_LINK[id],
  });

  return [
    make('tactics', puzzles >= 5 ? fromRating(profile.tacticsRating) : null),
    make('blunders', blunders),
    make('openings', openingValue),
    make('middlegame', phaseScore(analysed, 'middlegame')),
    make('endgames', endValue),
    make('time', times.length >= 2 ? mean(times) : null),
  ];
}

/** What the other skills average, estimates included. A first measurement of 97 is no weakness just because it is alone. */
const beside = (skills: readonly Skill[], one: Skill): number => mean(skills.filter((s) => s.id !== one.id && s.id !== 'time').map((s) => s.value));

/** The measured skill that lags most behind the rest; null until one does. */
export function weakestSkill(skills: readonly Skill[]): Skill | null {
  const measured = skills.filter((s) => s.measured);
  if (!measured.length) return null;
  const low = measured.reduce((a, b) => (b.value < a.value ? b : a));
  return low.value <= beside(skills, low) ? low : null;
}

/** The measured skill that leads the rest most, never the weakest one. */
export function strongestSkill(skills: readonly Skill[]): Skill | null {
  const all = skills.filter((s) => s.measured);
  // Whoever does not flag scores near 100 on the clock, so it only counts when nothing about chess is known.
  const measured = all.some((s) => s.id !== 'time') ? all.filter((s) => s.id !== 'time') : all;
  if (!measured.length) return null;
  const best = measured.reduce((a, b) => (b.value > a.value ? b : a));
  return best.value >= beside(skills, best) && best.id !== weakestSkill(skills)?.id ? best : null;
}
