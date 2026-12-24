import { Check, Crown, Lock } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { Chip, cx } from '@/components/ui';
import type { LineStatus, Opening, OpeningProgress } from '@/lib/openings';
import type { PlayPreset } from '@/pages/PlayPage';
import { isolated } from '@/coach/arabic';
import type { OpeningLine } from '@/lib/openings';

/** One colour per opening, so each is recognised before its name is read. */
const ACCENT: Record<string, string> = {
  italian: '#2fb5a3',
  'open-sicilian': '#e2734f',
  'classical-e5': '#5b9bd5',
  qgd: '#a48be0',
  principles: '#d9a441',
  flank: '#df7ba6',
};
export const accentOf = (opening: Pick<Opening, 'id'>): string => ACCENT[opening.id] ?? '#81b64c';

/** A soft wash of colour from the top corner of a card. */
export const colorWash = (color: string, strength = 22): CSSProperties => ({
  backgroundImage: `radial-gradient(120% 100% at 100% 0%, color-mix(in srgb, ${color} ${strength}%, transparent), transparent 62%)`,
});
export const accentWash = (opening: Pick<Opening, 'id'>, strength?: number): CSSProperties => colorWash(accentOf(opening), strength);

export function SideTag({ opening, className }: { opening: Pick<Opening, 'side' | 'versus'>; className?: string }) {
  return (
    <span className={cx('inline-flex min-w-0 items-center gap-1.5 text-xs font-bold text-soft', className)}>
      <span className={cx('size-3.5 shrink-0 rounded-[4px] border', opening.side === 'w' ? 'border-white bg-[#f4f1ea]' : 'border-white/45 bg-[#2a2826]')} aria-hidden />
      <span className="truncate">
        {opening.side === 'w' ? 'بالأبيض' : 'بالأسود'} ضد <bdi dir="ltr">{opening.versus}</bdi>
      </span>
    </span>
  );
}

const SEGMENT: Record<LineStatus, string> = {
  locked: 'bg-white/7',
  new: 'bg-white/16',
  learned: 'bg-m-great',
  trying: 'bg-m-mistake',
  passed: 'bg-brand',
  mastered: 'bg-gold',
};

/** One dash per line of the opening, coloured by how well it is known. */
export function Segments({ statuses, className }: { statuses: readonly LineStatus[]; className?: string }) {
  const known = statuses.filter((s) => s === 'passed' || s === 'mastered').length;
  return (
    <span className={cx('flex items-center gap-1', className)} role="img" aria-label={`نجحت في ${known} من ${statuses.length}`}>
      {statuses.map((s, i) => (
        <span key={i} className={cx('h-1.5 min-w-1.5 flex-1 rounded-full', SEGMENT[s])} />
      ))}
    </span>
  );
}

export function StatusChip({ status, progress }: { status: LineStatus; progress: OpeningProgress }) {
  const best = `${Math.round(progress.best * 100)}%`;
  if (status === 'mastered')
    return (
      <Chip tone="gold" className="shrink-0">
        <Crown size={13} aria-hidden /> متقن
      </Chip>
    );
  if (status === 'passed')
    return (
      <Chip tone="brand" className="shrink-0">
        <Check size={13} aria-hidden /> <bdi className="num">{best}</bdi>
      </Chip>
    );
  if (status === 'trying')
    return (
      <Chip className="shrink-0 bg-m-mistake/20! text-[#ffb865]!">
        أفضل <bdi className="num">{best}</bdi>
      </Chip>
    );
  if (status === 'learned') return <Chip className="shrink-0 bg-m-great/25! text-[#a9cdea]!">اختبر نفسك</Chip>;
  if (status === 'locked')
    return (
      <Chip className="shrink-0">
        <Lock size={12} aria-hidden /> مقفول
      </Chip>
    );
  return <Chip className="shrink-0">جديد</Chip>;
}

/** Circular progress with whatever belongs in the middle. */
export function Ring({ value, size = 84, stroke = 8, color = 'var(--color-brand)', children, label }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode; label: string }) {
  const r = (size - stroke) / 2;
  const around = 2 * Math.PI * r;
  const share = Math.max(0, Math.min(1, value));
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.09)" strokeWidth={stroke} />
        {share > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${around * share} ${around}`} style={{ transition: 'stroke-dasharray 500ms ease' }} />
        )}
      </svg>
      <span className="relative text-center leading-none">{children}</span>
    </span>
  );
}

/** Maps each opening family to the middlegame strategy lessons that teach what to play right after it. */
export const OPENING_STRATEGY_IDS: Record<string, readonly string[]> = {
  italian: ['king-attack', 'worst-piece', 'pawn-breaks'],
  'open-sicilian': ['king-attack', 'outposts', 'open-files'],
  'classical-e5': ['worst-piece', 'pawn-breaks', 'prophylaxis'],
  qgd: ['pawn-breaks', 'minority-attack', 'iqp-play'],
  principles: ['king-attack', 'pawn-breaks', 'good-bad-bishop'],
  flank: ['worst-piece', 'outposts', 'prophylaxis'],
};

/** The game that continues a finished line against the bot, keeping its middlegame plan visible beside the board. */
export const continuePreset = (opening: Opening, line: OpeningLine, autoStart: boolean): PlayPreset => ({
  kind: 'opening',
  title: `${isolated(opening.title)}: ${isolated(line.title)}`,
  playerColor: opening.side,
  sans: line.moves.map((m) => m.san),
  autoStart,
  goalCard: {
    badge: 'خطة ما بعد الافتتاح',
    title: `${opening.title} — كيف تكمل من هنا؟`,
    goals: (line.plan.points.length ? line.plan.points : opening.ideas).slice(0, 3),
  },
});
