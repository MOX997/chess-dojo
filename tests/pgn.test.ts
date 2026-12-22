import { describe, expect, it } from 'vitest';
import { detectSide, importId, parseMany, parsePgn, toGameRecord } from '@/lib/pgn';

const CHESS_COM = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.20"]
[White "SampleHero"]
[Black "opponent99"]
[Result "0-1"]
[WhiteElo "1184"]
[BlackElo "1210"]
[TimeControl "600"]
[UTCDate "2026.12.20"]
[UTCTime "18:05:11"]
[Termination "opponent99 won by checkmate"]

1. f3 {[%clk 0:09:57.1]} 1... e5 {[%clk 0:09:58]} 2. g4 {[%clk 0:09:41.1]} 2... Qh4# {[%clk 0:09:50.5]} 0-1`;

const LICHESS = `[Event "Rated rapid game"]
[Site "https://lichess.org/abcdefgh"]
[White "someone"]
[Black "samplehero"]
[Result "1/2-1/2"]
[TimeControl "900+10"]

1. e4 { [%eval 0.2] [%clk 0:15:00] } 1... c5 { [%eval 0.3] [%clk 0:15:00] } 2. Nf3 { [%clk 0:15:05] } 2... d6 (2... Nc6 3. d4) { [%clk 0:14:58] } 1/2-1/2`;

describe('PGN import', () => {
  it('reads a Chess.com game with clocks', () => {
    const g = parsePgn(CHESS_COM);
    expect(g).toMatchObject({ white: 'SampleHero', black: 'opponent99', whiteElo: 1184, result: '0-1', timeControl: '600+0' });
    expect(g.sans).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(g.moveTimes).toEqual([2900, 2000, 16_000, 7500]);
    expect(new Date(g.date!).toISOString()).toBe('2026-12-20T18:05:00.000Z');
  });

  it('reads Lichess annotations, variations and increments', () => {
    const { games, failed } = parseMany(`${CHESS_COM}\n\n${LICHESS}`);
    expect(failed).toBe(0);
    expect(games).toHaveLength(2);
    expect(games[1].sans).toEqual(['e4', 'c5', 'Nf3', 'd6']);
    expect(games[1].moveTimes).toEqual([10_000, 10_000, 5000, 12_000]);
  });

  it('knows which side is the player, whatever the letter case', () => {
    const { games } = parseMany(`${CHESS_COM}\n\n${LICHESS}`);
    expect(games.map((g) => detectSide(g, 'other, SAMPLEhero'))).toEqual(['w', 'b']);
    expect(detectSide(games[0], '')).toBeNull();
  });

  it('builds a record with the result from the player’s side', () => {
    const g = parsePgn(CHESS_COM);
    expect(toGameRecord(g, 'w')).toMatchObject({ source: 'import', outcome: 'loss', playerElo: 1184, opponentElo: 1210, reviewStatus: 'pending' });
    expect(toGameRecord(g, 'b').outcome).toBe('win');
  });

  it('gives the same game the same id', () => {
    const pastedOnWindows = parseMany(`\uFEFF${CHESS_COM.replace(/\n/g, '\r\n')}`).games[0];
    expect(importId(pastedOnWindows)).toBe(importId(parsePgn(CHESS_COM)));
    expect(importId(parsePgn(CHESS_COM))).not.toBe(importId(parsePgn(LICHESS)));
  });

  it('counts unreadable games instead of failing', () => {
    expect(parseMany('[Event "x"]\n\n1. e4 e9 *')).toEqual({ games: [], failed: 1 });
    expect(parseMany('')).toEqual({ games: [], failed: 0 });
  });

  it('reads hand-written notation, nested variations and a set-up position', () => {
    const messy = '1.e4 e5 2.Nf3! Nc6 (2...d6 3.d4 (3.Bc4 Be7) 3...exd4) {good} $1 3.Bb5 a6!? 4.Ba4 Nf6 5.0-0 ; castles\n5...Be7 1-0';
    expect(parsePgn(messy)).toMatchObject({ sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7'], result: '1-0' });
    const setup = parsePgn('[SetUp "1"]\n[FEN "8/P7/8/8/8/8/8/K6k w - - 0 1"]\n\n1. a8=Q+ *');
    expect(setup).toMatchObject({ sans: ['a8=Q+'], startFen: '8/P7/8/8/8/8/8/K6k w - - 0 1', result: '*' });
  });

  it('accepts bare moves without headers', () => {
    expect(parsePgn('1. d4 d5 2. c4 e6').sans).toEqual(['d4', 'd5', 'c4', 'e6']);
  });
});
