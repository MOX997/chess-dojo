import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installSync } from './db/cloudSync';
import { watchInstall } from './lib/install';
import { installNative } from './lib/native';
import { loadToday } from './lib/session';
import { loadProfile } from './lib/settings';
import { sounds } from './lib/soundManager';
import './index.css';

sounds.install();
watchInstall();

async function boot(): Promise<void> {
  try {
    await loadProfile();
    await loadToday();
    installSync();
    void installNative().catch((error: unknown) => console.warn('native features unavailable', error));
    // Ask the browser not to clear training history when the device runs low on space.
    void navigator.storage?.persist?.().catch(() => undefined);
  } catch (error) {
    // Private windows can block IndexedDB. The app still opens; it just cannot remember.
    console.error('storage unavailable', error);
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void boot();
