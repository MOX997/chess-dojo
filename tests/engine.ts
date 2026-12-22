import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EngineTransport } from '@/engine/stockfishWorker';
import { UciEngine } from '@/engine/uci';

const SHIPPED = fileURLToPath(new URL('../public/engine', import.meta.url));

/**
 * Runs the exact engine files that ship in public/engine, as a Node child process. They are copied
 * out first, because this project is an ES-module package and the engine is a classic script.
 */
export function nodeTransport(): EngineTransport {
  const dir = mkdtempSync(join(tmpdir(), 'dojo-engine-'));
  cpSync(SHIPPED, dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), '{"type":"commonjs"}');
  const child = spawn(process.execPath, [join(dir, 'stockfish-19-lite-single.js')], { stdio: ['pipe', 'pipe', 'pipe'] });
  let onLine: (line: string) => void = () => undefined;
  let onCrash: (reason: string) => void = () => undefined;
  let rest = '';
  let errors = '';
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (errors += chunk));
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) onLine(line.trim());
  });
  child.on('exit', (code, signal) => {
    rmSync(dir, { recursive: true, force: true });
    if (signal !== 'SIGKILL') onCrash(`engine exited with ${code}: ${errors.slice(0, 400)}`);
  });
  return {
    send: (command) => void child.stdin.write(`${command}\n`),
    onLine: (listener) => {
      onLine = listener;
    },
    onCrash: (listener) => {
      onCrash = listener;
    },
    terminate: () => void child.kill('SIGKILL'),
  };
}

export const testEngine = (): UciEngine => new UciEngine(nodeTransport, () => ['setoption name Hash value 16']);
