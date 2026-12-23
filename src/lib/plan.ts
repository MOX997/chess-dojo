/**
 * Turns "openings, 20 minutes" into the exact next thing to do: the line that is due, the
 * endgame that is still unsolved, the game that waits for review.
 */
import { Chess } from 'chess.js';
import { countNoun, isolated } from '@/coach/arabic';
import { isTacticMotif, MOTIF_AR } from '@/coach/motifs';
import { MASTER_GAMES } from '@/data/masterGames';
import { STRATEGY_LESSONS } from '@/data/strategy';
import { db, type BlockKind, type GameRecord, type SessionMode } from '@/db/dojoDb';
import { threatInWaiting, visualizationInWaiting } from './calculation';
import { fenAfter, sideOf, START_FEN, turnOf, type Side } from './chessUtils';
import type { AdaptiveHints } from './coachReport';
import { dueEndgames, ENDGAMES, endgameProgress, positionKeyOf, type EndgameDrill } from './endgames';
import { pendingReview } from './games';
import { hasFullAnalysis, shelfDate } from './gameShelf';
import { demoOf, lessonOfTheDay } from './lessons';
import { masterProgress, parseMasterGame } from './masterGames';
import { dueCards } from './mistakes';
import { dueLines, findLine, linePosition, nextLine, openingProgress } from './openings';
import { puzzleInWaiting } from './puzzles';
import { needsBoardDrill } from './rating';
import { stageOf } from './roadmap';
import { BLOCK_INFO, getActiveAdaptive, startDayPlan, startSession } from './session';
import { clampRating, contentRating, getProfile } from './settings';
import { startOfDay } from './srs';
import { nextStrategy, strategyDemoOf, strategyProgress } from './strategy';
import { buildThematicScenarios, scenarioOrientation } from './thematicPlay';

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

export async function blockTarget(kind: BlockKind, adaptive: AdaptiveHints | undefined = getActiveAdaptive()): Promise<BlockTarget> {
  const fallback: BlockTarget = { route: BLOCK_INFO[kind].route, detail: null };
  try {
    const profile = getProfile();
    if (kind === 'vision') {
      if (needsBoardDrill(profile.rating) && !adaptive?.hangingAlert) return { route: '/vision', detail: 'المربعات والقطع المهددة' };
      const { default: scans } = await import('@/data/hanging.json');
      const { fen } = scans[Math.floor(startOfDay(Date.now()) / 86_400_000) % scans.length];
      return { route: '/vision?tab=hanging', detail: 'ماسح القطع المعلّقة: أوقف الأخطاء السريعة في 3–5 ثوانٍ', board: { fen, side: sideOf(turnOf(fen)) } };
    }
    if (kind === 'strategy') {
      const progress = await strategyProgress();
      const lesson = nextStrategy(progress) ?? STRATEGY_LESSONS[0];
      const demo = strategyDemoOf(lesson);
      return {
        route: `/strategy/${lesson.id}`,
        detail: `استراتيجية: ${lesson.title}`,
        board: { fen: demo.fens[0], side: sideOf(lesson.demo.side) },
      };
    }
    if (kind === 'calculation') {
      const threat = adaptive?.threatFocus ? await threatInWaiting(profile.tacticsRating) : null;
      if (threat)
        return {
          route: `/calculation?tab=candidates&focus=threat&puzzle=${encodeURIComponent(threat.puzzle.id)}`,
          detail: 'قطعتك مهددة: قارن الحلول واختر الأفضل',
          board: { fen: threat.fen, side: sideOf(turnOf(threat.fen)) },
        };
      const task = await visualizationInWaiting(profile.rating, profile.tacticsRating);
      return {
        route: task ? `/calculation?puzzle=${encodeURIComponent(task.puzzle.id)}` : '/calculation',
        detail: 'التصوّر الذهني وحساب النقلات المرشّحة بدون تحريك القطع',
        board: task ? { fen: task.shownFen, side: sideOf(task.side) } : undefined,
      };
    }
    if (kind === 'masters') {
      const progress = await masterProgress();
      const game = MASTER_GAMES.find((g) => !(progress.get(g.id)?.score ?? 0)) ?? MASTER_GAMES[0];
      const parsed = parseMasterGame(game);
      const ply = game.questions[Math.floor(game.questions.length / 2)]?.ply ?? 12;
      return {
        route: `/masters/${game.id}`,
        detail: `خمّن النقلة: ${game.title} (${game.players})`,
        board: { fen: parsed.fens[Math.min(ply - 1, parsed.fens.length - 1)], side: sideOf(game.side) },
      };
    }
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
      // On dedicated weakness-repair sessions, real game mistakes & leaking motifs come BEFORE general daily lessons.
      if (!adaptive?.isWeaknessSession) {
        const lesson = await lessonOfTheDay(profile.rating, startOfDay(Date.now()));
        if (lesson) {
          const { fens, side } = demoOf(lesson);
          return { route: `/lessons/${lesson.motif}`, detail: `درس قصير: ${MOTIF_AR[lesson.motif]}، ثم ألغاز`, board: { fen: fens[0], side: sideOf(side) } };
        }
      }
      const due = await dueCards();
      if (due.length) {
        return {
          ...fallback,
          detail: `${countNoun(due.length, 'خطأ واحد مستحق', 'خطآن مستحقان', 'أخطاء مستحقة', 'خطأ مستحقًا')} من مبارياتك، ثم ألغاز`,
          board: { fen: due[0].fen, side: sideOf(turnOf(due[0].fen)) },
        };
      }
      const weak = adaptive?.tacticMotif;
      const own = weak && isTacticMotif(weak) ? await puzzleInWaiting(profile.tacticsRating, Date.now(), weak) : null;
      if (weak && own) {
        const fen = fenAfter(own.puzzle.fen, own.puzzle.moves[0]) ?? own.puzzle.fen;
        return {
          route: `${fallback.route}&motif=${weak}&puzzle=${encodeURIComponent(own.puzzle.id)}`,
          detail: `مخصص لأضعف نمط في مبارياتك: ${MOTIF_AR[weak]}`,
          board: { fen, side: sideOf(turnOf(fen)) },
        };
      }
      if (adaptive?.isWeaknessSession) {
        const lesson = await lessonOfTheDay(profile.rating, startOfDay(Date.now()));
        if (lesson) {
          const { fens, side } = demoOf(lesson);
          return { route: `/lessons/${lesson.motif}`, detail: `درس قصير: ${MOTIF_AR[lesson.motif]}، ثم ألغاز`, board: { fen: fens[0], side: sideOf(side) } };
        }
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
    if (kind === 'play') {
      const [primary] = await buildThematicScenarios(adaptive);
      if (primary) {
        return {
          route: '/play?mode=thematic',
          detail: `تطبيق عملي: ${isolated(primary.title)} (${primary.startMoveLabel})`,
          board: { fen: primary.fen, side: scenarioOrientation(primary) },
        };
      }
      return { ...fallback, detail: `ضد بوت بمستواك: ${Math.round(clampRating(profile.rating) / 50) * 50}`, board: { fen: START_FEN, side: 'white' } };
    }
  } catch {
    /* Without storage the general page is still a good place to go. */
  }
  return fallback;
}

/** Starts or resumes the guided session (or replays a chosen cycle step) and returns the page to open. */
export async function enterSession(mode: SessionMode, adaptive?: AdaptiveHints, isReplay = false): Promise<string> {
  const log = isReplay ? await startDayPlan(mode, adaptive, true) : await startSession(mode, adaptive);
  return (await blockTarget(log.blocks[log.current].kind, adaptive)).route;
}
