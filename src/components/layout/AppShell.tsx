import { ChevronsLeft, ChevronsRight, CloudOff, Flame, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { Fragment, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { AccountDialog } from '@/components/auth/AuthScreen';
import { openAccount } from '@/components/auth/accountView';
import { Button, cx, IconButton, ProgressBar, Spinner } from '@/components/ui';
import { syncState, useSyncInfo } from '@/db/cloudSync';
import { APK_URL, openUpdate, useUpdateState, watchForUpdates } from '@/lib/appUpdate';
import { engineIsNeeded } from '@/lib/analysisQueue';
import { APP_NAME, APP_TAGLINE } from '@/lib/brand';
import { useStreak } from '@/lib/hooks';
import { isNative } from '@/lib/native';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { updateSettings, useProfile, useSettings } from '@/lib/settings';
import { ErrorBoundary } from './ErrorBoundary';
import { AnalysisWorker } from './AnalysisWorker';
import { BadgesContext, useBadges, useLiveBadges } from './badges';
import { headerText, navFor, TABS, type NavItem } from './icons';
import { LogoIcon } from './Logo';
import { SessionBar } from './SessionBar';
import { useHasOwnTitle, useIsImmersive } from './shellStore';

const isActive = (item: NavItem, path: string): boolean => {
  const match = (to: string) => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`));
  return match(item.to) || (item.also ?? []).some(match);
};

export function AppShell({ children }: { children: ReactNode }) {
  const { sidebarCollapsed } = useSettings();
  const desktop = useMediaQuery('(min-width: 1024px)');
  // Small laptops and tablets on their side: icons only, so the board gets the room.
  const narrow = useMediaQuery('(max-width: 1279px)');
  const collapsed = sidebarCollapsed || narrow;
  const immersive = useIsImmersive();
  const titled = useHasOwnTitle();
  const { pathname } = useLocation();
  const badges = useLiveBadges();

  useEffect(() => {
    document.documentElement.style.setProperty('--sidebar', desktop ? (collapsed ? '4.5rem' : '14.5rem') : '0px');
  }, [desktop, collapsed]);

  // Each page starts from the top, like a native screen change.
  useEffect(() => {
    document.getElementById('scroller')?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <BadgesContext.Provider value={badges}>
      <div className="relative z-10 flex h-dvh overflow-hidden">
        {desktop && <Sidebar collapsed={collapsed} fixed={narrow} path={pathname} />}
        <div className="flex min-w-0 flex-1 flex-col">
          {!desktop && !immersive && (titled ? <div className="glass-bar pt-safe shrink-0 bg-panel" /> : <MobileHeader path={pathname} />)}
          <SessionBar />
          <main id="scroller" className="min-h-0 flex-1 overflow-y-auto overscroll-none">
            <ErrorBoundary resetKey={pathname}>
              <Suspense fallback={<Spinner />}>{children}</Suspense>
            </ErrorBoundary>
          </main>
          {!desktop && !immersive && <BottomNav path={pathname} />}
        </div>
        <AccountDialog />
        {isNative() ? <PhoneUpdate /> : <SiteUpdate />}
        <AnalysisWorker path={pathname} />
      </div>
    </BadgesContext.Provider>
  );
}

function Sidebar({ collapsed, fixed, path }: { collapsed: boolean; /** No room to expand on this screen. */ fixed: boolean; path: string }) {
  const profile = useProfile();
  const streak = useStreak();
  const badges = useBadges();
  const sync = useSyncInfo();
  const state = syncState(sync);
  return (
    <aside
      className="glass-bar hidden shrink-0 flex-col bg-panel transition-[width] duration-200 lg:flex"
      style={{ width: 'var(--sidebar)' }}
      aria-label="القائمة الرئيسية"
    >
      <div className={cx('flex items-center gap-2.5 px-4 pt-4 pb-3', collapsed && 'justify-center px-0!')}>
        <LogoIcon size={42} className="shrink-0" aria-hidden />
        {!collapsed && (
          <span className="leading-none">
            <span dir="ltr" className="block text-end text-[1.4rem] leading-[1.3] font-black whitespace-nowrap">{APP_NAME}</span>
            <span className="block text-xs font-semibold text-mute">{APP_TAGLINE}</span>
          </span>
        )}
      </div>
      <nav className="flex-1 overflow-y-auto px-2">
        {navFor(profile.rating).map((group, g) => (
          <Fragment key={g}>
            {group.title && (collapsed ? <hr className="mx-3 my-1.5 border-white/8" /> : <div className="px-3 pt-2 pb-0.5 text-xs font-bold text-mute">{group.title}</div>)}
            {!group.title && g > 0 && <hr className="mx-3 my-1.5 border-white/8" />}
            {group.items.map((item) => {
              const active = isActive(item, path);
              const count = badges[item.to] ?? 0;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={collapsed ? item.label : undefined}
                  className={cx(
                    'relative flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-[15px] font-bold transition-colors',
                    collapsed && 'justify-center px-0!',
                    active ? 'bg-white/10 text-ink' : 'text-soft hover:bg-white/6 hover:text-ink',
                  )}
                >
                  {active && <span className="absolute inset-y-2 start-0 w-1 rounded-e-full bg-brand" aria-hidden />}
                  <item.icon size={22} className={cx('shrink-0', active && 'text-brand')} aria-hidden />
                  {!collapsed && <span className="flex-1">{item.label}</span>}
                  {count > 0 && (
                    <span className={cx('num grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-xs font-black text-[#302e2b]', collapsed && 'absolute -top-1 end-0')} aria-label={`${count} في انتظارك`}>
                      {Math.min(count, 99)}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </Fragment>
        ))}
      </nav>
      <div className={cx('space-y-2 p-3', collapsed && 'flex flex-col items-center')}>
        {/* Syncing runs by itself, so it only speaks up when training has not reached the account. */}
        {state !== 'ok' && (
          <button
            type="button"
            onClick={() => openAccount()}
            title={state === 'out' ? 'سجّل الدخول ليُحفظ تدريبك' : 'لم يُحفظ آخر تدريبك في حسابك بعد'}
            className={cx('flex items-center gap-2 rounded-xl bg-gold/16 px-3 py-2 text-sm font-extrabold text-gold transition-colors hover:bg-gold/25', collapsed ? 'size-10 justify-center px-0!' : 'w-full')}
          >
            {state === 'out' ? <LogIn size={18} className="shrink-0" aria-hidden /> : <CloudOff size={18} className="shrink-0" aria-hidden />}
            {!collapsed && <span className="truncate">{state === 'out' ? 'تسجيل الدخول' : 'لم يُحفظ بعد'}</span>}
          </button>
        )}
        {state !== 'out' && (
          <button
            type="button"
            onClick={() => openAccount('signOut')}
            title={`تسجيل الخروج (${sync.email})`}
            className={cx('flex items-center gap-2 rounded-xl bg-white/7 px-3 py-2 text-sm font-extrabold text-soft transition-colors hover:bg-white/12 hover:text-ink', collapsed ? 'size-10 justify-center px-0!' : 'w-full')}
          >
            <LogOut size={18} className="shrink-0" aria-hidden />
            {!collapsed && <span className="truncate">تسجيل الخروج</span>}
          </button>
        )}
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
  const sync = useSyncInfo();
  const state = syncState(sync);
  return (
    <header className="glass-bar pt-safe shrink-0 bg-panel lg:hidden">
      <div className="flex h-13 items-center gap-2 px-4">
        <LogoIcon size={30} className="shrink-0" aria-hidden />
        <span className="flex-1 truncate text-lg font-extrabold">{headerText(path, profile.rating)}</span>
        {state !== 'ok' && (
          <button
            type="button"
            onClick={() => openAccount()}
            aria-label={state === 'out' ? 'تسجيل الدخول' : 'لم يُحفظ آخر تدريبك في حسابك بعد'}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-gold/18 px-2 text-xs font-extrabold text-gold"
          >
            {state === 'out' ? <LogIn size={15} aria-hidden /> : <CloudOff size={15} aria-hidden />}
            {/* Off the home page the title needs the room. */}
            {path === '/' && <span>{state === 'out' ? 'دخول' : 'لم يُحفظ'}</span>}
          </button>
        )}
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
  const badges = useBadges();
  return (
    <nav className="glass-bar pb-safe shrink-0 border-t border-black/30 bg-panel lg:hidden" aria-label="التنقل السفلي">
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
                <span className="relative">
                  <item.icon size={24} className={cx(active && 'text-brand')} aria-hidden />
                  {(badges[item.to] ?? 0) > 0 && <span className="absolute -top-0.5 -end-1.5 size-2.5 rounded-full border-2 border-panel bg-gold" aria-label="شيء في انتظارك" />}
                </span>
                {item.label}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** In a browser. Checks for new SW builds on focus/reconnect; never interrupts a game. */
function SiteUpdate() {
  const regRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastCheck = useRef(0);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      regRef.current = reg ?? null;
    },
  });

  useEffect(() => {
    const check = () => {
      const now = Date.now();
      if (!regRef.current || now - lastCheck.current < 120_000) return;
      lastCheck.current = now;
      void regRef.current.update().catch(() => undefined);
    };
    const onVis = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', check);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', check);
    };
  }, []);

  if (!needRefresh) return null;
  return (
    <UpdateBar text="تحديث جديد جاهز." onLater={() => setNeedRefresh(false)}>
      <Button size="sm" variant="primary" onClick={() => void updateServiceWorker(true)}>
        تحديث الآن
      </Button>
    </UpdateBar>
  );
}

/** In the Android app, which brings its own OTA updates without reinstalling the APK (lib/appUpdate). */
function PhoneUpdate() {
  const { phase, version, progress } = useUpdateState();
  const immersive = useIsImmersive();
  const { pathname } = useLocation();
  // A game or an exercise waits for the player: an update never opens over it by itself.
  const inside = immersive || engineIsNeeded(pathname) || /^\/(openings|masters)\/.|^\/vision/.test(pathname);
  const busy = useRef(inside);
  const [hiddenDownload, setHiddenDownload] = useState<string | null>(null);
  const [hiddenReady, setHiddenReady] = useState<string | null>(null);
  useEffect(() => void (busy.current = inside), [inside]);
  useEffect(() => watchForUpdates(() => busy.current), []);

  if (phase === 'downloading' && hiddenDownload !== version) {
    const pct = Math.round(progress * 100);
    return (
      <UpdateBar
        text={`جارٍ تنزيل التحديث ${version} تلقائيًا… ${pct}%`}
        sub={<ProgressBar value={progress} className="mt-1.5" />}
        onLater={() => setHiddenDownload(version)}
      />
    );
  }
  if (phase === 'ready' && hiddenReady !== version)
    return (
      <UpdateBar text={`التحديث ${version} جاهز — بدون إعادة تثبيت.`} onLater={() => setHiddenReady(version)}>
        <Button size="sm" variant="primary" onClick={() => void openUpdate()}>
          تحديث الآن
        </Button>
      </UpdateBar>
    );
  if (phase === 'install' && hiddenReady !== version)
    return (
      <UpdateBar text="نسخة جديدة تحتاج تثبيتًا مرة واحدة. بياناتك تبقى." onLater={() => setHiddenReady(version)}>
        <a href={APK_URL} target="_blank" rel="noreferrer" className="btn btn-primary min-h-9! px-3! py-1! text-sm">
          نزّلها
        </a>
      </UpdateBar>
    );
  return null;
}

function UpdateBar({ text, sub, onLater, children }: { text: string; sub?: ReactNode; onLater: () => void; children?: ReactNode }) {
  if (useIsImmersive()) return null;
  return (
    <div className="fixed inset-x-3 bottom-[calc(var(--nav-h)+var(--safe-b)+0.75rem)] sheet z-40 mx-auto flex max-w-md animate-rise items-center gap-3 rounded-xl bg-raised p-3 shadow-2xl lg:bottom-5">
      <RefreshCw size={20} className="shrink-0 text-brand" aria-hidden />
      <div className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{text}</span>
        {sub}
      </div>
      {children}
      <Button size="sm" variant="ghost" onClick={onLater}>
        لاحقًا
      </Button>
    </div>
  );
}
