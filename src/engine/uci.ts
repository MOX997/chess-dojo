import type { EngineTransport } from './stockfishWorker';

/** One principal variation. Scores are from the side to move. */
export interface EngineLine {
  rank: number;
  depth: number;
  cp: number | null;
  mate: number | null;
  pv: string[];
}

export interface SearchRequest {
  fen: string;
  /** Moves already played from `fen`; lets the engine see repetitions. */
  moves?: string[];
  depth?: number;
  movetime?: number;
  nodes?: number;
  multiPV?: number;
  /** Restrict the search to these moves. */
  searchMoves?: string[];
  /** Weakened play through UCI_LimitStrength and UCI_Elo. */
  limitElo?: number;
  /** Clears the hash first, so a shallow bot search cannot borrow knowledge from a deep one. */
  fresh?: boolean;
  /** 'live' searches give way as soon as anything else is asked for. */
  priority?: 'live' | 'normal';
  signal?: AbortSignal;
  onLines?: (lines: EngineLine[], depth: number) => void;
}

export interface SearchResult {
  bestMove: string | null;
  lines: EngineLine[];
  depth: number;
  /** True when the search was stopped before reaching its limit. */
  stopped: boolean;
}

export const UCI_ELO_MIN = 1320;
export const UCI_ELO_MAX = 3190;

interface Job {
  request: SearchRequest;
  resolve: (result: SearchResult) => void;
  lines: Map<number, EngineLine>;
  shownDepth: number;
  stopped: boolean;
  started: boolean;
  retried: boolean;
  watchdog: ReturnType<typeof setTimeout> | null;
  detach: () => void;
}

export function parseInfo(line: string): EngineLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  // Bound scores are provisional and would make the eval bar flicker.
  if (line.includes(' lowerbound') || line.includes(' upperbound')) return null;
  const tokens = line.split(' ');
  let depth = 0;
  let rank = 1;
  let cp: number | null = null;
  let mate: number | null = null;
  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === 'depth') depth = Number(tokens[++i]);
    else if (token === 'multipv') rank = Number(tokens[++i]);
    else if (token === 'score') {
      const kind = tokens[++i];
      const value = Number(tokens[++i]);
      if (kind === 'cp') cp = value;
      else mate = value;
    } else if (token === 'pv') return { rank, depth, cp, mate, pv: tokens.slice(i + 1).filter(Boolean) };
  }
  return null;
}

/**
 * Promise-based UCI controller. One search runs at a time; the rest wait in a queue.
 * A crashed or silent engine is restarted and the interrupted search is run again once.
 */
export class UciEngine {
  private transport: EngineTransport | null = null;
  private booting: Promise<void> | null = null;
  private current: Job | null = null;
  private readonly queue: Job[] = [];
  private readonly options = new Map<string, string>();
  private waiters: { match: string; resolve: () => void; reject: (error: Error) => void }[] = [];

  constructor(
    private readonly spawn: () => EngineTransport,
    private readonly bootOptions: () => string[] = () => [],
    private readonly onStatus: (status: 'loading' | 'ready' | 'error') => void = () => undefined,
  ) {}

  /** Loads the engine. Safe to call many times. */
  ready(): Promise<void> {
    this.booting ??= this.boot();
    return this.booting;
  }

  private async boot(): Promise<void> {
    this.onStatus('loading');
    let transport: EngineTransport | null = null;
    try {
      transport = this.spawn();
      this.transport = transport;
      this.options.clear();
      transport.onLine((line) => this.handleLine(line));
      transport.onCrash((reason) => this.handleCrash(reason));
      await this.command('uci', 'uciok', 20_000);
      for (const option of this.bootOptions()) transport.send(option);
      await this.command('isready', 'readyok', 20_000);
      if (this.transport === transport) this.onStatus('ready');
    } catch (error) {
      transport?.terminate();
      if (!transport || this.transport === transport) {
        this.transport = null;
        this.booting = null;
        this.onStatus('error');
      }
      throw error;
    }
  }

  private command(text: string, answer: string, timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new Error(`engine did not answer "${text}"`));
      }, timeoutMs);
      const waiter = {
        match: answer,
        resolve: () => {
          clearTimeout(timer);
          resolve();
        },
        reject: (error: Error) => {
          clearTimeout(timer);
          reject(error);
        },
      };
      this.waiters.push(waiter);
      this.transport?.send(text);
    });
  }

  search(request: SearchRequest): Promise<SearchResult> {
    return new Promise((resolve) => {
      const job: Job = {
        request,
        resolve,
        lines: new Map(),
        shownDepth: 0,
        stopped: false,
        started: false,
        retried: false,
        watchdog: null,
        detach: () => undefined,
      };
      if (request.signal) {
        const signal = request.signal;
        if (signal.aborted) return resolve({ bestMove: null, lines: [], depth: 0, stopped: true });
        const onAbort = () => this.cancel(job);
        signal.addEventListener('abort', onAbort, { once: true });
        job.detach = () => signal.removeEventListener('abort', onAbort);
      }
      if (request.priority === 'live') {
        // Only the newest live request matters.
        for (const waiting of this.queue.filter((j) => j.request.priority === 'live')) this.cancel(waiting);
        this.queue.push(job);
      } else {
        const firstLive = this.queue.findIndex((j) => j.request.priority === 'live');
        if (firstLive < 0) this.queue.push(job);
        else this.queue.splice(firstLive, 0, job);
      }
      if (this.current?.request.priority === 'live') this.stop(this.current);
      this.pump();
    });
  }

  /** Stops the running search and drops everything that is waiting. */
  stopAll(): void {
    for (const job of [...this.queue]) this.cancel(job);
    if (this.current) this.stop(this.current);
  }

  newGame(): void {
    if (this.transport && !this.current) this.transport.send('ucinewgame');
  }

  dispose(): void {
    this.stopAll();
    this.transport?.terminate();
    this.transport = null;
    this.booting = null;
  }

  private cancel(job: Job): void {
    if (this.current === job) return this.stop(job);
    const index = this.queue.indexOf(job);
    if (index >= 0) {
      this.queue.splice(index, 1);
      job.detach();
      job.resolve({ bestMove: null, lines: [], depth: 0, stopped: true });
    }
  }

  private stop(job: Job): void {
    if (job.stopped) return;
    job.stopped = true;
    if (job.started) {
      this.transport?.send('stop');
      this.arm(job, 4_000);
    }
  }

  private pump(): void {
    if (this.current) return;
    const job = this.queue.shift();
    if (!job) return;
    this.current = job;
    void this.run(job);
  }

  private async run(job: Job): Promise<void> {
    const attempt = job.retried;
    try {
      await this.ready();
    } catch {
      if (job.retried !== attempt || this.current !== job) return;
      this.finish(job, null);
      return;
    }
    if (this.current !== job || job.retried !== attempt) return;
    if (job.stopped) {
      this.finish(job, null);
      return;
    }
    const { fen, moves, depth, movetime, nodes, multiPV = 1, searchMoves, limitElo, fresh } = job.request;
    this.setOption('UCI_LimitStrength', limitElo ? 'true' : 'false');
    if (limitElo) this.setOption('UCI_Elo', String(Math.round(Math.min(UCI_ELO_MAX, Math.max(UCI_ELO_MIN, limitElo)))));
    this.setOption('MultiPV', String(multiPV));
    if (fresh) this.transport?.send('setoption name Clear Hash');

    const go = ['go'];
    if (depth) go.push('depth', String(depth));
    if (movetime) go.push('movetime', String(Math.round(movetime)));
    if (nodes) go.push('nodes', String(nodes));
    if (go.length === 1) go.push('depth', '12');
    if (searchMoves?.length) go.push('searchmoves', ...searchMoves);

    this.transport?.send(`position fen ${fen}${moves?.length ? ` moves ${moves.join(' ')}` : ''}`);
    job.started = true;
    this.transport?.send(go.join(' '));
    this.arm(job, movetime ? movetime + 12_000 : 90_000);
  }

  private setOption(name: string, value: string): void {
    if (this.options.get(name) === value) return;
    this.options.set(name, value);
    this.transport?.send(`setoption name ${name} value ${value}`);
  }

  private arm(job: Job, ms: number): void {
    if (job.watchdog) clearTimeout(job.watchdog);
    job.watchdog = setTimeout(() => {
      if (this.current === job) this.handleCrash('timeout');
    }, ms);
  }

  private handleLine(line: string): void {
    for (const waiter of [...this.waiters]) {
      if (line === waiter.match) {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        waiter.resolve();
        return;
      }
    }
    const job = this.current;
    if (!job?.started) return;
    if (line.startsWith('bestmove')) {
      const topDepth = job.lines.get(1)?.depth ?? 0;
      if (job.request.onLines && !job.stopped && job.lines.size > 0 && topDepth > job.shownDepth) {
        job.shownDepth = topDepth;
        job.request.onLines(this.sorted(job), topDepth);
      }
      const move = line.split(' ')[1];
      this.finish(job, move && move !== '(none)' && move !== '0000' ? move : null);
      return;
    }
    const info = parseInfo(line);
    if (!info) return;
    const prevDepth = job.lines.get(1)?.depth ?? 0;
    const wanted = job.request.multiPV ?? 1;
    // On positions with fewer than `multiPV` legal moves (e.g. 1–2 evasions), `info.rank === wanted`
    // never arrives; flush the completed depth whenever Stockfish advances to the next depth.
    if (job.request.onLines && !job.stopped && wanted > 1 && info.rank === 1 && prevDepth > job.shownDepth && job.lines.size > 0) {
      job.shownDepth = prevDepth;
      job.request.onLines(this.sorted(job), prevDepth);
    }
    job.lines.set(info.rank, info);
    if (job.request.onLines && !job.stopped && (info.rank === wanted || wanted === 1)) {
      job.shownDepth = info.depth;
      job.request.onLines(this.sorted(job), info.depth);
    }
  }

  private sorted(job: Job): EngineLine[] {
    const raw = [...job.lines.values()].sort((a, b) => a.rank - b.rank);
    const seen = new Set<string>();
    const out: EngineLine[] = [];
    for (const line of raw) {
      const root = line.pv[0];
      if (root) {
        if (seen.has(root)) continue;
        seen.add(root);
      }
      out.push(line);
    }
    return out;
  }

  private finish(job: Job, bestMove: string | null): void {
    if (job.watchdog) clearTimeout(job.watchdog);
    job.detach();
    if (this.current === job) this.current = null;
    const lines = this.sorted(job);
    job.resolve({
      bestMove: bestMove ?? lines[0]?.pv[0] ?? null,
      lines,
      depth: lines[0]?.depth ?? 0,
      stopped: job.stopped,
    });
    this.pump();
  }

  private handleCrash(reason: string): void {
    this.transport?.terminate();
    this.transport = null;
    this.booting = null;
    const pendingWaiters = this.waiters;
    this.waiters = [];
    const err = new Error(reason || 'engine crashed');
    for (const w of pendingWaiters) w.reject(err);
    const job = this.current;
    this.current = null;
    if (!job) {
      this.onStatus('error');
      return;
    }
    if (job.watchdog) clearTimeout(job.watchdog);
    if (job.retried || job.stopped) {
      job.detach();
      job.resolve({ bestMove: null, lines: this.sorted(job), depth: 0, stopped: true });
    } else {
      job.retried = true;
      job.started = false;
      job.lines.clear();
      this.queue.unshift(job);
    }
    this.pump();
  }
}
