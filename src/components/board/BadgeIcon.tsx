import type { ReactNode } from 'react';
import type { MoveBadge } from '@/engine/gameAnalyzer';

export const BADGES: Record<MoveBadge, { name: string; color: string; symbol: string }> = {
  brilliant: { name: 'عبقرية', color: '#1baca6', symbol: '!!' },
  great: { name: 'رائعة', color: '#5c8bb0', symbol: '!' },
  best: { name: 'الأفضل', color: '#96bc4b', symbol: '★' },
  excellent: { name: 'ممتازة', color: '#96bc4b', symbol: '✓' },
  good: { name: 'جيدة', color: '#96af8b', symbol: '○' },
  book: { name: 'من الكتب', color: '#a88865', symbol: '📖' },
  inaccuracy: { name: 'غير دقيقة', color: '#f7c631', symbol: '?!' },
  mistake: { name: 'خطأ', color: '#e58f2a', symbol: '?' },
  miss: { name: 'فرصة ضائعة', color: '#ff7769', symbol: '✕' },
  blunder: { name: 'خطأ فادح', color: '#ca3431', symbol: '??' },
};

export const BADGE_ORDER: MoveBadge[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

const text = (value: string, size = 13, y = 16.6): ReactNode => (
  <text x="12" y={y} textAnchor="middle" fontSize={size} fontWeight="900" fontFamily="'Cairo Variable', sans-serif" fill="#fff" stroke="#fff" strokeWidth=".5">
    {value}
  </text>
);

const GLYPH: Record<MoveBadge, ReactNode> = {
  brilliant: text('!!'),
  great: text('!', 15, 17.4),
  best: <path fill="#fff" d="M12 5.2l2.05 4.35 4.75.6-3.5 3.28.9 4.7L12 15.82l-4.2 2.31.9-4.7-3.5-3.28 4.75-.6z" />,
  excellent: <path fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" d="M6.900 12.400l3.500 3.500 6.900-7.500" />,
  good: <circle cx="12" cy="12" r="4.600" fill="none" stroke="#fff" strokeWidth="2.600" />,
  book: (
    <path
      fill="#fff"
      d="M5.500 7.300c2.200-.7 4.300-.5 5.900.6v9c-1.600-1-3.700-1.200-5.900-.6zm13 0c-2.200-.7-4.300-.5-5.900.6v9c1.600-1 3.700-1.200 5.900-.6z"
    />
  ),
  inaccuracy: text('?!'),
  mistake: text('?', 15, 17.4),
  miss: <path fill="none" stroke="#fff" strokeWidth="2.900" strokeLinecap="round" d="M7.900 7.900l8.200 8.200m0-8.200l-8.200 8.200" />,
  blunder: text('??'),
};

export function BadgeIcon({ badge, className }: { badge: MoveBadge; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label={BADGES[badge].name}>
      <circle cx="12" cy="12" r="11.400" fill={BADGES[badge].color} />
      {GLYPH[badge]}
    </svg>
  );
}
