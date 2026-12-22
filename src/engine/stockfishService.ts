/**
 * The app's single engine: an async UCI API plus the calibrated opponents.
 * One worker serves every page, because two WASM engines at once is what crashes phones.
 */
import { createStore, useStore } from '@/lib/store';
import { FullStrengthBot, StockfishHumanBot, type BotEngineInterface } from './humanBot';
import { bootOptions, spawnStockfish } from './stockfishWorker';
import { UciEngine } from './uci';

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'error';

const statusStore = createStore<{ status: EngineStatus }>({ status: 'idle' });
export const useEngineStatus = (): EngineStatus => useStore(statusStore, (s) => s.status);

export const engine = new UciEngine(spawnStockfish, bootOptions, (status) => statusStore.set({ status }));

/** Starts loading early, so the first search does not wait for the WASM download. */
export function warmUpEngine(): void {
  engine.ready().catch(() => undefined);
}

const humanBot = new StockfishHumanBot(engine);
const fullBot = new FullStrengthBot(engine);

/** `null` rating means full-strength Stockfish. */
export const botFor = (elo: number | null): BotEngineInterface => (elo === null ? fullBot : humanBot);

export * from './humanBot';
export type { EngineLine, SearchRequest, SearchResult } from './uci';
