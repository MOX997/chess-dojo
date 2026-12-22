import { BADGE_ORDER, BADGES, BadgeIcon } from '@/components/board/BadgeIcon';
import { Card, ProgressBar } from '@/components/ui';
import type { GameAnalysis, SideSummary } from '@/engine/gameAnalyzer';
import type { Color, Phase } from '@/lib/chessUtils';

const PHASE_AR: Record<Phase, string> = { opening: 'الافتتاح', middlegame: 'وسط المباراة', endgame: 'النهاية' };

/** Accuracy, estimated strength, phases and badge counts for both players. */
export function SummaryCard({ analysis, player }: { analysis: GameAnalysis; player: Color }) {
  const me = player === 'w' ? analysis.white : analysis.black;
  const them = player === 'w' ? analysis.black : analysis.white;
  const row = (label: string, mine: string | number, theirs: string | number) => (
    <tr>
      <td className="num w-20 py-1 text-center text-lg font-extrabold">{mine}</td>
      <th scope="row" className="py-1 text-center text-sm font-normal text-mute">
        {label}
      </th>
      <td className="num w-20 py-1 text-center text-lg font-bold text-soft">{theirs}</td>
    </tr>
  );
  return (
    <Card>
      <table className="w-full">
        <thead>
          <tr className="text-sm">
            <th className="font-bold">أنت</th>
            <td />
            <th className="font-bold text-soft">الخصم</th>
          </tr>
        </thead>
        <tbody>
          {row('الدقة', `${me.accuracy.toFixed(1)}%`, `${them.accuracy.toFixed(1)}%`)}
          {row('أداء تقديري', me.estimatedElo, them.estimatedElo)}
          {BADGE_ORDER.filter((b) => me.badges[b] + them.badges[b] > 0).map((b) => (
            <tr key={b}>
              <td className="num py-0.5 text-center font-bold" style={{ color: me.badges[b] ? BADGES[b].color : undefined }}>
                {me.badges[b]}
              </td>
              <td className="py-0.5">
                <span className="flex items-center justify-center gap-2 text-sm">
                  <BadgeIcon badge={b} className="size-5" />
                  {BADGES[b].name}
                </span>
              </td>
              <td className="num py-0.5 text-center font-bold text-soft">{them.badges[b]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <PhaseRows summary={me} />
      <p className="mt-3 text-xs leading-relaxed text-mute">الأداء التقديري محسوب من جودة نقلاتك في هذه المباراة وحدها، وليس تقييمًا رسميًا.</p>
    </Card>
  );
}

function PhaseRows({ summary }: { summary: SideSummary }) {
  return (
    <div className="mt-3 space-y-2 border-t border-white/8 pt-3">
      {(['opening', 'middlegame', 'endgame'] as const).map((p) => {
        const s = summary.phases[p];
        if (!s) return null;
        return (
          <div key={p} className="flex items-center gap-3 text-sm">
            <span className="w-24 shrink-0 text-soft">{PHASE_AR[p]}</span>
            <ProgressBar value={s.accuracy / 100} tone={s.accuracy >= 80 ? 'brand' : s.accuracy >= 65 ? 'gold' : 'danger'} className="flex-1" />
            <span className="num w-10 text-end font-bold">{Math.round(s.accuracy)}%</span>
          </div>
        );
      })}
    </div>
  );
}
