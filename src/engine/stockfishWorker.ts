/**
 * Owns the dedicated Web Worker that runs Stockfish (WASM, single-threaded lite build).
 *
 * The single-threaded build needs no SharedArrayBuffer, so it runs on iPhones, Android
 * phones and any static host without special headers. It is stored in /public/engine and
 * precached by the service worker, so analysis works with no connection.
 */
import { engineHashMb } from '@/lib/deviceUtils';

const ENGINE_URL = `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`;

/** The smallest surface the UCI controller needs. Tests plug a Node process in here. */
export interface EngineTransport {
  send(command: string): void;
  onLine(listener: (line: string) => void): void;
  onCrash(listener: (reason: string) => void): void;
  terminate(): void;
}

export function spawnStockfish(): EngineTransport {
  const worker = new Worker(ENGINE_URL, { name: 'stockfish' });
  let lineListener: (line: string) => void = () => undefined;
  let crashListener: (reason: string) => void = () => undefined;

  worker.onmessage = (event: MessageEvent<unknown>) => {
    if (typeof event.data !== 'string') return;
    for (const line of event.data.split('\n')) if (line) lineListener(line);
  };
  worker.onerror = (event) => {
    event.preventDefault();
    crashListener(event.message || 'engine error');
  };

  return {
    send: (command) => worker.postMessage(command),
    onLine: (listener) => {
      lineListener = listener;
    },
    onCrash: (listener) => {
      crashListener = listener;
    },
    terminate: () => {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    },
  };
}

/** Memory-safe defaults, sent once after the UCI handshake. */
export const bootOptions = (): string[] => [
  `setoption name Hash value ${engineHashMb()}`,
  'setoption name UCI_ShowWDL value false',
];
