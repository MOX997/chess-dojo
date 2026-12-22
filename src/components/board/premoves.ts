import type { PieceSymbol, Square } from 'chess.js';
import { parseBoard, squareIndex, type Board } from '@/lib/chessUtils';

export interface Premove {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
}

function placement(board: Board): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = board[r * 8 + f];
      if (!p) {
        empty++;
        continue;
      }
      if (empty) row += empty;
      empty = 0;
      row += p.color === 'w' ? p.type.toUpperCase() : p.type;
    }
    rows.push(row + (empty || ''));
  }
  return rows.join('/');
}

/** Shows queued moves as if they had been played, without checking whether they are legal yet. */
export function applyPremoves(fen: string, queue: readonly Premove[]): string {
  const board = parseBoard(fen);
  for (const move of queue) {
    const from = squareIndex(move.from);
    const to = squareIndex(move.to);
    const piece = board[from];
    if (!piece) continue;
    board[from] = null;
    board[to] = move.promotion ? { ...piece, type: move.promotion } : piece;
    if (piece.type === 'k' && Math.abs(from - to) === 2 && from >> 3 === to >> 3) {
      const row = (from >> 3) * 8;
      const [corner, landing] = to > from ? [row + 7, row + 5] : [row, row + 3];
      board[landing] = board[corner];
      board[corner] = null;
    }
  }
  return `${placement(board)} ${fen.split(' ').slice(1).join(' ')}`;
}
