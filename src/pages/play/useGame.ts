import { Chess, type Move } from 'chess.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BoardMove } from '@/components/board/ChessBoard';
import { checkMove, type GuardVerdict } from '@/coach/blunderGuard';
import type { GameOutcome, GameRecord, GameResult, GameSource, Termination } from '@/db/dojoDb';
import { botFor, engine } from '@/engine/stockfishService';
import { clampCp, toWhite, type PositionEval } from '@/engine/evaluation';
import type { EngineLine } from '@/engine/uci';
import { canPossiblyMate, moveUci, naturalEnd, other, START_FEN, toUci, tryMove, turnOf, type Color } from '@/lib/chessUtils';
import { acquireWakeLock, haptic, releaseWakeLock } from '@/lib/deviceUtils';
import { GameClock } from '@/lib/gameClock';
import { playSound, soundForSan } from '@/lib/soundManager';
import { clearLiveGame, saveLiveGame } from './liveGame';

export interface GameConfig {
  id: string;
  source: GameSource;
  playerColor: Color;
  /** null means Stockfish at full strength. */
  botElo: number | null;
  botName: string;
  time: { initialMs: number; incrementMs: number } | null;
  startFen?: string;
  /** Moves already on the board when the player takes over. */
  presetSans?: string[];
  guard: boolean;
  evalBar: boolean;
  hints: boolean;
  premoves: boolean;
  timeCoach: boolean;
  rated: boolean;
  title?: string;
  /** Live mission checklist shown beside the board during thematic sparring games. */
  goalCard?: { badge: string; title: string; goals: string[] };
  /** Hide captured-piece material counts for stripped endgame sparring FENs. */
  hideCaptured?: boolean;
  /** Endgame drills end as soon as their goal is met. */
  stopWhen?: (chess: Chess, playerColor: Color) => { success: boolean; reason: string } | null;
}

export interface GameEndState {
  result: GameResult;
  outcome: GameOutcome;
  termination: Termination;
  /** Set when a drill goal, not the rules, ended the game. */
  goal?: { success: boolean; reason: string };
}

export interface ResumeData {
  sans: string[];
  moveTimes: number[];
  bank: Record<Color, number> | null;
}

export interface PendingGuard extends GuardVerdict {
  move: BoardMove;
}

const wait = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });

export function useGame(config: GameConfig, resume: ResumeData | null, onFinish: (record: Omit<GameRecord, 'updatedAt'>, end: GameEndState) => void) {
  const { playerColor, botElo, time } = config;
  const botColor = other(playerColor);
  const startFen = config.startFen ?? START_FEN;

  const chess = useRef<Chess>(null as unknown as Chess);
  const moveTimes = useRef<number[]>([]);
  const ended = useRef<GameEndState | null>(null);
  const guardAbort = useRef<AbortController | null>(null);
  const drawAbort = useRef<AbortController | null>(null);
  const offeringDraw = useRef(false);
  const [version, setVersion] = useState(0);
  const [end, setEnd] = useState<GameEndState | null>(null);
  const [thinking, setThinking] = useState(false);
  const [checking, setChecking] = useState(false);
  const [guard, setGuard] = useState<PendingGuard | null>(null);
  const [live, setLive] = useState<{ fen: string; line: EngineLine; value: PositionEval } | null>(null);
  const [nudge, setNudge] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  if (!chess.current) {
    const game = new Chess(startFen);
    for (const san of resume?.sans ?? config.presetSans ?? []) if (!tryMove(game, san)) break;
    chess.current = game;
    moveTimes.current = resume?.moveTimes.slice() ?? game.history().map(() => 0);
  }

  const history = useMemo<Move[]>(() => chess.current.history({ verbose: true }), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const fen = chess.current.fen();
  const turn = turnOf(fen);

  /* ---------------------------------------------------------------- */
  /* Finishing                                                         */
  /* ---------------------------------------------------------------- */

  const clockRef = useRef<GameClock | null>(null);

  const finish = useCallback(
    (winner: Color | null, termination: Termination, goal?: GameEndState['goal']) => {
      if (ended.current) return;
      const outcome: GameOutcome = goal ? (goal.success ? 'win' : 'loss') : winner === null ? 'draw' : winner === playerColor ? 'win' : 'loss';
      const result: GameResult = winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '1/2-1/2';
      const state: GameEndState = { result, outcome, termination, goal };
      ended.current = state;
      clockRef.current?.pause();
      guardAbort.current?.abort();
      drawAbort.current?.abort();
      engine.stopAll();
      setEnd(state);
      setGuard(null);
      setChecking(false);
      clearLiveGame();
      if (config.source !== 'endgame') playSound('gameEnd');

      const game = chess.current;
      const white = playerColor === 'w' ? 'أنت' : config.botName;
      const black = playerColor === 'b' ? 'أنت' : config.botName;
      const pgnGame = new Chess(startFen);
      for (const san of game.history()) pgnGame.move(san);
      const today = new Date();
      pgnGame.setHeader('Event', 'Luffy Chess training game');
      pgnGame.setHeader('Site', 'Luffy Chess');
      pgnGame.setHeader('Date', `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`);
      pgnGame.setHeader('White', playerColor === 'w' ? 'Player' : `Bot ${botElo ?? 'Stockfish'}`);
      pgnGame.setHeader('Black', playerColor === 'b' ? 'Player' : `Bot ${botElo ?? 'Stockfish'}`);
      pgnGame.setHeader('Result', result);
      if (time) pgnGame.setHeader('TimeControl', `${time.initialMs / 1000}+${time.incrementMs / 1000}`);

      finishRef.current(
        {
          id: config.id,
          createdAt: Date.now(),
          source: config.source,
          white,
          black,
          playerColor,
          opponentElo: botElo ?? undefined,
          timeControl: time ? `${time.initialMs / 1000}+${time.incrementMs / 1000}` : '',
          startFen: config.startFen,
          presetPlies: config.presetSans?.length || undefined,
          sans: game.history(),
          moveTimes: time ? moveTimes.current.slice() : [],
          result,
          outcome,
          termination,
          pgn: pgnGame.pgn(),
          reviewStatus: 'pending',
        },
        state,
      );
    },
    [config, playerColor, botElo, time, startFen],
  );

  /* ---------------------------------------------------------------- */
  /* Clock                                                             */
  /* ---------------------------------------------------------------- */

  const [clock] = useState<GameClock | null>(() => {
    if (!time) return null;
    return new GameClock(
      time.initialMs,
      time.incrementMs,
      (loser) => flagRef.current(loser),
      resume?.bank ?? undefined,
    );
  });
  clockRef.current = clock;
  const flagRef = useRef<(loser: Color) => void>(() => undefined);
  flagRef.current = (loser) => {
    const winner = other(loser);
    finish(canPossiblyMate(chess.current.fen(), winner) ? winner : null, 'time');
  };

  useEffect(() => {
    if (!clock || ended.current) return;
    // The first move of a normal game is free: the clock starts with the first press.
    const started = (resume?.sans.length ?? 0) > 0 || Boolean(config.presetSans?.length) || Boolean(config.startFen);
    if (started && !clock.active) clock.start(chess.current.turn());
    return () => clock.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock]);

  useEffect(() => {
    return () => {
      guardAbort.current?.abort();
      drawAbort.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (end) return;
    void acquireWakeLock();
    return () => void releaseWakeLock();
  }, [end]);

  /* ---------------------------------------------------------------- */
  /* Making moves                                                      */
  /* ---------------------------------------------------------------- */

  const commit = useCallback(
    (move: BoardMove, premove = false): boolean => {
      if (ended.current) return false;
      const game = chess.current;
      const played = tryMove(game, move);
      if (!played) return false;
      let spent = 0;
      const mated = game.isCheckmate();
      if (clock) {
        if (clock.active) spent = clock.press(premove ? 100 : 0);
        // Checkmate delivered on the board beats flagging; otherwise undo before saving the flagged game.
        if (!mated && clock.time(played.color) <= 0) {
          game.undo();
          flagRef.current(played.color);
          return false;
        }
      }
      moveTimes.current.push(Math.round(spent));
      playSound(soundForSan(played.san));
      if (played.color === playerColor) haptic(played.san.includes('+') ? 'check' : played.captured ? 'capture' : 'move');

      const natural = naturalEnd(game);
      const goal = natural ? null : (config.stopWhen?.(game, playerColor) ?? null);
      setGuard(null);
      setNudge(false);
      setVersion((v) => v + 1);
      if (natural) {
        const winner = natural === 'checkmate' ? played.color : null;
        const drillGoal = config.stopWhen?.(game, playerColor) ?? undefined;
        finish(winner, natural, drillGoal);
      } else if (goal) {
        finish(goal.success ? playerColor : botColor, 'agreement', goal);
      } else {
        clock?.start(game.turn());
        if (config.source !== 'endgame') {
          const { stopWhen: _unused, ...plain } = config;
          saveLiveGame({
            config: plain,
            sans: game.history(),
            moveTimes: moveTimes.current,
            bank: clock?.snapshot() ?? null,
            savedAt: Date.now(),
          });
        }
      }
      return true;
    },
    [botColor, clock, config, finish, playerColor],
  );

  /** The user's move: goes through the blunder guard first when it is on. */
  const play = useCallback(
    async (move: BoardMove, meta: { premove: boolean }): Promise<'committed' | 'guarded' | 'rejected'> => {
      if (ended.current || chess.current.turn() !== playerColor) return 'rejected';
      if (!config.guard || meta.premove) return commit(move, meta.premove) ? 'committed' : 'rejected';
      const before = chess.current.fen();
      guardAbort.current?.abort();
      const abort = new AbortController();
      guardAbort.current = abort;
      setChecking(true);
      clock?.pause();
      const known = liveRef.current?.fen === before && liveRef.current.line.depth >= 9 ? { ...liveRef.current.line, fen: before } : null;
      let ceiling: ReturnType<typeof setTimeout> | null = null;
      const safe: GuardVerdict = { safe: true, message: '', dropCp: 0 };
      // If the engine fails or stalls >3.5s, the move goes through: the guard must never block the game.
      const verdict = await Promise.race([
        checkMove(engine, before, toUci(move), known, abort.signal).catch(() => safe),
        new Promise<GuardVerdict>((resolve) => {
          ceiling = setTimeout(() => {
            abort.abort();
            resolve(safe);
          }, 3_500);
          abort.signal.addEventListener('abort', () => resolve(safe), { once: true });
        }),
      ]);
      if (ceiling) clearTimeout(ceiling);
      if (guardAbort.current === abort) guardAbort.current = null;
      setChecking(false);
      if (ended.current || chess.current.fen() !== before) return 'rejected';
      clock?.start(playerColor);
      if (verdict.safe) return commit(move) ? 'committed' : 'rejected';
      playSound('blunderAlert');
      haptic('blunder');
      setGuard({ ...verdict, move });
      return 'guarded';
    },
    [clock, commit, config.guard, playerColor],
  );

  /** Answers the guard's question: play the move anyway, or take it back. */
  const answerGuard = useCallback(
    (force: boolean) => {
      const pending = guard;
      setGuard(null);
      if (force && pending) commit(pending.move);
    },
    [commit, guard],
  );

  /* ---------------------------------------------------------------- */
  /* The opponent                                                      */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (ended.current || chess.current.turn() !== botColor) return;
    const abort = new AbortController();
    const began = performance.now();
    setThinking(true);
    void (async () => {
      const game = chess.current;
      const fenAtStart = game.fen();
      const moves = game.history({ verbose: true }).map(toUci);
      let answer: Awaited<ReturnType<ReturnType<typeof botFor>['chooseMove']>> = null;
      let timedOut = false;
      const limitMs = 12_000;
      let ceiling: ReturnType<typeof setTimeout> | null = null;
      try {
        answer = await Promise.race([
          botFor(botElo).chooseMove({
            fen: fenAtStart,
            startFen,
            history: moves,
            elo: botElo ?? 3190,
            remainingMs: clock ? clock.time(botColor) : null,
            signal: abort.signal,
          }),
          new Promise<null>((resolve) => {
            ceiling = setTimeout(() => {
              timedOut = true;
              resolve(null);
            }, limitMs);
            abort.signal.addEventListener('abort', () => resolve(null), { once: true });
          }),
        ]);
      } catch {
        answer = null;
      } finally {
        if (ceiling) clearTimeout(ceiling);
      }
      if (abort.signal.aborted || ended.current || chess.current.fen() !== fenAtStart) return;

      const pickFallback = () => {
        const legal = game.moves({ verbose: true });
        return legal.find((m) => m.captured) ?? legal[Math.floor(Math.random() * legal.length)] ?? null;
      };

      let uci = answer?.uci ?? null;
      let parsed = uci ? moveUci(new Chess(fenAtStart), uci) : null;
      if (!parsed) {
        // Engine failed, timed out, or returned a mismatched move: never leave the bot frozen.
        const pick = pickFallback();
        if (!pick) {
          setThinking(false);
          return;
        }
        parsed = pick;
        if (!answer || timedOut) setNotice('تأخر المحرك على هذا الجهاز، فلعب البوت نقلة سريعة لمواصلة المباراة.');
      }

      await wait(Math.max(0, (answer?.thinkMs ?? 700) - (performance.now() - began)), abort.signal);
      if (abort.signal.aborted || ended.current || chess.current.fen() !== fenAtStart) return;
      setThinking(false);
      commit({ from: parsed.from, to: parsed.to, promotion: parsed.promotion });
    })();
    return () => {
      abort.abort();
      setThinking(false);
    };
  }, [version, botColor, botElo, clock, commit, startFen]);

  /* ---------------------------------------------------------------- */
  /* Live evaluation (sparring only)                                   */
  /* ---------------------------------------------------------------- */

  const liveRef = useRef<{ fen: string; line: EngineLine } | null>(null);
  const wantsEval = config.evalBar || config.guard || config.hints;
  useEffect(() => {
    if (!wantsEval || ended.current || chess.current.turn() !== playerColor) return;
    const at = chess.current.fen();
    const abort = new AbortController();
    void engine.search({
      fen: at,
      depth: 15,
      movetime: 2500,
      priority: 'live',
      signal: abort.signal,
      onLines: (lines) => {
        const line = lines[0];
        if (!line || abort.signal.aborted) return;
        liveRef.current = { fen: at, line };
        if (line.depth >= 7) setLive({ fen: at, line, value: toWhite({ cp: line.cp, mate: line.mate }, turnOf(at)) });
      },
    });
    return () => abort.abort();
  }, [version, wantsEval, playerColor]);

  /* ---------------------------------------------------------------- */
  /* Silent time coach                                                 */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (!clock || !config.timeCoach) return;
    const timer = setInterval(() => {
      if (ended.current || clock.active !== playerColor) return;
      const mine = moveTimes.current.filter((_, i) => (i % 2 === 0 ? turnOf(startFen) : other(turnOf(startFen))) === playerColor);
      const current = clock.spentOnMove();
      const openingSpent = mine.slice(0, 10).reduce((a, b) => a + b, 0) + (mine.length < 10 ? current : 0);
      setNudge(current > 90_000 || (mine.length < 10 && openingSpent > 120_000));
    }, 1000);
    return () => clearInterval(timer);
  }, [clock, config.timeCoach, playerColor, startFen]);

  /* ---------------------------------------------------------------- */
  /* Other actions                                                     */
  /* ---------------------------------------------------------------- */

  const resign = useCallback(() => finish(botColor, 'resign'), [botColor, finish]);

  const offerDraw = useCallback(async (): Promise<boolean> => {
    if (ended.current || offeringDraw.current) return false;
    const game = chess.current;
    const fenAtStart = game.fen();
    const turnAtStart = game.turn();
    const plies = game.history().length;
    offeringDraw.current = true;
    drawAbort.current?.abort();
    const abort = new AbortController();
    drawAbort.current = abort;
    try {
      const result = await engine.search({ fen: fenAtStart, depth: 11, movetime: 900, signal: abort.signal });
      const line = result.lines[0];
      if (!line || abort.signal.aborted || ended.current || chess.current.fen() !== fenAtStart) return false;
      const forBot = turnAtStart === botColor ? clampCp(line) : -clampCp(line);
      const accepts = (plies >= 60 && forBot <= 40) || (plies >= 30 && forBot <= -120);
      if (accepts) finish(null, 'agreement');
      else setNotice('البوت رفض التعادل. واصل اللعب.');
      return accepts;
    } catch {
      return false;
    } finally {
      offeringDraw.current = false;
      if (drawAbort.current === abort) drawAbort.current = null;
    }
  }, [botColor, finish]);

  /** Sparring only: goes back to the player's previous decision. */
  const takeback = useCallback(() => {
    if (ended.current) return;
    const game = chess.current;
    const floor = config.presetSans?.length ?? 0;
    const steps = game.turn() === playerColor ? 2 : 1;
    if (game.history().length - steps < floor) return;
    guardAbort.current?.abort();
    drawAbort.current?.abort();
    setChecking(false);
    engine.stopAll();
    for (let i = 0; i < steps; i++) {
      game.undo();
      moveTimes.current.pop();
    }
    clock?.pause();
    clock?.start(game.turn());
    if (config.source !== 'endgame') {
      const { stopWhen: _unused, ...plain } = config;
      saveLiveGame({
        config: plain,
        sans: game.history(),
        moveTimes: moveTimes.current,
        bank: clock?.snapshot() ?? null,
        savedAt: Date.now(),
      });
    }
    setGuard(null);
    setVersion((v) => v + 1);
  }, [clock, config, playerColor]);

  const canTakeback = !end && history.length - (turn === playerColor ? 2 : 1) >= (config.presetSans?.length ?? 0);

  return {
    fen,
    history,
    turn,
    clock,
    end,
    thinking,
    checking,
    guard,
    nudge,
    notice,
    clearNotice: () => setNotice(null),
    live: live?.fen === fen ? live : null,
    lastEval: live?.value ?? null,
    play,
    answerGuard,
    resign,
    offerDraw,
    takeback,
    canTakeback,
  };
}

export type GameApi = ReturnType<typeof useGame>;
