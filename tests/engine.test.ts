import { Chess } from 'chess.js';
import { afterAll, describe, expect, it } from 'vitest';
import { checkMove } from '@/coach/blunderGuard';
import { plain } from '@/coach/arabic';
import { analyzeGame } from '@/engine/gameAnalyzer';
import { MASTER_GAMES } from '@/data/masterGames';
import { chooseHumanMove, humanProfile, StockfishHumanBot, THINK_MAX_MS, THINK_MIN_MS, thinkingDelay, uciEloFor } from '@/engine/humanBot';
import { parseInfo, UciEngine } from '@/engine/uci';
import type { EngineTransport } from '@/engine/stockfishWorker';
import { cardsFromAnalysis } from '@/lib/mistakes';
import { START_FEN, toUci } from '@/lib/chessUtils';
import { testEngine } from './engine';

/** Everything here runs on the engine files that ship with the app. */
const engine = testEngine();
afterAll(() => engine.dispose());

describe('UCI controller', () => {
  it('reads info lines and skips provisional bounds', () => {
    expect(parseInfo('info depth 12 seldepth 18 multipv 2 score cp -31 nodes 9 pv e7e5 g1f3')).toEqual({ rank: 2, depth: 12, cp: -31, mate: null, pv: ['e7e5', 'g1f3'] });
    expect(parseInfo('info depth 9 multipv 1 score mate -2 pv h7h8')).toMatchObject({ mate: -2, cp: null });
    expect(parseInfo('info depth 9 score cp 20 lowerbound pv e2e4')).toBeNull();
  });

  it('returns three lines, best first', async () => {
    const r = await engine.search({ fen: START_FEN, depth: 8, multiPV: 3 });
    expect(r.lines).toHaveLength(3);
    expect(r.lines.map((l) => l.rank)).toEqual([1, 2, 3]);
    expect(r.bestMove).toMatch(/^[a-h][1-8][a-h][1-8]$/);
  });

  it('stops at once and keeps serving the queue', async () => {
    const abort = new AbortController();
    const long = engine.search({ fen: START_FEN, movetime: 60_000, signal: abort.signal });
    const next = engine.search({ fen: START_FEN, depth: 6 });
    setTimeout(() => abort.abort(), 150);
    const began = Date.now();
    expect((await long).stopped).toBe(true);
    expect((await next).lines.length).toBeGreaterThan(0);
    expect(Date.now() - began).toBeLessThan(4_000);
  });

  it('recovers cleanly if the worker crashes during initial boot', async () => {
    let attempts = 0;
    const uci = new UciEngine(() => {
      attempts++;
      const run = attempts;
      let onLine: (l: string) => void = () => undefined;
      let onCrash: (r: string) => void = () => undefined;
      const transport: EngineTransport = {
        send(cmd) {
          if (run === 1 && cmd === 'uci') {
            setTimeout(() => onCrash('boot boom'), 10);
            return;
          }
          if (cmd === 'uci') setTimeout(() => onLine('uciok'), 5);
          else if (cmd === 'isready') setTimeout(() => onLine('readyok'), 5);
          else if (cmd.startsWith('go ')) {
            setTimeout(() => {
              onLine('info depth 4 multipv 1 score cp 20 pv e2e4');
              onLine('bestmove e2e4');
            }, 5);
          }
        },
        onLine: (fn) => (onLine = fn),
        onCrash: (fn) => (onCrash = fn),
        terminate: () => undefined,
      };
      return transport;
    });
    const res = await uci.search({ fen: START_FEN, depth: 4 });
    expect(attempts).toBe(2);
    expect(res.bestMove).toBe('e2e4');
    uci.dispose();
  });
});

describe('blunder guard', () => {
  const fen = 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/3P1N2/PPP2PPP/RNBQKB1R b KQkq - 0 3';
  it('stops a move that hangs the queen and names the danger', async () => {
    const verdict = await checkMove(engine, fen, 'd8h4');
    // The path is blocked by the knight on f6, so this is not even legal: always safe to ignore.
    expect(verdict.safe).toBe(true);
    const open = 'rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 3';
    const bad = await checkMove(engine, open, 'd8h4');
    expect(bad.safe).toBe(false);
    expect(bad.dropCp).toBeGreaterThanOrEqual(200);
    expect(plain(bad.message)).toContain('الوزير على h4');
  });
  it('lets a normal move through', async () => {
    expect((await checkMove(engine, fen, 'b8c6')).safe).toBe(true);
  });
  it('warns when a forced mate is missed or allowed', async () => {
    const missed = await checkMove(engine, '6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', 'e1e2');
    expect(missed.safe).toBe(false);
    const allowed = await checkMove(engine, '4r1k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1', 'a2a7');
    expect(allowed.safe).toBe(false);
    expect(allowed.message).toContain('كش مات');
  });
});

describe('game analysis', () => {
  it('finds the blunders of a short game and turns them into cards', async () => {
    // Black falls for the scholar's mate; White is clean.
    const sans = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'];
    const analysis = await analyzeGame(engine, { sans, playerColor: 'b', opponentElo: 1200, playerScore: 0 }, { depth: 10 });
    expect(analysis).not.toBeNull();
    const last = analysis!.moves[5];
    expect(last.san).toBe('Nf6');
    expect(last.badge).toBe('blunder');
    expect(analysis!.critical).toContain(6);
    expect(analysis!.white.accuracy).toBeGreaterThan(analysis!.black.accuracy);
    expect(analysis!.opening?.eco).toMatch(/^C2/);
    const cards = cardsFromAnalysis({ id: 'g', playerColor: 'b' }, analysis!);
    expect(cards.map((c) => c.ply)).toEqual([6]);
    expect(cards[0].explanation).toContain('كش مات');
  });
});

/** The same dice on every run. */
const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe('bots', () => {
  it('get stronger settings with every step', () => {
    const levels = [1100, 1200, 1300, 1400, 1500, 1600].map((e) => humanProfile(e));
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i].temperature).toBeLessThan(levels[i - 1].temperature);
      expect(levels[i].oversight).toBeLessThan(levels[i - 1].oversight);
    }
    const uci = [1650, 1800, 1950, 2100, 2250, 2400, 2500].map(uciEloFor);
    expect([...uci].sort((a, b) => a - b)).toEqual(uci);
    expect(uci[0]).toBeGreaterThanOrEqual(1320);
    expect(uci.at(-1)).toBeLessThanOrEqual(3190);
  });

  it.each([1100, 1600, 2000])('a %i bot always plays legal moves in human time', async (elo) => {
    const bot = new StockfishHumanBot(engine);
    const chess = new Chess();
    for (let i = 0; i < 24 && !chess.isGameOver(); i++) {
      const history = chess.history({ verbose: true }).map(toUci);
      const move = await bot.chooseMove({ fen: chess.fen(), startFen: START_FEN, history, elo, remainingMs: 300_000 });
      expect(move).not.toBeNull();
      expect(move!.thinkMs).toBeGreaterThanOrEqual(THINK_MIN_MS);
      expect(move!.thinkMs).toBeLessThanOrEqual(THINK_MAX_MS);
      expect(() => chess.move(move!.uci)).not.toThrow();
    }
  });

  it('never overlooks a mate in one when the dice say "attentive"', async () => {
    const choice = await chooseHumanMove(engine, { fen: '6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', startFen: '6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', history: [], elo: 1100 }, () => 0.99);
    expect(choice?.uci).toBe('e1e8');
  });

  it('punishes a free hanging queen at 1000+ even on the worst dice roll', async () => {
    // Black left a queen hanging on d5; White's knight on c3 or bishop on c4 can capture it for free.
    const fen = 'rnb1kbnr/ppp1pppp/8/3q4/2B5/2N5/PPPP1PPP/R1BQK1NR w KQkq - 0 4';
    const choice = await chooseHumanMove(engine, { fen, startFen: fen, history: [], elo: 1000 }, () => 0.001);
    expect(['c3d5', 'c4d5']).toContain(choice?.uci);
  });

  it('saves its own hanging queen at 1100+ instead of making a blind slip', async () => {
    // White's queen on d4 is attacked by Black's knight on c6 (and undefended).
    const fen = 'r1bqkbnr/ppp2ppp/2n5/4p3/3Q4/8/PPP1PPPP/RNB1KBNR w KQkq - 0 4';
    const choice = await chooseHumanMove(engine, { fen, startFen: fen, history: [], elo: 1100 }, () => 0.001);
    expect(choice?.uci.startsWith('d4')).toBe(true);
  });

  it('plays at 1200 like people of 1200, neither silly nor like a master', async () => {
    // Fitted to ten-minute games on Chess.com. Measure again (docs/bot-calibration.md) if this fails after a change.
    const fens: string[] = [];
    for (const game of MASTER_GAMES) {
      const chess = new Chess();
      game.sans.split(' ').forEach((san, i) => {
        if ([15, 20, 25, 30, 35].includes(i)) fens.push(chess.fen());
        chess.move(san);
      });
    }
    const random = dice(1);
    let same = 0;
    let all = 0;
    for (const fen of fens) {
      const { bestMove } = await engine.search({ fen, depth: 10, fresh: true });
      for (let i = 0; i < 4; i++) {
        const choice = await chooseHumanMove(engine, { fen, startFen: fen, history: [], elo: 1200 }, random);
        all++;
        if (choice?.uci === bestMove) same++;
      }
    }
    console.info(`a 1200 bot finds the best move in ${Math.round((100 * same) / all)}% of these positions`);
    expect(same / all).toBeGreaterThan(0.3);
    expect(same / all).toBeLessThan(0.55);
  }, 60_000);

  it('hurries when its own clock is short', () => {
    expect(thinkingDelay(new Chess(), 'e2e4', 'human', 5_000, () => 1)).toBeLessThan(400);
  });

  it('emits live MultiPV lines and deduplicates moves on 1-legal-move forced positions', async () => {
    // Only 1 legal move: Kh8 -> Kh7 (in check by Ra8, Kf6 covers g7).
    const forcedFen = 'R6k/8/5K2/8/8/8/8/8 b - - 0 1';
    const seen: number[] = [];
    const res = await engine.search({
      fen: forcedFen,
      depth: 8,
      multiPV: 3,
      fresh: true,
      onLines: (lines) => seen.push(lines.length),
    });
    expect(res.lines.length).toBe(1);
    expect(res.lines[0].pv[0]).toBe('h8h7');
    expect(seen.length).toBeGreaterThan(0);
  });
});
