import Dexie, { type EntityTable } from 'dexie';
import type { GameAnalysis } from '@/engine/gameAnalyzer';
import type { Motif } from '@/coach/motifs';
import type { BoardThemeId, GlowColorId } from '@/components/board/boardTheme';
import type { PieceSetId } from '@/components/board/pieceSet';
import type { Color } from '@/lib/chessUtils';
import { databaseName } from '@/lib/players';
import type { SrsState } from '@/lib/srs';
import type { SurfaceChoice, WallpaperFit, WallpaperId } from '@/lib/wallpapers';

/* ------------------------------------------------------------------ */
/* Records                                                             */
/* ------------------------------------------------------------------ */

/** Every synced record carries these, so two devices can merge by last write. */
export interface Stamped {
  updatedAt: number;
  /** Soft delete: the row stays as a tombstone until every device has seen it. */
  deletedAt?: number;
}

export type SessionMode = 30 | 60 | 90;
export type LlmProvider = 'none' | 'gemini' | 'openai' | 'anthropic' | 'ollama';
export type AppIconId = 'luffy' | 'classic';

export interface Settings {
  appIcon: AppIconId;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  glowColor: GlowColorId;
  interactiveBoard: boolean;
  interactivePieces: boolean;
  /** How see-through the site is. 'auto' is glass over a wallpaper and solid without one. */
  surface: SurfaceChoice;
  wallpaper: WallpaperId;
  /** 'whole' shows the full picture, 'fill' covers the screen and crops what does not fit. */
  wallpaperFit: WallpaperFit;
  wallpaperOpacity: number;
  wallpaperBlur: number;
  sound: boolean;
  volume: number;
  vibration: boolean;
  wakeLock: boolean;
  coordinates: boolean;
  legalDots: boolean;
  autoQueen: boolean;
  /** 'auto' follows the 1100–1500 rule from the training plan. */
  blunderGuard: 'auto' | 'on' | 'off';
  antiTilt: boolean;
  /** 'auto' enables anti-guessing from 1100+; boolean values from older saves remain supported. */
  antiGuess: 'auto' | 'on' | 'off' | boolean;
  timeCoach: boolean;
  sessionMode: SessionMode;
  sidebarCollapsed: boolean;
  /** Content up to this rating was opened early by the player. 0 follows the rating alone. */
  openRating: number;
  /** The newest Chess.com game the rating was taken from. */
  levelAt: number;
  /** Accounts that new games are fetched from. */
  chesscomUser: string;
  lichessUser: string;
  /** How many of the latest games one press fetches. */
  fetchCount: number;
  /** Ignore < 8 min Blitz/Bullet games when fetching from Chess.com / Lichess so only serious Rapid games are reviewed. */
  rapidOnlyFetch: boolean;
  /** Keeps the review list at the last ten analysed games. */
  tidyGames: boolean;
  /** Names used on Chess.com / Lichess, to recognise the player in imported PGN. */
  usernames: string;
  llmProvider: LlmProvider;
  llmModel: Record<Exclude<LlmProvider, 'none'>, string>;
  ollamaUrl: string;
  syncEnabled: boolean;
  supabaseUrl: string;
}

/** Kept on this device only: never exported and never synced. */
export interface Secrets {
  id: 'secrets';
  geminiKey?: string;
  openaiKey?: string;
  anthropicKey?: string;
  supabaseAnonKey?: string;
  updatedAt: number;
}

/** Local-only custom wallpaper image: kept on this device and never synced. */
export interface LocalWallpaper {
  id: 'wallpaper';
  dataUrl: string;
  updatedAt: number;
}

export interface UserProfile extends Stamped {
  id: 'me';
  name: string;
  createdAt: number;
  onboarded: boolean;
  /** Overall dojo rating, moved by games against the calibrated bots. */
  rating: number;
  peakRating: number;
  tacticsRating: number;
  ratedGames: number;
  settings: Settings;
}

export type GameSource = 'strict' | 'sparring' | 'opening' | 'endgame' | 'position' | 'import';
export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';
export type GameOutcome = 'win' | 'loss' | 'draw' | 'unknown';
export type Termination =
  | 'checkmate'
  | 'resign'
  | 'time'
  | 'stalemate'
  | 'repetition'
  | 'fifty'
  | 'material'
  | 'agreement'
  | 'import';

export interface GameRecord extends Stamped {
  id: string;
  createdAt: number;
  source: GameSource;
  white: string;
  black: string;
  playerColor: Color;
  playerElo?: number;
  opponentElo?: number;
  ratingAfter?: number;
  /** "600+0", or "" for an untimed game. */
  timeControl: string;
  /** Only set when the game did not begin from the normal starting position. */
  startFen?: string;
  /** Opening moves that were on the board before the player took over. */
  presetPlies?: number;
  sans: string[];
  /** Milliseconds spent on each ply; empty when the game was untimed. */
  moveTimes: number[];
  result: GameResult;
  outcome: GameOutcome;
  termination: Termination;
  pgn: string;
  reviewStatus: 'pending' | 'blind' | 'done';
  analysis?: GameAnalysis;
  /** Where an imported game was played. */
  site?: 'chesscom' | 'lichess';
  /** When the game entered the list; an imported game can be much older than that. */
  addedAt?: number;
  /** Waiting for the background analysis. */
  queuedAt?: number;
  /** Pinned by the player: never tidied away. */
  keep?: boolean;
  /** Tidied away: out of the list and without move-by-move analysis, but its results still count. */
  archived?: boolean;
}

export interface MistakeCard extends Stamped {
  id: string;
  createdAt: number;
  gameId: string;
  ply: number;
  fen: string;
  /** The opponent's move that led to this position, for context. */
  lastMoveUci?: string;
  playedUci: string;
  playedSan: string;
  bestUci: string;
  bestSan: string;
  /** Other moves the engine rates almost as high. */
  alsoGood: string[];
  pv: string[];
  kind: 'blunder' | 'miss';
  winLoss: number;
  motif: Motif;
  explanation: string;
  hint: string;
  srs: SrsState;
}

export type BlockKind = 'vision' | 'tactics' | 'calculation' | 'strategy' | 'openings' | 'endgames' | 'masters' | 'play' | 'review';

export interface SessionBlock {
  kind: BlockKind;
  targetSec: number;
  spentSec: number;
  done: boolean;
  /** True when tactics were swapped for the weekly endgame session. */
  swapped?: boolean;
  /** Rated games that belong to a play block. */
  games?: number;
}

export interface DailyLog extends Stamped {
  /** Local date, YYYY-MM-DD. */
  id: string;
  mode: SessionMode;
  blocks: SessionBlock[];
  current: number;
  totalSec: number;
  completed: boolean;
  gameIds: string[];
  /** Which session of the day the blocks belong to: 1 is the daily one, the rest are extra. */
  round?: number;
  /** Rated games already played when the current session began. */
  gamesBefore?: number;
  /** The weekly endgame swap happened today, even if later sessions replaced the blocks. */
  endgameDay?: boolean;
  /** Number of normal (non-replay) 7-step cycle sessions completed today. */
  cycleCredits?: number;
  /** True while running a manual replay of a non-current cycle step so finishing it does not skip the next step. */
  isReplay?: boolean;
}

export type ProgressKind =
  | 'puzzle'
  | 'visionCoords'
  | 'visionColor'
  | 'visionHanging'
  | 'endgame'
  | 'opening'
  | 'lesson'
  | 'trap'
  | 'strategy'
  | 'calculation'
  | 'masterGame'
  | 'woodpecker'
  | 'guard'
  | 'rating'
  /** A working state on its way between devices, see lib/carry.ts. */
  | 'carry';

export interface ProgressRecord extends Stamped {
  /** Random for events; stable ("opening:italian-main") for running totals. */
  id: string;
  kind: ProgressKind;
  at: number;
  ref?: string;
  /** 0..1 for tests, or a rating for 'rating' rows. */
  score: number;
  motif?: Motif;
  data?: Record<string, unknown>;
}

export interface CustomPuzzle {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  motifs: string[];
}

/* ------------------------------------------------------------------ */
/* Database                                                            */
/* ------------------------------------------------------------------ */

export class DojoDb extends Dexie {
  userProfile!: EntityTable<UserProfile | Secrets | LocalWallpaper, 'id'>;
  games!: EntityTable<GameRecord, 'id'>;
  mistakeCards!: EntityTable<MistakeCard, 'id'>;
  dailyLogs!: EntityTable<DailyLog, 'id'>;
  progressRecords!: EntityTable<ProgressRecord, 'id'>;
  customPuzzles!: EntityTable<CustomPuzzle, 'id'>;

  constructor(name = 'chess-dojo') {
    super(name);
    this.version(1).stores({
      userProfile: 'id',
      games: 'id, createdAt, source, reviewStatus, updatedAt',
      mistakeCards: 'id, gameId, srs.dueAt, motif, updatedAt',
      dailyLogs: 'id, updatedAt',
      progressRecords: 'id, kind, at, ref, [kind+at], updatedAt',
      customPuzzles: 'id, rating',
    });
  }
}

export const db = new DojoDb(databaseName());

export const SYNC_TABLES = ['userProfile', 'games', 'mistakeCards', 'dailyLogs', 'progressRecords'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

/** YYYY-MM-DD in local time. */
export function dayId(at = Date.now()): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function logProgress(record: Omit<ProgressRecord, 'id' | 'at' | 'updatedAt'> & { id?: string }): Promise<void> {
  const now = Date.now();
  await db.progressRecords.put({
    ...record,
    id: record.id ?? `${now.toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
    at: now,
    updatedAt: now,
  });
}

export async function softDelete(table: 'games' | 'mistakeCards', id: string): Promise<void> {
  const now = Date.now();
  if (table === 'games') {
    await db.games.update(id, { deletedAt: now, updatedAt: now, analysis: undefined, pgn: '', sans: [] });
    await db.mistakeCards.where('gameId').equals(id).modify({ deletedAt: now, updatedAt: now });
  } else await db.mistakeCards.update(id, { deletedAt: now, updatedAt: now });
}

/* ------------------------------------------------------------------ */
/* JSON backup                                                         */
/* ------------------------------------------------------------------ */

export const BACKUP_VERSION = 1;

export interface Backup {
  app: 'chess-dojo';
  version: number;
  exportedAt: string;
  userProfile: UserProfile[];
  games: GameRecord[];
  mistakeCards: MistakeCard[];
  dailyLogs: DailyLog[];
  progressRecords: ProgressRecord[];
  customPuzzles: CustomPuzzle[];
}

export async function exportBackup(database: DojoDb = db): Promise<Backup> {
  const [profiles, games, mistakeCards, dailyLogs, progressRecords, customPuzzles] = await Promise.all([
    database.userProfile.toArray(),
    database.games.toArray(),
    database.mistakeCards.toArray(),
    database.dailyLogs.toArray(),
    database.progressRecords.toArray(),
    database.customPuzzles.toArray(),
  ]);
  return {
    app: 'chess-dojo',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    // API keys live in the 'secrets' row and never leave the device.
    userProfile: profiles.filter((p): p is UserProfile => p.id === 'me'),
    games,
    mistakeCards,
    dailyLogs,
    progressRecords,
    customPuzzles,
  };
}

export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('الملف ليس بصيغة JSON صحيحة.');
  }
  const data = raw as Partial<Backup> | null;
  if (!data || data.app !== 'chess-dojo') throw new Error('هذا الملف ليس نسخة احتياطية من هذا التطبيق.');
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION)
    throw new Error('النسخة الاحتياطية من إصدار أحدث. حدّث التطبيق أولًا.');
  const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
  return {
    app: 'chess-dojo',
    version: data.version,
    exportedAt: String(data.exportedAt ?? ''),
    userProfile: list<UserProfile>(data.userProfile).filter((p) => p?.id === 'me'),
    games: list(data.games),
    mistakeCards: list(data.mistakeCards),
    dailyLogs: list(data.dailyLogs),
    progressRecords: list(data.progressRecords),
    customPuzzles: list(data.customPuzzles),
  };
}

/** `merge` keeps the newest copy of each record; `replace` clears this device first. */
export async function importBackup(backup: Backup, mode: 'merge' | 'replace', database: DojoDb = db): Promise<number> {
  let written = 0;
  await database.transaction(
    'rw',
    [database.userProfile, database.games, database.mistakeCards, database.dailyLogs, database.progressRecords, database.customPuzzles],
    async () => {
      if (mode === 'replace') {
        await database.userProfile.where('id').equals('me').delete();
        await Promise.all([
          database.games.clear(),
          database.mistakeCards.clear(),
          database.dailyLogs.clear(),
          database.progressRecords.clear(),
          database.customPuzzles.clear(),
        ]);
      }
      for (const table of SYNC_TABLES) {
        const target = database.table<Stamped & { id: string }, string>(table);
        for (const row of backup[table] as (Stamped & { id: string })[]) {
          if (!row?.id) continue;
          const mine = await target.get(row.id);
          if (mine && (mine.updatedAt ?? 0) >= (row.updatedAt ?? 0)) continue;
          await target.put(row);
          written++;
        }
      }
      if (backup.customPuzzles.length) {
        await database.customPuzzles.bulkPut(backup.customPuzzles);
        written += backup.customPuzzles.length;
      }
    },
  );
  return written;
}
