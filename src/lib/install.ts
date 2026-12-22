import { createStore, useStore } from './store';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const store = createStore<{ event: InstallPromptEvent | null; installed: boolean }>({ event: null, installed: false });

export const isStandalone = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const isIos = (): boolean => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function watchInstall(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    store.set({ event: e as InstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => store.set({ event: null, installed: true }));
}

/** `ready` when the browser can show its install dialog right now. */
export function useInstall(): { ready: boolean; installed: boolean; install: () => Promise<void> } {
  const { event, installed } = useStore(store, (s) => s);
  return {
    ready: Boolean(event),
    installed: installed || isStandalone(),
    install: async () => {
      if (!event) return;
      await event.prompt();
      await event.userChoice;
      store.set({ event: null });
    },
  };
}
