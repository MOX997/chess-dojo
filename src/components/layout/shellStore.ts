import { useLayoutEffect } from 'react';
import { createStore, useStore } from '@/lib/store';

const shell = createStore<{ immersive: number; titled: number }>({ immersive: 0, titled: 0 });

function useFlag(name: 'immersive' | 'titled', active: boolean): void {
  useLayoutEffect(() => {
    if (!active) return;
    shell.set((s) => ({ [name]: s[name] + 1 }));
    return () => shell.set((s) => ({ [name]: s[name] - 1 }));
  }, [name, active]);
}

/** Lets a running game hide the header and tabs on phones, so nothing is tapped by accident. */
export const useImmersive = (active: boolean): void => useFlag('immersive', active);
export const useIsImmersive = (): boolean => useStore(shell, (s) => s.immersive > 0);

/** A page with its own title row needs no app header on phones: the text under the board gets the room. */
export const useOwnTitle = (active: boolean): void => useFlag('titled', active);
export const useHasOwnTitle = (): boolean => useStore(shell, (s) => s.titled > 0);
