import type { Color } from '@/lib/chessUtils';

/** An engine verdict. The point of view (White or side to move) is stated where it is used. */
export interface Score {
  cp: number | null;
  mate: number | null;
}

/** A verdict on a position from White's side. `over` marks finished games. */
export interface PositionEval extends Score {
  over?: 'mate' | 'draw';
}

const negate = (n: number | null): number | null => (n === null ? null : n === 0 ? 0 : -n);

export const flipScore = <T extends Score>(s: T): T => ({ ...s, cp: negate(s.cp), mate: negate(s.mate) });

/** Side-to-move score to White's view, or the reverse: the operation is its own inverse. */
export const toWhite = <T extends Score>(s: T, turn: Color): T => (turn === 'w' ? s : flipScore(s));

/** Expected score in percent, 0–100, for the side the score belongs to. */
export function winPct(s: Score): number {
  if (s.mate !== null) return s.mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * (s.cp ?? 0))) - 1);
}

/** Centipawns with mates folded into the cap, for arithmetic and graphs. */
export function clampCp(s: Score, cap = 1000): number {
  if (s.mate !== null) return s.mate > 0 ? cap : -cap;
  return Math.max(-cap, Math.min(cap, s.cp ?? 0));
}

/** "+1.3", "-0.4", "M3", "-M2". */
export function formatScore(s: PositionEval): string {
  if (s.over === 'mate') return s.mate !== null && s.mate > 0 ? '1-0' : '0-1';
  if (s.over === 'draw') return '½-½';
  if (s.mate !== null) return s.mate > 0 ? `M${s.mate}` : `-M${-s.mate}`;
  const pawns = (s.cp ?? 0) / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : '-'}${Math.abs(pawns).toFixed(1)}`;
}

/** Accuracy of one move from the win chance it gave away (0–100). */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  if (winAfter >= winBefore) return 100;
  const raw = 103.1668 * Math.exp(-0.04354 * (winBefore - winAfter)) - 3.1669;
  return Math.max(0, Math.min(100, raw + 1));
}
