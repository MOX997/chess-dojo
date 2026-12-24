import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { clampCp, type Score } from '@/engine/evaluation';
import type { UciEngine } from '@/engine/uci';
import { hangingPieces, moveUci, turnOf } from '@/lib/chessUtils';
import { countMoves, ltr, pieceOn } from './arabic';
import { findTactic, MOTIF_AR } from './motifs';

export const GUARD_DEPTH = 10;
export const GUARD_DROP_CP = 200;
/** The whole check must finish inside two seconds, even on a slow phone. */
const GUARD_BUDGET_MS = 950;

export interface GuardVerdict {
  safe: boolean;
  /** Arabic warning. It names the danger, never the better move. */
  message: string;
  dropCp: number;
  square?: Square;
  piece?: PieceSymbol;
}

const SAFE: GuardVerdict = { safe: true, message: '', dropCp: 0 };

type Known = Score & { fen: string };

/**
 * Checks a move before it is committed: a quick engine search on both sides of the move,
 * plus a static look for hanging pieces.
 */
export async function checkMove(
  engine: UciEngine,
  fen: string,
  uci: string,
  known?: Known | null,
  signal?: AbortSignal,
): Promise<GuardVerdict> {
  const chess = new Chess(fen);
  const side = chess.turn();
  const move = moveUci(chess, uci);
  if (!move || chess.isCheckmate()) return SAFE;

  const limits = { depth: GUARD_DEPTH, movetime: GUARD_BUDGET_MS, signal };
  let before: Score | null = known && known.fen === fen ? known : null;
  if (!before) {
    const result = await engine.search({ fen, ...limits });
    if (signal?.aborted || result.stopped) return SAFE;
    before = result.lines[0] ?? null;
  }

  const fenAfter = chess.fen();
  let after: Score = { cp: 0, mate: null };
  let replyPv: string[] = [];
  let replyMate: number | null = null;
  if (!chess.isGameOver()) {
    if (signal?.aborted) return SAFE;
    const result = await engine.search({ fen: fenAfter, ...limits });
    if (signal?.aborted || result.stopped) return SAFE;
    const line = result.lines[0];
    if (!line) return SAFE;
    replyPv = line.pv;
    replyMate = line.mate;
    after = { cp: line.cp === null ? null : -line.cp, mate: line.mate === null ? null : -line.mate };
  }
  if (!before) return SAFE;

  if (replyMate !== null && replyMate > 0 && !(before.mate !== null && before.mate < 0)) {
    return {
      safe: false,
      dropCp: 1000,
      message: `انتبه! هذه النقلة تسمح للخصم بكش مات في ${countMoves(replyMate)}. افحص أمان ملكك أولًا.`,
    };
  }

  const missedMate = before.mate !== null && before.mate > 0 && !(after.mate !== null && after.mate > 0);
  const drop = clampCp(before) - clampCp(after);
  if (missedMate && (drop >= 100 || before.mate! <= 3)) {
    return { safe: false, dropCp: drop, message: 'انتبه! عندك كش مات في هذا الوضع. افحص كل الكشات مرة أخرى.' };
  }
  if (drop < GUARD_DROP_CP) return { ...SAFE, dropCp: Math.max(0, drop) };

  const loose = hangingPieces(fenAfter, side, 100);
  const hit = loose.find((l) => l.square === replyPv[0]?.slice(2, 4)) ?? loose.find((l) => l.type !== 'p');
  if (hit) {
    return {
      safe: false,
      dropCp: drop,
      square: hit.square,
      piece: hit.type,
      message: `انتبه! هذه النقلة تترك ${pieceOn(hit.type, hit.square)} بدون حماية كافية. افحص تهديد الخصم أولًا.`,
    };
  }
  const tactic = turnOf(fenAfter) !== side ? findTactic(fenAfter, replyPv, replyMate) : null;
  return {
    safe: false,
    dropCp: drop,
    message: tactic
      ? `انتبه! هذه النقلة تسمح بتكتيك قوي (${MOTIF_AR[tactic.motif]}). افحص تهديد الخصم أولًا.`
      : `انتبه! هذه النقلة تضعف وضعك بقوة. افحص رد الخصم الأقوى قبل ${ltr(move.san)}.`,
  };
}
