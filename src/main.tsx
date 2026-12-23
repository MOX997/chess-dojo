import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installSync } from './db/cloudSync';
import { AppReturn, returnCode } from './components/auth/AppReturn';
import { confirmStart, startWaiting } from './lib/appUpdate';
import { unpackCarried } from './lib/carry';
import { watchInstall } from './lib/install';
import { installNative, isNative } from './lib/native';
import { loadToday } from './lib/session';
import { loadProfile } from './lib/settings';
import { sounds } from './lib/soundManager';
import './index.css';

sounds.install();
watchInstall();

async function boot(): Promise<void> {
  // The Android app signs in through this website's address and waits for the answer.
  const code = isNative() ? null : returnCode(location.search);
  if (code) return void createRoot(document.getElementById('root')!).render(<AppReturn code={code} />);
  // A newer version that came down earlier takes over before anything is drawn.
  if (isNative() && (await startWaiting().catch(() => false))) return;
  try {
    await loadProfile();
    await loadToday();
    void unpackCarried().catch(() => undefined);
    installSync();
    void installNative().catch((error: unknown) => console.warn('native features unavailable', error));
    // Ask the browser not to clear training history when the device runs low on space.
    void navigator.storage?.persist?.().catch(() => undefined);
  } catch (error) {
    // Private windows can block IndexedDB. The app still opens; it just cannot remember.
    console.error('storage unavailable', error);
  }
  const root = document.getElementById('root')!;
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  // React empties the page when the first drawing fails, and then this version must not stay.
  if (isNative()) setTimeout(() => root.childElementCount && void confirmStart().catch((error: unknown) => console.warn('update not kept', error)), 2_000);
}

void boot();
