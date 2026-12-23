/**
 * Thematic Sparring ("المباراة التطبيقية الموجّهة"):
 * Instead of playing a long, repetitive game from Move 1 against AI, launches a focused sparring
 * match starting directly from what the player actually learned or missed:
 *  1) Today's opening line (starting right at the middlegame transition with its plan checklist)
 *  2) Today's middlegame / strategy lesson sparring position
 *  3) Revenge match from the player's own real mistake on Chess.com / Lichess / local games
 *  4) Current endgame drill sparring position
 */
import { Chess } from 'chess.js';
import { MOTIF_AR } from '@/coach/motifs';
import { STRATEGY_LESSONS } from '@/data/strategy';
import { db } from '@/db/dojoDb';
import { sideOf, START_FEN, turnOf, type Color } from './chessUtils';
import type { AdaptiveHints } from './coachReport';
import { dueEndgames, ENDGAMES, endgameProgress, GOAL_TEXT, positionKeyOf } from './endgames';
import { dueLines, findLine, linePosition, nextLine, openingProgress, REPERTOIRE } from './openings';
import { stageOf } from './roadmap';
import { contentRating, getProfile } from './settings';
import { startOfDay } from './srs';
import { nextStrategy, strategyFor, strategyProgress } from './strategy';
import { gamePace } from './timeControl';

export type ThematicKind = 'opening' | 'strategy' | 'mistake' | 'endgame';

export interface ThematicScenario {
  id: string;
  kind: ThematicKind;
  badge: string;
  title: string;
  subtitle: string;
  fen: string;
  playerColor: Color;
  /** Used when starting from an opening move list from START_FEN. */
  sans?: string[];
  /** Used when starting from a middlegame / mistake / endgame FEN directly. */
  startFen?: string;
  startMoveLabel: string;
  goals: string[];
}

function validFen(fen: string): boolean {
  try {
    const c = new Chess(fen);
    return !c.isGameOver();
  } catch {
    return false;
  }
}

export async function buildThematicScenarios(adaptive?: AdaptiveHints, now = Date.now()): Promise<ThematicScenario[]> {
  const profile = getProfile();
  const todayStart = startOfDay(now);
  const scenarios: ThematicScenario[] = [];

  const [openProg, stratProg, endProg, recentProg, allCards, allGames] = await Promise.all([
    openingProgress(),
    strategyProgress(),
    endgameProgress(),
    db.progressRecords.where('at').aboveOrEqual(todayStart).toArray(),
    db.mistakeCards.toArray(),
    db.games.orderBy('createdAt').reverse().limit(40).toArray(),
  ]);

  // 1) Opening Thematic Match: starts right at the end of today's practiced/due/next opening line
  const recentOpeningRef = recentProg
    .filter((r) => !r.deletedAt && r.kind === 'opening' && r.ref)
    .sort((a, b) => b.at - a.at)[0]?.ref;
  const dueOpenId = dueLines(openProg)[0];
  const openPick =
    findLine(recentOpeningRef) ??
    findLine(dueOpenId) ??
    nextLine(openProg, contentRating(profile)) ??
    { opening: REPERTOIRE[0], line: REPERTOIRE[0].lines[0] };

  if (openPick) {
    const { opening, line } = openPick;
    const sans = line.moves.map((m) => m.san);
    const fen = linePosition(line);
    if (validFen(fen)) {
      const moveNum = Math.max(1, Math.ceil(sans.length / 2));
      const goals = (line.plan.points.length ? line.plan.points : opening.ideas).slice(0, 3);
      scenarios.push({
        id: `opening:${line.id}`,
        kind: 'opening',
        badge: recentOpeningRef === line.id ? 'درسته اليوم' : 'افتتاحك الآن',
        title: `${opening.title}: ${line.title}`,
        subtitle: `تبدأ مباشرة بعد النقلة ${moveNum} لتطبّق خطة الافتتاح ضد البوت بدل التكرار من النقلة الأولى.`,
        fen,
        playerColor: opening.side,
        sans,
        startMoveLabel: `تبدأ من النقلة ${moveNum}`,
        goals,
      });
    }
  }

  // 2) Strategy / Middlegame Thematic Match: directly from today's or next strategy lesson
  const recentStratRef = recentProg
    .filter((r) => !r.deletedAt && r.kind === 'strategy' && r.ref)
    .sort((a, b) => b.at - a.at)[0]?.ref;
  const lesson = strategyFor(recentStratRef) ?? nextStrategy(stratProg) ?? STRATEGY_LESSONS[0];
  if (lesson && validFen(lesson.sparring.fen)) {
    scenarios.push({
      id: `strategy:${lesson.id}`,
      kind: 'strategy',
      badge: recentStratRef === lesson.id ? 'درس اليوم' : 'ميدل جيم واستراتيجية',
      title: lesson.sparring.title || lesson.title,
      subtitle: `موقف وسط مباراة عملي لتطبيق مبدأ «${lesson.title}» مباشرة ضد البوت.`,
      fen: lesson.sparring.fen,
      playerColor: lesson.sparring.side,
      startFen: lesson.sparring.fen,
      startMoveLabel: 'موقف وسط مباراة جاهز',
      goals: [lesson.sparring.goal, lesson.rules[0], lesson.rules[1]],
    });
  }

  // 3) Revenge Match from your own real serious blunder (Rapid-only first, matching your #1 diagnosed weakness)
  const gameMap = new Map(allGames.filter((g) => !g.deletedAt).map((g) => [g.id, g]));
  const validCards = allCards.filter((c) => !c.deletedAt && c.srs.reps < 4 && validFen(c.fen));
  const rapidCards = validCards.filter((c) => {
    const g = gameMap.get(c.gameId);
    return !g || gamePace(g.timeControl) === 'rapid';
  });
  const poolCards = rapidCards.length ? rapidCards : validCards;
  const matchesWeakness = (c: (typeof poolCards)[number]): number => {
    if (adaptive?.threatFocus && c.motif === 'threat') return 2;
    if (adaptive?.hangingAlert && c.motif === 'hangingPiece') return 2;
    if (adaptive?.tacticMotif && c.motif === adaptive.tacticMotif) return 2;
    return 0;
  };
  const candidateCards = poolCards.sort((a, b) => {
    const wDiff = matchesWeakness(b) - matchesWeakness(a);
    if (wDiff !== 0) return wDiff;
    const aOnline = gameMap.get(a.gameId)?.site ? 1 : 0;
    const bOnline = gameMap.get(b.gameId)?.site ? 1 : 0;
    if (aOnline !== bOnline) return bOnline - aOnline;
    return b.winLoss - a.winLoss || b.createdAt - a.createdAt;
  });
  const topCard = candidateCards[0];
  if (topCard) {
    const game = gameMap.get(topCard.gameId);
    const opponent = game ? (game.playerColor === 'w' ? game.black : game.white) : null;
    const siteTag = game?.site === 'chesscom' ? 'Chess.com' : game?.site === 'lichess' ? 'Lichess' : 'مباراتك';
    const turn = turnOf(topCard.fen);
    scenarios.push({
      id: `mistake:${topCard.id}`,
      kind: 'mistake',
      badge: `انتقام ${siteTag}`,
      title: `أعد لعب خطأ «${MOTIF_AR[topCard.motif]}»`,
      subtitle: opponent
        ? `نفس اللحظة الحاسمة من مباراتك ضد ${opponent} (النقلة ${Math.ceil(topCard.ply / 2)}). العبها صحيحة هذه المرة واكسبها!`
        : `نفس الموقف الذي أخطأت فيه سابقًا. العب نقلة أقوى واكسب الموقف ضد البوت!`,
      fen: topCard.fen,
      playerColor: turn,
      startFen: topCard.fen,
      startMoveLabel: `من النقلة ${Math.max(1, Math.ceil(topCard.ply / 2))}`,
      goals: [
        `تجنّب النقلة السابقة {{${topCard.playedSan}}} التي كلّفتك الأفضلية.`,
        topCard.hint || 'افحص الكشّات والأخذات والتهديدات (CCA) قبل اختيار نقلتك.',
        'أكمل اللعب ضد البوت حتى تحسم الموقف لصالحك.',
      ],
    });
  }

  // 4) Endgame Practical Conversion Match
  const dueEnd = dueEndgames(endProg)[0];
  const level = Math.max(1, Math.min(3, stageOf(profile.rating).id));
  const fallbackDrill =
    ENDGAMES.find((d) => d.tier <= level && d.positions.some((_, i) => !endProg.get(positionKeyOf(d, i))?.solved)) ??
    ENDGAMES[0];
  const endDrill = dueEnd?.drill ?? fallbackDrill;
  const endPos = dueEnd
    ? dueEnd.drill.positions[dueEnd.index]
    : (endDrill.positions.find((_, i) => !endProg.get(positionKeyOf(endDrill, i))?.solved) ?? endDrill.positions[0]);

  if (endDrill && endPos && validFen(endPos.fen)) {
    scenarios.push({
      id: `endgame:${endDrill.id}`,
      kind: 'endgame',
      badge: dueEnd ? 'نهاية مستحقة' : 'تطبيق نهاية',
      title: endDrill.title,
      subtitle: `ابدأ مباشرة في النهاية وطبّق تقنيتها عمليًا ضد البوت حتى الحسم.`,
      fen: endPos.fen,
      playerColor: endPos.side,
      startFen: endPos.fen,
      startMoveLabel: 'بداية مباشرة في النهاية',
      goals: [GOAL_TEXT[endPos.goal], endDrill.idea, ...(endPos.note ? [endPos.note] : [])],
    });
  }

  // Order scenarios so the #1 best fit for today's focus is always first
  const preferredOrder: ThematicKind[] =
    adaptive?.focusKind === 'endgames'
      ? ['endgame', 'opening', 'strategy', 'mistake']
      : adaptive?.focusKind === 'vision' || adaptive?.threatFocus || adaptive?.isWeaknessSession
        ? ['mistake', 'opening', 'strategy', 'endgame']
        : adaptive?.focusKind === 'strategy' || adaptive?.focusKind === 'calculation'
          ? ['strategy', 'opening', 'mistake', 'endgame']
          : ['opening', 'strategy', 'mistake', 'endgame'];

  scenarios.sort((a, b) => preferredOrder.indexOf(a.kind) - preferredOrder.indexOf(b.kind));

  // Fallback if everything somehow failed (never happens with built-in repertoire)
  if (!scenarios.length) {
    scenarios.push({
      id: 'opening:fallback',
      kind: 'opening',
      badge: 'تطبيق عملي',
      title: 'مباراة تطبيقية',
      subtitle: 'طبّق مبادئ الافتتاح والتكتيك مباشرة ضد البوت.',
      fen: START_FEN,
      playerColor: 'w',
      startMoveLabel: 'بداية المباراة',
      goals: ['سيطر على الوسط، طوّر قطعك، وبيّت مبكرًا.'],
    });
  }

  return scenarios;
}

export const scenarioOrientation = (s: ThematicScenario) => sideOf(s.playerColor);
