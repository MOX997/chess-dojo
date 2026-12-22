import { ChevronsLeft, ChevronsRight, Flame, RefreshCw } from 'lucide-react';
import { Suspense, useEffect, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button, cx, IconButton, Spinner } from '@/components/ui';
import { useStreak } from '@/lib/hooks';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { updateSettings, useProfile, useSettings } from '@/lib/settings';
import { ErrorBoundary } from './ErrorBoundary';
import { headerTitle, LogoIcon, NAV, TABS, type NavItem } from './icons';
import { SessionBar } from './SessionBar';
import { useIsImmersive } from './shellStore';

const isActive = (item: NavItem, path: string): boolean => {
  const match = (to: string) => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`));
  return match(item.to) || (item.also ?? []).some(match);
};

export function AppShell({ children }: { children: ReactNode }) {
  const { sidebarCollapsed } = useSettings();
  // Small laptops and tablets on their side: icons only, so the board gets the room.
  const narrow = useMediaQuery('(max-width: 1279px)');
  const collapsed = sidebarCollapsed || narrow;
  const immersive = useIsImmersive();
  const { pathname } = useLocation();

  useEffect(() => {
    document.documentElement.style.setProperty('--sidebar', collapsed ? '4.5rem' : '14.5rem');
  }, [collapsed]);

  // Each page starts from the top, like a native screen change.
  useEffect(() => {
    document.getElementById('scroller')?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="relative z-10 flex h-dvh overflow-hidden">
      <Sidebar collapsed={collapsed} fixed={narrow} path={pathname} />
      <div className="flex min-w-0 flex-1 flex-col">
        {!immersive && <MobileHeader path={pathname} />}
        <SessionBar />
        <main id="scroller" className="min-h-0 flex-1 overflow-y-auto overscroll-none">
          <ErrorBoundary resetKey={pathname}>
            <Suspense fallback={<Spinner />}>{children}</Suspense>
          </ErrorBoundary>
        </main>
        {!immersive && <BottomNav path={pathname} />}
      </div>
      <UpdateToast />
    </div>
  );
}

function Sidebar({ collapsed, fixed, path }: { collapsed: boolean; /** No room to expand on this screen. */ fixed: boolean; path: string }) {
  const profile = useProfile();
  const streak = useStreak();
  return (
    <aside
      className="hidden shrink-0 flex-col bg-panel transition-[width] duration-200 lg:flex"
      style={{ width: 'var(--sidebar)' }}
      aria-label="القائمة الرئيسية"
    >
      <div className={cx('flex items-center gap-2.5 px-4 py-5', collapsed && 'justify-center px-0!')}>
        <LogoIcon size={30} className="shrink-0 text-brand" aria-hidden />
        {!collapsed && <span className="text-lg font-extrabold leading-tight">دوجو الشطرنج</span>}
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            title={collapsed ? item.label : undefined}
            className={cx(
              'flex min-h-11 items-center gap-3 rounded-lg px-3 font-bold transition-colors',
              collapsed && 'justify-center px-0!',
              isActive(item, path) ? 'bg-white/10 text-ink' : 'text-soft hover:bg-white/6 hover:text-ink',
            )}
          >
            <item.icon size={22} className={cx('shrink-0', isActive(item, path) && 'text-brand')} aria-hidden />
            {!collapsed && item.label}
          </NavLink>
        ))}
      </nav>
      <div className={cx('space-y-2 p-3', collapsed && 'flex flex-col items-center')}>
        {!collapsed && (
          <div className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">{profile.name}</div>
              <div className="num text-xs text-mute">التقييم {profile.rating}</div>
            </div>
            <span className="num inline-flex items-center gap-1 font-extrabold text-gold" title="أيام متتالية">
              <Flame size={18} aria-hidden />
              {streak.current}
            </span>
          </div>
        )}
        {!fixed && (
          <IconButton
            icon={collapsed ? ChevronsLeft : ChevronsRight}
            label={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
            onClick={() => void updateSettings({ sidebarCollapsed: !collapsed })}
          />
        )}
      </div>
    </aside>
  );
}

function MobileHeader({ path }: { path: string }) {
  const profile = useProfile();
  const streak = useStreak();
  return (
    <header className="pt-safe shrink-0 bg-panel lg:hidden">
      <div className="flex h-13 items-center gap-2 px-4">
        <LogoIcon size={24} className="text-brand" aria-hidden />
        <span className="flex-1 truncate text-lg font-extrabold">{headerTitle(path)}</span>
        <span className="num inline-flex items-center gap-1 text-sm font-extrabold text-gold" aria-label={`${streak.current} يوم متتالٍ`}>
          <Flame size={17} aria-hidden />
          {streak.current}
        </span>
        <span className="num rounded-md bg-black/30 px-2 py-0.5 text-sm font-extrabold" aria-label={`التقييم ${profile.rating}`}>
          {profile.rating}
        </span>
      </div>
    </header>
  );
}

function BottomNav({ path }: { path: string }) {
  return (
    <nav className="pb-safe shrink-0 border-t border-black/30 bg-panel lg:hidden" aria-label="التنقل السفلي">
      <ul className="flex h-[var(--nav-h)]">
        {TABS.map((item) => {
          const active = isActive(item, path);
          return (
            <li key={item.to} className="flex-1">
              <NavLink
                to={item.to}
                className={cx('relative flex h-full flex-col items-center justify-center gap-0.5 text-xs font-bold', active ? 'text-ink' : 'text-mute')}
              >
                {active && <span className="absolute top-0 h-[3px] w-9 rounded-b-full bg-brand" aria-hidden />}
                <item.icon size={24} className={cx(active && 'text-brand')} aria-hidden />
                {item.label}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** A new version is installed only when the player says so, never in the middle of a game. */
function UpdateToast() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const immersive = useIsImmersive();
  if (!needRefresh || immersive) return null;
  return (
    <div className="fixed inset-x-3 bottom-[calc(var(--nav-h)+var(--safe-b)+0.75rem)] z-40 mx-auto flex max-w-md animate-rise items-center gap-3 rounded-xl bg-raised p-3 shadow-2xl lg:bottom-5">
      <RefreshCw size={20} className="shrink-0 text-brand" aria-hidden />
      <span className="flex-1 text-sm font-semibold">نسخة جديدة من التطبيق جاهزة.</span>
      <Button size="sm" variant="primary" onClick={() => void updateServiceWorker(true)}>
        تحديث
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
        لاحقًا
      </Button>
    </div>
  );
}
