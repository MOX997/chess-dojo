import {
  BookOpen,
  Brain,
  Castle,
  ChartNoAxesCombined,
  Compass,
  Crown,
  Eye,
  GraduationCap,
  History,
  House,
  Menu,
  Microscope,
  Puzzle,
  RotateCcw,
  Route,
  ScanSearch,
  Settings,
  Swords,
  type LucideIcon,
} from 'lucide-react';
import { APP_NAME } from '@/lib/brand';
import { needsBoardDrill } from '@/lib/rating';
import { getProfile } from '@/lib/settings';

export interface NavItem {
  to: string;
  label: string;
  /** Longer page name, when it differs from the menu label. */
  title?: string;
  /** The page name on the narrow phone header, when the full one would be cut there. */
  short?: string;
  icon: LucideIcon;
  /** Other paths that keep this item highlighted. */
  also?: string[];
  hint?: string;
  /** The page's own colour, used on its tile in menus. */
  color: string;
}

export const PAGE_COLOR = {
  today: '#81b64c',
  play: '#81b64c',
  tactics: '#e58f2a',
  calculation: '#f59e0b',
  lessons: '#4fa9e2',
  strategy: '#14b8a6',
  openings: '#2fb5a3',
  endgames: '#a48be0',
  masters: '#f7c631',
  vision: '#5b9bd5',
  analysis: '#38bdf8',
  mistakes: '#e4605d',
  review: '#f7c631',
  stats: '#df7ba6',
  settings: '#a9a59f',
} as const;

export interface NavGroup {
  title: string | null;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  { title: null, items: [{ to: '/', label: 'اليوم', icon: House, hint: 'جلسة التدريب اليومية', color: PAGE_COLOR.today }] },
  {
    title: 'تدريب',
    items: [
      { to: '/play', label: 'العب', icon: Swords, hint: 'بوتات من 500 إلى 2500 مع زيادة وقت', color: PAGE_COLOR.play },
      { to: '/tactics', label: 'تكتيك', icon: Puzzle, hint: 'ألغاز بدون عدّاد وقت + منع التخمين', color: PAGE_COLOR.tactics },
      { to: '/calculation', label: 'الحساب', title: 'مدرّب الحساب والتصوّر', short: 'الحساب والتصوّر', icon: Brain, hint: 'تصوّر ذهني، نقلات مرشّحة، ونقّار الخشب', color: PAGE_COLOR.calculation },
      { to: '/lessons', label: 'دروس التكتيك', icon: GraduationCap, hint: '12 فكرة: افهمها، العبها، تدرّب عليها', color: PAGE_COLOR.lessons },
      { to: '/strategy', label: 'الاستراتيجية', title: 'الاستراتيجية ووسط المباراة', short: 'الاستراتيجية', icon: Compass, hint: 'الخطط، كسر البيادق، الوقاية، وتحويل الأفضلية', color: PAGE_COLOR.strategy },
      { to: '/openings', label: 'الافتتاحيات', icon: BookOpen, hint: 'خطوط بالأفكار والأسهم والخطط والأفخاخ', color: PAGE_COLOR.openings },
      { to: '/endgames', label: 'النهايات', title: 'معمل النهايات', icon: Castle, hint: 'ضد Stockfish مع مراجعة متباعدة SRS', color: PAGE_COLOR.endgames },
      { to: '/masters', label: 'مباريات الأساتذة', icon: Crown, hint: 'خمّن نقلة الأستاذ في 8 مباريات خالدة', color: PAGE_COLOR.masters },
      { to: '/vision', label: 'رؤية الرقعة', title: 'رؤية الرقعة والقطع المعلّقة', short: 'رؤية الرقعة', icon: Eye, hint: 'رادار القطع المعلّقة (3 ثوانٍ) والإحداثيات', color: PAGE_COLOR.vision },
    ],
  },
  {
    title: 'مبارياتك وتحليلك',
    items: [
      { to: '/review', label: 'المراجعة', icon: History, hint: 'مبارياتك هنا وفي Chess.com وLichess', color: PAGE_COLOR.review },
      { to: '/analysis', label: 'رقعة التحليل', title: 'رقعة التحليل الحرة', icon: Microscope, hint: 'تحليل Stockfish 19 حي لأي FEN أو PGN', color: PAGE_COLOR.analysis },
      { to: '/mistakes', label: 'بنك الأخطاء', icon: RotateCcw, hint: 'أخطاؤك تعود إليك حتى تتقنها', color: PAGE_COLOR.mistakes },
      { to: '/stats', label: 'تقدّمك', icon: ChartNoAxesCombined, hint: 'رتبتك، دقتك، وأين تخسر النقاط', also: ['/roadmap'], color: PAGE_COLOR.stats },
    ],
  },
  { title: null, items: [{ to: '/settings', label: 'الإعدادات', icon: Settings, hint: 'المظهر واللاعبون والنسخ الاحتياطي', color: PAGE_COLOR.settings }] },
];

export const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/**
 * Learning the names and colours of the squares is for beginners. Past them the same page keeps
 * one exercise, the pieces that hang, and goes by that name.
 */
const RADAR: Partial<NavItem> = { label: 'القطع المعلّقة', title: 'القطع المعلّقة', short: undefined, icon: ScanSearch, hint: 'اكتشف القطعة المهددة بدون حماية' };
const fit = (item: NavItem, rating: number): NavItem => (item.to === '/vision' && !needsBoardDrill(rating) ? { ...item, ...RADAR } : item);
export const navFor = (rating: number): NavGroup[] => NAV_GROUPS.map((g) => ({ ...g, items: g.items.map((i) => fit(i, rating)) }));
/** One entry of the menu, as this player sees it. */
export const navItem = (to: string, rating: number): NavItem => fit(NAV.find((n) => n.to === to)!, rating);
export const ROADMAP_ITEM: NavItem = { to: '/roadmap', label: 'خارطة الطريق', icon: Route, hint: 'المراحل من المبتدئ إلى 2500', color: PAGE_COLOR.today };

/** The five thumb-reach tabs on phones. */
export const TABS: NavItem[] = [
  { to: '/', label: 'اليوم', icon: House, color: PAGE_COLOR.today },
  { to: '/play', label: 'العب', icon: Swords, color: PAGE_COLOR.play },
  { to: '/tactics', label: 'تكتيك', icon: Puzzle, also: ['/calculation'], color: PAGE_COLOR.tactics },
  { to: '/learn', label: 'تعلم', icon: GraduationCap, also: ['/lessons', '/strategy', '/openings', '/endgames', '/masters', '/vision'], color: PAGE_COLOR.openings },
  { to: '/more', label: 'المزيد', icon: Menu, also: ['/mistakes', '/review', '/analysis', '/stats', '/settings', '/roadmap'], color: PAGE_COLOR.settings },
];

const pageOf = (path: string, rating: number): NavItem | undefined => {
  if (path === '/roadmap') return ROADMAP_ITEM;
  const found = [...NAV, ...TABS].find((n) => n.to !== '/' && (path === n.to || path.startsWith(`${n.to}/`)));
  return found && fit(found, rating);
};

/** The page's name. Pages leave out their own title on phones when it is this one, because the header shows it. */
export function headerTitle(path: string, rating = getProfile().rating): string {
  const item = pageOf(path, rating);
  return item ? (item.title ?? item.label) : APP_NAME;
}

/** The same name as the phone header writes it, next to the account button, the streak and the rating. */
export const headerText = (path: string, rating: number): string => pageOf(path, rating)?.short ?? headerTitle(path, rating);
