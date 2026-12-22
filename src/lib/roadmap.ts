import type { DailyLog, GameRecord, UserProfile } from '@/db/dojoDb';
import { tierCompletion } from './endgames';
import { REPERTOIRE, type OpeningProgress } from './openings';
import { countsForStreak } from './session';

/** The road from beginner to 2500: a warm-up and four stages, each with gates that show what is still missing. */
export interface Stage {
  id: 0 | 1 | 2 | 3 | 4;
  /** "المرحلة الأولى" */
  name: string;
  from: number;
  to: number;
  title: string;
  focus: string;
  habits: string[];
}

export const STAGES: Stage[] = [
  {
    id: 0,
    name: 'التمهيد',
    from: 400,
    to: 1100,
    title: 'البداية',
    focus: 'انظر قبل كل نقلة: هل قطعتي في أمان؟ وهل عند الخصم قطعة مجانية؟',
    habits: ['ألغاز المات في نقلة كل يوم', 'مات الملك والوزير حتى الإتقان', 'التبييت قبل النقلة العاشرة'],
  },
  {
    id: 1,
    name: 'المرحلة الأولى',
    from: 1100,
    to: 1500,
    title: 'الأساس',
    focus: 'لا تترك قطعة مجانية، ولا تفوّت قطعة مجانية.',
    habits: ['قائمة الفحص CCA قبل كل نقلة', 'تطوير وتبييت في أول عشر نقلات', 'النهايات الأساسية حتى الإتقان'],
  },
  {
    id: 2,
    name: 'المرحلة الثانية',
    from: 1500,
    to: 1800,
    title: 'الحساب والخطط',
    focus: 'احسب ثلاث نقلات بثبات، والعب بخطة بعد الافتتاح.',
    habits: ['توقّع رد الخصم قبل أن تلعب', 'اعرف كسر البيادق في كل افتتاح تلعبه', 'حوّل البيدق الزائد إلى فوز'],
  },
  {
    id: 3,
    name: 'المرحلة الثالثة',
    from: 1800,
    to: 2100,
    title: 'الاستراتيجية والعمق',
    focus: 'افهم متى تهاجم ومتى تنتظر، وعمّق افتتاحياتك.',
    habits: ['خطوط العمق في الافتتاحيات', 'لوسينا وفيليدور بدون تفكير', 'مراجعة المباريات الفائزة أيضًا'],
  },
  {
    id: 4,
    name: 'المرحلة الرابعة',
    from: 2100,
    to: 2500,
    title: 'الإتقان',
    focus: 'الدقة تحت الضغط: كل نقلة لها سبب.',
    habits: ['مباريات بنظام \u206615+10\u2069 بتركيز كامل', 'ألغاز فوق 2200', 'أقل من خطأ فادح في كل خمس مباريات'],
  },
];

export const stageOf = (rating: number): Stage => STAGES.find((s) => rating < s.to) ?? STAGES[STAGES.length - 1];
export const stageById = (id: number): Stage | undefined => STAGES.find((s) => s.id === id);

/** Position inside the current stage, 0–1. */
export function stageProgress(rating: number): number {
  const s = stageOf(rating);
  return Math.max(0, Math.min(1, (rating - s.from) / (s.to - s.from)));
}

/** Opens everything that belongs to a stage: its lines, and long games from stage three on. */
export const openRatingFor = (stage: Pick<Stage, 'to'>): number => stage.to - 1;

export interface Gate {
  label: string;
  current: string;
  target: string;
  /** 0–1 towards the target. */
  progress: number;
  done: boolean;
  link: string;
}

export interface RoadmapInput {
  profile: Pick<UserProfile, 'rating' | 'tacticsRating'>;
  games: readonly GameRecord[];
  endgames: ReadonlyMap<string, { solved: boolean }>;
  openings: ReadonlyMap<string, OpeningProgress>;
  bestCoordinates: number;
}

export interface GameStats {
  analysed: number;
  blundersPerGame: number;
  accuracy: number;
}

/** Averages over the player's last ten analysed games. */
export function recentStats(games: readonly GameRecord[], limit = 10): GameStats {
  const rows = games
    .filter((g) => g.analysis && !g.deletedAt && g.sans.length >= 20)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit)
    .map((g) => (g.playerColor === 'w' ? g.analysis!.white : g.analysis!.black));
  if (!rows.length) return { analysed: 0, blundersPerGame: 0, accuracy: 0 };
  const mean = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + pick(r), 0) / rows.length;
  return { analysed: rows.length, blundersPerGame: mean((r) => r.badges.blunder), accuracy: mean((r) => r.accuracy) };
}

const TARGETS: Record<Stage['id'], { blunders: number; accuracy: number; tier: 1 | 2 | 3; lines: number; coords: number }> = {
  0: { blunders: 3, accuracy: 65, tier: 1, lines: 3, coords: 12 },
  1: { blunders: 1.5, accuracy: 75, tier: 1, lines: 6, coords: 20 },
  2: { blunders: 1, accuracy: 80, tier: 2, lines: 15, coords: 28 },
  3: { blunders: 0.5, accuracy: 85, tier: 3, lines: 24, coords: 32 },
  4: { blunders: 0.2, accuracy: 90, tier: 3, lines: 30, coords: 36 },
};

/** What separates the player from the next stage. */
export function gatesFor(input: RoadmapInput): Gate[] {
  const stage = stageOf(input.profile.rating);
  const t = TARGETS[stage.id];
  const stats = recentStats(input.games);
  const enough = stats.analysed >= 5;
  const tier = tierCompletion(input.endgames, t.tier);
  const passed = [...input.openings.values()].filter((p) => p.passed).length;
  const lines = Math.min(t.lines, REPERTOIRE.reduce((n, o) => n + o.lines.length, 0));
  const reach = (value: number, target: number) => Math.max(0, Math.min(1, value / target));
  const climb = (value: number) => Math.max(0, Math.min(1, (value - stage.from + 100) / (stage.to - stage.from + 100)));

  return [
    { label: 'التقييم', current: String(input.profile.rating), target: String(stage.to), progress: climb(input.profile.rating), done: input.profile.rating >= stage.to, link: '/play?mode=strict' },
    { label: 'تقييم التكتيك', current: String(input.profile.tacticsRating), target: String(stage.to), progress: climb(input.profile.tacticsRating), done: input.profile.tacticsRating >= stage.to, link: '/tactics' },
    {
      label: 'أخطاء فادحة في المباراة',
      current: stats.analysed ? stats.blundersPerGame.toFixed(1) : '—',
      target: `${t.blunders} أو أقل`,
      progress: enough ? reach(t.blunders, Math.max(t.blunders, stats.blundersPerGame)) : (stats.analysed / 5) * 0.5,
      done: enough && stats.blundersPerGame <= t.blunders,
      link: '/review',
    },
    {
      label: 'متوسط الدقة',
      current: stats.analysed ? `${Math.round(stats.accuracy)}%` : '—',
      target: `${t.accuracy}%`,
      progress: enough ? reach(stats.accuracy - 50, t.accuracy - 50) : (stats.analysed / 5) * 0.5,
      done: enough && stats.accuracy >= t.accuracy,
      link: '/review',
    },
    { label: 'نهايات المستوى', current: `${Math.round(tier * 100)}%`, target: '80%', progress: reach(tier, 0.8), done: tier >= 0.8, link: '/endgames' },
    { label: 'خطوط افتتاح ناجحة', current: String(passed), target: String(lines), progress: reach(passed, lines), done: passed >= lines, link: '/openings' },
    { label: 'إحداثيات في الدقيقة', current: String(input.bestCoordinates), target: String(t.coords), progress: reach(input.bestCoordinates, t.coords), done: input.bestCoordinates >= t.coords, link: '/vision' },
  ];
}

/** Last seven days, oldest first, for the activity strip. */
export function weekActivity(logs: readonly DailyLog[], dayIds: readonly string[]): { id: string; minutes: number; counted: boolean }[] {
  const map = new Map(logs.filter((l) => !l.deletedAt).map((l) => [l.id, l]));
  return dayIds.map((id) => {
    const log = map.get(id);
    return { id, minutes: Math.round((log?.totalSec ?? 0) / 60), counted: log ? countsForStreak(log) : false };
  });
}
