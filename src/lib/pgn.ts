import { Chess } from 'chess.js';
import type { GameOutcome, GameRecord, GameResult } from '@/db/dojoDb';
import { START_FEN, turnOf, type Color } from './chessUtils';
import { hash8 } from './hash';

export interface ParsedGame {
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result: GameResult;
  /** Milliseconds since 1970, or null when the PGN has no usable date. */
  date: number | null;
  timeControl: string;
  startFen?: string;
  sans: string[];
  moveTimes: number[];
  pgn: string;
}

/** Splits a file with many games at every new header block. */
export function splitPgn(text: string): string[] {
  const clean = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').trim();
  if (!clean) return [];
  if (!clean.startsWith('[')) return [clean];
  const parts = clean.split(/\n(?=\[Event\s)/);
  return parts.map((p) => p.trim()).filter(Boolean);
}

const seconds = (clock: string): number => clock.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);

/** Time spent per ply, rebuilt from the [%clk] comments that Chess.com and Lichess add. */
export function moveTimesFromClocks(pgn: string, timeControl: string, plies: number): number[] {
  const clocks = [...pgn.matchAll(/\[%clk\s+([\d:.]+)\]/g)].map((m) => seconds(m[1]));
  if (clocks.length < plies || plies === 0) return [];
  const [base, inc] = timeControl.split('+').map(Number);
  if (!Number.isFinite(base)) return [];
  const increment = Number.isFinite(inc) ? inc : 0;
  const left = [base, base];
  return clocks.slice(0, plies).map((c, i) => {
    const side = i % 2;
    const spent = Math.max(0, left[side] + increment - c);
    left[side] = c;
    return Math.round(spent * 1000);
  });
}

/** Reads the [Tag "value"] block and returns what follows it. */
function readHeaders(text: string): { headers: Record<string, string>; movetext: string } {
  const headers: Record<string, string> = {};
  const tag = /^\s*\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]/;
  let rest = text;
  for (let m = tag.exec(rest); m; m = tag.exec(rest)) {
    headers[m[1]] = m[2].replace(/\\(.)/g, '$1');
    rest = rest.slice(m[0].length);
  }
  return { headers, movetext: rest };
}

/** The game itself without side variations. Comments stay, because they carry the clocks. */
function mainLine(movetext: string): string {
  let out = '';
  let depth = 0;
  for (let i = 0; i < movetext.length; i++) {
    const c = movetext[i];
    if (c === '{' || c === ';') {
      const end = movetext.indexOf(c === '{' ? '}' : '\n', i);
      const stop = end < 0 ? movetext.length : end + 1;
      if (c === '{' && !depth) out += ` ${movetext.slice(i, stop)} `;
      i = stop - 1;
    } else if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (!depth) out += c;
  }
  return out;
}

/** Bare moves: no comments, move numbers, annotation marks or result. */
const moveTokens = (line: string): string[] =>
  line
    .replace(/\{[^}]*\}?/g, ' ')
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\s*\.+/g, ' ')
    .replace(/\be\.?p\.?(?=\s|$)/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/[!?]+$/, '').replace(/0-0-0/, 'O-O-O').replace(/0-0/, 'O-O'))
    .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(t));

/**
 * Tolerant reader for games from Chess.com, Lichess, ChessBase and hand-typed text. Only the main
 * line matters here, so variations and annotations are skipped rather than validated.
 */
export function parsePgn(text: string): ParsedGame {
  const { headers: h, movetext } = readHeaders(text);
  const line = mainLine(movetext);
  const chess = h.FEN ? new Chess(h.FEN) : new Chess();
  for (const token of moveTokens(line)) chess.move(token, { strict: false });
  const sans = chess.history();
  if (!sans.length) throw new Error('empty');
  const elo = (v: string | undefined) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const stamp = (h.UTCDate ?? h.Date ?? '').match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
  const time = (h.UTCTime ?? '').match(/^(\d{2}):(\d{2})/);
  const date = stamp ? Date.UTC(+stamp[1], +stamp[2] - 1, +stamp[3], time ? +time[1] : 12, time ? +time[2] : 0) : null;
  const ending = line.replace(/\{[^}]*\}?/g, ' ').match(/(1-0|0-1|1\/2-1\/2)\s*$/)?.[1];
  const result = (['1-0', '0-1', '1/2-1/2'].includes(h.Result ?? '') ? h.Result : (ending ?? '*')) as GameResult;
  const timeControl = h.TimeControl && /^\d+(\+\d+)?$/.test(h.TimeControl) ? (h.TimeControl.includes('+') ? h.TimeControl : `${h.TimeControl}+0`) : '';
  const first = chess.history({ verbose: true })[0].before;
  return {
    white: h.White && h.White !== '?' ? h.White : 'الأبيض',
    black: h.Black && h.Black !== '?' ? h.Black : 'الأسود',
    whiteElo: elo(h.WhiteElo),
    blackElo: elo(h.BlackElo),
    result,
    date,
    timeControl,
    startFen: first === START_FEN ? undefined : first,
    sans,
    moveTimes: timeControl ? moveTimesFromClocks(line, timeControl, sans.length) : [],
    pgn: text,
  };
}

export function parseMany(text: string): { games: ParsedGame[]; failed: number } {
  const games: ParsedGame[] = [];
  let failed = 0;
  for (const part of splitPgn(text)) {
    try {
      games.push(parsePgn(part));
    } catch {
      failed++;
    }
  }
  return { games, failed };
}

/** Finds the player's side from the usernames saved in Settings. */
export function detectSide(game: Pick<ParsedGame, 'white' | 'black'>, usernames: string): Color | null {
  const names = usernames
    .split(/[,،\s]+/)
    .map((n) => n.trim().toLowerCase())
    .filter(Boolean);
  if (names.includes(game.white.toLowerCase())) return 'w';
  if (names.includes(game.black.toLowerCase())) return 'b';
  return null;
}

export function outcomeFor(result: GameResult, side: Color): GameOutcome {
  if (result === '1/2-1/2') return 'draw';
  if (result === '*') return 'unknown';
  return (result === '1-0') === (side === 'w') ? 'win' : 'loss';
}

/** The same game always gets the same id, so importing it twice never makes a copy. */
export const importId = (game: ParsedGame): string => `pgn-${hash8([game.white, game.black, game.date ?? '', game.startFen ?? '', ...game.sans].join(' '))}`;

export function toGameRecord(game: ParsedGame, side: Color): GameRecord {
  const now = Date.now();
  return {
    id: importId(game),
    createdAt: game.date ?? now,
    updatedAt: now,
    source: 'import',
    white: game.white,
    black: game.black,
    playerColor: side,
    playerElo: side === 'w' ? game.whiteElo : game.blackElo,
    opponentElo: side === 'w' ? game.blackElo : game.whiteElo,
    timeControl: game.timeControl,
    startFen: game.startFen,
    sans: game.sans,
    moveTimes: game.moveTimes,
    result: game.result,
    outcome: outcomeFor(game.result, side),
    termination: 'import',
    pgn: game.pgn,
    reviewStatus: 'pending',
  };
}

/** The colour that made the first move of a stored game. */
export const firstColor = (game: Pick<GameRecord, 'startFen'>): Color => turnOf(game.startFen ?? START_FEN);
