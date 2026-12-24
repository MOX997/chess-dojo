import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  attackersOf,
  attacksFrom,
  moveUci,
  onBoard,
  other,
  parseBoard,
  parseUci,
  PIECE_VALUE,
  raysFor,
  see,
  squareIndex,
  squareName,
  turnOf,
  type Board,
  type Color,
  type Move,
} from '@/lib/chessUtils';

export const TACTIC_MOTIFS = [
  'fork',
  'pin',
  'skewer',
  'discoveredAttack',
  'backRankMate',
  'mateIn1',
  'mateIn2',
  'mateIn3',
  'hangingPiece',
  'deflection',
  'trappedPiece',
  'endgameTactic',
] as const;
export type TacticMotif = (typeof TACTIC_MOTIFS)[number];

/** Reasons that are not tactics but still explain a mistake. */
export type Motif = TacticMotif | 'mate' | 'kingSafety' | 'development' | 'earlyQueen' | 'opposition' | 'passedPawn' | 'threat' | 'positional';

export const MOTIF_AR: Record<Motif, string> = {
  fork: 'الشوكة',
  pin: 'التثبيت',
  skewer: 'السيخ',
  discoveredAttack: 'الهجوم المكشوف',
  backRankMate: 'مات الصف الأخير',
  mateIn1: 'مات في 1',
  mateIn2: 'مات في 2',
  mateIn3: 'مات في 3',
  hangingPiece: 'قطعة معلّقة',
  deflection: 'إبعاد المدافع',
  trappedPiece: 'قطعة محبوسة',
  endgameTactic: 'تكتيك النهايات',
  mate: 'هجوم المات',
  kingSafety: 'أمان الملك',
  development: 'تطوير القطع',
  earlyQueen: 'خروج الوزير مبكرًا',
  opposition: 'المواجهة',
  passedPawn: 'البيدق الحر',
  threat: 'الرد على التهديد',
  positional: 'فهم الوضع',
};

/** One line that teaches the idea without giving away any particular move. */
export const MOTIF_HINT: Record<Motif, string> = {
  fork: 'ابحث عن نقلة واحدة تهاجم هدفين في نفس الوقت.',
  pin: 'قطعة للخصم لا تتحرك بحرية لأن خلفها قطعة أهم. كيف تستغل ذلك؟',
  skewer: 'قطعتان ثمينتان للخصم على خط واحد. هاجم الأمامية لتكسب الخلفية.',
  discoveredAttack: 'حرّك قطعة لتفتح الخط أمام قطعة أخرى خلفها.',
  backRankMate: 'انظر إلى الصف الأخير: هل للملك مخرج؟',
  mateIn1: 'ملك الخصم محاصر. افحص كل الكشات واحدة واحدة.',
  mateIn2: 'ابدأ بالنقلات الإجبارية: كش، ثم أخذ، ثم تهديد مباشر.',
  mateIn3: 'ملك الخصم في خطر. احسب سلسلة نقلات إجبارية لا تترك له اختيارًا.',
  hangingPiece: 'إحدى قطع الخصم بلا حماية كافية. ابحث عنها قبل أي شيء.',
  deflection: 'مدافع واحد يقوم بمهمتين. أجبره على ترك إحداهما.',
  trappedPiece: 'إحدى قطع الخصم مربعاتها قليلة. هل يمكن حبسها؟',
  endgameTactic: 'في النهايات تحسم النقلة الواحدة. احسب سباق البيادق ونشاط الملك.',
  mate: 'ملك الخصم مكشوف. افحص كل الكشات أولًا.',
  kingSafety: 'قبل أن تهاجم اسأل: هل ملكي آمن؟ ما الذي يهدده الخصم الآن؟',
  development: 'أي قطعة لم تشارك في اللعب حتى الآن؟ أعطها دورًا.',
  earlyQueen: 'الوزير هدف سهل في الافتتاح. طوّر القطع الخفيفة أولًا.',
  opposition: 'فكّر في المربعات بين الملكين: من عليه الدور ومن يملك المواجهة؟',
  passedPawn: 'البيدق الحر يحتاج إلى دعم الملك أو القلعة قبل أن يتقدم.',
  threat: 'قطعتك مهددة. قارن ثلاثة حلول قبل أن تلعب: تهرب، أو تحمي، أو تهدد ما هو أغلى.',
  positional: 'ما أضعف قطعة عندك؟ ابحث عن نقلة تحسّنها أو توقف خطة الخصم.',
};

/** The lesson to take away, for puzzles whose exact mechanism cannot be put into one clause. */
export const MOTIF_LESSON: Record<TacticMotif, string> = {
  fork: 'قطعة واحدة تهاجم هدفين معًا، والخصم ينقذ واحدًا فقط.',
  pin: 'القطعة المثبتة لا تدافع ولا تهرب، فهاجمها مرة ثانية.',
  skewer: 'القطعة الأهم تهرب من الخط، فتسقط التي خلفها.',
  discoveredAttack: 'نقلة واحدة تفتح خط قطعة أخرى، فيواجه الخصم تهديدين معًا.',
  backRankMate: 'الملك بلا مخرج على صفه الأخير، فأي قلعة أو وزير يدخل يحسم المباراة.',
  mateIn1: 'افحص كل الكشات أولًا، حتى التي تبدو غريبة.',
  mateIn2: 'ابدأ بالنقلة التي تترك للملك أقل عدد من الردود.',
  mateIn3: 'كل نقلة إجبارية: كش أو تهديد لا يمكن تجاهله.',
  hangingPiece: 'عُدّ المهاجمين والمدافعين على كل قطعة قبل أن تتحرك.',
  deflection: 'أجبر القطعة الحارسة على ترك مكانها، ثم خذ ما كانت تحميه.',
  trappedPiece: 'اسحب المربعات الآمنة من القطعة أولًا، ثم هاجمها.',
  endgameTactic: 'في النهاية نقلة دقيقة واحدة تحسم الترقية، فاحسب حتى آخر الخط.',
};

export const isTacticMotif = (m: string): m is TacticMotif => (TACTIC_MOTIFS as readonly string[]).includes(m);

export interface Target {
  square: Square;
  type: PieceSymbol;
}

export interface Tactic {
  motif: Motif;
  /** The move that carries the idea. */
  uci: string;
  san: string;
  piece: PieceSymbol;
  to: Square;
  targets: Target[];
  /** For pins, skewers and discoveries: the line piece doing the work. */
  through?: Target;
  mateIn?: number;
}

const target = (board: Board, i: number): Target => ({ square: squareName(i), type: board[i]!.type });

export function materialOf(fen: string, color: Color): number {
  let sum = 0;
  for (const p of parseBoard(fen)) if (p && p.type !== 'k') sum += p.color === color ? PIECE_VALUE[p.type] : -PIECE_VALUE[p.type];
  return sum;
}

/** What our own last move wins for certain, before the opponent has answered it. */
function banked(before: Board, move: Move, enemy: Color): number {
  let sum = move.captured ? Math.max(0, see(before, squareIndex(move.from), squareIndex(move.to))) : 0;
  if (move.promotion && attackersOf(parseBoard(move.after), squareIndex(move.to), enemy).length === 0) sum += PIECE_VALUE[move.promotion] - PIECE_VALUE.p;
  return sum;
}

/**
 * Material won by the side to move along a line. The balance is read when it is our turn again,
 * so an open exchange is not counted as profit; a line that stops on our move adds what is safe.
 */
export function materialGain(fen: string, pv: readonly string[], plies = 6): number {
  const side = turnOf(fen);
  const chess = new Chess(fen);
  const start = materialOf(fen, side);
  let gain = 0;
  let open = 0;
  for (const [i, uci] of pv.slice(0, plies).entries()) {
    const board = parseBoard(chess.fen());
    const move = moveUci(chess, uci);
    if (!move) break;
    if (i % 2 === 0) open = banked(board, move, other(side));
    else {
      gain = materialOf(chess.fen(), side) - start;
      open = 0;
    }
  }
  return chess.isGameOver() ? materialOf(chess.fen(), side) - start : gain + open;
}

/** Can the enemy take the piece on `i` without losing material? */
function isCapturable(board: Board, i: number, enemy: Color): boolean {
  return attackersOf(board, i, enemy).some((a) => see(board, a, i) >= 0);
}

function forkTargets(board: Board, i: number): Target[] {
  const piece = board[i]!;
  const out: Target[] = [];
  for (const j of attacksFrom(board, i)) {
    const p = board[j];
    if (!p || p.color === piece.color) continue;
    if (p.type === 'k') out.push(target(board, j));
    else if (p.type === 'p') continue;
    else if (PIECE_VALUE[p.type] > PIECE_VALUE[piece.type] + 50) out.push(target(board, j));
    else if (attackersOf(board, j, p.color).length === 0) out.push(target(board, j));
  }
  return out.sort((a, b) => PIECE_VALUE[b.type] - PIECE_VALUE[a.type]);
}

interface LineTactic {
  kind: 'pin' | 'skewer';
  slider: number;
  front: number;
  back: number;
}

/** Every pin and skewer that `color`'s bishops, rooks and queens hold right now. */
function lineTactics(board: Board, color: Color): LineTactic[] {
  const out: LineTactic[] = [];
  board.forEach((p, i) => {
    if (!p || p.color !== color) return;
    for (const [dr, df] of raysFor(p.type)) {
      let r = (i >> 3) + dr;
      let f = (i % 8) + df;
      const hits: number[] = [];
      while (onBoard(r, f) && hits.length < 2) {
        const j = r * 8 + f;
        if (board[j]) {
          if (board[j]!.color === color) break;
          hits.push(j);
        }
        r += dr;
        f += df;
      }
      if (hits.length < 2) continue;
      const front = board[hits[0]]!;
      const back = board[hits[1]]!;
      if (front.type === 'p' || back.type === 'p') continue;
      const vf = PIECE_VALUE[front.type];
      const vb = PIECE_VALUE[back.type];
      if (vb > vf + 150 && vb > PIECE_VALUE[p.type] - 50) out.push({ kind: 'pin', slider: i, front: hits[0], back: hits[1] });
      else if (vf >= vb && vf > PIECE_VALUE[p.type] + 100 && (vb > PIECE_VALUE[p.type] + 100 || attackersOf(board, hits[1], back.color).length === 0))
        out.push({ kind: 'skewer', slider: i, front: hits[0], back: hits[1] });
    }
  });
  return out;
}

const sameLine = (a: LineTactic, b: LineTactic): boolean => a.kind === b.kind && a.front === b.front && a.back === b.back;

/** Number of moves until mate when `pv` really ends in mate for the side to move, otherwise null. */
export function mateDistance(fen: string, pv: readonly string[]): number | null {
  const chess = new Chess(fen);
  for (let i = 0; i < pv.length; i++) {
    if (!moveUci(chess, pv[i])) return null;
    if (chess.isCheckmate()) return i % 2 === 0 ? i / 2 + 1 : null;
  }
  return null;
}

function isBackRankMate(fen: string): boolean {
  const chess = new Chess(fen);
  if (!chess.isCheckmate()) return false;
  const loser = chess.turn();
  const board = parseBoard(fen);
  const king = board.findIndex((p) => p?.type === 'k' && p.color === loser);
  const homeRow = loser === 'w' ? 7 : 0;
  if (king >> 3 !== homeRow) return false;
  const checkers = attackersOf(board, king, other(loser));
  const alongRank = checkers.some((c) => c >> 3 === homeRow && (board[c]!.type === 'r' || board[c]!.type === 'q'));
  if (!alongRank) return false;
  const front = homeRow + (loser === 'w' ? -1 : 1);
  let walls = 0;
  for (const df of [-1, 0, 1]) {
    const f = (king % 8) + df;
    if (f >= 0 && f < 8 && board[front * 8 + f]?.color === loser) walls++;
  }
  return walls >= 1;
}

/**
 * Names the tactical idea behind the first move of an engine line.
 * `mate` is the engine's mate score for the side to move, if any.
 */
export function findTactic(fen: string, pv: readonly string[], mate: number | null = null): Tactic | null {
  if (!pv.length) return null;
  const chess = new Chess(fen);
  const side = chess.turn();
  const enemy = other(side);
  const before = parseBoard(fen);
  const first = moveUci(chess, pv[0]);
  if (!first) return null;
  const fenNow = chess.fen();
  const after = parseBoard(fenNow);
  const at = squareIndex(first.to);
  const base = { uci: pv[0], san: first.san, piece: first.piece, to: first.to };

  /* Mates first. */
  const distance = mateDistance(fen, pv) ?? (mate !== null && mate > 0 ? mate : null);
  if (distance !== null) {
    const end = new Chess(fen);
    for (const uci of pv) if (!moveUci(end, uci)) break;
    if (isBackRankMate(end.fen())) return { ...base, motif: 'backRankMate', targets: [], mateIn: distance };
    const motif: Motif = distance === 1 ? 'mateIn1' : distance === 2 ? 'mateIn2' : distance === 3 ? 'mateIn3' : 'mate';
    return { ...base, motif, targets: [], mateIn: distance };
  }

  const gain = materialGain(fen, pv);
  const capturedNow = first.captured ? see(before, squareIndex(first.from), at) : 0;

  /* A plain win of a loose piece needs no deeper name. */
  if (first.captured && first.captured !== 'p' && capturedNow >= 200 && attackersOf(before, at, enemy).length === 0)
    return { ...base, motif: 'hangingPiece', targets: [{ square: first.to, type: first.captured }] };

  if (gain >= 150) {
    /* Fork by the piece that moved. */
    const fork = forkTargets(after, at);
    if (fork.length >= 2 && !isCapturable(after, at, enemy)) return { ...base, motif: 'fork', targets: fork.slice(0, 3) };

    /* Discovered attack by a piece that stood behind it. */
    for (let i = 0; i < 64; i++) {
      const p = after[i];
      if (!p || p.color !== side || i === at || !raysFor(p.type).length) continue;
      const old = new Set(attacksFrom(before, i));
      for (const j of attacksFrom(after, i)) {
        const hit = after[j];
        if (!hit || hit.color === side || hit.type === 'p' || old.has(j)) continue;
        const valuable = hit.type === 'k' || PIECE_VALUE[hit.type] > PIECE_VALUE[p.type] || attackersOf(after, j, enemy).length === 0;
        if (valuable) return { ...base, motif: 'discoveredAttack', targets: [target(after, j)], through: target(after, i) };
      }
    }

    /* New pins and skewers, or a fresh attacker on a piece that is already pinned. */
    const linesBefore = lineTactics(before, side);
    const linesAfter = lineTactics(after, side);
    const fresh = linesAfter.filter((l) => !linesBefore.some((b) => sameLine(l, b)));
    const skewer = fresh.find((l) => l.kind === 'skewer' && l.slider === at);
    if (skewer) return { ...base, motif: 'skewer', targets: [target(after, skewer.front), target(after, skewer.back)] };
    const pin = fresh.find((l) => l.kind === 'pin' && l.slider === at) ?? linesAfter.find((l) => l.kind === 'pin' && l.slider !== at && attacksFrom(after, at).includes(l.front));
    if (pin) return { ...base, motif: 'pin', targets: [target(after, pin.front), target(after, pin.back)], through: target(after, pin.slider) };

    /* Deflection: the reply drags a defender away and the next move cashes in. */
    if (pv.length >= 3) {
      const reply = parseUci(pv[1]);
      const cash = parseUci(pv[2]);
      const defender = after[squareIndex(reply.from)];
      const line = new Chess(fenNow);
      const answered = moveUci(line, pv[1]);
      const boardThen = answered ? parseBoard(line.fen()) : null;
      const next = answered ? moveUci(line, pv[2]) : null;
      if (defender && boardThen && next && (next.captured || line.isCheckmate()) && defender.type !== 'k') {
        const guardedBefore = attacksFrom(after, squareIndex(reply.from)).includes(squareIndex(cash.to));
        const guardsAfter = attacksFrom(boardThen, squareIndex(reply.to)).includes(squareIndex(cash.to));
        if (guardedBefore && !guardsAfter && reply.to !== cash.to)
          return {
            ...base,
            motif: 'deflection',
            targets: [
              { square: reply.from, type: defender.type },
              ...(next.captured ? [{ square: next.to, type: next.captured }] : []),
            ],
          };
      }
    }

    /* A piece with no safe square. */
    for (const j of attacksFrom(after, at)) {
      const p = after[j];
      if (!p || p.color === side || PIECE_VALUE[p.type] < 300 || p.type === 'k') continue;
      if (!attackersOf(after, j, side).some((a) => see(after, a, j) >= 150)) continue;
      const escapes = chess
        .moves({ verbose: true, square: squareName(j) })
        .some((m) => {
          const next = after.slice();
          next[squareIndex(m.to)] = next[j];
          next[j] = null;
          return !attackersOf(next, squareIndex(m.to), side).some((a) => see(next, a, squareIndex(m.to)) >= 150);
        });
      if (!escapes) return { ...base, motif: 'trappedPiece', targets: [target(after, j)] };
    }
  }

  if (first.captured && capturedNow >= 100)
    return { ...base, motif: 'hangingPiece', targets: [{ square: first.to, type: first.captured }] };

  return null;
}
