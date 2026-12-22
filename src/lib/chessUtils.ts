import type { Key } from '@lichess-org/chessground/types';
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

export type { Color, Move, PieceSymbol, Square };
export type Side = 'white' | 'black';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const sideOf = (c: Color): Side => (c === 'w' ? 'white' : 'black');
export const colorOf = (s: Side): Color => (s === 'white' ? 'w' : 'b');
export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
export const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'b' : 'w');
export const startMoveNumber = (fen?: string): number => {
  const n = Number(fen?.split(' ')[5]);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
};
export const moveNumberAt = (startFen: string | undefined, ply: number): number => {
  const offset = turnOf(startFen ?? START_FEN) === 'b' ? 1 : 0;
  return startMoveNumber(startFen) + Math.floor((ply - 1 + offset) / 2);
};

export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 100, n: 300, b: 310, r: 500, q: 900, k: 10_000 };

export interface UciMove {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
}

export function parseUci(uci: string): UciMove {
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    promotion: uci.length > 4 ? (uci[4] as PieceSymbol) : undefined,
  };
}

export const toUci = (m: { from: string; to: string; promotion?: string }): string => `${m.from}${m.to}${m.promotion ?? ''}`;

/** chess.js throws on illegal moves; the UI prefers null. */
export function tryMove(chess: Chess, move: string | UciMove): Move | null {
  try {
    return chess.move(move);
  } catch {
    return null;
  }
}

export function moveUci(chess: Chess, uci: string): Move | null {
  return tryMove(chess, parseUci(uci));
}

export function fenAfter(fen: string, uci: string): string | null {
  const chess = new Chess(fen);
  return moveUci(chess, uci) ? chess.fen() : null;
}

export function uciToSan(fen: string, uci: string): string {
  const move = moveUci(new Chess(fen), uci);
  return move ? move.san : uci;
}

/** Converts an engine line to SAN and stops quietly at the first illegal move. */
export function pvToSan(fen: string, pv: readonly string[], max = 12): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv.slice(0, max)) {
    const move = moveUci(chess, uci);
    if (!move) break;
    out.push(move.san);
  }
  return out;
}

/** "12. Nf3 d5 13. Bb5" from a FEN and a list of SAN moves. */
export function numberedLine(fen: string, sans: readonly string[]): string {
  const parts = fen.split(' ');
  let n = Number(parts[5] ?? 1);
  let white = parts[1] !== 'b';
  const out: string[] = [];
  sans.forEach((san, i) => {
    if (white) out.push(`${n}. ${san}`);
    else out.push(i === 0 ? `${n}... ${san}` : san);
    if (!white) n++;
    white = !white;
  });
  return out.join(' ');
}

export function legalDests(chess: Chess): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>();
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from as Key);
    if (list) {
      if (!list.includes(m.to as Key)) list.push(m.to as Key);
    } else dests.set(m.from as Key, [m.to as Key]);
  }
  return dests;
}

export function isPromotionMove(chess: Chess, from: Square, to: Square): boolean {
  const piece = chess.get(from);
  return piece?.type === 'p' && (to[1] === '8' || to[1] === '1');
}

export function kingSquare(fen: string, color: Color): Square | null {
  const board = parseBoard(fen);
  const index = board.findIndex((p) => p?.type === 'k' && p.color === color);
  return index < 0 ? null : squareName(index);
}

/** Same position with the other side to move, used to ask "what is threatened?". */
export function flipTurn(fen: string): string {
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  return parts.join(' ');
}

/* ------------------------------------------------------------------ */
/* A tiny array board for attack maps and exchanges                    */
/* ------------------------------------------------------------------ */

export interface BoardPiece {
  type: PieceSymbol;
  color: Color;
}
export type Board = (BoardPiece | null)[];

/** Index 0 is a8 and 63 is h1, the order in which FEN lists squares. */
export function parseBoard(fen: string): Board {
  const board: Board = [];
  for (const ch of fen.split(' ')[0]) {
    if (ch === '/') continue;
    const n = Number(ch);
    if (n) for (let i = 0; i < n; i++) board.push(null);
    else board.push({ type: ch.toLowerCase() as PieceSymbol, color: ch === ch.toUpperCase() ? 'w' : 'b' });
  }
  return board;
}

export const squareIndex = (sq: string): number => (8 - Number(sq[1])) * 8 + (sq.charCodeAt(0) - 97);
export const squareName = (i: number): Square => (String.fromCharCode(97 + (i % 8)) + (8 - (i >> 3))) as Square;

const DIAGONAL = [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const;
const STRAIGHT = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]] as const;
const ALL_DIRS = [...DIAGONAL, ...STRAIGHT] as const;

export const raysFor = (type: PieceSymbol): readonly (readonly [number, number])[] =>
  type === 'b' ? DIAGONAL : type === 'r' ? STRAIGHT : type === 'q' ? ALL_DIRS : [];

export const onBoard = (r: number, f: number): boolean => r >= 0 && r < 8 && f >= 0 && f < 8;

/** Indices of every `color` piece that attacks square `i` (pins are ignored). */
export function attackersOf(board: Board, i: number, color: Color): number[] {
  const r = i >> 3;
  const f = i % 8;
  const out: number[] = [];
  const pawnRow = color === 'w' ? r + 1 : r - 1;
  for (const df of [-1, 1]) {
    if (!onBoard(pawnRow, f + df)) continue;
    const p = board[pawnRow * 8 + f + df];
    if (p && p.color === color && p.type === 'p') out.push(pawnRow * 8 + f + df);
  }
  for (const [dr, df] of KNIGHT) {
    if (!onBoard(r + dr, f + df)) continue;
    const j = (r + dr) * 8 + f + df;
    const p = board[j];
    if (p && p.color === color && p.type === 'n') out.push(j);
  }
  for (const [dr, df] of ALL_DIRS) {
    const diagonal = dr !== 0 && df !== 0;
    let rr = r + dr;
    let ff = f + df;
    let step = 1;
    while (onBoard(rr, ff)) {
      const j = rr * 8 + ff;
      const p = board[j];
      if (p) {
        if (p.color === color) {
          if (p.type === 'q' || p.type === (diagonal ? 'b' : 'r') || (p.type === 'k' && step === 1)) out.push(j);
        }
        break;
      }
      rr += dr;
      ff += df;
      step++;
    }
  }
  return out;
}

/** Squares attacked by the piece standing on index `i`. */
export function attacksFrom(board: Board, i: number): number[] {
  const piece = board[i];
  if (!piece) return [];
  const r = i >> 3;
  const f = i % 8;
  const out: number[] = [];
  if (piece.type === 'p') {
    const dr = piece.color === 'w' ? -1 : 1;
    for (const df of [-1, 1]) if (onBoard(r + dr, f + df)) out.push((r + dr) * 8 + f + df);
    return out;
  }
  if (piece.type === 'n' || piece.type === 'k') {
    for (const [dr, df] of piece.type === 'n' ? KNIGHT : ALL_DIRS)
      if (onBoard(r + dr, f + df)) out.push((r + dr) * 8 + f + df);
    return out;
  }
  for (const [dr, df] of raysFor(piece.type)) {
    let rr = r + dr;
    let ff = f + df;
    while (onBoard(rr, ff)) {
      out.push(rr * 8 + ff);
      if (board[rr * 8 + ff]) break;
      rr += dr;
      ff += df;
    }
  }
  return out;
}

/** Static exchange evaluation: centipawns won by capturing on `to` with the piece on `from`. */
export function see(source: Board, from: number, to: number): number {
  const board = source.slice();
  const first = board[from];
  if (!first) return 0;
  const gain = [board[to] ? PIECE_VALUE[board[to]!.type] : 0];
  let onSquare = PIECE_VALUE[first.type];
  let side: Color = other(first.color);
  board[to] = first;
  board[from] = null;
  let depth = 0;
  for (;;) {
    const attackers = attackersOf(board, to, side);
    if (!attackers.length) break;
    let pick = attackers[0];
    for (const a of attackers) if (PIECE_VALUE[board[a]!.type] < PIECE_VALUE[board[pick]!.type]) pick = a;
    const attacker = board[pick]!;
    if (attacker.type === 'k') {
      board[pick] = null;
      const guarded = attackersOf(board, to, other(side)).length > 0;
      board[pick] = attacker;
      if (guarded) break;
    }
    depth++;
    gain[depth] = onSquare - gain[depth - 1];
    onSquare = PIECE_VALUE[attacker.type];
    board[to] = attacker;
    board[pick] = null;
    side = other(side);
  }
  while (depth > 0) {
    gain[depth - 1] = -Math.max(-gain[depth - 1], gain[depth]);
    depth--;
  }
  return gain[0];
}

export interface LoosePiece {
  square: Square;
  type: PieceSymbol;
  color: Color;
  /** Centipawns the opponent nets by taking it. */
  loss: number;
  /** The capture that wins it. */
  by: { from: Square; to: Square };
  defended: boolean;
}

/** Pieces of `color` that the opponent could win material by capturing right now. */
export function hangingPieces(fen: string, color: Color, minLoss = 100): LoosePiece[] {
  const board = parseBoard(fen);
  const attackerFen = turnOf(fen) === color ? flipTurn(fen) : fen;
  let captures: Move[];
  try {
    const chess = new Chess(attackerFen, { skipValidation: true });
    captures = chess.moves({ verbose: true }).filter((m) => m.captured && m.captured !== 'k');
  } catch {
    return [];
  }
  const best = new Map<Square, LoosePiece>();
  for (const m of captures) {
    const loss = m.isEnPassant() ? 0 : see(board, squareIndex(m.from), squareIndex(m.to));
    if (loss < minLoss) continue;
    const known = best.get(m.to);
    if (!known || loss > known.loss)
      best.set(m.to, {
        square: m.to,
        type: m.captured!,
        color,
        loss,
        by: { from: m.from, to: m.to },
        defended: attackersOf(board, squareIndex(m.to), color).length > 0,
      });
  }
  return [...best.values()].sort((a, b) => b.loss - a.loss);
}

/* ------------------------------------------------------------------ */
/* Material and phase                                                  */
/* ------------------------------------------------------------------ */

const START_COUNT: Record<Exclude<PieceSymbol, 'k'>, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const POINTS: Record<Exclude<PieceSymbol, 'k'>, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/** Captured pieces per side, plus the material lead in points from White's view. */
export function materialSummary(fen: string): { lostByWhite: PieceSymbol[]; lostByBlack: PieceSymbol[]; lead: number } {
  const count = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const p of parseBoard(fen)) if (p && p.type !== 'k') count[p.color][p.type]++;
  const lost = (c: Color): PieceSymbol[] => {
    const out: PieceSymbol[] = [];
    for (const t of ['p', 'n', 'b', 'r', 'q'] as const)
      for (let i = count[c][t]; i < START_COUNT[t]; i++) out.push(t);
    return out;
  };
  let lead = 0;
  for (const t of ['p', 'n', 'b', 'r', 'q'] as const) lead += (count.w[t] - count.b[t]) * POINTS[t];
  return { lostByWhite: lost('w'), lostByBlack: lost('b'), lead };
}

export type Phase = 'opening' | 'middlegame' | 'endgame';

/** Phase from the pieces left on the board and how far development has gone. */
export function phaseOf(fen: string, ply: number): Phase {
  const board = parseBoard(fen);
  let heavy = 0;
  let undeveloped = 0;
  board.forEach((p, i) => {
    if (!p || p.type === 'p' || p.type === 'k') return;
    heavy += p.type === 'q' ? 9 : p.type === 'r' ? 5 : 3;
    const rank = 8 - (i >> 3);
    if ((p.type === 'n' || p.type === 'b') && rank === (p.color === 'w' ? 1 : 8)) undeveloped++;
  });
  if (heavy <= 26) return 'endgame';
  if (ply <= 12) return 'opening';
  if (ply <= 24 && undeveloped >= 3) return 'opening';
  return 'middlegame';
}

export function isValidFen(fen: string): boolean {
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

export type GameEnd = 'checkmate' | 'stalemate' | 'repetition' | 'fifty' | 'material';

export function naturalEnd(chess: Chess): GameEnd | null {
  if (chess.isCheckmate()) return 'checkmate';
  if (chess.isStalemate()) return 'stalemate';
  if (chess.isInsufficientMaterial()) return 'material';
  if (chess.isThreefoldRepetition()) return 'repetition';
  if (chess.isDrawByFiftyMoves()) return 'fifty';
  return null;
}

/** On time-out the game is drawn when the side that still has time cannot possibly mate. */
export function canPossiblyMate(fen: string, color: Color): boolean {
  let minors = 0;
  for (const p of parseBoard(fen)) {
    if (!p || p.color !== color || p.type === 'k') continue;
    if (p.type === 'p' || p.type === 'r' || p.type === 'q') return true;
    minors++;
  }
  return minors >= 2;
}

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
