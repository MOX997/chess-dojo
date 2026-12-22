import { Chess } from 'chess.js';
import { useLiveQuery } from 'dexie-react-hooks';
import { findTactic, isTacticMotif, type TacticMotif } from '@/coach/motifs';
import type { BoardArrow } from '@/components/board/ChessBoard';
import { LESSONS, type Lesson } from '@/data/lessons';
import { db, type ProgressRecord } from '@/db/dojoDb';
import { moveUci, turnOf, type Color } from './chessUtils';
import type { Puzzle } from './puzzles';

/** Puzzles after each explanation, and how many of them must be right the first time. */
export const LESSON_LENGTH = 6;
export const LESSON_PASS = 4;
/** Above this rating the daily session no longer opens with a lesson. */
export const LESSONS_UP_TO = 1500;

export type LessonProgress = ReadonlyMap<TacticMotif, number>;

const rowId = (motif: TacticMotif): string => `lesson:${motif}`;

export const lessonFor = (motif: string | undefined): Lesson | null => LESSONS.find((l) => l.motif === motif) ?? null;

const fromRows = (rows: readonly ProgressRecord[]): LessonProgress =>
  new Map(rows.filter((r) => !r.deletedAt && isTacticMotif(r.ref ?? '')).map((r) => [r.ref as TacticMotif, r.score]));

/** Best result of each lesson, 0 to LESSON_LENGTH. */
export const lessonProgress = async (): Promise<LessonProgress> => fromRows(await db.progressRecords.where('kind').equals('lesson').toArray());
const NONE: LessonProgress = new Map();
export const useLessonProgress = (): LessonProgress => useLiveQuery(lessonProgress, []) ?? NONE;

export async function recordLesson(motif: TacticMotif, right: number): Promise<void> {
  const now = Date.now();
  const old = await db.progressRecords.get(rowId(motif));
  await db.progressRecords.put({ id: rowId(motif), kind: 'lesson', at: now, updatedAt: now, ref: motif, score: Math.max(right, old?.score ?? 0), data: { last: right } });
}

/** The first lesson that is not mastered yet; null once all are. */
export const nextLesson = (progress: LessonProgress): Lesson | null => LESSONS.find((l) => (progress.get(l.motif) ?? 0) < LESSON_PASS) ?? null;
export const lessonsDone = (progress: LessonProgress): number => LESSONS.filter((l) => (progress.get(l.motif) ?? 0) >= LESSON_PASS).length;

/** The lesson the daily session opens with: one new idea a day, while they still teach something. */
export async function lessonOfTheDay(rating: number, dayStart: number): Promise<Lesson | null> {
  if (rating >= LESSONS_UP_TO) return null;
  const rows = await db.progressRecords.where('kind').equals('lesson').toArray();
  return rows.some((r) => !r.deletedAt && r.at >= dayStart) ? null : nextLesson(fromRows(rows));
}

export interface DemoStep {
  from: string;
  to: string;
  san: string;
}

export interface Demo {
  fens: string[];
  steps: DemoStep[];
  side: Color;
  /** What our first move does, drawn on the board after it: the two targets of a fork, the line of a pin. */
  arrows: BoardArrow[];
}

const demos = new Map<TacticMotif, Demo>();

export function demoOf(lesson: Lesson): Demo {
  const known = demos.get(lesson.motif);
  if (known) return known;
  const { fen } = lesson.demo;
  const pv = lesson.demo.moves.split(' ');
  const chess = new Chess(fen);
  const fens = [fen];
  const steps: DemoStep[] = [];
  for (const uci of pv) {
    const m = moveUci(chess, uci);
    if (!m) break;
    steps.push({ from: m.from, to: m.to, san: m.san });
    fens.push(chess.fen());
  }
  const tactic = findTactic(fen, pv);
  const red = (from: string, to: string): BoardArrow => ({ from, to, color: 'red' });
  const arrows: BoardArrow[] = [];
  if (tactic?.motif === 'fork') arrows.push(...tactic.targets.map((t) => red(tactic.to, t.square)));
  else if (tactic?.motif === 'pin' && tactic.through) arrows.push(red(tactic.through.square, tactic.targets[1].square));
  else if (tactic?.motif === 'skewer') arrows.push(red(tactic.to, tactic.targets[1].square));
  else if (tactic?.motif === 'discoveredAttack' && tactic.through) arrows.push(red(tactic.through.square, tactic.targets[0].square));
  else if (tactic?.motif === 'trappedPiece') arrows.push(red(tactic.to, tactic.targets[0].square));
  else if (tactic?.motif === 'deflection' && tactic.targets[1]) arrows.push({ from: tactic.targets[0].square, to: tactic.targets[1].square, color: 'blue' });
  const demo = { fens, steps, side: turnOf(fen), arrows };
  demos.set(lesson.motif, demo);
  return demo;
}

/**
 * Puzzles of one idea, each a little harder than the one before: from well below the player's
 * level to just above it. Puzzles seen lately are left for another time while others remain.
 */
export function practiceSet(puzzles: readonly Puzzle[], motif: TacticMotif, rating: number, seen: ReadonlySet<string>, length = LESSON_LENGTH): Puzzle[] {
  const demo = lessonFor(motif)?.demo.puzzle;
  const all = puzzles.filter((p) => p.motifs.includes(motif) && p.id !== demo);
  const fresh = all.filter((p) => !seen.has(p.id));
  const pool = fresh.length >= length ? fresh : all;
  const chosen: Puzzle[] = [];
  for (let i = 0; i < length; i++) {
    const target = rating - 350 + (i * 450) / Math.max(1, length - 1);
    const best = pool.filter((p) => !chosen.includes(p)).sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target))[0];
    if (best) chosen.push(best);
  }
  return chosen.sort((a, b) => a.rating - b.rating);
}
