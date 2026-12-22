import {
  BookOpen,
  Castle,
  ChessKnight,
  Eye,
  GraduationCap,
  History,
  House,
  Menu,
  Puzzle,
  RotateCcw,
  Settings,
  Swords,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  /** Longer page name, when it differs from the menu label. */
  title?: string;
  icon: LucideIcon;
  /** Other paths that keep this item highlighted. */
  also?: string[];
  hint?: string;
}

export const NAV: NavItem[] = [
  { to: '/', label: 'اليوم', icon: House, hint: 'جلسة التدريب اليومية' },
  { to: '/play', label: 'العب', icon: Swords, hint: 'مباريات ضد بوتات معايرة' },
  { to: '/tactics', label: 'تكتيك', icon: Puzzle, hint: 'ألغاز بدون عدّاد وقت' },
  { to: '/mistakes', label: 'بنك الأخطاء', icon: RotateCcw, hint: 'أخطاؤك تعود إليك حتى تتقنها' },
  { to: '/review', label: 'المراجعة', icon: History, hint: 'مبارياتك واستيراد PGN' },
  { to: '/openings', label: 'الافتتاحيات', icon: BookOpen, hint: 'خطوط بالأفكار والأسهم والخطط' },
  { to: '/endgames', label: 'النهايات', title: 'معمل النهايات', icon: Castle, hint: 'تدريب ضد Stockfish بكامل قوته' },
  { to: '/vision', label: 'معمل الرؤية', icon: Eye, hint: 'الإحداثيات والقطع المعلّقة' },
  { to: '/settings', label: 'الإعدادات', icon: Settings, hint: 'المظهر والصوت والنسخ الاحتياطي' },
];

/** The five thumb-reach tabs on phones. */
export const TABS: NavItem[] = [
  { to: '/', label: 'اليوم', icon: House },
  { to: '/play', label: 'العب', icon: Swords },
  { to: '/tactics', label: 'تكتيك', icon: Puzzle },
  { to: '/learn', label: 'تعلم', icon: GraduationCap, also: ['/openings', '/endgames', '/vision'] },
  { to: '/more', label: 'المزيد', icon: Menu, also: ['/mistakes', '/review', '/settings', '/roadmap'] },
];

const APP_NAME = 'دوجو الشطرنج';

/** What the phone header shows. Pages leave out their own title when it would say the same. */
export function headerTitle(path: string): string {
  if (path === '/roadmap') return 'خارطة الطريق';
  const item = [...NAV, ...TABS].find((n) => n.to !== '/' && (path === n.to || path.startsWith(`${n.to}/`)));
  return item ? (item.title ?? item.label) : APP_NAME;
}

export { ChessKnight as LogoIcon };
