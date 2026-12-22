import { Chess } from 'chess.js';
import { countNoun } from '@/coach/arabic';
import raw from '@/data/endgameDemos.json';
import { attackersOf, moveUci, onBoard, other, parseBoard, squareName, type Color } from './chessUtils';
import type { EndgameDrill } from './endgames';

/** One correct way to play every position, found by the engine: UCI moves by "drill:index". */
const LINES = raw as Record<string, string>;

export interface EndgameDemo {
  fens: string[];
  moves: { from: string; to: string; san: string }[];
}

export function endgameDemo(drill: Pick<EndgameDrill, 'id' | 'positions'>, index: number): EndgameDemo | null {
  const line = LINES[`${drill.id}:${index}`];
  const position = drill.positions[index];
  if (!line || !position) return null;
  const chess = new Chess(position.fen);
  const demo: EndgameDemo = { fens: [position.fen], moves: [] };
  for (const uci of line.split(' ')) {
    const m = moveUci(chess, uci);
    if (!m) break;
    demo.moves.push({ from: m.from, to: m.to, san: m.san });
    demo.fens.push(chess.fen());
  }
  return demo;
}

/** Every square the king of `color` can still walk to: the cage that a mating technique makes smaller. */
export function kingCage(fen: string, color: Color): string[] {
  const board = parseBoard(fen);
  const start = board.findIndex((p) => p?.type === 'k' && p.color === color);
  if (start < 0) return [];
  // Without the king, so that a rook still guards the squares behind him.
  const open = board.map((p, i) => (i === start ? null : p));
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const at = queue.pop()!;
    for (let dr = -1; dr <= 1; dr++)
      for (let df = -1; df <= 1; df++) {
        const [r, f] = [(at >> 3) + dr, (at % 8) + df];
        if (!onBoard(r, f)) continue;
        const next = r * 8 + f;
        // Pieces are walls: a loose rook is about to move, not to be taken.
        if (seen.has(next) || open[next] || attackersOf(open, next, other(color)).length) continue;
        seen.add(next);
        queue.push(next);
      }
  }
  return [...seen].map(squareName);
}

/** Kings face to face with one square between them, and the other side has to move. */
function hasOpposition(fen: string, player: Color): boolean {
  if (new Chess(fen).turn() === player) return false;
  const kings = parseBoard(fen).flatMap((p, i) => (p?.type === 'k' ? [i] : []));
  const rows = Math.abs((kings[0] >> 3) - (kings[1] >> 3));
  const files = Math.abs((kings[0] % 8) - (kings[1] % 8));
  return (rows === 2 && files === 0) || (rows === 0 && files === 2);
}

const onlyPawns = (fen: string): boolean => !/[nbrq]/i.test(fen.split(' ')[0]);

/** One sentence about the position after `ply` moves of a demo; empty when the board says it all. */
export function demoCaption(demo: EndgameDemo, ply: number, player: Color, goal: 'mate' | 'win' | 'draw'): string {
  if (ply === 0) return '';
  const fen = demo.fens[ply];
  const last = demo.moves[ply - 1];
  if (last.san.endsWith('#')) return 'كش مات.';
  const mine = new Chess(fen).turn() !== player;
  if (last.san.includes('=')) return mine ? 'رقّى البيدق.' : 'رقّى الخصم أيضًا.';
  if (goal === 'mate') return `ملكه محبوس في ${countNoun(kingCage(fen, other(player)).length, 'مربع واحد', 'مربعين', 'مربعات', 'مربعًا')}.`;
  if (mine && onlyPawns(fen) && hasOpposition(fen, player)) return 'أخذت المواجهة: ملكه لا يستطيع أن يتقدم.';
  return '';
}
