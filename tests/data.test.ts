import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { TACTIC_MOTIFS } from '@/coach/motifs';
import hanging from '@/data/hanging.json';
import puzzleFile from '@/data/puzzles.json';
import { hangingPieces, moveUci, START_FEN, turnOf } from '@/lib/chessUtils';
import { loadOpeningNames, lookupOpening } from '@/engine/openingBook';
import { ENDGAMES, HOLD_MOVES, judgeEndgame } from '@/lib/endgames';
import { applyDrill, DRILL_PASS, isUserPly, REPERTOIRE, userMoves, type OpeningProgress } from '@/lib/openings';
import { motifsFromThemes, parseCsvRow, parseJsonPuzzles, pickPuzzle, type Puzzle } from '@/lib/puzzles';

describe('puzzles.json', () => {
  const { puzzles } = puzzleFile;

  it('has something for everyone, from 400 to 2500, in every motif', () => {
    expect(puzzles.length).toBeGreaterThanOrEqual(950);
    expect(Math.min(...puzzles.map((p) => p.rating))).toBeGreaterThanOrEqual(400);
    expect(puzzles.filter((p) => p.rating < 1000).length).toBeGreaterThanOrEqual(200);
    expect(Math.max(...puzzles.map((p) => p.rating))).toBeGreaterThanOrEqual(2490);
    expect(Math.max(...puzzles.map((p) => p.rating))).toBeLessThanOrEqual(2500);
    for (const motif of TACTIC_MOTIFS) expect(puzzles.filter((p) => p.motifs.includes(motif)).length, motif).toBeGreaterThanOrEqual(20);
    expect(new Set(puzzles.map((p) => p.id)).size).toBe(puzzles.length);
    // Only puzzles with a rating earned on Lichess: their ids are five letters and digits.
    for (const p of puzzles) expect(p.id).toMatch(/^[A-Za-z0-9]{5}$/);
  });

  it('has only legal solutions that end with the solver’s move', () => {
    for (const p of puzzles) {
      const chess = new Chess(p.fen);
      const moves = p.moves.split(' ');
      expect(moves.length % 2, p.id).toBe(0); // the introducing move plus an odd number of plies
      for (const uci of moves) expect(moveUci(chess, uci), `${p.id} ${uci}`).not.toBeNull();
      const mate = p.motifs.find((m) => /^mateIn\d$/.test(m));
      if (mate) {
        expect(chess.isCheckmate(), p.id).toBe(true);
        expect(moves.length, p.id).toBe(Number(mate.at(-1)) * 2);
      }
    }
  });
});

describe('Lichess importer', () => {
  const row = '00sHx,q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17,e8d7 a2e6 d7d8 f7f8,1760,80,83,72,mate mateIn2 middlegame short,https://lichess.org/yyznGmXs/black#34,Italian_Game';
  it('reads the database CSV and rejects broken rows', () => {
    expect(parseCsvRow(row)).toMatchObject({ id: 'li-00sHx', rating: 1760, motifs: ['mateIn2'] });
    expect(parseCsvRow('PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl')).toBeNull();
    expect(parseCsvRow(row.replace('e8d7', 'e8e4'))).toBeNull();
    expect(parseCsvRow('')).toBeNull();
  });
  it('reads JSON in the same shape', () => {
    const [id, fen, moves, rating, , , , themes] = row.split(',');
    const list = parseJsonPuzzles(JSON.stringify([{ PuzzleId: id, FEN: fen, Moves: moves, Rating: rating, Themes: themes }]));
    expect(list).toHaveLength(1);
    expect(motifsFromThemes(['endgame', 'crushing'])).toEqual(['endgameTactic']);
  });
});

describe('adaptive selection', () => {
  const make = (id: string, rating: number, motif: Puzzle['motifs'][number]): Puzzle => ({ id, rating, fen: START_FEN, moves: ['e2e4', 'e7e5'], motifs: [motif], imported: false });
  const list = [make('a', 1200, 'fork'), make('b', 1210, 'pin'), make('c', 2300, 'pin')];
  const count = (weights: object) => {
    const seen: Record<string, number> = {};
    for (let i = 0; i < 400; i++) {
      const p = pickPuzzle(list, { target: 1200, exclude: new Set(), weights }, () => (i + 0.5) / 400)!;
      seen[p.id] = (seen[p.id] ?? 0) + 1;
    }
    return seen;
  };
  it('stays near the player’s level and leans towards weak motifs', () => {
    expect(count({}).c).toBeUndefined();
    expect(count({ pin: 4 }).b).toBeGreaterThan(count({}).b * 1.4);
  });
  it('does not repeat a puzzle while others remain', () => {
    const p = pickPuzzle(list, { target: 1200, exclude: new Set(['a', 'b']), weights: {} });
    expect(p?.id).toBe('c');
  });
});

it('hanging.json: every position has exactly one loose piece, on the named square', () => {
  expect(hanging.length).toBeGreaterThanOrEqual(100);
  for (const h of hanging) {
    const loose = [...hangingPieces(h.fen, 'w', 200), ...hangingPieces(h.fen, 'b', 200)].filter((l) => l.type !== 'p');
    expect(loose.map((l) => l.square), h.fen).toEqual([h.square]);
  }
});

describe('repertoire.json', () => {
  it('answers every first move, with the four main openings first', () => {
    expect(REPERTOIRE.map((o) => o.id)).toEqual(['italian', 'open-sicilian', 'classical-e5', 'qgd', 'principles', 'flank']);
    const first = (i: number, n: number) => REPERTOIRE[i].lines.every((l) => l.moves.slice(0, n).length === n);
    expect(first(0, 5)).toBe(true);
    const sans = (i: number, n: number) => REPERTOIRE[i].lines[0].moves.slice(0, n).map((m) => m.san).join(' ');
    expect(sans(0, 5)).toBe('e4 e5 Nf3 Nc6 Bc4');
    expect(sans(1, 3)).toBe('e4 c5 Nf3');
    expect(sans(2, 2)).toBe('e4 e5');
    expect(sans(3, 4)).toBe('d4 d5 c4 e6');
    const fallback = REPERTOIRE[4].lines.map((l) => l.moves.slice(0, 2).map((m) => m.san).join(' '));
    expect(fallback).toEqual(expect.arrayContaining(['e4 e6', 'e4 c6', 'e4 d5', 'e4 Nf6', 'e4 g6', 'e4 b6']));
    const flank = REPERTOIRE[5].lines.map((l) => l.moves[0].san);
    expect(flank).toEqual(expect.arrayContaining(['c4', 'Nf3', 'b3', 'f4']));
    // Ids are the key of the player's progress, so two lines may never share one.
    const ids = REPERTOIRE.flatMap((o) => o.lines.map((l) => l.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('is legal, explained on every move of the player, and ends with a plan', () => {
    for (const o of REPERTOIRE)
      for (const l of o.lines) {
        const chess = new Chess();
        l.moves.forEach((m, i) => {
          expect(() => chess.move(m.san), `${l.id} ${m.san}`).not.toThrow();
          // The player learns from both sides of the board: every move says why it is played.
          expect(m.note?.length ?? 0, `${l.id} ${m.san}`).toBeGreaterThan(isUserPly(o, i) ? 20 : 8);
        });
        expect(l.plan.points.length, l.id).toBeGreaterThanOrEqual(2);
        expect(userMoves(o, l), l.id).toBeGreaterThanOrEqual(4);
      }
  });

  it('opens the deeper lines at 2000', () => {
    const deep = REPERTOIRE.flatMap((o) => o.lines).filter((l) => l.minRating > 0);
    expect(deep.length).toBeGreaterThan(0);
    expect(deep.every((l) => l.minRating === 2000)).toBe(true);
  });
});

describe('«أكمل المباراة ضد البوت» opens at 85%', () => {
  const none: OpeningProgress = { learned: false, runs: 0, best: 0, last: 0, passed: false, srs: null };
  it('stays locked below 85% and opens exactly at it', () => {
    expect(DRILL_PASS).toBe(0.85);
    const weak = applyDrill(none, 0.84);
    expect(weak).toMatchObject({ passed: false, runs: 1, best: 0.84 });
    expect(applyDrill(weak, 0.85).passed).toBe(true);
  });
  it('stays open after a weaker run, which comes back tomorrow', () => {
    const now = Date.now();
    const after = applyDrill(applyDrill(none, 1, now), 0.4, now);
    expect(after).toMatchObject({ passed: true, best: 1, last: 0.4, runs: 2 });
    expect(after.srs?.intervalDays).toBe(1);
  });
});

describe('endgames.json', () => {
  it('has three tiers of legal positions with the player on move', () => {
    expect(new Set(ENDGAMES.map((d) => d.tier))).toEqual(new Set([1, 2, 3]));
    for (const d of ENDGAMES)
      for (const p of d.positions) {
        const chess = new Chess(p.fen);
        expect(chess.isGameOver(), `${d.id} ${p.fen}`).toBe(false);
        expect(['w', 'b']).toContain(p.side);
        expect(turnOf(p.fen)).toMatch(/[wb]/);
      }
  });

  it('judges goals: mate, stalemate, decisive material and a held draw', () => {
    const mated = new Chess('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1');
    expect(judgeEndgame('mate', mated, 'w')?.success).toBe(true);
    const stale = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(judgeEndgame('mate', stale, 'w')).toMatchObject({ success: false });
    const queen = new Chess('8/8/8/8/4k3/8/8/Q5K1 w - - 0 1');
    expect(judgeEndgame('win', queen, 'w')?.success).toBe(true);
    expect(judgeEndgame('draw', queen, 'b')).toBeNull(); // only judged when the player is on move
    const held = new Chess('8/8/4k3/8/8/4K3/4P3/8 w - - 0 1');
    expect(judgeEndgame('draw', held, 'b')).toBeNull();
    expect(HOLD_MOVES).toBe(20);
  });
});

it('names openings in Arabic from the position, whatever the move order', async () => {
  const names = await loadOpeningNames();
  const chess = new Chess();
  for (const san of ['Nf3', 'Nc6', 'e4', 'e5', 'Bc4']) chess.move(san);
  expect(lookupOpening(names, chess.fen())).toMatchObject({ eco: 'C50', ar: 'الافتتاح الإيطالي' });
});
