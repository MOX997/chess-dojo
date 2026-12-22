/**
 * Turns "openings, 20 minutes" into the exact next thing to do: the line that is due, the
 * endgame that is still unsolved, the game that waits for review.
 */
import { Chess } from 'chess.js';
import { countNoun, isolated } from '@/coach/arabic';
import { MOTIF_AR } from '@/coach/motifs';
import { db, type BlockKind, type GameRecord, type SessionMode } from '@/db/dojoDb';
import { fenAfter, sideOf, START_FEN, turnOf, type Side } from './chessUtils';
import { dueEndgames, ENDGAMES, endgameProgress, positionKeyOf, type EndgameDrill } from './endgames';
import { pendingReview } from './games';
import { hasFullAnalysis, shelfDate } from './gameShelf';
import { demoOf, lessonOfTheDay } from './lessons';
import { dueCards } from './mistakes';
import { dueLines, findLine, linePosition, nextLine, openingProgress } from './openings';
import { puzzleInWaiting } from './puzzles';
import { stageOf } from './roadmap';
import { BLOCK_INFO, startSession } from './session';
import { clampRating, contentRating, getProfile } from './settings';
import { startOfDay } from './srs';

export interface BlockTarget {
  route: string;
  /** What exactly waits there; null when the block's general text says enough. */
  detail: string | null;
  /** The very position that waits there, for the home page. */
  board?: { fen: string; side: Side };
}

/** The first drill at the player's level with an unsolved position, then the levels around it. */
export function nextEndgame(progress: ReadonlyMap<string, { solved: boolean }>, rating: number): EndgameDrill | null {
  const level = Math.max(1, Math.min(3, stageOf(rating).id));
  const open = (tier: number) => ENDGAMES.find((d) => d.tier === tier && d.positions.some((_, i) => !progress.get(positionKeyOf(d, i))?.solved));
  // Lower levels come first: an unsolved basic ending costs more points than an advanced one.
  for (let tier = 1; tier <= level; tier++) {
    const drill = open(tier);
    if (drill) return drill;
  }
  for (let tier = level + 1; tier <= 3; tier++) {
    const drill = open(tier);
    if (drill) return drill;
  }
  return null;
}

async function nextReview(): Promise<GameRecord | undefined> {
  const ready = await db.games.where('reviewStatus').equals('blind').toArray();
  return ready.filter((g) => !g.deletedAt && !g.archived && hasFullAnalysis(g)).sort((a, b) => shelfDate(b) - shelfDate(a))[0];
}

/** The first moment worth another look, or the end of a game that is not analysed yet. */
function reviewBoard(game: GameRecord): BlockTarget['board'] {
  const ply = game.analysis?.critical[0];
  const fen = ply && game.analysis?.moves[ply - 1]?.fen;
  if (fen) return { fen, side: sideOf(game.playerColor) };
  const chess = new Chess(game.startFen);
  for (const san of game.sans) chess.move(san);
  return { fen: chess.fen(), side: sideOf(game.playerColor) };
}

const WAITING = { again: 'لغز أخطأت فيه من قبل', daily: 'لغز اليوم', next: 'اللغز التالي' } as const;
const SIDE_TO_MOVE = { w: 'الأبيض يلعب', b: 'الأسود يلعب' } as const;

export async function blockTarget(kind: BlockKind): Promise<BlockTarget> {
  const fallback: BlockTarget = { route: BLOCK_INFO[kind].route, detail: null };
  try {
    const profile = getProfile();
    if (kind === 'openings') {
      const progress = await openingProgress();
      const due = dueLines(progress);
      if (due.length) {
        const first = findLine(due[0]);
        return {
          route: '/openings/run?set=due',
          detail: `مراجعة: ${countNoun(due.length, 'خط واحد مستحق', 'خطان مستحقان', 'خطوط مستحقة', 'خطًا مستحقًا')}`,
          board: first ? { fen: linePosition(first.line), side: sideOf(first.opening.side) } : undefined,
        };
      }
      const found = nextLine(progress, contentRating(profile));
      if (!found) return { route: '/openings/run?set=mix', detail: 'اختبار مختلط من كل خطوطك' };
      return { route: `/openings/${found.line.id}`, detail: isolated(`${found.opening.title}: ${found.line.title}`), board: { fen: linePosition(found.line), side: sideOf(found.opening.side) } };
    }
    if (kind === 'endgames') {
      const progress = await endgameProgress();
      const due = dueEndgames(progress);
      if (due.length) {
        const first = due[0];
        const pos = first.drill.positions[first.index];
        return {
          route: `/endgames/${first.drill.id}`,
          detail: `مراجعة نهاية مستحقة: ${first.drill.title}`,
          board: { fen: pos.fen, side: sideOf(pos.side) },
        };
      }
      const drill = nextEndgame(progress, profile.rating);
      if (!drill) return fallback;
      const position = drill.positions.find((_, i) => !progress.get(positionKeyOf(drill, i))?.solved) ?? drill.positions[0];
      return { route: `/endgames/${drill.id}`, detail: drill.title, board: { fen: position.fen, side: sideOf(position.side) } };
    }
    if (kind === 'tactics') {
      const lesson = await lessonOfTheDay(profile.rating, startOfDay(Date.now()));
      if (lesson) {
        const { fens, side } = demoOf(lesson);
        return { route: `/lessons/${lesson.motif}`, detail: `درس قصير: ${MOTIF_AR[lesson.motif]}، ثم ألغاز`, board: { fen: fens[0], side: sideOf(side) } };
      }
      const due = await dueCards();
      if (due.length) {
        return {
          ...fallback,
          detail: `${countNoun(due.length, 'خطأ واحد مستحق', 'خطآن مستحقان', 'أخطاء مستحقة', 'خطأ مستحقًا')} من مبارياتك، ثم ألغاز`,
          board: { fen: due[0].fen, side: sideOf(turnOf(due[0].fen)) },
        };
      }
      const next = await puzzleInWaiting(profile.tacticsRating);
      if (!next) return fallback;
      const fen = fenAfter(next.puzzle.fen, next.puzzle.moves[0]) ?? next.puzzle.fen;
      return { route: `${fallback.route}&puzzle=${encodeURIComponent(next.puzzle.id)}`, detail: `${WAITING[next.kind]}: ${SIDE_TO_MOVE[turnOf(fen)]}`, board: { fen, side: sideOf(turnOf(fen)) } };
    }
    if (kind === 'review') {
      // Today's strict game first, then the newest game from the sites that is ready to correct.
      const game = (await pendingReview()) ?? (await nextReview());
      return game ? { route: `/review/${game.id}`, detail: `مباراتك ضد ${game.playerColor === 'w' ? game.black : game.white}`, board: reviewBoard(game) } : fallback;
    }
    if (kind === 'play') return { ...fallback, detail: `ضد بوت بمستواك: ${Math.round(clampRating(profile.rating) / 50) * 50}`, board: { fen: START_FEN, side: 'white' } };
  } catch {
    /* Without storage the general page is still a good place to go. */
  }
  return fallback;
}

/** Starts or resumes the guided session and returns the page to open. */
export async function enterSession(mode: SessionMode): Promise<string> {
  const log = await startSession(mode);
  return (await blockTarget(log.blocks[log.current].kind)).route;
}
