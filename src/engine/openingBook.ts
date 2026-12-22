import { Chess } from 'chess.js';
import { hash8, positionKey } from '@/lib/hash';
import { toUci } from '@/lib/chessUtils';

/* ------------------------------------------------------------------ */
/* What the bots play in the first moves: [weight, line]               */
/* ------------------------------------------------------------------ */

const BOT_LINES: readonly [number, string][] = [
  [30, 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O'],
  [15, 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6 c3 a6'],
  [4, 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4'],
  [12, 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6'],
  [12, 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3 d6 O-O O-O'],
  [4, 'e4 e5 Nf3 Nc6 Bc4 Be7 d4 d6 Nc3 Nf6'],
  [8, 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7'],
  [8, 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7'],
  [20, 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O'],
  [8, 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6'],
  [5, 'e4 e5 Nf3 Nc6 Bb5 d6 d4 Bd7 Nc3 Nf6'],
  [9, 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6'],
  [8, 'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7'],
  [4, 'e4 e5 Nf3 d6 Bc4 Be7 d4 exd4 Nxd4 Nf6'],
  [8, 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6'],
  [3, 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6'],
  [5, 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7'],
  [4, 'e4 e5 Nc3 Nc6 Bc4 Nf6 d3 Bb4'],
  [4, 'e4 e5 Bc4 Nf6 d3 c6 Nf3 d5 Bb3 Bd6'],
  [3, 'e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6 Ne2 Bg7'],
  [3, 'e4 e5 d4 exd4 Qxd4 Nc6 Qe3 Nf6 Nc3 Bb4'],
  [12, 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6'],
  [8, 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6'],
  [8, 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 d6 Bg5 e6'],
  [6, 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6'],
  [7, 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6'],
  [5, 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Bd3 Nf6 O-O Qc7'],
  [6, 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7 Be3 Nf6 Bc4 O-O'],
  [7, 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6'],
  [5, 'e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 Bg4'],
  [5, 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6'],
  [5, 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6'],
  [6, 'e4 c5 Bc4 e6 Nc3 Nc6 Nf3 Nf6'],
  [5, 'e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7 Re1 Nf6'],
  [14, 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 Be2 cxd4'],
  [10, 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O'],
  [5, 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7'],
  [5, 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7'],
  [4, 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6'],
  [12, 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 Nd7'],
  [9, 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4'],
  [7, 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6'],
  [4, 'e4 c6 Nc3 d5 Nf3 Bg4 h3 Bxf3 Qxf3 e6'],
  [12, 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5 Bc4 e6'],
  [4, 'e4 d5 exd5 Qxd5 Nc3 Qd6 d4 Nf6 Nf3 a6'],
  [5, 'e4 d5 exd5 Nf6 d4 Nxd5 Nf3 g6 c4 Nb6'],
  [8, 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O c6'],
  [5, 'e4 g6 d4 Bg7 Nc3 d6 Be3 Nf6 Qd2 O-O'],
  [4, 'e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6'],
  [14, 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6'],
  [8, 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 O-O'],
  [8, 'd4 d5 c4 dxc4 e3 Nf6 Bxc4 e6 Nf3 c5 O-O a6'],
  [9, 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6'],
  [5, 'd4 d5 c4 c6 Nf3 Nf6 e3 Bf5 Nc3 e6'],
  [14, 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6'],
  [10, 'd4 d5 Nf3 Nf6 Bf4 e6 e3 Bd6 Bg3 O-O Bd3 c5'],
  [6, 'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3 Nc6 O-O Bd6'],
  [12, 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6'],
  [6, 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7'],
  [7, 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5'],
  [5, 'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7 O-O O-O'],
  [4, 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6'],
  [8, 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 d6 Be2 O-O'],
  [5, 'd4 Nf6 Nf3 e6 Bf4 c5 e3 Nc6 c3 d5'],
  [4, 'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O'],
  [6, 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5'],
  [3, 'c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 Nf6'],
  [3, 'c4 Nf6 Nc3 e6 Nf3 d5 d4 Be7'],
  [5, 'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O'],
  [4, 'Nf3 Nf6 c4 g6 Nc3 Bg7 d4 O-O'],
  [2, 'b3 e5 Bb2 Nc6 e3 Nf6 Bb5 Bd6'],
  [2, 'f4 d5 Nf3 Nf6 e3 g6 Be2 Bg7'],
];

let botBook: Map<string, Map<string, number>> | null = null;

function loadBotBook(): Map<string, Map<string, number>> {
  if (botBook) return botBook;
  const book = new Map<string, Map<string, number>>();
  for (const [weight, line] of BOT_LINES) {
    const chess = new Chess();
    for (const san of line.split(' ')) {
      const key = hash8(positionKey(chess.fen()));
      const uci = toUci(chess.move(san));
      const moves = book.get(key) ?? new Map<string, number>();
      moves.set(uci, (moves.get(uci) ?? 0) + weight);
      book.set(key, moves);
    }
  }
  botBook = book;
  return book;
}

export function pickBookMove(fen: string, random: () => number): string | null {
  const moves = loadBotBook().get(hash8(positionKey(fen)));
  if (!moves) return null;
  let total = 0;
  for (const w of moves.values()) total += w;
  let roll = random() * total;
  for (const [uci, w] of moves) {
    roll -= w;
    if (roll <= 0) return uci;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Opening names (CC0 data from lichess-org/chess-openings)            */
/* ------------------------------------------------------------------ */

export interface OpeningName {
  eco: string;
  /** Arabic family name, or the English one when there is no common Arabic name. */
  ar: string;
  /** English variation name, shown left-to-right. */
  variation: string;
  en: string;
}

interface NamesDb {
  names: OpeningName[];
  index: Map<string, number>;
}

let namesDb: Promise<NamesDb> | null = null;

export function loadOpeningNames(): Promise<NamesDb> {
  namesDb ??= import('@/data/openings.json').then(({ default: data }) => {
    const names = data.names.map((row) => {
      const [eco, ar, family, variation] = row.split('|');
      return { eco, ar: ar || family, variation: variation ?? '', en: variation ? `${family}: ${variation}` : family };
    });
    const index = new Map<string, number>();
    for (let i = 0; i < data.packed.length; i += 11)
      index.set(data.packed.slice(i, i + 8), parseInt(data.packed.slice(i + 8, i + 11), 36));
    return { names, index };
  });
  return namesDb;
}

export function lookupOpening(dbase: NamesDb, fen: string): OpeningName | null {
  const at = dbase.index.get(hash8(positionKey(fen)));
  return at === undefined ? null : dbase.names[at];
}
