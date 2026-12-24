import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import {
  attackersOf,
  flipTurn,
  hangingPieces,
  moveUci,
  other,
  parseBoard,
  parseUci,
  phaseOf,
  PIECE_VALUE,
  pvToSan,
  see,
  squareIndex,
  type Color,
  type LoosePiece,
} from '@/lib/chessUtils';
import type { Score } from '@/engine/evaluation';
import { agree, countMoves, joinAnd, ltr, PIECE_AR, pieceOn } from './arabic';
import { findTactic, materialGain, MOTIF_HINT, type Motif, type Tactic } from './motifs';

/** An engine line whose score is from the side to move. */
export interface CoachLine extends Score {
  pv: string[];
}

export interface CoachExplanation {
  motif: Motif;
  title: string;
  /** Full explanation. Notation is wrapped in {{...}}. */
  text: string;
  /** Conceptual hint that never names a move or a square. */
  hint: string;
  /** Squares worth highlighting next to the explanation. */
  squares: Square[];
}

interface MistakeInput {
  fen: string;
  playedUci: string;
  /** Best line before the move, from the player's side. */
  best: CoachLine;
  /** The opponent's best answer after the move, from the opponent's side. */
  reply: CoachLine | null;
  /** Full plies played so far; lets the coach tell openings from endgames. */
  ply?: number;
}

/* ------------------------------------------------------------------ */
/* Describing a tactic                                                 */
/* ------------------------------------------------------------------ */

const targetNames = (t: Tactic): string => joinAnd(t.targets.map((x) => PIECE_AR[x.type].the));

/** What a tactic does, as a phrase that can follow "لأنها" or stand after a colon. */
function tacticPhrase(t: Tactic): string {
  switch (t.motif) {
    case 'fork':
      return `شوكة ب${PIECE_AR[t.piece].the} تهاجم ${targetNames(t)} معًا`;
    case 'pin': {
      const [front, back] = t.targets;
      return `تثبيت: ${pieceOn(front.type, front.square)} لا ${agree(front.type, 'يستطيع', 'تستطيع')} التحرك بحرية لأن ${PIECE_AR[back.type].the} خلف${agree(front.type, 'ه', 'ها')}`;
    }
    case 'skewer': {
      const [front, back] = t.targets;
      return `سيخ: ${agree(front.type, 'يُجبَر', 'تُجبَر')} ${PIECE_AR[front.type].the} على الابتعاد ${agree(back.type, 'فيسقط', 'فتسقط')} خلف${agree(front.type, 'ه', 'ها')} ${PIECE_AR[back.type].the} على ${ltr(back.square)}`;
    }
    case 'discoveredAttack':
      return `هجوم مكشوف: تحرّكُ ${PIECE_AR[t.piece].the} يفتح الخط أمام ${PIECE_AR[t.through!.type].the} نحو ${pieceOn(t.targets[0].type, t.targets[0].square)}`;
    case 'deflection':
      return `إبعاد المدافع: ${pieceOn(t.targets[0].type, t.targets[0].square)} ${agree(t.targets[0].type, 'مُجبَر', 'مُجبَرة')} على ترك الحراسة`;
    case 'trappedPiece':
      return `حبس قطعة: ${pieceOn(t.targets[0].type, t.targets[0].square)} ${agree(t.targets[0].type, 'محبوس ولا يجد', 'محبوسة ولا تجد')} مربعًا آمنًا`;
    case 'hangingPiece':
      return `كسب ${PIECE_AR[t.targets[0].type].the} على ${ltr(t.targets[0].square)}`;
    case 'backRankMate':
      return 'مات على الصف الأخير لأن الملك بلا مخرج';
    case 'mateIn1':
      return 'كش مات فوري';
    default:
      return t.mateIn ? `كش مات في ${countMoves(t.mateIn)}` : 'ضربة حاسمة';
  }
}

/* ------------------------------------------------------------------ */
/* Describing a quiet move                                             */
/* ------------------------------------------------------------------ */

const CENTRE = new Set(['d4', 'd5', 'e4', 'e5']);

function isPassed(fen: string, square: Square, color: Color): boolean {
  const board = parseBoard(fen);
  const file = square.charCodeAt(0) - 97;
  const row = 8 - Number(square[1]);
  for (let r = color === 'w' ? row - 1 : row + 1; r > 0 && r < 7; r += color === 'w' ? -1 : 1)
    for (const f of [file - 1, file, file + 1])
      if (f >= 0 && f < 8) {
        const p = board[r * 8 + f];
        if (p?.type === 'p' && p.color !== color) return false;
      }
  return true;
}

/** Direct opposition: kings two squares apart on one line with the opponent to move. */
export function hasOpposition(fen: string, color: Color): boolean {
  const board = parseBoard(fen);
  const mine = board.findIndex((p) => p?.type === 'k' && p.color === color);
  const theirs = board.findIndex((p) => p?.type === 'k' && p.color !== color);
  const dr = Math.abs((mine >> 3) - (theirs >> 3));
  const df = Math.abs((mine % 8) - (theirs % 8));
  const facing = (dr === 2 && df === 0) || (dr === 0 && df === 2) || (dr === 2 && df === 2);
  return facing && fen.split(' ')[1] !== color;
}

const onlyKingsAndPawns = (fen: string): boolean => parseBoard(fen).every((p) => !p || p.type === 'k' || p.type === 'p');

/** One clause that says why a move is good, for tactical and quiet moves alike. */
export function describeIdea(fen: string, line: CoachLine, ply = 20, forOpponent = false): { text: string; motif: Motif; tactic: Tactic | null } {
  const tactic = findTactic(fen, line.pv, line.mate);
  if (tactic) return { text: tacticPhrase(tactic), motif: tactic.motif, tactic };

  const chess = new Chess(fen);
  const side = chess.turn();
  const inCheck = chess.inCheck();
  const threatened = hangingPieces(fen, side, 150);
  const move = moveUci(chess, line.pv[0]);
  if (!move) return { text: forOpponent ? 'يحسّن وضعه' : 'تحسّن وضعك', motif: 'positional', tactic: null };
  if (inCheck) {
    const text = move.piece === 'k' ? 'تُخرج الملك من الكش إلى مربع أفضل' : move.captured ? `تأخذ ${PIECE_AR[move.captured].the} وترد على الكش` : `تسدّ الكش ب${PIECE_AR[move.piece].the}`;
    return { text, motif: 'kingSafety', tactic: null };
  }
  const after = chess.fen();
  const phase = phaseOf(fen, ply);

  if (move.isKingsideCastle() || move.isQueensideCastle())
    return { text: 'تؤمّن الملك وتُدخل القلعة في اللعب', motif: 'kingSafety', tactic: null };

  const saved = threatened.find((t) => !hangingPieces(after, side, 150).some((h) => h.square === (t.square === move.from ? move.to : t.square)));
  if (saved)
    return {
      text:
        saved.square === move.from
          ? `تُبعد ${PIECE_AR[saved.type].the} عن الخطر`
          : `تحمي ${pieceOn(saved.type, saved.square)} من ${forOpponent ? 'تهديدك' : 'تهديد الخصم'}`,
      motif: 'hangingPiece',
      tactic: null,
    };

  if (phase === 'endgame') {
    if (move.piece === 'k' && onlyKingsAndPawns(after)) {
      if (hasOpposition(after, side))
        return { text: `تكسب المواجهة بين الملكين وتجبر ${forOpponent ? 'ملكك' : 'ملك الخصم'} على التراجع`, motif: 'opposition', tactic: null };
      return { text: 'تنشّط الملك، وهو أقوى قطعة في نهايات البيادق', motif: 'endgameTactic', tactic: null };
    }
    if (move.piece === 'p' && isPassed(after, move.to, side)) return { text: 'تدفع البيدق الحر نحو الترقية', motif: 'passedPawn', tactic: null };
    if (move.piece === 'k') return { text: 'تقرّب الملك من مركز المعركة', motif: 'endgameTactic', tactic: null };
  }

  if (move.captured) return { text: `تأخذ ${PIECE_AR[move.captured].the} في الوقت المناسب`, motif: 'positional', tactic: null };
  if (move.san.includes('+')) return { text: `تكشّ الملك وتفرض إيقاع اللعب ${forOpponent ? 'عليك' : 'على الخصم'}`, motif: 'kingSafety', tactic: null };

  const homeRank = side === 'w' ? '1' : '8';
  if ((move.piece === 'n' || move.piece === 'b') && move.from[1] === homeRank && phase === 'opening')
    return { text: `تطوّر ${PIECE_AR[move.piece].the} إلى مربع نشط`, motif: 'development', tactic: null };
  if (move.piece === 'p' && CENTRE.has(move.to)) return { text: 'تكسب مساحة في المركز', motif: 'positional', tactic: null };

  const fresh = hangingPieces(after, other(side), 150)[0];
  if (fresh) return { text: `تهدد ${pieceOn(fresh.type, fresh.square)}`, motif: 'positional', tactic: null };
  if (move.piece === 'r') {
    const file = move.to[0];
    const col = file.charCodeAt(0) - 97;
    const boardAfter = parseBoard(after);
    const ownPawn = boardAfter.some((p, i) => p?.type === 'p' && p.color === side && i % 8 === col);
    if (!ownPawn) {
      const enemyPawn = boardAfter.some((p, i) => p?.type === 'p' && p.color !== side && i % 8 === col);
      return { text: `تضع القلعة على العمود ${enemyPawn ? 'نصف المفتوح' : 'المفتوح'} ${ltr(file)}`, motif: 'positional', tactic: null };
    }
  }
  return { text: `تحسّن موقع ${PIECE_AR[move.piece].the} وتبقي ${forOpponent ? 'وضعه' : 'وضعك'} متماسكًا`, motif: 'positional', tactic: null };
}

/* ------------------------------------------------------------------ */
/* Explaining a mistake                                                */
/* ------------------------------------------------------------------ */

function loosePhrase(loose: LoosePiece, played: Move, wasLoose: boolean, guarded: boolean, takeSan: string): string {
  const name = PIECE_AR[loose.type].the;
  const it = agree(loose.type, 'ه', 'ها');
  if (loose.square === played.to)
    return `وضعتَ ${name} على ${ltr(loose.square)} حيث يستطيع الخصم أخذ${it} بـ${ltr(takeSan)}`;
  if (wasLoose)
    return `${pieceOn(loose.type, loose.square)} ${agree(loose.type, 'كان مهددًا', 'كانت مهددة')} قبل نقلتك، ونقلتك لم تعالج التهديد: ${ltr(takeSan)}`;
  if (guarded)
    return `${PIECE_AR[played.piece].the} ${agree(played.piece, 'كان يحمي', 'كانت تحمي')} ${pieceOn(loose.type, loose.square)}، وبعد هذه النقلة ${agree(loose.type, 'صار', 'صارت')} بلا حماية كافية: ${ltr(takeSan)}`;
  return `النقلة تترك ${pieceOn(loose.type, loose.square)} بدون حماية كافية: ${ltr(takeSan)}`;
}

/** Finds the human reason behind an engine drop and says it in Arabic. */
export function explainMistake({ fen, playedUci, best, reply, ply = 20 }: MistakeInput): CoachExplanation {
  const chess = new Chess(fen);
  const side = chess.turn();
  const boardBefore = parseBoard(fen);
  const played = moveUci(chess, playedUci);
  const bestSan = pvToSan(fen, best.pv, 1)[0] ?? '';
  const idea = describeIdea(fen, best, ply);
  const better = bestSan ? ` الأفضل كان ${ltr(bestSan)}: ${idea.text}.` : '';
  // The best move saved a piece that was under attack. Unless it is lost at once (3), the answer was wrong, not the watch.
  const reason: Motif = idea.motif === 'hangingPiece' && !idea.tactic ? 'threat' : idea.motif;
  const generic: CoachExplanation = {
    motif: reason,
    title: 'نقلة أضعف من اللازم',
    text: `النقلة لا تعالج أهم شيء في الوضع.${better}`,
    hint: MOTIF_HINT[reason],
    squares: [],
  };
  if (!played) return generic;
  const fenAfter = chess.fen();
  const replySan = reply ? pvToSan(fenAfter, reply.pv, 1)[0] : undefined;

  /* 1. A forced mate was allowed. */
  if (reply && reply.mate !== null && reply.mate > 0 && replySan) {
    const tactic = findTactic(fenAfter, reply.pv, reply.mate);
    const backRank = tactic?.motif === 'backRankMate';
    return {
      motif: backRank ? 'backRankMate' : 'kingSafety',
      title: backRank ? 'ضعف الصف الأخير' : 'أمان الملك',
      text:
        `هذه النقلة تسمح للخصم بكش مات في ${countMoves(reply.mate)} تبدأ بـ${ltr(replySan)}` +
        `${backRank ? '، لأن ملكك بلا مخرج على الصف الأخير' : ''}.${better}`,
      hint: backRank ? 'ملكك محاصر خلف بيادقه. هل يملك مخرجًا؟' : MOTIF_HINT.kingSafety,
      squares: reply.pv[0] ? [parseUci(reply.pv[0]).to] : [],
    };
  }

  /* 2. A forced mate was missed. */
  if (best.mate !== null && best.mate > 0) {
    return {
      motif: idea.motif,
      title: 'مات ضائع',
      text: `كان عندك كش مات في ${countMoves(best.mate)} تبدأ بـ${ltr(bestSan)}${idea.motif === 'backRankMate' ? ' مستغلًا ضعف الصف الأخير' : ''}.`,
      hint: MOTIF_HINT[idea.motif],
      squares: best.pv[0] ? [parseUci(best.pv[0]).to] : [],
    };
  }

  const replyGain = reply ? materialGain(fenAfter, reply.pv) : 0;

  /* 3. Something was left hanging. */
  const loose = hangingPieces(fenAfter, side, 100);
  const punished = loose.find((l) => reply?.pv[0]?.startsWith(l.by.from + l.by.to)) ?? loose.find((l) => l.square === reply?.pv[0]?.slice(2, 4));
  const wonByCapture = played.captured ? PIECE_VALUE[played.captured] : 0;
  if (punished && punished.loss - wonByCapture >= 100 && replyGain >= 100) {
    const wasLoose = punished.square !== played.to && hangingPieces(fen, side, 100).some((l) => l.square === punished.square);
    const guarded = attackersOf(boardBefore, squareIndex(punished.square), side).includes(squareIndex(played.from));
    const takeSan = replySan ?? '';
    const more = findTactic(fenAfter, reply!.pv, reply!.mate);
    const extra = more?.motif === 'fork' ? `، ومعها ${tacticPhrase(more)}` : '';
    return {
      motif: 'hangingPiece',
      title: wasLoose ? 'تهديد لم تنتبه له' : 'قطعة معلّقة',
      text: `${loosePhrase(punished, played, wasLoose, guarded, takeSan)}${extra}.${better}`,
      hint: wasLoose
        ? 'قبل كل نقلة اسأل: ما الذي يهدده الخصم الآن؟'
        : 'بعد النقلة التي تفكر فيها: هل تبقى كل قطعك محمية؟',
      squares: [punished.square],
    };
  }

  /* 4. The opponent got a tactic. */
  const refutation = reply && replyGain >= 100 ? findTactic(fenAfter, reply.pv, reply.mate) : null;
  if (refutation && refutation.motif !== 'hangingPiece') {
    return {
      motif: refutation.motif,
      title: 'تكتيك للخصم',
      text: `النقلة تسمح للخصم بـ${ltr(refutation.san)}، وهي ${tacticPhrase(refutation)}.${better}`,
      hint: 'ما أقوى رد عند الخصم بعد نقلتك؟ افحص كشاته وأخذاته أولًا.',
      squares: [refutation.to, ...refutation.targets.map((t) => t.square)],
    };
  }

  /* 5. A tactic of ours was missed. */
  if (idea.tactic) {
    const t = idea.tactic;
    const isLoose = t.motif === 'hangingPiece';
    return {
      motif: t.motif,
      title: isLoose ? 'قطعة لم تأخذها' : 'فرصة ضائعة',
      text: isLoose
        ? `${agree(t.targets[0].type, 'كان', 'كانت')} ${pieceOn(t.targets[0].type, t.targets[0].square)} بلا حماية كافية، وكنت تكسب${agree(t.targets[0].type, 'ه', 'ها')} بـ${ltr(t.san)}.`
        : `فاتتك ${ltr(t.san)}، وهي ${tacticPhrase(t)}.`,
      hint: MOTIF_HINT[t.motif],
      squares: [t.to, ...t.targets.map((x) => x.square)],
    };
  }

  /* 6. Quiet reasons. */
  const phase = phaseOf(fen, ply);
  const undeveloped = boardBefore.filter((p, i) => {
    if (!p || p.color !== side || (p.type !== 'n' && p.type !== 'b')) return false;
    return i >> 3 === (side === 'w' ? 7 : 0);
  }).length;

  if (phase === 'opening' && played.piece === 'q' && played.from[1] === (side === 'w' ? '1' : '8') && undeveloped >= 3) {
    return {
      motif: 'earlyQueen',
      title: 'خروج الوزير مبكرًا',
      text: `أخرجتَ الوزير وما زالت ${undeveloped} من قطعك الخفيفة في مكانها، فيكسب الخصم وقتًا بمهاجمته.${better}`,
      hint: MOTIF_HINT.earlyQueen,
      squares: [played.to],
    };
  }
  const lostCastling = played.piece === 'k' && !played.san.startsWith('O') && phase !== 'endgame' && /[KQ]/i.test(fen.split(' ')[2]) && Object.values(new Chess(fen).getCastlingRights(side)).some(Boolean);
  if (lostCastling) {
    return {
      motif: 'kingSafety',
      title: 'خسارة حق التبييت',
      text: `بتحريك الملك خسرت التبييت وبقي ملكك في الوسط.${better}`,
      hint: MOTIF_HINT.kingSafety,
      squares: [played.to],
    };
  }
  if (phase === 'opening' && played.piece === 'p' && /[fgh]/.test(played.from[0]) && idea.motif !== 'positional') {
    return {
      motif: idea.motif,
      title: 'نقلة بيدق تضعف الملك',
      text: `تحريك بيدق ${ltr(played.from[0])} في الافتتاح يفتح الخطوط نحو ملكك ولا يطوّر قطعة.${better}`,
      hint: MOTIF_HINT[idea.motif],
      squares: [played.to],
    };
  }
  if (phase === 'opening' && idea.motif === 'development' && undeveloped >= 2) {
    return {
      motif: 'development',
      title: 'تأخر في التطوير',
      text: `ما زالت ${undeveloped === 2 ? 'قطعتان خفيفتان لم تتحركا بعد' : `${undeveloped} قطع خفيفة لم تتحرك بعد`}.${better}`,
      hint: MOTIF_HINT.development,
      squares: [],
    };
  }
  if (phase === 'endgame' && idea.motif === 'opposition') {
    return {
      motif: 'opposition',
      title: 'المواجهة',
      text: `خسرت المواجهة بين الملكين، فأصبح ملك الخصم هو من يتقدم.${better}`,
      hint: MOTIF_HINT.opposition,
      squares: [],
    };
  }

  if (reply && replySan) {
    // A longer sequence that ends with the opponent ahead: show the moves, not a vague label.
    if (replyGain >= 100) {
      return {
        ...generic,
        title: 'خسارة مادية',
        text: `بعد هذه النقلة يكسب الخصم مادة بهذا التسلسل: ${ltr(pvToSan(fenAfter, reply.pv, 4).join(' '))}.${better}`,
        hint: 'احسب سلسلة الأخذات حتى تنتهي: من يخرج رابحًا؟',
      };
    }
    const plan = describeIdea(fenAfter, reply, ply + 1, true);
    return {
      ...generic,
      title: 'المبادرة للخصم',
      text: `بعد هذه النقلة يلعب الخصم ${ltr(replySan)}: ${plan.text}.${better}`,
    };
  }
  return generic;
}

/** Still clearly winning after the try: right in a game, but not what the puzzle asks for. */
const STILL_WINNING_CP = -250;

/**
 * Why a try at a puzzle does not work. It shows what the opponent answers and never names the
 * solution, so the player can go on looking.
 */
export function explainTry(fen: string, playedUci: string, reply: CoachLine | null): { text: string; stillWinning: boolean } {
  const say = (text: string, stillWinning = false) => ({ text, stillWinning });
  const chess = new Chess(fen);
  const side = chess.turn();
  const played = moveUci(chess, playedUci);
  if (!played) return say('');
  if (chess.isStalemate()) return say('هذه تخنق ملك الخصم: تعادل، ويضيع كل ما كسبته.');
  if (chess.isGameOver() || !reply) return say('');
  const fenAfter = chess.fen();
  const san = pvToSan(fenAfter, reply.pv, 1)[0];
  if (!san) return say('');
  if (reply.mate !== null && reply.mate > 0) return say(`يرد الخصم ${ltr(san)}، ويصل هو إلى كش مات في ${countMoves(reply.mate)}.`);
  if (reply.mate !== null || (reply.cp !== null && reply.cp <= STILL_WINNING_CP)) return say('نقلة جيدة وتبقيك متقدمًا، لكن هنا أقوى منها بكثير. لا تكتفِ بأول نقلة جيدة.', true);

  const gain = materialGain(fenAfter, reply.pv);
  const punished = hangingPieces(fenAfter, side, 100).find((l) => l.square === reply.pv[0]?.slice(2, 4));
  if (punished && gain >= 100) {
    const wasLoose = punished.square !== played.to && hangingPieces(fen, side, 100).some((l) => l.square === punished.square);
    const guarded = attackersOf(parseBoard(fen), squareIndex(punished.square), side).includes(squareIndex(played.from));
    return say(`${loosePhrase(punished, played, wasLoose, guarded, san)}.`);
  }
  const tactic = gain >= 100 ? findTactic(fenAfter, reply.pv, reply.mate) : null;
  if (tactic && tactic.motif !== 'hangingPiece') return say(`يرد الخصم ${ltr(tactic.san)}، وهي ${tacticPhrase(tactic)}.`);
  if (gain >= 100) return say(`يرد الخصم ${ltr(san)}، وبعد سلسلة الأخذات يخرج هو رابحًا.`);
  return say(`يرد الخصم ${ltr(san)}، ولا تكسب شيئًا.`);
}

/* ------------------------------------------------------------------ */
/* Live hints and the CCA checklist                                    */
/* ------------------------------------------------------------------ */

export interface CoachHints {
  /** Step 1: the idea only. */
  concept: string;
  /** Step 2: which piece to look at. */
  piece: string;
  /** Step 3: the move itself. */
  move: string;
  uci: string;
  motif: Motif;
}

/** Three hints that go from the idea to the move, so the player can stop at the first. */
export function hintsFor(fen: string, line: CoachLine, ply = 20): CoachHints {
  const chess = new Chess(fen);
  const side = chess.turn();
  const idea = describeIdea(fen, line, ply);
  const move = moveUci(chess, line.pv[0]);
  const threat = hangingPieces(fen, side, 150)[0];
  const concept =
    !idea.tactic && threat
      ? 'الخصم يهدد إحدى قطعك الآن. اعرف أيّها قبل أن تفكر في هجومك.'
      : MOTIF_HINT[idea.motif];
  return {
    concept,
    piece: move ? `النقلة القوية هنا ب${PIECE_AR[move.piece].the}.` : 'فكّر في أضعف قطعة عندك.',
    move: move ? `العب ${ltr(move.san)}: ${idea.text}.` : '',
    uci: line.pv[0] ?? '',
    motif: idea.motif,
  };
}

export interface CcaScan {
  checks: string[];
  captures: string[];
  /** Quiet moves that attack something more valuable or loose. */
  attacks: string[];
  /** What the opponent would do if it were their turn. */
  threats: LoosePiece[];
}

/** Checks, Captures, Attacks: the scan a strong player runs on every move. */
export function ccaScan(fen: string): CcaScan {
  const chess = new Chess(fen);
  const side = chess.turn();
  const scan: CcaScan = { checks: [], captures: [], attacks: [], threats: hangingPieces(fen, side, 100) };
  const looseBefore = new Set(hangingPieces(chess.inCheck() ? fen : flipTurn(fen), other(side), 150).map((l) => l.square));
  for (const move of chess.moves({ verbose: true })) {
    if (move.san.includes('+') || move.san.includes('#')) scan.checks.push(move.san);
    if (move.captured) scan.captures.push(move.san);
    if (!move.captured && !move.san.includes('+')) {
      const safe = !attackersOf(parseBoard(move.after), squareIndex(move.to), other(side)).some((a) => see(parseBoard(move.after), a, squareIndex(move.to)) > 0);
      if (safe && hangingPieces(move.after, other(side), 150).some((l) => !looseBefore.has(l.square))) scan.attacks.push(move.san);
    }
  }
  return scan;
}

/* ------------------------------------------------------------------ */
/* Short comments for the review explorer                              */
/* ------------------------------------------------------------------ */

const PRAISE: Record<string, string> = {
  brilliant: 'تضحية محسوبة: تعطي مادة وتكسب أكثر منها.',
  great: 'النقلة الوحيدة التي تحافظ على الوضع. أحسنت.',
  best: 'هذه أفضل نقلة في الوضع.',
  excellent: 'نقلة ممتازة، قريبة جدًا من الأفضل.',
  good: 'نقلة جيدة، وهناك ما هو أدق قليلًا.',
  book: 'نقلة معروفة من كتب الافتتاح.',
};

export const praiseFor = (badge: string): string => PRAISE[badge] ?? '';

/** Names used by the blunder guard, e.g. "الحصان". */
export const pieceName = (p: PieceSymbol): string => PIECE_AR[p].the;
