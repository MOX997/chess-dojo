import { createContext, useContext } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/dojoDb';
import { dueEndgames, endgameProgress } from '@/lib/endgames';
import { dueLines, findLine, openingProgress } from '@/lib/openings';

export type Badges = Partial<Record<string, number>>;
const NONE: Badges = {};

/** Provided once by AppShell so Sidebar, BottomNav, Learn, and More share one live query. */
export const BadgesContext = createContext<Badges | null>(null);

/** Single live query behind the menu badges. Uses cursor counts instead of loading full records. */
export function useLiveBadges(): Badges {
  return (
    useLiveQuery(async () => {
      const now = Date.now();
      const [mistakes, progress, endgames, review] = await Promise.all([
        db.mistakeCards
          .where('srs.dueAt')
          .belowOrEqual(now)
          .filter((c) => !c.deletedAt && c.srs.reps < 4)
          .count(),
        openingProgress(),
        endgameProgress(),
        db.games
          .where('reviewStatus')
          .equals('blind')
          .filter((g) => !g.deletedAt && !g.archived)
          .count(),
      ]);
      const openings = dueLines(progress).filter((id) => findLine(id)).length;
      const dueEnd = dueEndgames(endgames).length;
      return { '/mistakes': mistakes, '/openings': openings, '/endgames': dueEnd, '/review': review, '/learn': openings + dueEnd, '/more': mistakes + review };
    }, []) ?? NONE
  );
}

/** Small counters beside menu items: reads the shared AppShell query when mounted inside it. */
export function useBadges(): Badges {
  const shared = useContext(BadgesContext);
  const local = useLiveQuery(
    async () => {
      if (shared !== null) return shared;
      const now = Date.now();
      const [mistakes, progress, endgames, review] = await Promise.all([
        db.mistakeCards
          .where('srs.dueAt')
          .belowOrEqual(now)
          .filter((c) => !c.deletedAt && c.srs.reps < 4)
          .count(),
        openingProgress(),
        endgameProgress(),
        db.games
          .where('reviewStatus')
          .equals('blind')
          .filter((g) => !g.deletedAt && !g.archived)
          .count(),
      ]);
      const openings = dueLines(progress).filter((id) => findLine(id)).length;
      const dueEnd = dueEndgames(endgames).length;
      return { '/mistakes': mistakes, '/openings': openings, '/endgames': dueEnd, '/review': review, '/learn': openings + dueEnd, '/more': mistakes + review };
    },
    [shared !== null],
  );
  return shared ?? local ?? NONE;
}
