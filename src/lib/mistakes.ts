import { explainMistake } from '@/coach/offlineCoach';
import type { SolverResult, SolverTask } from '@/components/tactics/Solver';
import { db, type GameRecord, type MistakeCard } from '@/db/dojoDb';
import { acceptableMoves, type AnalyzedMove, type GameAnalysis } from '@/engine/gameAnalyzer';
import { firstReview, isMastered, review, type SrsGrade } from './srs';
import { gamePace, isTimeScramble } from './timeControl';

/** The coach's explanation for one analysed move. */
export const explainMove = (move: AnalyzedMove) =>
  explainMistake({ fen: move.fen, playedUci: move.uci, best: move.lines[0] ?? { cp: 0, mate: null, pv: [move.bestUci] }, reply: move.reply, ply: move.ply });

/**
 * One card per blunder or miss of the player. Pure, so it can be tested without a database.
 * Strictly skips Blitz (3–5 min) & Bullet games and acute time-scramble moves so fast-clock
 * errors never pollute the Mistake Bank or distort Coach Report weaknesses.
 */
export function cardsFromAnalysis(
  game: Pick<GameRecord, 'id' | 'playerColor' | 'presetPlies'> & Partial<Pick<GameRecord, 'timeControl' | 'moveTimes' | 'startFen'>>,
  analysis: GameAnalysis,
  now = Date.now(),
): MistakeCard[] {
  if (gamePace(game.timeControl) !== 'rapid') return [];
  const clockGame = {
    timeControl: game.timeControl ?? '',
    moveTimes: game.moveTimes ?? [],
    playerColor: game.playerColor,
    startFen: game.startFen,
  };
  const candidates = analysis.moves.filter(
    (m) =>
      m.color === game.playerColor &&
      m.ply > (game.presetPlies ?? 0) &&
      (m.badge === 'blunder' || m.badge === 'miss') &&
      m.bestUci !== m.uci &&
      !isTimeScramble(clockGame, m.ply),
  );
  return candidates.map((m) => {
    const why = explainMove(m);
    return {
      id: `${game.id}:${m.ply}`,
      createdAt: now,
      updatedAt: now,
      gameId: game.id,
      ply: m.ply,
      fen: m.fen,
      lastMoveUci: analysis.moves[m.ply - 2]?.uci,
      playedUci: m.uci,
      playedSan: m.san,
      bestUci: m.bestUci,
      bestSan: m.bestSan,
      alsoGood: acceptableMoves(m).filter((u) => u !== m.bestUci),
      pv: m.lines[0]?.pv.slice(0, 6) ?? [m.bestUci],
      kind: m.badge as 'blunder' | 'miss',
      winLoss: Math.round(m.loss),
      motif: why.motif,
      explanation: why.text,
      hint: why.hint,
      srs: firstReview(now),
    };
  });
}

/** Adds new cards (or restores deleted ones when a game is re-imported) and leaves active schedules alone. */
export async function storeCards(cards: MistakeCard[]): Promise<number> {
  const known = await db.mistakeCards.bulkGet(cards.map((c) => c.id));
  const fresh = cards.filter((_, i) => !known[i] || Boolean(known[i].deletedAt));
  if (fresh.length) await db.mistakeCards.bulkPut(fresh);
  return fresh.length;
}

export async function dueCards(now = Date.now()): Promise<MistakeCard[]> {
  const rows = await db.mistakeCards.where('srs.dueAt').belowOrEqual(now).toArray();
  return rows.filter((c) => !c.deletedAt && !isMastered(c.srs)).sort((a, b) => a.srs.dueAt - b.srs.dueAt);
}

export function gradeFor(result: SolverResult): SrsGrade {
  if (result.wrongTries > 0 || result.score === 0) return 1;
  return result.usedHint ? 3 : 5;
}

export async function gradeCard(card: MistakeCard, result: SolverResult): Promise<void> {
  const now = Date.now();
  await db.mistakeCards.update(card.id, { srs: review(card.srs, gradeFor(result), now), updatedAt: now });
}

export function taskFromCard(card: MistakeCard, attempt = 0): SolverTask {
  return {
    key: `card:${card.id}:${attempt}`,
    fen: card.fen,
    solution: [card.bestUci],
    accept: card.alsoGood,
    motifs: [card.motif],
    heading: card.kind === 'miss' ? 'من مبارياتك: فرصة ضائعة' : 'من مبارياتك: خطأ فادح',
    prompt: `في مباراتك لعبت {{${card.playedSan}}}. ابحث الآن عن النقلة الأفضل.`,
    explanation: card.explanation,
    hint: card.hint,
  };
}
