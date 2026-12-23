/** Turns analysed games into a few honest answers: where do the points go, and is it getting better? */
import { isTacticMotif, type Motif } from '@/coach/motifs';
import type { DailyLog, GameRecord, MistakeCard } from '@/db/dojoDb';
import type { Color, Phase } from './chessUtils';
import { dayId } from '@/db/dojoDb';
import { motifOfCard } from './leaks';
import { selectDiagnosticGames } from './timeControl';

const mine = (g: GameRecord) => (g.playerColor === 'w' ? g.analysis!.white : g.analysis!.black);
const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const SCORE = { win: 1, draw: 0.5, loss: 0 } as const;

/** Recent games against the ones before them. `before` is null until both halves are big enough. */
export interface Trend {
  now: number;
  before: number | null;
}

export interface OpeningRow {
  name: string;
  color: Color;
  games: number;
  /** 0–1 points per game. */
  score: number;
  accuracy: number;
}

export interface Insights {
  games: number;
  score: number;
  accuracy: Trend;
  blunders: Trend;
  /** Oldest first. */
  series: { id: string; accuracy: number; opponent: string; at: number; outcome: GameRecord['outcome'] }[];
  phases: { phase: Phase; accuracy: number; moves: number }[];
  motifs: { motif: Motif; count: number; trainable: boolean }[];
  openings: OpeningRow[];
}

const WINDOW = 10;

function trend(newestFirst: readonly number[]): Trend {
  const now = newestFirst.slice(0, WINDOW);
  const before = newestFirst.slice(WINDOW, WINDOW * 2);
  return { now: mean(now), before: before.length >= 5 ? mean(before) : null };
}

export function buildInsights(all: readonly GameRecord[], cards: readonly MistakeCard[]): Insights {
  const diag = selectDiagnosticGames(all, { minPlies: 10 });
  const games = diag.games;
  const knownGameIds = new Set(all.filter((g) => !g.deletedAt).map((g) => g.id));
  const sides = games.map(mine);
  const decided = games.filter((g) => g.outcome !== 'unknown');

  const phases = (['opening', 'middlegame', 'endgame'] as const).map((phase) => {
    const rows = sides.slice(0, 20).flatMap((s) => (s.phases[phase] ? [s.phases[phase]!] : []));
    const moves = rows.reduce((n, r) => n + r.moves, 0);
    return { phase, moves, accuracy: moves ? rows.reduce((n, r) => n + r.accuracy * r.moves, 0) / moves : 0 };
  });

  const counts = new Map<Motif, number>();
  for (const c of cards) {
    if (c.deletedAt) continue;
    // Ignore mistake cards from Bullet or excluded Blitz games when Rapid games are diagnosing.
    if (knownGameIds.has(c.gameId) && !diag.gameIds.has(c.gameId)) continue;
    const motif = motifOfCard(c);
    counts.set(motif, (counts.get(motif) ?? 0) + 1);
  }

  const byOpening = new Map<string, OpeningRow & { points: number; sum: number }>();
  for (const g of games) {
    const name = g.analysis!.opening?.ar;
    if (!name) continue;
    const key = `${name}|${g.playerColor}`;
    const row = byOpening.get(key) ?? { name, color: g.playerColor, games: 0, score: 0, accuracy: 0, points: 0, sum: 0 };
    row.games++;
    row.points += g.outcome === 'unknown' ? 0.5 : SCORE[g.outcome];
    row.sum += mine(g).accuracy;
    byOpening.set(key, row);
  }

  return {
    games: games.length,
    score: mean(decided.map((g) => SCORE[g.outcome as keyof typeof SCORE])),
    accuracy: trend(sides.map((s) => s.accuracy)),
    blunders: trend(sides.map((s) => s.badges.blunder)),
    series: games
      .slice(0, 30)
      .reverse()
      .map((g) => ({ id: g.id, accuracy: Math.round(mine(g).accuracy), opponent: g.playerColor === 'w' ? g.black : g.white, at: g.createdAt, outcome: g.outcome })),
    phases,
    motifs: [...counts].map(([motif, count]) => ({ motif, count, trainable: isTacticMotif(motif) })).sort((a, b) => b.count - a.count).slice(0, 6),
    openings: [...byOpening.values()]
      .map(({ points, sum, ...row }) => ({ ...row, score: points / row.games, accuracy: sum / row.games }))
      .sort((a, b) => b.games - a.games || a.score - b.score)
      .slice(0, 8),
  };
}

export interface CalendarDay {
  id: string;
  minutes: number;
  future: boolean;
}

/** Weeks of seven days, Saturday first, ending with the current week. */
export function trainingCalendar(logs: readonly DailyLog[], weeks: number, now = Date.now()): CalendarDay[][] {
  const spent = new Map(logs.filter((l) => !l.deletedAt).map((l) => [l.id, Math.round(l.totalSec / 60)]));
  const start = new Date(now);
  start.setHours(12, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 1) % 7) - (weeks - 1) * 7);
  const today = dayId(now);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const at = new Date(start);
      at.setDate(start.getDate() + w * 7 + d);
      const id = dayId(at.getTime());
      return { id, minutes: spent.get(id) ?? 0, future: id > today };
    }),
  );
}
