import { Chess } from 'chess.js';
import { useLiveQuery } from 'dexie-react-hooks';
import { MASTER_GAMES, type MasterGame } from '@/data/masterGames';
import { db, type ProgressRecord } from '@/db/dojoDb';

export type MasterProgress = ReadonlyMap<string, { score: number; total: number }>;

const rowId = (id: string): string => `master:${id}`;

export const masterGameById = (id: string | undefined): MasterGame | null => MASTER_GAMES.find((g) => g.id === id) ?? null;

const fromRows = (rows: readonly ProgressRecord[]): MasterProgress =>
  new Map(
    rows
      .filter((r) => !r.deletedAt && r.ref)
      .map((r) => [r.ref!, { score: r.score, total: Number(r.data?.total ?? 0) }]),
  );

export const masterProgress = async (): Promise<MasterProgress> =>
  fromRows(await db.progressRecords.where('kind').equals('masterGame').toArray());

const EMPTY: MasterProgress = new Map();
export const useMasterProgress = (): MasterProgress => useLiveQuery(masterProgress, []) ?? EMPTY;

export async function recordMasterGame(id: string, right: number, total: number): Promise<void> {
  const now = Date.now();
  const old = await db.progressRecords.get(rowId(id));
  await db.progressRecords.put({
    id: rowId(id),
    kind: 'masterGame',
    at: now,
    updatedAt: now,
    ref: id,
    score: Math.max(right, old?.score ?? 0),
    data: { last: right, total },
  });
}

export interface ParsedMasterGame {
  fens: string[];
  moves: { from: string; to: string; san: string; uci: string }[];
}

const cache = new Map<string, ParsedMasterGame>();

export function parseMasterGame(game: MasterGame): ParsedMasterGame {
  const hit = cache.get(game.id);
  if (hit) return hit;
  const chess = new Chess();
  const fens = [chess.fen()];
  const moves: ParsedMasterGame['moves'] = [];
  for (const san of game.sans.split(' ').filter(Boolean)) {
    const m = chess.move(san);
    moves.push({ from: m.from, to: m.to, san: m.san, uci: `${m.from}${m.to}${m.promotion ?? ''}` });
    fens.push(chess.fen());
  }
  const parsed = { fens, moves };
  cache.set(game.id, parsed);
  return parsed;
}
