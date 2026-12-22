import { Chess } from 'chess.js';
import { useLiveQuery } from 'dexie-react-hooks';
import { STRATEGY_LESSONS, type StrategyLesson } from '@/data/strategy';
import { db, type ProgressRecord } from '@/db/dojoDb';
import { moveUci } from './chessUtils';

export type StrategyProgress = ReadonlyMap<string, boolean>;

const rowId = (id: string): string => `strategy:${id}`;

export const strategyFor = (id: string | undefined): StrategyLesson | null => STRATEGY_LESSONS.find((l) => l.id === id) ?? null;

const fromRows = (rows: readonly ProgressRecord[]): StrategyProgress =>
  new Map(rows.filter((r) => !r.deletedAt && r.ref).map((r) => [r.ref!, r.score >= 1]));

export const strategyProgress = async (): Promise<StrategyProgress> =>
  fromRows(await db.progressRecords.where('kind').equals('strategy').toArray());

const EMPTY: StrategyProgress = new Map();
export const useStrategyProgress = (): StrategyProgress => useLiveQuery(strategyProgress, []) ?? EMPTY;

export async function recordStrategy(id: string, passed: boolean): Promise<void> {
  const now = Date.now();
  const old = await db.progressRecords.get(rowId(id));
  await db.progressRecords.put({
    id: rowId(id),
    kind: 'strategy',
    at: now,
    updatedAt: now,
    ref: id,
    score: old?.score === 1 || passed ? 1 : 0,
  });
}

export const strategyDoneCount = (progress: StrategyProgress): number =>
  STRATEGY_LESSONS.filter((l) => progress.get(l.id)).length;

export const nextStrategy = (progress: StrategyProgress): StrategyLesson | null =>
  STRATEGY_LESSONS.find((l) => !progress.get(l.id)) ?? null;

export interface StrategyDemo {
  fens: string[];
  steps: { from: string; to: string; san: string }[];
}

export function strategyDemoOf(lesson: StrategyLesson): StrategyDemo {
  const chess = new Chess(lesson.demo.fen);
  const fens = [lesson.demo.fen];
  const steps: { from: string; to: string; san: string }[] = [];
  for (const uci of lesson.demo.moves.split(' ').filter(Boolean)) {
    const m = moveUci(chess, uci);
    if (!m) break;
    steps.push({ from: m.from, to: m.to, san: m.san });
    fens.push(chess.fen());
  }
  return { fens, steps };
}
