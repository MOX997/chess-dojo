/**
 * The pawn's own career. A rank rewards time really trained, not talent, so everyone moves up:
 * the rating says how strong the play is, the rank says how much work stands behind it.
 */
import type { Role } from '@/components/board/pieceSet';

export interface Rank {
  piece: Role;
  name: string;
  /** Training hours where the rank begins. */
  hours: number;
}

export const RANKS: readonly Rank[] = [
  { piece: 'pawn', name: 'بيدق', hours: 0 },
  { piece: 'knight', name: 'حصان', hours: 2 },
  { piece: 'bishop', name: 'فيل', hours: 8 },
  { piece: 'rook', name: 'قلعة', hours: 20 },
  { piece: 'queen', name: 'وزير', hours: 45 },
  { piece: 'king', name: 'ملك', hours: 90 },
];

export interface RankState {
  index: number;
  rank: Rank;
  next: Rank | null;
  /** 0–1 towards the next rank; 1 at the top. */
  progress: number;
  /** Seconds still missing, 0 at the top. */
  left: number;
}

export function rankFor(seconds: number): RankState {
  let index = 0;
  while (index + 1 < RANKS.length && seconds >= RANKS[index + 1].hours * 3600) index++;
  const rank = RANKS[index];
  const next = RANKS[index + 1] ?? null;
  if (!next) return { index, rank, next, progress: 1, left: 0 };
  const from = rank.hours * 3600;
  const to = next.hours * 3600;
  return { index, rank, next, progress: Math.max(0, Math.min(1, (seconds - from) / (to - from))), left: Math.max(0, to - seconds) };
}

/** "3 ساعات و20 دقيقة", rounded up so it never promises less than is needed. */
export function trainingTime(seconds: number): string {
  const total = Math.ceil(seconds / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const hours = h === 0 ? '' : h === 1 ? 'ساعة' : h === 2 ? 'ساعتان' : h <= 10 ? `${h} ساعات` : `${h} ساعة`;
  const minutes = m === 0 ? '' : m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتان' : m <= 10 ? `${m} دقائق` : `${m} دقيقة`;
  return [hours, minutes].filter(Boolean).join(' و') || 'أقل من دقيقة';
}
