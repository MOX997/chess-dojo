import { getSettings } from './settings';

export const SOUND_NAMES = [
  'move',
  'capture',
  'check',
  'castle',
  'promote',
  'premove',
  'illegal',
  'gameStart',
  'gameEnd',
  'lowTimeTick',
  'blunderAlert',
  'puzzleCorrect',
  'puzzleWrong',
] as const;
export type SoundName = (typeof SOUND_NAMES)[number];

interface Knock {
  /** Fundamental of the wooden body, in Hz. */
  f: number;
  decay: number;
  gain: number;
  /** Level of the contact click. */
  click: number;
  at?: number;
}

/**
 * Plays local audio files from /sounds when they exist and falls back to a Web Audio
 * synthesizer when they do not. Audio is unlocked on the first tap, click or key.
 */
class SoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly files = new Map<SoundName, AudioBuffer>();
  private loading = false;

  /** Call once at start-up. */
  install(): void {
    const events = ['pointerdown', 'touchend', 'keydown'] as const;
    const unlock = () => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      void ctx.resume().then(() => {
        if (ctx.state !== 'running') return;
        for (const e of events) window.removeEventListener(e, unlock, true);
        void this.loadFiles();
      });
    };
    for (const e of events) window.addEventListener(e, unlock, { capture: true, passive: true });
  }

  play(name: SoundName): void {
    const settings = getSettings();
    if (!settings.sound || settings.volume <= 0) return;
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    // iOS suspends the context after calls and app switches.
    if (ctx.state !== 'running') void ctx.resume();
    this.master.gain.value = settings.volume;
    const buffer = this.files.get(name);
    if (buffer) {
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(this.master);
      node.start();
      return;
    }
    this.synth(name, ctx.currentTime + 0.004);
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    const master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.ratio.value = 8;
    master.connect(limiter);
    limiter.connect(ctx.destination);

    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.ctx = ctx;
    this.master = master;
    this.noise = noise;
    return ctx;
  }

  private async loadFiles(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || this.loading) return;
    this.loading = true;
    await Promise.all(
      SOUND_NAMES.map(async (name) => {
        for (const ext of ['mp3', 'ogg']) {
          try {
            const response = await fetch(`${import.meta.env.BASE_URL}sounds/${name}.${ext}`);
            // A single-page host answers missing files with index.html, so check the type too.
            if (!response.ok || (response.headers.get('content-type') ?? '').includes('text/html')) continue;
            this.files.set(name, await ctx.decodeAudioData(await response.arrayBuffer()));
            return;
          } catch {
            /* Try the next format, then the synthesizer. */
          }
        }
      }),
    );
  }

  /* ---------------------------------------------------------------- */
  /* Synthesizer fallback                                              */
  /* ---------------------------------------------------------------- */

  private knock(t: number, { f, decay, gain, click, at = 0 }: Knock): void {
    const ctx = this.ctx!;
    const start = t + at;
    // Inharmonic partials are what make the hit sound like wood instead of a beep.
    const partials: [number, number, number][] = [
      [1, 1, 1],
      [2.32, 0.45, 0.62],
      [4.1, 0.2, 0.36],
    ];
    for (const [ratio, level, length] of partials) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.frequency.setValueAtTime(f * ratio * 1.12, start);
      osc.frequency.exponentialRampToValueAtTime(f * ratio, start + 0.014);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(gain * level, start + 0.0016);
      env.gain.exponentialRampToValueAtTime(0.0001, start + decay * length);
      osc.connect(env).connect(this.master!);
      osc.start(start);
      osc.stop(start + decay * length + 0.02);
    }
    const hit = ctx.createBufferSource();
    hit.buffer = this.noise;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = Math.min(6000, f * 9);
    band.Q.value = 0.8;
    const env = ctx.createGain();
    env.gain.setValueAtTime(click, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + 0.022);
    hit.connect(band).connect(env).connect(this.master!);
    hit.start(start);
    hit.stop(start + 0.05);
  }

  private tone(t: number, freq: number, length: number, gain: number, type: OscillatorType = 'sine', glideTo?: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + length);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(env).connect(this.master!);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  private synth(name: SoundName, t: number): void {
    switch (name) {
      case 'move':
        return this.knock(t, { f: 310, decay: 0.09, gain: 0.5, click: 0.32 });
      case 'capture':
        this.knock(t, { f: 420, decay: 0.07, gain: 0.5, click: 0.6 });
        return this.knock(t, { f: 250, decay: 0.11, gain: 0.55, click: 0.3, at: 0.035 });
      case 'castle':
        this.knock(t, { f: 320, decay: 0.08, gain: 0.45, click: 0.3 });
        return this.knock(t, { f: 275, decay: 0.1, gain: 0.5, click: 0.32, at: 0.11 });
      case 'check':
        this.knock(t, { f: 360, decay: 0.08, gain: 0.45, click: 0.35 });
        this.tone(t + 0.02, 988, 0.16, 0.16, 'triangle');
        return this.tone(t + 0.1, 1319, 0.2, 0.13, 'triangle');
      case 'promote':
        this.knock(t, { f: 330, decay: 0.08, gain: 0.4, click: 0.3 });
        return [659, 831, 988, 1319].forEach((f, i) => this.tone(t + 0.05 + i * 0.06, f, 0.22, 0.14, 'triangle'));
      case 'premove':
        return this.knock(t, { f: 520, decay: 0.045, gain: 0.26, click: 0.16 });
      case 'illegal':
        this.tone(t, 165, 0.11, 0.22, 'triangle', 140);
        return this.tone(t + 0.09, 139, 0.13, 0.2, 'triangle', 120);
      case 'gameStart':
        this.knock(t, { f: 300, decay: 0.09, gain: 0.4, click: 0.3 });
        return [523, 784].forEach((f, i) => this.tone(t + 0.07 + i * 0.1, f, 0.3, 0.14, 'triangle'));
      case 'gameEnd':
        return [784, 659, 523].forEach((f, i) => this.tone(t + i * 0.13, f, 0.42, 0.15, 'triangle'));
      case 'lowTimeTick':
        return this.knock(t, { f: 900, decay: 0.03, gain: 0.2, click: 0.14 });
      case 'blunderAlert':
        this.tone(t, 440, 0.18, 0.2, 'triangle', 415);
        return this.tone(t + 0.16, 311, 0.3, 0.22, 'triangle', 294);
      case 'puzzleCorrect':
        this.tone(t, 784, 0.16, 0.15, 'triangle');
        return this.tone(t + 0.09, 1175, 0.3, 0.16, 'triangle');
      case 'puzzleWrong':
        this.tone(t, 262, 0.18, 0.2, 'triangle', 233);
        return this.tone(t + 0.13, 196, 0.26, 0.2, 'triangle', 175);
    }
  }
}

export const sounds = new SoundManager();
export const playSound = (name: SoundName): void => sounds.play(name);

/** Picks the right sound for a SAN move. Check wins over capture, as on every chess site. */
export function soundForSan(san: string): SoundName {
  if (san.includes('+') || san.includes('#')) return 'check';
  if (san.includes('=')) return 'promote';
  if (san.startsWith('O-O')) return 'castle';
  if (san.includes('x')) return 'capture';
  return 'move';
}
