/**
 * Turns "openings, 20 minutes" into the exact next thing to do: the line that is due, the
 * endgame that is still unsolved, the game that waits for review.
 */
import { countNoun, isolated } from '@/coach/arabic';
import { db, type BlockKind, type GameRecord, type SessionMode } from '@/db/dojoDb';
import { ENDGAMES, endgameProgress, positionKeyOf, type EndgameDrill } from './endgames';
import { pendingReview } from './games';
import { hasFullAnalysis, shelfDate } from './gameShelf';
import { dueCards } from './mistakes';
import { dueLines, nextLine, openingProgress } from './openings';
import { stageOf } from './roadmap';
import { BLOCK_INFO, startSession } from './session';
import { contentRating, getProfile } from './settings';

export interface BlockTarget {
  route: string;
  /** What exactly waits there; null when the block's general text says enough. */
  detail: string | null;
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

export async function blockTarget(kind: BlockKind): Promise<BlockTarget> {
  const fallback: BlockTarget = { route: BLOCK_INFO[kind].route, detail: null };
  try {
    const profile = getProfile();
    if (kind === 'openings') {
      const progress = await openingProgress();
      const due = dueLines(progress);
      if (due.length) {
        return { route: '/openings/run?set=due', detail: `مراجعة: ${countNoun(due.length, 'خط واحد مستحق', 'خطان مستحقان', 'خطوط مستحقة', 'خطًا مستحقًا')}` };
      }
      const found = nextLine(progress, contentRating(profile));
      if (!found) return { route: '/openings/run?set=mix', detail: 'اختبار مختلط من كل خطوطك' };
      return { route: `/openings/${found.line.id}`, detail: isolated(`${found.opening.title}: ${found.line.title}`) };
    }
    if (kind === 'endgames') {
      const drill = nextEndgame(await endgameProgress(), profile.rating);
      return drill ? { route: `/endgames/${drill.id}`, detail: drill.title } : fallback;
    }
    if (kind === 'tactics') {
      const due = (await dueCards()).length;
      return due ? { ...fallback, detail: `${countNoun(due, 'خطأ واحد مستحق', 'خطآن مستحقان', 'أخطاء مستحقة', 'خطأ مستحقًا')} من مبارياتك، ثم ألغاز` } : fallback;
    }
    if (kind === 'review') {
      // Today's strict game first, then the newest game from the sites that is ready to correct.
      const game = (await pendingReview()) ?? (await nextReview());
      return game ? { route: `/review/${game.id}`, detail: `مباراتك ضد ${game.playerColor === 'w' ? game.black : game.white}` } : fallback;
    }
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
