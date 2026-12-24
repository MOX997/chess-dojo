import 'fake-indexeddb/auto';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { MASTER_GAMES } from '@/data/masterGames';
import { STRATEGY_LESSONS } from '@/data/strategy';
import { moveUci, turnOf } from '@/lib/chessUtils';
import { advanceWoodpecker, buildVisualizationTask, createWoodpeckerSet, pickVisualizationTask, solvesVisualization, withKnownPuzzles } from '@/lib/calculation';
import { dueEndgames, ENDGAMES, endgameProgress, positionKeyOf, recordEndgame } from '@/lib/endgames';
import { parseMasterGame } from '@/lib/masterGames';
import { loadPuzzles } from '@/lib/puzzles';
import { planFor, withoutBoardDrill } from '@/lib/session';
import { antiGuessActive, DEFAULT_SETTINGS } from '@/lib/settings';
import { strategyDemoOf } from '@/lib/strategy';
import { db } from '@/db/dojoDb';

describe('strategy lessons (1000-2200)', () => {
  it('have legal demos, legal quizzes on the right side, and legal sparring positions', () => {
    expect(STRATEGY_LESSONS.length).toBe(11);
    expect(new Set(STRATEGY_LESSONS.map((l) => l.id)).size).toBe(STRATEGY_LESSONS.length);

    for (const l of STRATEGY_LESSONS) {
      // Demo
      expect(turnOf(l.demo.fen), `${l.id} demo turn`).toBe(l.demo.side);
      const demo = strategyDemoOf(l);
      const expectedSteps = l.demo.moves.split(' ').filter(Boolean).length;
      expect(demo.steps.length, `${l.id} demo legal moves`).toBe(expectedSteps);
      expect(demo.steps.length, `${l.id} demo says count`).toBe(l.demo.says.length);

      // Quiz & extraQuizzes
      for (const [qi, q] of [l.quiz, ...(l.extraQuizzes ?? [])].entries()) {
        expect(turnOf(q.fen), `${l.id} quiz#${qi} turn`).toBe(q.side);
        const qChess = new Chess(q.fen);
        for (const uci of q.solution) expect(moveUci(qChess, uci), `${l.id} quiz#${qi} ${uci}`).not.toBeNull();
        for (const alt of q.accept ?? []) {
          const altChess = new Chess(q.fen);
          expect(moveUci(altChess, alt), `${l.id} quiz#${qi} alt ${alt}`).not.toBeNull();
        }
      }

      // Sparring
      const sChess = new Chess(l.sparring.fen);
      expect(sChess.isGameOver(), `${l.id} sparring playable`).toBe(false);
      expect(turnOf(l.sparring.fen), `${l.id} sparring turn`).toBe(l.sparring.side);
    }
  });

  it('teach on real positions: full armies, fair games, and no example that ends in mate', () => {
    const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 } as const;
    for (const l of STRATEGY_LESSONS) {
      for (const [part, fen] of [
        ['demo', l.demo.fen],
        ['quiz', l.quiz.fen],
        ...(l.extraQuizzes ?? []).map((q, i) => [`extraQuiz#${i}`, q.fen] as const),
        ['sparring', l.sparring.fen],
      ] as const) {
        const pieces = new Chess(fen).board().flat().filter((p) => p !== null);
        for (const color of ['w', 'b'] as const) expect(pieces.filter((p) => p.color === color && p.type === 'p').length, `${l.id} ${part} pawns`).toBeLessThanOrEqual(8);
        const gap = pieces.reduce((n, p) => n + VALUE[p.type] * (p.color === 'w' ? 1 : -1), 0);
        // One lesson is about using an extra queen; everywhere else nobody is more than a pawn ahead.
        if (l.id !== 'trades' || part !== 'quiz') expect(Math.abs(gap), `${l.id} ${part} material`).toBeLessThanOrEqual(1);
      }
      expect(new Chess(strategyDemoOf(l).fens.at(-1)!).isCheckmate(), `${l.id} demo end`).toBe(false);
      expect(new Chess(l.sparring.fen).moves().filter((m) => m.includes('#')), `${l.id} sparring is a game`).toEqual([]);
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

    // A set keeps its place when one of its puzzles leaves the collection.
    const half = { ...wp, index: 10, correctInCycle: 9 };
    const left = withKnownPuzzles(half, puzzles.filter((p) => p.id !== wp.puzzleIds[3]))!;
    expect(left.puzzleIds).toHaveLength(19);
    expect(left.puzzleIds[left.index]).toBe(wp.puzzleIds[10]);
    expect(withKnownPuzzles(half, puzzles)).toBe(half);

    // Every puzzle counts once per cycle, and the last one closes it.
    let state = wp;
    let finished = null;
    for (let i = 0; i < 20; i++) ({ state, finished } = advanceWoodpecker({ ...state, correctInCycle: state.correctInCycle + 1, answered: true }, i));
    expect(finished).toMatchObject({ cycle: 1, correct: 20, total: 20 });
    expect(state).toMatchObject({ cycle: 2, index: 0, correctInCycle: 0, answered: false });
    expect(state.history).toHaveLength(1);
  });

  it('never calls a mate wrong: other mates are not offered as traps and count when played', async () => {
    const puzzles = await loadPuzzles();
    let second = 0;
    for (const p of puzzles) {
      for (const depth of [2, 4] as const) {
        const task = buildVisualizationTask(p, depth);
        if (!task) continue;
        expect(task.choices.filter((c) => c.san.includes('#') && c.uci !== task.answerUci), p.id).toEqual([]);
        expect(solvesVisualization(task, task.answerUci)).toBe(true);
        const chess = new Chess(task.targetFen);
        const mates = chess.moves({ verbose: true }).filter((m) => m.san.includes('#'));
        if (!task.answerSan.includes('#')) continue;
        for (const m of mates) expect(solvesVisualization(task, `${m.from}${m.to}`), `${p.id} ${m.san}`).toBe(true);
        if (mates.length > 1) second++;
        const quiet = chess.moves({ verbose: true }).find((m) => !m.san.includes('#') && !m.promotion);
        if (quiet) expect(solvesVisualization(task, `${quiet.from}${quiet.to}`), `${p.id} ${quiet.san}`).toBe(false);
      }
    }
    expect(second).toBeGreaterThan(0);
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

  it('keeps automatic opponent replies on by default (including legacy auto) and respects explicit on', () => {
    expect(antiGuessActive(DEFAULT_SETTINGS, 900)).toBe(false);
    expect(antiGuessActive(DEFAULT_SETTINGS, 1500)).toBe(false);
    expect(antiGuessActive({ antiGuess: 'auto' }, 1500)).toBe(false);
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
