import { Chess } from 'chess.js';
import { useLiveQuery } from 'dexie-react-hooks';
import { TRAPS, type Trap } from '@/data/traps';
import { db, type ProgressRecord } from '@/db/dojoDb';
import { toUci, type Color } from './chessUtils';
import { findLine, findOpening, REPERTOIRE, type Opening, type OpeningLine } from './openings';

export interface TrapPosition {
  /** Before the mistake. */
  before: string;
  /** The mistake, in UCI. */
  mistake: string;
  /** "6...Ng4" */
  mistakeText: string;
  /** With the mistake on the board: the position to solve. */
  fen: string;
  solution: string[];
  accept: string[];
  side: Color;
}

const cache = new Map<string, TrapPosition>();

export function trapPosition(trap: Trap): TrapPosition {
  const known = cache.get(trap.id);
  if (known) return known;
  const chess = new Chess();
  let before = chess.fen();
  let mistake = '';
  let mistakeText = '';
  for (const san of trap.moves.split(' ')) {
    before = chess.fen();
    const number = chess.moveNumber();
    const m = chess.move(san);
    mistake = toUci(m);
    mistakeText = `${number}${m.color === 'w' ? '.' : '...'}${m.san}`;
  }
  const fen = chess.fen();
  const accept = (trap.accept ?? []).map((san) => toUci(new Chess(fen).move(san)));
  const solution = trap.solution.split(' ').map((san) => toUci(chess.move(san)));
  const position: TrapPosition = { before, mistake, mistakeText, fen, solution, accept, side: new Chess(fen).turn() };
  cache.set(trap.id, position);
  return position;
}

export const trapsOfLine = (line: Pick<OpeningLine, 'id'>): Trap[] => TRAPS.filter((t) => t.line === line.id);

/** Traps of the lines that are open at this rating; deeper ones open together with their line. */
export const trapsOfOpening = (opening: Opening, rating: number): Trap[] => opening.lines.filter((l) => rating >= l.minRating).flatMap(trapsOfLine);

/** For addresses: a line, a whole opening, or everything open to the player. */
export function trapsFor(of: string | null, rating: number): Trap[] {
  const line = findLine(of ?? undefined)?.line;
  if (line) return trapsOfLine(line);
  const opening = findOpening(of ?? undefined);
  return opening ? trapsOfOpening(opening, rating) : REPERTOIRE.flatMap((o) => trapsOfOpening(o, rating));
}

/* ------------------------------------------------------------------ */

export type TrapProgress = ReadonlyMap<string, number>;
const NONE: TrapProgress = new Map();
const rowId = (id: string): string => `trap:${id}`;

const fromRows = (rows: readonly ProgressRecord[]): TrapProgress => new Map(rows.filter((r) => !r.deletedAt).map((r) => [r.ref ?? '', r.score]));

/** Best result of each trap: 1 once it was punished without help. */
export const trapProgress = async (): Promise<TrapProgress> => fromRows(await db.progressRecords.where('kind').equals('trap').toArray());
export const useTrapProgress = (): TrapProgress => useLiveQuery(trapProgress, []) ?? NONE;

export async function recordTrap(id: string, score: number): Promise<void> {
  const now = Date.now();
  const old = await db.progressRecords.get(rowId(id));
  await db.progressRecords.put({ id: rowId(id), kind: 'trap', at: now, updatedAt: now, ref: id, score: Math.max(score, old?.score ?? 0), data: { last: score } });
}

export const trapsSolved = (traps: readonly Trap[], progress: TrapProgress): number => traps.filter((t) => progress.get(t.id) === 1).length;

/** What to train next: the ones not solved yet, in the order of the repertoire; everything again once all are. */
export function trapsToTrain(traps: readonly Trap[], progress: TrapProgress, length: number): Trap[] {
  const open = traps.filter((t) => progress.get(t.id) !== 1);
  return (open.length ? open : traps).slice(0, length);
}
