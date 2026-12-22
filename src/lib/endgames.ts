import type { Chess } from 'chess.js';
import raw from '@/data/endgames.json';
import { materialOf } from '@/coach/motifs';
import { db, type ProgressRecord } from '@/db/dojoDb';
import { other, parseBoard, type Color } from './chessUtils';
import { isDue, newCard, review, type SrsState } from './srs';

export type EndgameGoal = 'mate' | 'win' | 'draw';

export interface EndgamePosition {
  fen: string;
  side: Color;
  goal: EndgameGoal;
  note?: string;
}

export interface EndgameDrill {
  id: string;
  tier: 1 | 2 | 3;
  title: string;
  idea: string;
  steps: string[];
  trap: string;
  positions: EndgamePosition[];
}

export const ENDGAMES = raw as EndgameDrill[];

export const TIER_INFO: Record<1 | 2 | 3, { title: string; range: string }> = {
  1: { title: 'الأساس', range: 'حتى 1500' },
  2: { title: 'التقنية', range: '1500–2000' },
  3: { title: 'الإتقان', range: '2000–2500' },
};

export const GOAL_TEXT: Record<EndgameGoal, string> = {
  mate: 'المطلوب: كش مات',
  win: 'المطلوب: حوّل الأفضلية إلى فوز',
  draw: 'المطلوب: احفظ التعادل',
};

/** A drawn position counts as held after this many moves without losing anything. */
export const HOLD_MOVES = 20;

const hasMatingForce = (fen: string, color: Color): boolean => parseBoard(fen).some((p) => p?.color === color && (p.type === 'q' || p.type === 'r'));

/**
 * Decides whether a drill has met its goal. Called after every move; `null` means play on.
 * `startPlies` is zero because every drill begins from its own position.
 */
export function judgeEndgame(goal: EndgameGoal, chess: Chess, player: Color): { success: boolean; reason: string } | null {
  const fen = chess.fen();
  if (chess.isCheckmate()) {
    const playerWon = chess.turn() !== player;
    return playerWon ? { success: true, reason: 'كش مات!' } : { success: false, reason: 'وصل الخصم إلى المات.' };
  }
  if (chess.isGameOver()) {
    if (goal === 'draw') return { success: true, reason: 'تعادل محفوظ.' };
    return { success: false, reason: chess.isStalemate() ? 'خنقت الملك فضاع الفوز.' : 'انتهت بالتعادل وضاع الفوز.' };
  }
  const lead = materialOf(fen, player);
  // Judge only when the player is on move: anything still standing survived the opponent's reply.
  if (chess.turn() !== player) return null;
  if (goal === 'win' && lead >= 500 && hasMatingForce(fen, player)) return { success: true, reason: 'أفضلية حاسمة. الباقي تعرفه.' };
  if (goal === 'draw') {
    if (lead <= -500 && hasMatingForce(fen, other(player))) return { success: false, reason: 'رقّى الخصم بيدقه أو كسب مادة حاسمة.' };
    if (chess.history().length >= HOLD_MOVES * 2) return { success: true, reason: `صمدت ${HOLD_MOVES} نقلة. التعادل محفوظ.` };
  }
  if (goal !== 'draw' && lead <= 0 && !parseBoard(fen).some((p) => p?.color === player && p.type !== 'k')) {
    return { success: false, reason: 'لم تعد عندك قطع تكفي للفوز.' };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Progress                                                            */
/* ------------------------------------------------------------------ */

export const positionKeyOf = (drill: EndgameDrill, index: number): string => `endgame:${drill.id}:${index}`;

export interface EndgameStat {
  attempts: number;
  wins: number;
  scramble: boolean;
  srs?: SrsState | null;
}

export async function recordEndgame(key: string, success: boolean, scramble: boolean, now = Date.now()): Promise<void> {
  const old = await db.progressRecords.get(key);
  const data = (old?.data ?? {}) as Partial<EndgameStat>;
  const srs = review(data.srs ?? newCard(now), success ? (scramble ? 5 : 4) : 1, now);
  const row: ProgressRecord = {
    id: key,
    kind: 'endgame',
    at: now,
    updatedAt: now,
    ref: key,
    score: old?.score === 1 || success ? 1 : 0,
    data: {
      attempts: (data.attempts ?? 0) + 1,
      wins: (data.wins ?? 0) + (success ? 1 : 0),
      scramble: Boolean(data.scramble) || (success && scramble),
      srs,
    },
  };
  await db.progressRecords.put(row);
}

export async function endgameProgress(): Promise<Map<string, EndgameStat & { solved: boolean }>> {
  const rows = await db.progressRecords.where('kind').equals('endgame').toArray();
  return new Map(
    rows.map((r) => {
      const d = (r.data ?? {}) as Partial<EndgameStat>;
      return [r.id, { solved: r.score === 1, attempts: d.attempts ?? 0, wins: d.wins ?? 0, scramble: Boolean(d.scramble), srs: d.srs ?? null }];
    }),
  );
}

/** Positions that were practised before and whose spaced-repetition review is due today. */
export function dueEndgames(progress: ReadonlyMap<string, { solved: boolean; srs?: SrsState | null }>, now = Date.now()): { drill: EndgameDrill; index: number; key: string }[] {
  const due: { drill: EndgameDrill; index: number; key: string; dueAt: number }[] = [];
  for (const drill of ENDGAMES) {
    drill.positions.forEach((_, index) => {
      const key = positionKeyOf(drill, index);
      const stat = progress.get(key);
      if (stat?.srs && isDue(stat.srs, now)) due.push({ drill, index, key, dueAt: stat.srs.dueAt });
    });
  }
  return due.sort((a, b) => a.dueAt - b.dueAt).map(({ drill, index, key }) => ({ drill, index, key }));
}

/** Share of a tier's positions that were solved at least once, 0–1. */
export function tierCompletion(progress: ReadonlyMap<string, { solved: boolean }>, tier: 1 | 2 | 3): number {
  const keys = ENDGAMES.filter((d) => d.tier === tier).flatMap((d) => d.positions.map((_, i) => positionKeyOf(d, i)));
  return keys.length ? keys.filter((k) => progress.get(k)?.solved).length / keys.length : 0;
}
