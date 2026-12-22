import 'fake-indexeddb/auto';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { MASTER_GAMES } from '@/data/masterGames';
import { STRATEGY_LESSONS } from '@/data/strategy';
import { moveUci, turnOf } from '@/lib/chessUtils';
import { buildVisualizationTask, createWoodpeckerSet, pickVisualizationTask } from '@/lib/calculation';
import { dueEndgames, ENDGAMES, endgameProgress, positionKeyOf, recordEndgame } from '@/lib/endgames';
import { parseMasterGame } from '@/lib/masterGames';
import { loadPuzzles } from '@/lib/puzzles';
import { planFor, withoutBoardDrill } from '@/lib/session';
import { antiGuessActive, DEFAULT_SETTINGS } from '@/lib/settings';
import { strategyDemoOf } from '@/lib/strategy';
import { db } from '@/db/dojoDb';

describe('strategy lessons (1000-2200)', () => {
  it('have legal demos, legal quizzes on the right side, and legal sparring positions', () => {
    expect(STRATEGY_LESSONS.length).toBe(10);
    expect(new Set(STRATEGY_LESSONS.map((l) => l.id)).size).toBe(STRATEGY_LESSONS.length);

    for (const l of STRATEGY_LESSONS) {
      // Demo
      expect(turnOf(l.demo.fen), `${l.id} demo turn`).toBe(l.demo.side);
      const demo = strategyDemoOf(l);
      const expectedSteps = l.demo.moves.split(' ').filter(Boolean).length;
      expect(demo.steps.length, `${l.id} demo legal moves`).toBe(expectedSteps);
      expect(demo.steps.length, `${l.id} demo says count`).toBe(l.demo.says.length);

      // Quiz
      expect(turnOf(l.quiz.fen), `${l.id} quiz turn`).toBe(l.quiz.side);
      const qChess = new Chess(l.quiz.fen);
      for (const uci of l.quiz.solution) expect(moveUci(qChess, uci), `${l.id} quiz ${uci}`).not.toBeNull();
      for (const alt of l.quiz.accept ?? []) {
        const altChess = new Chess(l.quiz.fen);
        expect(moveUci(altChess, alt), `${l.id} quiz alt ${alt}`).not.toBeNull();
      }

      // Sparring
      const sChess = new Chess(l.sparring.fen);
      expect(sChess.isGameOver(), `${l.id} sparring playable`).toBe(false);
      expect(turnOf(l.sparring.fen), `${l.id} sparring turn`).toBe(l.sparring.side);
    }
  });
});

describe('master games study (Guess the Move)', () => {
  it('plays every game legally and places every question on the master’s own move', () => {
    expect(MASTER_GAMES.length).toBe(8);
    expect(new Set(MASTER_GAMES.map((g) => g.id)).size).toBe(MASTER_GAMES.length);

    for (const g of MASTER_GAMES) {
      const parsed = parseMasterGame(g);
      expect(parsed.moves.length, g.id).toBe(g.sans.split(' ').filter(Boolean).length);
      for (const q of g.questions) {
        const move = parsed.moves[q.ply - 1];
        expect(move, `${g.id} ply ${q.ply}`).toBeDefined();
        const fenBefore = parsed.fens[q.ply - 1];
        expect(turnOf(fenBefore), `${g.id} ply ${q.ply} side (${move?.san})`).toBe(g.side);
        expect(q.why, `${g.id} ply ${q.ply} why names ${move.san}`).toContain(move.san.replace(/[+#]$/, ''));
        for (const alt of q.accept ?? []) {
          const c = new Chess(fenBefore);
          const ok = alt.length >= 4 && /^[a-h][1-8][a-h][1-8]/.test(alt) ? Boolean(moveUci(c, alt)) : Boolean(c.move(alt));
          expect(ok, `${g.id} ply ${q.ply} alt ${alt}`).toBe(true);
        }
      }
    }
  });
});

describe('calculation trainer & visualization', () => {
  it('builds blind-ahead visualization tasks and Woodpecker sets from puzzles.json', async () => {
    const puzzles = await loadPuzzles();
    const task2 = pickVisualizationTask(puzzles, 1300, new Set(), 2);
    expect(task2).not.toBeNull();
    expect(task2!.visualMoves).toHaveLength(2);
    expect(task2!.choices.some((c) => c.uci === task2!.answerUci)).toBe(true);

    const task4 = pickVisualizationTask(puzzles, 2100, new Set(), 4);
    expect(task4).not.toBeNull();
    expect(task4!.visualMoves).toHaveLength(4);
    expect(buildVisualizationTask(task4!.puzzle, 4)?.answerUci).toBe(task4!.answerUci);

    const wp = createWoodpeckerSet(puzzles, 1250, 20);
    expect(wp.puzzleIds).toHaveLength(20);
    expect(new Set(wp.puzzleIds).size).toBe(20);
  });
});

describe('2.0 fixes: session duration, antiGuess auto, endgame SRS', () => {
  it('preserves full 30-minute duration when stripping vision drill', () => {
    const beginner = {
      id: '2026-12-23',
      mode: 30 as const,
      blocks: planFor(30, false, 550),
      current: 0,
      totalSec: 0,
      completed: false,
      gameIds: [],
      updatedAt: 0,
    };
    const stripped = withoutBoardDrill(beginner, 1050);
    expect(stripped.blocks.some((b) => b.kind === 'vision')).toBe(false);
    expect(stripped.blocks.reduce((s, b) => s + b.targetSec, 0)).toBe(30 * 60);
  });

  it('activates antiGuess automatically from 1100 and respects explicit overrides', () => {
    expect(antiGuessActive(DEFAULT_SETTINGS, 900)).toBe(false);
    expect(antiGuessActive(DEFAULT_SETTINGS, 1100)).toBe(true);
    expect(antiGuessActive({ antiGuess: 'off' }, 1800)).toBe(false);
    expect(antiGuessActive({ antiGuess: 'on' }, 700)).toBe(true);
    expect(antiGuessActive({ antiGuess: false }, 1800)).toBe(false);
    expect(antiGuessActive({ antiGuess: true }, 700)).toBe(true);
  });

  it('schedules spaced repetition for solved endgames', async () => {
    await db.progressRecords.clear();
    const key = positionKeyOf(ENDGAMES[0], 0);
    const now = Date.now();
    await recordEndgame(key, true, false, now);
    const map = await endgameProgress();
    expect(map.get(key)?.solved).toBe(true);
    expect(map.get(key)?.srs).toBeTruthy();
    expect(dueEndgames(map, now)).toHaveLength(0);
    expect(dueEndgames(map, now + 2 * 86_400_000).map((d) => d.key)).toContain(key);
  });
});
