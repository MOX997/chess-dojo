import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { engineIsNeeded, queuedGames, queuePlayed, runQueue, useEngineResting } from '@/lib/analysisQueue';
import { checkNewGames } from '@/lib/newGames';

/**
 * Works quietly behind the pages: brings games played since the last visit, and keeps them and
 * the games against the bots moving through the analysis while the player does something light.
 */
export function AnalysisWorker({ path }: { path: string }) {
  const waiting = useLiveQuery(async () => (await queuedGames()).length, []) ?? 0;
  const resting = useEngineResting();
  const allowed = (resting || !engineIsNeeded(path)) && waiting > 0;

  useEffect(() => void queuePlayed(), []);

  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible') void checkNewGames();
    };
    // After the first screen is drawn, and again whenever the player comes back to the app.
    const timer = setTimeout(check, 1500);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  useEffect(() => {
    if (!allowed) return;
    const abort = new AbortController();
    // A short pause, so a page that is only passed through never starts the engine.
    const timer = setTimeout(() => void runQueue(abort.signal), 600);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [allowed]);
  return null;
}
