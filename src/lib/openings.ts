import { Chess } from 'chess.js';
import { useLiveQuery } from 'dexie-react-hooks';
import raw from '@/data/repertoire.json';
import type { ArrowColor, BoardArrow } from '@/components/board/ChessBoard';
import { db, type ProgressRecord } from '@/db/dojoDb';
import type { Color } from './chessUtils';
import { positionKey } from './hash';
import { isDue, isMastered, newCard, review, type SrsGrade, type SrsState } from './srs';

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

export const findOpening = (id: string | undefined): Opening | null => REPERTOIRE.find((o) => o.id === id) ?? null;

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

/* ------------------------------------------------------------------ */
/* Where each line stands                                              */
/* ------------------------------------------------------------------ */

export type LineStatus = 'locked' | 'new' | 'learned' | 'trying' | 'passed' | 'mastered';

export function lineStatus(line: Pick<OpeningLine, 'minRating'>, p: OpeningProgress, rating: number): LineStatus {
  if (p.passed) return p.srs && isMastered(p.srs) ? 'mastered' : 'passed';
  if (p.runs > 0) return 'trying';
  if (p.learned) return 'learned';
  return rating < line.minRating ? 'locked' : 'new';
}

export interface OpeningSummary {
  total: number;
  passed: number;
  due: number;
  statuses: LineStatus[];
}

export function summarise(opening: Opening, progress: ReadonlyMap<string, OpeningProgress>, rating: number): OpeningSummary {
  const statuses = opening.lines.map((l) => lineStatus(l, progressOf(progress, l.id), rating));
  return {
    total: opening.lines.length,
    passed: statuses.filter((s) => s === 'passed' || s === 'mastered').length,
    due: opening.lines.filter((l) => {
      const { srs } = progressOf(progress, l.id);
      return srs !== null && isDue(srs);
    }).length,
    statuses,
  };
}

/**
 * The line to work on next: one that was started but not passed yet, then a new one. New lines
 * rotate between openings, so every reply has an answer before any opening goes deep.
 * Null once everything open to this rating has been passed.
 */
export function nextLine(progress: ReadonlyMap<string, OpeningProgress>, rating: number, openings: readonly Opening[] = REPERTOIRE): { opening: Opening; line: OpeningLine; status: LineStatus } | null {
  const rows = openings.flatMap((opening) => opening.lines.map((line, depth) => ({ opening, line, depth, status: lineStatus(line, progressOf(progress, line.id), rating) })));
  const begun = rows.find((r) => r.status === 'trying') ?? rows.find((r) => r.status === 'learned');
  if (begun) return begun;
  const fresh = rows.filter((r) => r.status === 'new').sort((a, b) => a.line.minRating - b.line.minRating || a.depth - b.depth);
  return fresh[0] ?? null;
}

/** Lines the player has seen, so a mixed test never asks about something new. */
export const knownLines = (progress: ReadonlyMap<string, OpeningProgress>, openings: readonly Opening[] = REPERTOIRE): string[] =>
  openings.flatMap((o) => o.lines).filter((l) => progressOf(progress, l.id).learned || progressOf(progress, l.id).runs > 0).map((l) => l.id);

/* ------------------------------------------------------------------ */
/* Positions                                                           */
/* ------------------------------------------------------------------ */

const fenCache = new Map<string, string[]>();

/** Every position of a line, the starting one included. Cached, because lists show many boards. */
export function lineFens(line: OpeningLine): string[] {
  let fens = fenCache.get(line.id);
  if (!fens) {
    const chess = new Chess();
    fens = [chess.fen()];
    for (const m of line.moves) {
      chess.move(m.san);
      fens.push(chess.fen());
    }
    fenCache.set(line.id, fens);
  }
  return fens;
}

/** Position after `plies` moves of a line; the whole line when left out. */
export const linePosition = (line: OpeningLine, plies = line.moves.length): string => lineFens(line)[Math.min(plies, line.moves.length)];

/** The picture each opening is remembered by: its first line, this many moves in. */
const PORTRAIT: Record<string, number> = { italian: 5, 'open-sicilian': 9, 'classical-e5': 4, qgd: 6, principles: 4, flank: 4 };
export const portrait = (opening: Opening): string => linePosition(opening.lines[0], PORTRAIT[opening.id] ?? 4);

/** The ply where a line leaves its sister lines: the move that gives it its name. */
export function branchPly(opening: Opening, line: OpeningLine): number {
  let shared = 0;
  for (const other of opening.lines) {
    if (other === line) continue;
    let i = 0;
    while (i < line.moves.length && other.moves[i]?.san === line.moves[i].san) i++;
    shared = Math.max(shared, i);
  }
  return Math.min(shared, line.moves.length - 1);
}

/** "3.Bc4 Nf6 4.d3 Be7": a stretch of a line in ordinary notation. */
export function movesText(line: OpeningLine, from = 0, count = 8): string {
  return line.moves
    .slice(from, from + count)
    .map((m, i) => {
      const ply = from + i;
      const number = Math.floor(ply / 2) + 1;
      return ply % 2 === 0 ? `${number}.${m.san}` : i === 0 ? `${number}...${m.san}` : m.san;
    })
    .join(' ');
}

let recommended: Map<string, Set<string>> | null = null;

/** Every move the repertoire teaches in a position, so a right move from a sister line is not called wrong. */
export function recommendedMoves(fen: string): ReadonlySet<string> {
  if (!recommended) {
    recommended = new Map();
    for (const opening of REPERTOIRE) {
      for (const line of opening.lines) {
        const fens = lineFens(line);
        line.moves.forEach((m, ply) => {
          if (!isUserPly(opening, ply)) return;
          const key = positionKey(fens[ply]);
          recommended!.set(key, (recommended!.get(key) ?? new Set<string>()).add(m.san));
        });
      }
    }
  }
  return recommended.get(positionKey(fen)) ?? new Set();
}
