import { Chess } from 'chess.js';
import { TACTIC_MOTIFS, isTacticMotif, type TacticMotif } from '@/coach/motifs';
import { dayId, db, type CustomPuzzle, type ProgressRecord } from '@/db/dojoDb';
import { moveUci } from './chessUtils';
import { startOfDay } from './srs';

export interface Puzzle {
  id: string;
  /** Position before the opponent's introducing move. */
  fen: string;
  /** The introducing move, then solver and reply in turn. */
  moves: string[];
  rating: number;
  motifs: TacticMotif[];
  imported: boolean;
}

let builtIn: Promise<Puzzle[]> | null = null;

function loadBuiltIn(): Promise<Puzzle[]> {
  builtIn ??= import('@/data/puzzles.json').then(({ default: data }) =>
    data.puzzles.map((p) => ({ ...p, moves: p.moves.split(' '), motifs: p.motifs.filter(isTacticMotif), imported: false })),
  );
  return builtIn;
}

export async function loadPuzzles(): Promise<Puzzle[]> {
  const [own, custom] = await Promise.all([loadBuiltIn(), db.customPuzzles.toArray()]);
  const seen = new Set(own.map((p) => p.id));
  return [...own, ...custom.filter((c) => !seen.has(c.id)).map((c) => ({ ...c, motifs: c.motifs.filter(isTacticMotif), imported: true }))];
}

/* ------------------------------------------------------------------ */
/* Lichess import                                                      */
/* ------------------------------------------------------------------ */

const THEME_TO_MOTIF: Record<string, TacticMotif> = Object.fromEntries(
  TACTIC_MOTIFS.filter((m) => m !== 'endgameTactic').map((m) => [m, m]),
);

export function motifsFromThemes(themes: readonly string[]): TacticMotif[] {
  const out = new Set<TacticMotif>();
  for (const t of themes) if (THEME_TO_MOTIF[t]) out.add(THEME_TO_MOTIF[t]);
  if (themes.includes('endgame') && ![...out].some((m) => m.startsWith('mate') || m === 'backRankMate')) out.add('endgameTactic');
  return [...out];
}

function build(id: string, fen: string, moves: string[], rating: number, themes: string[]): CustomPuzzle | null {
  if (!id || !fen || moves.length < 2 || !Number.isFinite(rating) || rating < 400 || rating > 3400) return null;
  const motifs = motifsFromThemes(themes);
  if (!motifs.length) return null;
  try {
    const chess = new Chess(fen);
    for (const uci of moves) if (!moveUci(chess, uci)) return null;
  } catch {
    return null;
  }
  return { id: `li-${id}`, fen, moves, rating: Math.round(rating), motifs };
}

/** One row of lichess_db_puzzle.csv: PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,… */
export function parseCsvRow(row: string): CustomPuzzle | null {
  const cells = row.trim().split(',');
  if (cells.length < 8 || cells[0] === 'PuzzleId') return null;
  return build(cells[0], cells[1], cells[2].split(' '), Number(cells[3]), cells[7].split(' '));
}

interface JsonPuzzle {
  PuzzleId?: string;
  id?: string;
  FEN?: string;
  fen?: string;
  Moves?: string | string[];
  moves?: string | string[];
  Rating?: number | string;
  rating?: number | string;
  Themes?: string | string[];
  themes?: string | string[];
}

const words = (value: string | string[] | undefined): string[] => (Array.isArray(value) ? value : (value ?? '').split(/\s+/).filter(Boolean));

export function parseJsonPuzzles(text: string): CustomPuzzle[] {
  const data = JSON.parse(text) as JsonPuzzle[] | { puzzles?: JsonPuzzle[] };
  const rows = Array.isArray(data) ? data : (data.puzzles ?? []);
  return rows
    .map((p) => build(String(p.PuzzleId ?? p.id ?? ''), p.FEN ?? p.fen ?? '', words(p.Moves ?? p.moves), Number(p.Rating ?? p.rating), words(p.Themes ?? p.themes)))
    .filter((p): p is CustomPuzzle => p !== null);
}

export interface ImportOptions {
  minRating: number;
  maxRating: number;
  limit: number;
  onProgress?: (kept: number) => void;
}

/** Streams the file, so even the full multi-gigabyte database can be sampled without loading it all. */
export async function importPuzzleFile(file: Blob & { name?: string }, options: ImportOptions): Promise<number> {
  const keep: CustomPuzzle[] = [];
  const wanted = (p: CustomPuzzle | null): p is CustomPuzzle => p !== null && p.rating >= options.minRating && p.rating <= options.maxRating;
  const isJson = /\.json$/i.test(file.name ?? '') || /^\s*[[{]/.test(await file.slice(0, 64).text());
  if (isJson) keep.push(...parseJsonPuzzles(await file.text()).filter(wanted).slice(0, options.limit));
  else {
    const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    for (;;) {
      const { value, done } = await reader.read();
      const lines = (rest + (value ?? '')).split('\n');
      rest = done ? '' : (lines.pop() ?? '');
      for (const line of lines) {
        const puzzle = parseCsvRow(line);
        if (wanted(puzzle)) keep.push(puzzle);
        if (keep.length >= options.limit) break;
      }
      options.onProgress?.(keep.length);
      if (done || keep.length >= options.limit) break;
    }
    await reader.cancel().catch(() => undefined);
  }
  if (keep.length) await db.customPuzzles.bulkPut(keep);
  return keep.length;
}

/* ------------------------------------------------------------------ */
/* Adaptive selection                                                  */
/* ------------------------------------------------------------------ */

export type MotifWeights = Partial<Record<TacticMotif, number>>;

/** Motifs the player misses in real games count most; recent puzzle failures count too. */
export async function weaknessWeights(now = Date.now()): Promise<MotifWeights> {
  const since = now - 45 * 86_400_000;
  const [cards, attempts] = await Promise.all([
    db.mistakeCards.filter((c) => !c.deletedAt && c.createdAt >= since).toArray(),
    db.progressRecords.where('[kind+at]').between(['puzzle', since], ['puzzle', now + 1]).toArray(),
  ]);
  const weights: MotifWeights = {};
  for (const card of cards) if (isTacticMotif(card.motif)) weights[card.motif] = (weights[card.motif] ?? 1) + (card.kind === 'blunder' ? 0.5 : 0.35);
  const tally = new Map<TacticMotif, { n: number; miss: number }>();
  for (const a of attempts) {
    if (!a.motif || !isTacticMotif(a.motif)) continue;
    const t = tally.get(a.motif) ?? { n: 0, miss: 0 };
    t.n++;
    t.miss += 1 - a.score;
    tally.set(a.motif, t);
  }
  for (const [motif, t] of tally) if (t.n >= 3) weights[motif] = (weights[motif] ?? 1) + (t.miss / t.n) * 1.5;
  for (const motif of Object.keys(weights) as TacticMotif[]) weights[motif] = Math.min(4, weights[motif]!);
  return weights;
}

export interface PickOptions {
  target: number;
  /** Puzzles seen recently, never repeated while others remain. */
  exclude: ReadonlySet<string>;
  weights: MotifWeights;
  motif?: TacticMotif | null;
}

export function pickPuzzle(puzzles: readonly Puzzle[], options: PickOptions, random: () => number = Math.random): Puzzle | null {
  let pool = options.motif ? puzzles.filter((p) => p.motifs.includes(options.motif!)) : [...puzzles];
  if (!pool.length) return null;
  const fresh = pool.filter((p) => !options.exclude.has(p.id));
  if (fresh.length) pool = fresh;
  const weight = (p: Puzzle): number => {
    const distance = (p.rating - options.target) / 130;
    const motif = Math.max(1, ...p.motifs.map((m) => options.weights[m] ?? 1));
    return Math.exp(-distance * distance) * motif + 1e-9;
  };
  let roll = random() * pool.reduce((sum, p) => sum + weight(p), 0);
  for (const p of pool) {
    roll -= weight(p);
    if (roll <= 0) return p;
  }
  return pool[pool.length - 1];
}

/** The same sequence for the same seed, so the home page and the tactics page agree on what comes next. */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/** A puzzle that was missed comes back after a day, then once more after four. */
const COMES_BACK_AFTER_DAYS = [1, 4] as const;
const DAY_MS = 86_400_000;

/** Missed puzzles whose time has come, the longest waiting first. */
export function puzzlesComingBack(rows: readonly Pick<ProgressRecord, 'ref' | 'at' | 'score'>[], now = Date.now()): string[] {
  const state = new Map<string, { returns: number; at: number }>();
  for (const { ref, at, score } of [...rows].sort((x, y) => x.at - y.at)) {
    if (!ref) continue;
    const old = state.get(ref);
    if (score === 0) state.set(ref, { returns: 0, at });
    else if (old) state.set(ref, { returns: old.returns + (score === 1 ? 1 : 0), at });
  }
  return [...state]
    .map(([id, { returns, at }]) => ({ id, due: returns < COMES_BACK_AFTER_DAYS.length ? at + COMES_BACK_AFTER_DAYS[returns] * DAY_MS : Infinity }))
    .filter((p) => p.due <= now)
    .sort((x, y) => x.due - y.due)
    .map((p) => p.id);
}

export interface WaitingPuzzle {
  puzzle: Puzzle;
  /** 'again' for one that was missed before. */
  kind: 'again' | 'daily' | 'next';
}

/** The puzzle that waits for the player now: a missed one whose time has come, or a new one. With a motif: the next of that idea. */
export async function puzzleInWaiting(rating: number, now = Date.now(), motif?: TacticMotif): Promise<WaitingPuzzle | null> {
  const [list, rows] = await Promise.all([loadPuzzles(), db.progressRecords.where('kind').equals('puzzle').toArray()]);
  const back = puzzlesComingBack(rows, now);
  const again = list.find((p) => p.id === back.find((id) => list.some((q) => q.id === id)));
  if (again && !motif) return { puzzle: again, kind: 'again' };
  const today = rows.filter((r) => r.at >= startOfDay(now)).length;
  const seen = new Set(rows.sort((a, b) => b.at - a.at).slice(0, 250).map((r) => r.ref ?? ''));
  const puzzle = pickPuzzle(list, { target: rating, exclude: seen, weights: {}, motif }, seeded(`${dayId(now)}:${today}`));
  return puzzle && { puzzle, kind: today === 0 ? 'daily' : 'next' };
}
