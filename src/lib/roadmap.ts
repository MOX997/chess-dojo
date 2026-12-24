import type { DailyLog, GameRecord, UserProfile } from '@/db/dojoDb';
import { tierCompletion } from './endgames';
import { REPERTOIRE, type OpeningProgress } from './openings';
import { needsBoardDrill } from './rating';
import { countsForStreak } from './session';
import { selectDiagnosticGames } from './timeControl';

/** The road from beginner to 2500: four steps of 500 points, each with gates that show what is still missing. */
export interface Stage {
  id: 0 | 1 | 2 | 3;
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
    from: 500,
    to: 1000,
    title: 'البداية',
    focus: 'انظر قبل كل نقلة: هل قطعي كلها في أمان؟ وهل عند الخصم قطعة مجانية؟',
    habits: ['ألغاز المات في نقلة كل يوم', 'مات الملك والوزير حتى الإتقان', 'رادار القطع المعلّقة', 'التبييت قبل النقلة العاشرة'],
  },
  {
    id: 1,
    name: 'المرحلة الأولى',
    from: 1000,
    to: 1500,
    title: 'الأساس والحساب المبكر',
    focus: 'لا تترك قطعة مجانية، واحسب نقلتين وتوقّع رد الخصم قبل أن تلعب.',
    habits: ['قائمة الفحص CCA للطرفين قبل كل نقلة', 'توقّع رد الخصم وحساب نقلتين', 'مباريات \u206610+5\u2069 أو \u206615+10\u2069 ومراجعتها بعقلك', 'النهايات الأساسية حتى الإتقان'],
  },
  {
    id: 2,
    name: 'المرحلة الثانية',
    from: 1500,
    to: 2000,
    title: 'الحساب العميق والخطط',
    focus: 'احسب 3–4 نقلات بنقلات مرشّحة، والعب بخطة استراتيجية بعد الافتتاح.',
    habits: ['مقارنة 2–3 نقلات مرشّحة والردود الدفاعية', 'هيكل وكسر البيادق والمربعات القوية', 'تحويل البيدق الزائد إلى فوز', 'الوقاية (Prophylaxis) قبل الهجوم'],
  },
  {
    id: 3,
    name: 'المرحلة الثالثة',
    from: 2000,
    to: 2500,
    title: 'العمق والإتقان',
    focus: 'افهم متى تهاجم ومتى تدافع، وادرس مباريات الأساتذة بدقة تحت الضغط.',
    habits: ['خطوط العمق وتصوّر 4+ نقلات ذهنيًا', 'لوسينا وفيليدور وفانكورا بدون تفكير', 'مباريات \u206615+10\u2069 أو \u206630+0\u2069 بتركيز كامل', 'مباريات الأساتذة وألغاز فوق 2200'],
  },
];

export const stageOf = (rating: number): Stage => STAGES.find((s) => rating < s.to) ?? STAGES[STAGES.length - 1];
export const stageById = (id: number): Stage | undefined => STAGES.find((s) => s.id === id);

/** Position inside the current stage, 0–1. */
export function stageProgress(rating: number): number {
  const s = stageOf(rating);
  return Math.max(0, Math.min(1, (rating - s.from) / (s.to - s.from)));
}

/** Opens everything that belongs to a stage: its lines, and long games in the last one. */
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
  strategyDone?: number;
  bestCoordinates: number;
}

export interface GameStats {
  analysed: number;
  blundersPerGame: number;
  accuracy: number;
}

/** Averages over the player's last ten serious analysed games (excluding bullet/3-min distortion when rapid games exist). */
export function recentStats(games: readonly GameRecord[], limit = 10): GameStats {
  const { games: selected } = selectDiagnosticGames(games, { minPlies: 20, includeEndgames: true });
  const rows = selected.slice(0, limit).map((g) => (g.playerColor === 'w' ? g.analysis!.white : g.analysis!.black));
  if (!rows.length) return { analysed: 0, blundersPerGame: 0, accuracy: 0 };
  const mean = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + pick(r), 0) / rows.length;
  return { analysed: rows.length, blundersPerGame: mean((r) => r.badges.blunder), accuracy: mean((r) => r.accuracy) };
}

const TARGETS: Record<Stage['id'], { blunders: number; accuracy: number; tier: 1 | 2 | 3; lines: number; strategy: number }> = {
  0: { blunders: 3, accuracy: 65, tier: 1, lines: 2, strategy: 0 },
  1: { blunders: 1.5, accuracy: 75, tier: 1, lines: 6, strategy: 3 },
  2: { blunders: 0.8, accuracy: 82, tier: 2, lines: 18, strategy: 6 },
  3: { blunders: 0.2, accuracy: 88, tier: 3, lines: 30, strategy: 9 },
};

/** Squares named in one minute: enough to read moves without counting. */
const COORDS_TARGET = 12;

/** What separates the player from the next stage. */
export function gatesFor(input: RoadmapInput): Gate[] {
  const stage = stageOf(input.profile.rating);
  const t = TARGETS[stage.id];
  const stats = recentStats(input.games);
  const enough = stats.analysed >= 5;
  const tier = tierCompletion(input.endgames, t.tier);
  const passed = [...input.openings.values()].filter((p) => p.passed).length;
  const strategyDone = input.strategyDone ?? 0;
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
    ...(t.strategy > 0
      ? [{ label: 'خطط الميدل جيم والاستراتيجية', current: String(strategyDone), target: String(t.strategy), progress: reach(strategyDone, t.strategy), done: strategyDone >= t.strategy, link: '/strategy' }]
      : []),
    ...(needsBoardDrill(input.profile.rating) ? [{ label: 'إحداثيات في الدقيقة', current: String(input.bestCoordinates), target: String(COORDS_TARGET), progress: reach(input.bestCoordinates, COORDS_TARGET), done: input.bestCoordinates >= COORDS_TARGET, link: '/vision' }] : []),
  ];
}

/** Last seven days, oldest first, for the activity strip. */
export function weekActivity(logs: readonly DailyLog[], dayIds: readonly string[]): { id: string; minutes: number; counted: boolean }[] {
  const map = new Map(logs.filter((l) => !l.deletedAt).map((l) => [l.id, l]));
  return dayIds.map((id) => {
    const log = map.get(id);
    const sec = log?.totalSec ?? 0;
    // Floor minutes so "10" never appears without the 10-minute streak checkmark (e.g. 9m45s stays 9).
    const minutes = sec > 0 && sec < 60 ? 1 : Math.floor(sec / 60);
    return { id, minutes, counted: log ? countsForStreak(log) : false };
  });
}
