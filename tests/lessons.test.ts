import 'fake-indexeddb/auto';
import { Chess } from 'chess.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { TACTIC_MOTIFS } from '@/coach/motifs';
import { explainTry } from '@/coach/offlineCoach';
import { LESSONS } from '@/data/lessons';
import { TRAPS } from '@/data/traps';
import { db, logProgress } from '@/db/dojoDb';
import { fenAfter } from '@/lib/chessUtils';
import { demoCaption, endgameDemo, kingCage } from '@/lib/endgameDemo';
import { ENDGAMES, judgeEndgame } from '@/lib/endgames';
import { demoOf, LESSON_LENGTH, LESSON_PASS, lessonOfTheDay, lessonProgress, lessonsDone, nextLesson, practiceSet, recordLesson } from '@/lib/lessons';
import { findLine, isUserPly, lineFens, REPERTOIRE } from '@/lib/openings';
import { blockTarget } from '@/lib/plan';
import { loadPuzzles, puzzleInWaiting, puzzlesComingBack } from '@/lib/puzzles';
import { startOfDay } from '@/lib/srs';
import { recordTrap, trapPosition, trapProgress, trapsFor, trapsOfLine, trapsSolved, trapsToTrain } from '@/lib/traps';

const DAY = 86_400_000;

beforeEach(async () => {
  await db.progressRecords.clear();
});

describe('tactic lessons', () => {
  it('have one lesson for every idea, with an example from the library', async () => {
    expect(LESSONS.map((l) => l.motif).sort()).toEqual([...TACTIC_MOTIFS].sort());
    const list = await loadPuzzles();
    for (const l of LESSONS) {
      const puzzle = list.find((p) => p.id === l.demo.puzzle)!;
      expect(puzzle.motifs, l.motif).toContain(l.motif);
      expect(fenAfter(puzzle.fen, puzzle.moves[0]), l.motif).toBe(l.demo.fen);
      expect(puzzle.moves.slice(1).join(' '), l.motif).toBe(l.demo.moves);
      const demo = demoOf(l);
      expect(demo.steps.length, l.motif).toBe(l.demo.says.length);
      expect(demo.steps.length % 2, l.motif).toBe(1);
    }
  });

  it('draw what the first move does', () => {
    const drawn = LESSONS.filter((l) => demoOf(l).arrows.length > 0).map((l) => l.motif);
    expect(drawn.sort()).toEqual(['deflection', 'discoveredAttack', 'fork', 'pin', 'skewer', 'trappedPiece']);
    const fork = demoOf(LESSONS.find((l) => l.motif === 'fork')!);
    expect(fork.arrows.map((a) => `${a.from}${a.to}`).sort()).toEqual(['e7c8', 'e7g8']);
  });

  it('name only pieces and squares that are really there', () => {
    // Every square named in what is said about the example holds a piece, or is reachable, in one of its positions.
    for (const l of LESSONS) {
      const { fens } = demoOf(l);
      for (const [i, text] of l.demo.says.entries())
        for (const [, token] of text.matchAll(/\{\{([a-h][1-8])\}\}/g)) {
          const near = [fens[i], fens[i + 1]].map((f) => new Chess(f));
          const seen = near.some((c) => c.get(token as never) || c.isAttacked(token as never, 'w') || c.isAttacked(token as never, 'b'));
          expect(seen, `${l.motif}: ${text}`).toBe(true);
        }
    }
  });

  it('practise at the level of the player, easiest first, without the example or what was just seen', async () => {
    const list = await loadPuzzles();
    for (const rating of [500, 900, 1300, 1700, 2100, 2500])
      for (const l of LESSONS) {
        const first = practiceSet(list, l.motif, rating, new Set());
        expect(first, `${l.motif} ${rating}`).toHaveLength(LESSON_LENGTH);
        expect(new Set(first.map((p) => p.id)).size).toBe(LESSON_LENGTH);
        expect(first.every((p) => p.motifs.includes(l.motif) && p.id !== l.demo.puzzle)).toBe(true);
        expect(first.map((p) => p.rating)).toEqual(first.map((p) => p.rating).sort((a, b) => a - b));
        const again = practiceSet(list, l.motif, rating, new Set(first.map((p) => p.id)));
        expect(again.filter((p) => first.includes(p)), `${l.motif} ${rating} repeats`).toHaveLength(0);
      }
  });

  it('remember the best result and lead to the next one', async () => {
    expect(nextLesson(await lessonProgress())?.motif).toBe('hangingPiece');
    await recordLesson('hangingPiece', LESSON_PASS);
    await recordLesson('hangingPiece', 1);
    await recordLesson('mateIn1', LESSON_PASS - 1);
    const progress = await lessonProgress();
    expect(progress.get('hangingPiece')).toBe(LESSON_PASS);
    expect(lessonsDone(progress)).toBe(1);
    expect(nextLesson(progress)?.motif).toBe('mateIn1');
  });

  it('schedules one daily lesson for players who still need them, without blocking direct tactics', async () => {
    const today = startOfDay(Date.now());
    expect((await lessonOfTheDay(1200, today))?.motif).toBe('hangingPiece');
    expect(await lessonOfTheDay(1500, today)).toBeNull();
    expect((await blockTarget('tactics')).route).toMatch(/^\/tactics\?daily=1/);
    await recordLesson('hangingPiece', 6);
    expect(await lessonOfTheDay(1200, today)).toBeNull();
    expect((await blockTarget('tactics')).route).toMatch(/^\/tactics\?daily=1/);
    // Tomorrow the next idea is waiting.
    expect((await lessonOfTheDay(1200, startOfDay(Date.now() + DAY)))?.motif).toBe('mateIn1');
  });
});

describe('puzzles that were missed', () => {
  it('come back after a day, and once more four days after a clean return', () => {
    const t = Date.now();
    const row = (ref: string, at: number, score: number) => ({ ref, at, score });
    expect(puzzlesComingBack([row('a', t - DAY / 2, 0)], t)).toEqual([]);
    expect(puzzlesComingBack([row('a', t - DAY, 0), row('b', t - 3 * DAY, 0), row('c', t - 9 * DAY, 1)], t)).toEqual(['b', 'a']);
    expect(puzzlesComingBack([row('a', t - 5 * DAY, 0), row('a', t - 3 * DAY, 1)], t)).toEqual([]);
    expect(puzzlesComingBack([row('a', t - 8 * DAY, 0), row('a', t - 5 * DAY, 1)], t)).toEqual(['a']);
    expect(puzzlesComingBack([row('a', t - 30 * DAY, 0), row('a', t - 20 * DAY, 1), row('a', t - 10 * DAY, 1)], t)).toEqual([]);
    // Missed again on its return: it starts over.
    expect(puzzlesComingBack([row('a', t - 8 * DAY, 0), row('a', t - 5 * DAY, 1), row('a', t - 1.5 * DAY, 0)], t)).toEqual(['a']);
  });

  it('wait on the home page before a new one', async () => {
    const list = await loadPuzzles();
    const missed = list[40];
    await logProgress({ kind: 'puzzle', ref: missed.id, score: 0 });
    expect((await puzzleInWaiting(1200))?.kind).not.toBe('again');
    const back = await puzzleInWaiting(1200, Date.now() + DAY + 1000);
    expect(back).toMatchObject({ kind: 'again', puzzle: { id: missed.id } });
  });
});

describe('a wrong try in a puzzle', () => {
  const fen = 'rnbqkb1r/pp2pp1p/3p2p1/8/3NP1n1/2N1B3/PPP2PPP/R2QKB1R w KQkq - 2 7';

  it('is answered with what the opponent does, and never with the solution', () => {
    // 7.Qd2 lets the knight take the bishop.
    const { text, stillWinning } = explainTry(fen, 'd1d2', { cp: 20, mate: null, pv: ['g4e3', 'd2e3'] });
    expect(stillWinning).toBe(false);
    expect(text).toContain('{{Nxe3}}');
    expect(text).not.toContain('Bb5');
  });

  it('is no mistake when the position stays won', () => {
    expect(explainTry(fen, 'd1d2', { cp: -420, mate: null, pv: ['g4e3'] }).stillWinning).toBe(true);
    expect(explainTry(fen, 'd1d2', { cp: null, mate: -3, pv: ['g4e3'] }).stillWinning).toBe(true);
  });
});

describe('opening mistakes to punish', () => {
  const sanAt = (moves: string) => moves.split(' ');

  it('are legal, belong to a line, and leave the player on move', () => {
    expect(new Set(TRAPS.map((t) => t.id)).size).toBe(TRAPS.length);
    for (const t of TRAPS) {
      const found = findLine(t.line);
      expect(found, t.id).not.toBeNull();
      const p = trapPosition(t);
      expect(p.side, t.id).toBe(found!.opening.side);
      expect(p.solution.length % 2, t.id).toBe(1);
      expect(p.solution.join(), t.id).not.toContain('undefined');
      // Written the way it is shown.
      const chess = new Chess();
      for (const san of [...sanAt(t.moves), ...t.solution.split(' ')]) expect(chess.move(san).san, `${t.id} ${san}`).toBe(san);
      if (t.solution.endsWith('#')) expect(chess.isCheckmate(), t.id).toBe(true);
    }
  });

  it('are never moves the repertoire itself expects from a good opponent', () => {
    const expected = new Set<string>();
    for (const opening of REPERTOIRE)
      for (const line of opening.lines) line.moves.forEach((m, i) => !isUserPly(opening, i) && expected.add(`${lineFens(line)[i].split(' ').slice(0, 4).join(' ')}|${m.san}`));
    for (const t of TRAPS) {
      const p = trapPosition(t);
      const last = sanAt(t.moves).at(-1);
      expect(expected.has(`${p.before.split(' ').slice(0, 4).join(' ')}|${last}`), t.id).toBe(false);
    }
  });

  it('follow the exact line they belong to without contradicting taught user moves', () => {
    for (const t of TRAPS) {
      const { opening, line } = findLine(t.line)!;
      const tm = sanAt(t.moves);
      let shared = 0;
      while (shared < tm.length && tm[shared] === line.moves[shared]?.san) shared++;
      expect(shared, `${t.id}: shares too few moves`).toBeGreaterThanOrEqual(4);
      // If the trap leaves the line before the final blunder, the opponent (never the player) must be the one who deviated,
      // and any intermediate player reply before the blunder must be an obvious recapture ('x'), never an unlearned quiet move.
      if (shared < tm.length - 1) {
        expect(isUserPly(opening, shared), `${t.id}: user move contradicted line at ply ${shared}`).toBe(false);
        for (let i = shared + 1; i < tm.length - 1; i++) {
          if (isUserPly(opening, i)) {
            expect(tm[i].includes('x'), `${t.id}: unlearned non-capture user move "${tm[i]}" at ply ${i}`).toBe(true);
          }
        }
      }
    }
  });

  it('open with their line and come back until they are solved', async () => {
    const all = trapsFor(null, 1200);
    expect(all.some((t) => t.line === 'sicilian-najdorf-deep')).toBe(false);
    expect(trapsFor(null, 2000).length).toBe(TRAPS.length);
    expect(trapsFor('sicilian-dragon', 1200).map((t) => t.id)).toEqual(['dragon-ng4']);
    expect(trapsFor('open-sicilian', 1200).length).toBeGreaterThan(3);
    expect(trapsOfLine({ id: 'flank-reti' })).toEqual([]);
    const [first, second] = all;
    await recordTrap(first.id, 1);
    await recordTrap(first.id, 0);
    await recordTrap(second.id, 0.5);
    const progress = await trapProgress();
    expect(trapsSolved(all, progress)).toBe(1);
    expect(trapsToTrain(all, progress, 3)[0].id).toBe(second.id);
    expect(trapsToTrain([first], progress, 3)).toEqual([first]);
  });
});

describe('endgame techniques', () => {
  it('are shown for every position, and really reach its goal', () => {
    for (const drill of ENDGAMES)
      drill.positions.forEach((p, i) => {
        const name = `${drill.id}:${i}`;
        const demo = endgameDemo(drill, i)!;
        expect(demo, name).not.toBeNull();
        expect(demo.moves.length, name).toBeGreaterThan(0);
        const chess = new Chess(p.fen);
        for (const m of demo.moves) chess.move(m.san);
        const verdict = judgeEndgame(p.goal, chess, p.side);
        if (p.goal === 'mate') expect(chess.isCheckmate() && chess.turn() !== p.side, name).toBe(true);
        if (p.goal === 'win') expect(verdict?.success, name).toBe(true);
        if (p.goal === 'draw') expect(verdict?.success ?? true, name).toBe(true);
      });
  });

  it('see the cage of a lone king close', () => {
    // The rook on h4 cuts the board in half and keeps the h-file for itself.
    expect(kingCage('8/8/8/3k4/7R/8/8/4K3 b - - 0 1', 'b')).toHaveLength(28);
    // Behind him the rook still guards: he cannot step back along its line.
    expect(kingCage('8/8/8/R2k4/8/8/8/4K3 b - - 0 1', 'b')).not.toContain('e5');
    const ladder = ENDGAMES.find((d) => d.id === 'ladder')!;
    const demo = endgameDemo(ladder, 0)!;
    const sizes = demo.fens.map((f) => kingCage(f, 'b').length);
    expect(sizes.at(-1)).toBe(1);
    expect(sizes[0]).toBeGreaterThan(20);
    expect(demoCaption(demo, demo.moves.length, 'w', 'mate')).toBe('كش مات.');
    expect(demoCaption(demo, 1, 'w', 'mate')).toMatch(/^ملكه محبوس في /);
  });
});
