import { useLiveQuery } from 'dexie-react-hooks';
import raw from '@/data/repertoire.json';
import type { ArrowColor, BoardArrow } from '@/components/board/ChessBoard';
import { db, type ProgressRecord } from '@/db/dojoDb';
import type { Color } from './chessUtils';
import { newCard, review, type SrsGrade, type SrsState } from './srs';

type RawArrow = [from: string, to: string | null, color: string];

export interface LineMove {
  san: string;
  note?: string;
  arrows?: RawArrow[];
}

export interface OpeningLine {
  id: string;
  title: string;
  /** Deeper lines stay locked until this rating. 0 means open to everyone. */
  minRating: number;
  moves: LineMove[];
  plan: { points: string[]; arrows: RawArrow[] };
}

export interface Opening {
  id: string;
  title: string;
  en: string;
  side: Color;
  versus: string;
  summary: string;
  ideas: string[];
  lines: OpeningLine[];
}

export const REPERTOIRE = raw as unknown as Opening[];

/** Score needed in a drill to pass a line and open "continue against the bot". */
export const DRILL_PASS = 0.85;

export function findLine(lineId: string | undefined): { opening: Opening; line: OpeningLine } | null {
  for (const opening of REPERTOIRE) {
    const line = opening.lines.find((l) => l.id === lineId);
    if (line) return { opening, line };
  }
  return null;
}

export const toArrows = (arrows: readonly RawArrow[] | undefined): BoardArrow[] =>
  (arrows ?? []).map(([from, to, color]) => ({ from, to: to ?? undefined, color: color as ArrowColor }));

export const isUserPly = (opening: Pick<Opening, 'side'>, ply: number): boolean => (ply % 2 === 0) === (opening.side === 'w');

export const userMoves = (opening: Opening, line: OpeningLine): number => line.moves.filter((_, i) => isUserPly(opening, i)).length;

/* ------------------------------------------------------------------ */
/* Progress                                                            */
/* ------------------------------------------------------------------ */

export interface OpeningProgress {
  learned: boolean;
  runs: number;
  best: number;
  last: number;
  /** Stays true once a drill reached 85%, even if a later run is weaker. */
  passed: boolean;
  srs: SrsState | null;
}

const NONE: OpeningProgress = { learned: false, runs: 0, best: 0, last: 0, passed: false, srs: null };
const rowId = (lineId: string): string => `opening:${lineId}`;

function fromRow(row: ProgressRecord | undefined): OpeningProgress {
  return row ? { ...NONE, ...(row.data as Partial<OpeningProgress> | undefined) } : NONE;
}

async function write(lineId: string, data: OpeningProgress): Promise<void> {
  const now = Date.now();
  await db.progressRecords.put({ id: rowId(lineId), kind: 'opening', at: now, updatedAt: now, ref: lineId, score: data.best, data: { ...data } });
}

export async function markLearned(lineId: string): Promise<void> {
  const old = fromRow(await db.progressRecords.get(rowId(lineId)));
  if (!old.learned) await write(lineId, { ...old, learned: true });
}

export const drillGrade = (score: number): SrsGrade => (score >= 0.95 ? 5 : score >= DRILL_PASS ? 4 : score >= 0.6 ? 2 : 1);

/** Pure step, so the 85% rule can be tested on its own. */
export function applyDrill(old: OpeningProgress, score: number, now = Date.now()): OpeningProgress {
  return {
    learned: old.learned,
    runs: old.runs + 1,
    last: score,
    best: Math.max(old.best, score),
    passed: old.passed || score >= DRILL_PASS,
    srs: review(old.srs ?? newCard(now), drillGrade(score), now),
  };
}

export async function recordDrill(lineId: string, score: number): Promise<OpeningProgress> {
  const next = applyDrill(fromRow(await db.progressRecords.get(rowId(lineId))), score);
  await write(lineId, next);
  return next;
}

export async function openingProgress(): Promise<Map<string, OpeningProgress>> {
  const rows = await db.progressRecords.where('kind').equals('opening').toArray();
  return new Map(rows.filter((r) => !r.deletedAt).map((r) => [r.ref ?? '', fromRow(r)]));
}

const EMPTY: Map<string, OpeningProgress> = new Map();
export const useOpeningProgress = (): Map<string, OpeningProgress> => useLiveQuery(openingProgress, []) ?? EMPTY;
export const progressOf = (map: ReadonlyMap<string, OpeningProgress>, lineId: string): OpeningProgress => map.get(lineId) ?? NONE;

/** Lines the player has drilled before and should see again today. */
export function dueLines(map: ReadonlyMap<string, OpeningProgress>, now = Date.now()): string[] {
  return [...map].filter(([, p]) => p.srs && p.srs.dueAt <= now).sort((a, b) => a[1].srs!.dueAt - b[1].srs!.dueAt).map(([id]) => id);
}
