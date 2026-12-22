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
  /** Starting pitch of the hardwood table thump, in Hz. */
  f: number;
  decay: number;
  gain: number;
  /** Level of the dry surface contact transient. */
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
  /* Synthesizer fallback (dry hardwood Chess.com-style acoustics)     */
  /* ---------------------------------------------------------------- */

  private knock(t: number, { f, decay, gain, click, at = 0 }: Knock): void {
    const ctx = this.ctx!;
    const start = t + at;

    // 1. Tight felt-damped hardwood thump (fast pitch sweep, zero hollow ring).
    const thump = ctx.createOscillator();
    const thumpEnv = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(f, start);
    thump.frequency.exponentialRampToValueAtTime(Math.max(60, f * 0.44), start + 0.011);
    thumpEnv.gain.setValueAtTime(0.0001, start);
    thumpEnv.gain.exponentialRampToValueAtTime(gain, start + 0.0008);
    thumpEnv.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    thump.connect(thumpEnv).connect(this.master!);
    thump.start(start);
    thump.stop(start + decay + 0.015);

    // 2. Dense wood-body formant excited by short filtered noise.
    const body = ctx.createBufferSource();
    body.buffer = this.noise;
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'bandpass';
    bodyFilter.frequency.value = f * 2.1;
    bodyFilter.Q.value = 3.0;
    const bodyEnv = ctx.createGain();
    bodyEnv.gain.setValueAtTime(0.0001, start);
    bodyEnv.gain.exponentialRampToValueAtTime(gain * 0.72, start + 0.0006);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.012, decay * 0.65));
    body.connect(bodyFilter).connect(bodyEnv).connect(this.master!);
    body.start(start);
    body.stop(start + decay + 0.02);

    // 3. Crisp dry wood-on-wood contact transient.
    const hit = ctx.createBufferSource();
    hit.buffer = this.noise;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = Math.min(4200, Math.max(1800, f * 11));
    band.Q.value = 1.1;
    const env = ctx.createGain();
    env.gain.setValueAtTime(click, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + 0.009);
    hit.connect(band).connect(env).connect(this.master!);
    hit.start(start);
    hit.stop(start + 0.025);
  }

  private tone(t: number, freq: number, length: number, gain: number, type: OscillatorType = 'sine', glideTo?: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + length);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(env).connect(this.master!);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  private synth(name: SoundName, t: number): void {
    switch (name) {
      case 'move':
        return this.knock(t, { f: 215, decay: 0.055, gain: 0.72, click: 0.48 });
      case 'capture':
        this.knock(t, { f: 340, decay: 0.032, gain: 0.52, click: 0.85 });
        return this.knock(t, { f: 195, decay: 0.068, gain: 0.82, click: 0.6, at: 0.015 });
      case 'castle':
        this.knock(t, { f: 230, decay: 0.05, gain: 0.62, click: 0.44 });
        return this.knock(t, { f: 195, decay: 0.06, gain: 0.72, click: 0.5, at: 0.078 });
      case 'check':
        this.knock(t, { f: 235, decay: 0.055, gain: 0.72, click: 0.62 });
        this.tone(t + 0.012, 587, 0.14, 0.24, 'triangle');
        return this.tone(t + 0.02, 880, 0.13, 0.18, 'triangle');
      case 'promote':
        this.knock(t, { f: 225, decay: 0.055, gain: 0.65, click: 0.45 });
        return [523, 659, 784, 1046].forEach((f, i) => this.tone(t + 0.025 + i * 0.055, f, 0.14, 0.2, 'triangle'));
      case 'premove':
        return this.knock(t, { f: 295, decay: 0.028, gain: 0.36, click: 0.25 });
      case 'illegal':
        this.knock(t, { f: 145, decay: 0.045, gain: 0.48, click: 0.1 });
        return this.knock(t, { f: 120, decay: 0.055, gain: 0.44, click: 0.08, at: 0.072 });
      case 'gameStart':
        this.knock(t, { f: 215, decay: 0.055, gain: 0.65, click: 0.45 });
        return [523, 784].forEach((f, i) => this.tone(t + 0.04 + i * 0.09, f, 0.2, 0.2, 'triangle'));
      case 'gameEnd':
        this.tone(t, 659, 0.2, 0.18, 'triangle');
        this.tone(t + 0.1, 523, 0.3, 0.22, 'triangle');
        return this.tone(t + 0.1, 392, 0.3, 0.14, 'sine');
      case 'lowTimeTick':
        return this.knock(t, { f: 440, decay: 0.02, gain: 0.28, click: 0.55 });
      case 'blunderAlert':
        this.tone(t, 349, 0.14, 0.22, 'triangle', 330);
        return this.tone(t + 0.12, 262, 0.2, 0.24, 'triangle', 233);
      case 'puzzleCorrect':
        this.tone(t, 784, 0.14, 0.2, 'triangle');
        return this.tone(t + 0.085, 1046, 0.2, 0.24, 'triangle');
      case 'puzzleWrong':
        this.knock(t, { f: 165, decay: 0.048, gain: 0.45, click: 0.18 });
        this.tone(t + 0.01, 247, 0.12, 0.18, 'triangle', 220);
        return this.tone(t + 0.105, 196, 0.14, 0.2, 'triangle', 175);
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
