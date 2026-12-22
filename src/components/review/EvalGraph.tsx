import { useMemo } from 'react';
import { Area, AreaChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BADGES } from '@/components/board/BadgeIcon';
import { formatScore, winPct } from '@/engine/evaluation';
import type { GameAnalysis } from '@/engine/gameAnalyzer';
import { moveNumberAt } from '@/lib/chessUtils';

interface Point {
  ply: number;
  white: number;
  label: string;
  san: string;
}

const MARKED = new Set(['brilliant', 'great', 'mistake', 'miss', 'blunder']);

/** White's winning chances across the game. One series, so no legend: the fill itself is White's share. */
export function EvalGraph({ analysis, current, onSelect }: { analysis: GameAnalysis; current: number; onSelect: (ply: number) => void }) {
  const data = useMemo<Point[]>(() => {
    const first = analysis.moves[0];
    const points: Point[] = [{ ply: 0, white: first ? (first.evalBefore.over === 'draw' ? 50 : winPct(first.evalBefore)) : 50, label: first ? formatScore(first.evalBefore) : '', san: 'البداية' }];
    for (const m of analysis.moves) {
      const n = moveNumberAt(analysis.startFen, m.ply);
      points.push({
        ply: m.ply,
        white: m.evalAfter.over === 'draw' ? 50 : winPct(m.evalAfter),
        label: formatScore(m.evalAfter),
        san: `${n}${m.color === 'w' ? '.' : '…'} ${m.san}`,
      });
    }
    return points;
  }, [analysis]);

  return (
    <div dir="ltr" className="h-28 w-full overflow-hidden rounded-lg bg-[#3f3c38]" role="img" aria-label="منحنى فرص فوز الأبيض خلال المباراة">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          onClick={(state) => {
            const ply = Number(state?.activeLabel);
            if (Number.isFinite(ply)) onSelect(ply);
          }}
          style={{ cursor: 'pointer' }}
        >
          <XAxis dataKey="ply" type="number" domain={[0, 'dataMax']} hide />
          <YAxis domain={[0, 100]} hide />
          <ReferenceLine y={50} stroke="#8d8983" strokeWidth={1} />
          <Area type="monotone" dataKey="white" stroke="#ffffff" strokeWidth={2} fill="#efeeeb" fillOpacity={1} isAnimationActive={false} activeDot={{ r: 4, fill: '#81b64c', stroke: '#fff', strokeWidth: 2 }} />
          <ReferenceLine x={current} stroke="#81b64c" strokeWidth={2} />
          {analysis.moves
            .filter((m) => MARKED.has(m.badge))
            .map((m) => (
              <ReferenceDot key={m.ply} x={m.ply} y={data[m.ply].white} r={5} fill={BADGES[m.badge].color} stroke="#262421" strokeWidth={2} />
            ))}
          <Tooltip
            cursor={{ stroke: '#cfccc7', strokeWidth: 1 }}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as Point | undefined;
              if (!active || !p) return null;
              return (
                <div className="rounded-lg bg-[#1a1917] px-2.5 py-1.5 text-xs shadow-xl">
                  <div className="font-bold">{p.san}</div>
                  <div className="num text-mute">{p.label}</div>
                </div>
              );
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
