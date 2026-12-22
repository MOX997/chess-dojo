import { useEffect } from 'react';
import { createStore, useStore } from '@/lib/store';

/** Lets a running game hide the header and tabs on phones, so nothing is tapped by accident. */
const shell = createStore<{ immersive: number }>({ immersive: 0 });

export const useIsImmersive = (): boolean => useStore(shell, (s) => s.immersive > 0);

export function useImmersive(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    shell.set((s) => ({ immersive: s.immersive + 1 }));
    return () => shell.set((s) => ({ immersive: s.immersive - 1 }));
  }, [active]);
}
