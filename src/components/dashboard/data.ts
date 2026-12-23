import { useLiveQuery } from 'dexie-react-hooks';
import { db, type DailyLog, type GameRecord, type MistakeCard, type ProgressRecord } from '@/db/dojoDb';
import { endgameProgress, type EndgameStat } from '@/lib/endgames';
import { openingProgress, type OpeningProgress } from '@/lib/openings';

export interface HubData {
  logs: DailyLog[];
  progress: ProgressRecord[];
  endgames: Map<string, EndgameStat & { solved: boolean }>;
  openings: Map<string, OpeningProgress>;
  bestCoordinates: number;
  dueCards: number;
}

export interface TrainingData extends HubData {
  games: GameRecord[];
  cards: MistakeCard[];
}

/** Keeps the latest snapshot warm across tab switches so Home/Learn/More never flash a spinner. */
let cachedTraining: { dbName: string; data: TrainingData } | null = null;
let cachedHub: { dbName: string; data: HubData } | null = null;

/** Everything the dashboard and the roadmap read, kept live by Dexie. */
export function useTrainingData(): TrainingData | undefined {
  const initial = cachedTraining?.dbName === db.name ? cachedTraining.data : undefined;
  return useLiveQuery(
    async () => {
      const [games, logs, progress, endgames, openings, allCards] = await Promise.all([
        db.games.orderBy('createdAt').reverse().limit(60).toArray(),
        db.dailyLogs.toArray(),
        db.progressRecords.toArray(),
        endgameProgress(),
        openingProgress(),
        db.mistakeCards.toArray(),
      ]);
      const now = Date.now();
      const cards = allCards.filter((c) => !c.deletedAt);
      const data: TrainingData = {
        games: games.filter((g) => !g.deletedAt),
        cards,
        logs,
        progress,
        endgames,
        openings,
        bestCoordinates: Math.max(0, ...progress.filter((p) => p.kind === 'visionCoords').map((p) => p.score)),
        dueCards: cards.filter((c) => c.srs.dueAt <= now && c.srs.reps < 4).length,
      };
      cachedTraining = { dbName: db.name, data };
      return data;
    },
    [],
    initial,
  );
}

/** Lightweight subset for Learn & More hub tabs — avoids deserializing 60 full game analyses. */
export function useHubData(): HubData | undefined {
  const initial =
    cachedHub?.dbName === db.name
      ? cachedHub.data
      : cachedTraining?.dbName === db.name
        ? cachedTraining.data
        : undefined;
  return useLiveQuery(
    async () => {
      const now = Date.now();
      const [logs, progress, endgames, openings, dueCards] = await Promise.all([
        db.dailyLogs.toArray(),
        db.progressRecords.toArray(),
        endgameProgress(),
        openingProgress(),
        db.mistakeCards
          .where('srs.dueAt')
          .belowOrEqual(now)
          .filter((c) => !c.deletedAt && c.srs.reps < 4)
          .count(),
      ]);
      const data: HubData = {
        logs,
        progress,
        endgames,
        openings,
        bestCoordinates: Math.max(0, ...progress.filter((p) => p.kind === 'visionCoords').map((p) => p.score)),
        dueCards,
      };
      cachedHub = { dbName: db.name, data };
      return data;
    },
    [],
    initial,
  );
}
