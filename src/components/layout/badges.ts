import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/dojoDb';
import { dueEndgames, endgameProgress } from '@/lib/endgames';
import { dueLines, findLine, openingProgress } from '@/lib/openings';

export type Badges = Partial<Record<string, number>>;
const NONE: Badges = {};

/** Small counters beside menu items: what waits for the player today. */
export function useBadges(): Badges {
  return (
    useLiveQuery(async () => {
      const [cards, progress, endgames, fresh] = await Promise.all([
        db.mistakeCards.where('srs.dueAt').belowOrEqual(Date.now()).toArray(),
        openingProgress(),
        endgameProgress(),
        db.games.where('reviewStatus').equals('blind').toArray(),
      ]);
      const mistakes = cards.filter((c) => !c.deletedAt && c.srs.reps < 4).length;
      const openings = dueLines(progress).filter((id) => findLine(id)).length;
      const dueEnd = dueEndgames(endgames).length;
      const review = fresh.filter((g) => !g.deletedAt && !g.archived).length;
      return { '/mistakes': mistakes, '/openings': openings, '/endgames': dueEnd, '/review': review, '/learn': openings + dueEnd, '/more': mistakes + review };
    }, []) ?? NONE
  );
}
