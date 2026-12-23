import { createStore, useStore } from '@/lib/store';

/** The one account dialog of the app (AuthScreen.tsx), opened from the menu, the settings and the More page. */
type AccountView = 'account' | 'signOut' | null;
const view = createStore<{ view: AccountView }>({ view: null });
export const openAccount = (next: AccountView = 'account'): void => view.set({ view: next });
export const closeAccount = (): void => view.set({ view: null });
export const useAccountView = (): AccountView => useStore(view, (s) => s.view);
