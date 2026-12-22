import {
  BookOpen,
  Castle,
  ChartNoAxesCombined,
  Eye,
  GraduationCap,
  History,
  House,
  Menu,
  Puzzle,
  RotateCcw,
  Route,
  Settings,
  Swords,
  type LucideIcon,
} from 'lucide-react';
import { APP_NAME } from '@/lib/brand';
import { needsBoardDrill } from '@/lib/rating';

export interface NavItem {
  to: string;
  label: string;
  /** Longer page name, when it differs from the menu label. */
  title?: string;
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
  lessons: '#4fa9e2',
  openings: '#2fb5a3',
  endgames: '#a48be0',
  vision: '#5b9bd5',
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
      { to: '/play', label: 'العب', icon: Swords, hint: 'بوتات من 500 إلى 2500', color: PAGE_COLOR.play },
      { to: '/tactics', label: 'تكتيك', icon: Puzzle, hint: 'ألغاز بدون عدّاد وقت', color: PAGE_COLOR.tactics },
      { to: '/lessons', label: 'دروس التكتيك', icon: GraduationCap, hint: '12 فكرة: افهمها، العبها، تدرّب عليها', color: PAGE_COLOR.lessons },
      { to: '/openings', label: 'الافتتاحيات', icon: BookOpen, hint: 'خطوط بالأفكار والأسهم والخطط', color: PAGE_COLOR.openings },
      { to: '/endgames', label: 'النهايات', title: 'معمل النهايات', icon: Castle, hint: 'ضد Stockfish بكامل قوته', color: PAGE_COLOR.endgames },
      { to: '/vision', label: 'حفظ الرقعة', icon: Eye, hint: 'أسماء المربعات وألوانها', color: PAGE_COLOR.vision },
    ],
  },
  {
    title: 'مبارياتك',
    items: [
      { to: '/review', label: 'المراجعة', icon: History, hint: 'مبارياتك هنا وفي Chess.com وLichess', color: PAGE_COLOR.review },
      { to: '/mistakes', label: 'بنك الأخطاء', icon: RotateCcw, hint: 'أخطاؤك تعود إليك حتى تتقنها', color: PAGE_COLOR.mistakes },
      { to: '/stats', label: 'تقدّمك', icon: ChartNoAxesCombined, hint: 'رتبتك، دقتك، وأين تخسر النقاط', also: ['/roadmap'], color: PAGE_COLOR.stats },
    ],
  },
  { title: null, items: [{ to: '/settings', label: 'الإعدادات', icon: Settings, hint: 'المظهر واللاعبون والنسخ الاحتياطي', color: PAGE_COLOR.settings }] },
];

export const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** The menu for one player: the board drill leaves it once it has done its work. */
export const navFor = (rating: number): NavGroup[] => (needsBoardDrill(rating) ? NAV_GROUPS : NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.to !== '/vision') })));
export const ROADMAP_ITEM: NavItem = { to: '/roadmap', label: 'خارطة الطريق', icon: Route, hint: 'المراحل من المبتدئ إلى 2500', color: PAGE_COLOR.today };

/** The five thumb-reach tabs on phones. */
export const TABS: NavItem[] = [
  { to: '/', label: 'اليوم', icon: House, color: PAGE_COLOR.today },
  { to: '/play', label: 'العب', icon: Swords, color: PAGE_COLOR.play },
  { to: '/tactics', label: 'تكتيك', icon: Puzzle, color: PAGE_COLOR.tactics },
  { to: '/learn', label: 'تعلم', icon: GraduationCap, also: ['/lessons', '/openings', '/endgames', '/vision'], color: PAGE_COLOR.openings },
  { to: '/more', label: 'المزيد', icon: Menu, also: ['/mistakes', '/review', '/stats', '/settings', '/roadmap'], color: PAGE_COLOR.settings },
];

/** What the phone header shows. Pages leave out their own title when it would say the same. */
export function headerTitle(path: string): string {
  if (path === '/roadmap') return ROADMAP_ITEM.label;
  const item = [...NAV, ...TABS].find((n) => n.to !== '/' && (path === n.to || path.startsWith(`${n.to}/`)));
  return item ? (item.title ?? item.label) : APP_NAME;
}
