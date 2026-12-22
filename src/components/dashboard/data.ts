import { useLiveQuery } from 'dexie-react-hooks';
import { db, type DailyLog, type GameRecord, type MistakeCard, type ProgressRecord } from '@/db/dojoDb';
import { endgameProgress, type EndgameStat } from '@/lib/endgames';
import { openingProgress, type OpeningProgress } from '@/lib/openings';

export interface TrainingData {
  games: GameRecord[];
  cards: MistakeCard[];
  logs: DailyLog[];
  progress: ProgressRecord[];
  endgames: Map<string, EndgameStat & { solved: boolean }>;
  openings: Map<string, OpeningProgress>;
  bestCoordinates: number;
  dueCards: number;
}

/** Everything the dashboard and the roadmap read, kept live by Dexie. */
export function useTrainingData(): TrainingData | undefined {
  return useLiveQuery(async () => {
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
    return {
      games: games.filter((g) => !g.deletedAt),
      cards,
      logs,
      progress,
      endgames,
      openings,
      bestCoordinates: Math.max(0, ...progress.filter((p) => p.kind === 'visionCoords').map((p) => p.score)),
      dueCards: cards.filter((c) => c.srs.dueAt <= now && c.srs.reps < 4).length,
    };
  }, []);
}
