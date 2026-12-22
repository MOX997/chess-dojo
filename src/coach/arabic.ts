import type { PieceSymbol } from 'chess.js';

/**
 * Small grammar helpers. Chess notation is wrapped in {{...}} so the UI can render it
 * left-to-right inside Arabic sentences (see components/coach/CoachText.tsx).
 */
interface PieceName {
  the: string;
  bare: string;
  feminine: boolean;
}

export const PIECE_AR: Record<PieceSymbol, PieceName> = {
  p: { the: 'البيدق', bare: 'بيدق', feminine: false },
  n: { the: 'الحصان', bare: 'حصان', feminine: false },
  b: { the: 'الفيل', bare: 'فيل', feminine: false },
  r: { the: 'القلعة', bare: 'قلعة', feminine: true },
  q: { the: 'الوزير', bare: 'وزير', feminine: false },
  k: { the: 'الملك', bare: 'ملك', feminine: false },
};

/** Chooses the masculine or feminine form that agrees with the piece. */
export const agree = (piece: PieceSymbol, masculine: string, feminine: string): string =>
  PIECE_AR[piece].feminine ? feminine : masculine;

export const ltr = (notation: string): string => `{{${notation}}}`;

/** "الملك والقلعة" */
export const joinAnd = (items: readonly string[]): string => items.join(' و');

export const pieceOn = (piece: PieceSymbol, square: string): string => `${PIECE_AR[piece].the} على ${ltr(square)}`;

/** Removes the notation markers for plain-text uses (LLM prompts, screen readers). */
export const plain = (text: string): string => text.replace(/\{\{(.+?)\}\}/g, '$1');

/** For plain strings such as titles: drops the markers but keeps each notation left-to-right. */
export const isolated = (text: string): string => text.replace(/\{\{(.+?)\}\}/g, '\u2066$1\u2069');

/** Arabic counted nouns: نقلة واحدة، نقلتان، 3 نقلات، 11 نقلة. */
export function countMoves(n: number): string {
  if (n === 1) return 'نقلة واحدة';
  if (n === 2) return 'نقلتين';
  if (n <= 10) return `${n} نقلات`;
  return `${n} نقلة`;
}

export function countNoun(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 0) return `لا ${one}`;
  if (n === 1) return one;
  if (n === 2) return two;
  const rest = n % 100;
  if (rest >= 3 && rest <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}
