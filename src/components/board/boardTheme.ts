/**
 * Board themes: classic tournament, procedural wood, procedural royal marble,
 * deep emerald, and an interactive cyber-obsidian neon board.
 */
export type BoardThemeId = 'wood' | 'green' | 'slate' | 'marble' | 'emerald' | 'obsidian';

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  tag: string;
  light: string;
  dark: string;
  /** Coordinate text colours: on light squares / on dark squares. */
  coordOnLight: string;
  coordOnDark: string;
  lastMove: string;
  /** Accent colour for interactive board hover/spotlight effects. */
  glow: string;
  interactive?: boolean;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  wood: {
    id: 'wood',
    name: 'خشب طبيعي',
    tag: 'عادي',
    light: '#cfb68a',
    dark: '#7e5d3b',
    coordOnLight: '#6b4a2b',
    coordOnDark: '#ecd9b4',
    lastMove: 'rgba(229, 175, 45, 0.52)',
    glow: 'rgba(247, 198, 49, 0.28)',
  },
  green: {
    id: 'green',
    name: 'أخضر كلاسيك',
    tag: 'عادي',
    light: '#eeeed2',
    dark: '#769656',
    coordOnLight: '#6a8a4c',
    coordOnDark: '#eeeed2',
    lastMove: 'rgba(247, 236, 89, 0.55)',
    glow: 'rgba(129, 182, 76, 0.30)',
  },
  slate: {
    id: 'slate',
    name: 'أزرق هادئ',
    tag: 'عادي',
    light: '#dee3e6',
    dark: '#8ca2ad',
    coordOnLight: '#6d8592',
    coordOnDark: '#f2f5f6',
    lastMove: 'rgba(155, 199, 0, 0.42)',
    glow: 'rgba(96, 165, 250, 0.28)',
  },
  marble: {
    id: 'marble',
    name: 'رخام ملكي',
    tag: 'فاخر',
    light: '#e8e4db',
    dark: '#4d525c',
    coordOnLight: '#494e58',
    coordOnDark: '#e9e5dc',
    lastMove: 'rgba(235, 190, 74, 0.46)',
    glow: 'rgba(232, 196, 104, 0.30)',
  },
  emerald: {
    id: 'emerald',
    name: 'زمردي داكن',
    tag: 'فاخر',
    light: '#ddd6c2',
    dark: '#2a5646',
    coordOnLight: '#285242',
    coordOnDark: '#e8e0cc',
    lastMove: 'rgba(245, 200, 66, 0.48)',
    glow: 'rgba(52, 211, 153, 0.30)',
  },
  obsidian: {
    id: 'obsidian',
    name: 'أوبسيديان نيون',
    tag: 'تفاعلي',
    light: '#303846',
    dark: '#181c24',
    coordOnLight: '#8bd8eb',
    coordOnDark: '#69a7ba',
    lastMove: 'rgba(34, 211, 238, 0.36)',
    glow: 'rgba(34, 211, 238, 0.42)',
    interactive: true,
  },
};

/* ------------------------------------------------------------------ */
/* Noise helpers                                                       */
/* ------------------------------------------------------------------ */

type RGB = readonly [number, number, number];

interface WoodSpec {
  base: RGB;
  dark: RGB;
  light: RGB;
  seed: number;
  contrast: number;
  pore: number;
}

const OAK: WoodSpec = {
  base: [207, 182, 138],
  dark: [194, 164, 117],
  light: [220, 198, 156],
  seed: 11,
  contrast: 1.15,
  pore: 0.9,
};

const WALNUT: WoodSpec = {
  base: [126, 93, 59],
  dark: [108, 77, 47],
  light: [145, 109, 71],
  seed: 47,
  contrast: 1.2,
  pore: 0.84,
};

function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function noise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(x0, y0, seed);
  const b = hash(x0 + 1, y0, seed);
  const c = hash(x0, y0 + 1, seed);
  const d = hash(x0 + 1, y0 + 1, seed);
  const top = a + (b - a) * sx;
  const bottom = c + (d - c) * sx;
  return top + (bottom - top) * sy;
}

/* ------------------------------------------------------------------ */
/* Procedural wood                                                     */
/* ------------------------------------------------------------------ */

function paintPlank(spec: WoodSpec, width: number, height: number, square: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(width, height);
  const data = image.data;
  const { base, dark, light, seed, contrast, pore } = spec;

  let p = 0;
  for (let y = 0; y < height; y++) {
    const v = y / square;
    for (let x = 0; x < width; x++) {
      const u = x / square;
      const drift = (noise(u * 0.8, v * 0.42, seed) - 0.5) * 0.3 + (noise(u * 2.4, v * 1.3, seed + 1) - 0.5) * 0.07;
      const g = u + drift;
      const rings = noise(g * 7.5, v * 0.18, seed + 2);
      const fibre = noise(g * 26, v * 0.55, seed + 3);
      const fine = noise(g * 78, v * 2.1, seed + 4);
      const patch = noise(u * 1.4, v * 0.9, seed + 5);

      let tone =
        0.5 +
        (rings - 0.5) * 0.66 * contrast +
        (fibre - 0.5) * 0.52 * contrast +
        (fine - 0.5) * 0.46 * contrast +
        (patch - 0.5) * 0.34;
      tone = tone < -0.25 ? -0.25 : tone > 1.25 ? 1.25 : tone;

      const from = tone < 0.5 ? dark : base;
      const to = tone < 0.5 ? base : light;
      const t = tone < 0.5 ? tone * 2 : (tone - 0.5) * 2;
      let r = from[0] + (to[0] - from[0]) * t;
      let gr = from[1] + (to[1] - from[1]) * t;
      let b = from[2] + (to[2] - from[2]) * t;

      const pr = noise(g * 120, v * 9, seed + 6);
      if (pr > 0.74) {
        const k = 1 - (1 - pore) * Math.min(1, (pr - 0.74) * 6);
        r *= k;
        gr *= k;
        b *= k;
      }

      data[p++] = r;
      data[p++] = gr;
      data[p++] = b;
      data[p++] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function paintWoodBoard(size: number): HTMLCanvasElement {
  const square = Math.round(size / 8);
  const board = document.createElement('canvas');
  board.width = square * 8;
  board.height = square * 8;
  const ctx = board.getContext('2d')!;
  const plankW = Math.round(square * 3.2);
  const plankH = Math.round(square * 2.6);
  const planks = [paintPlank(OAK, plankW, plankH, square), paintPlank(WALNUT, plankW, plankH, square)];

  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const isDark = (rank + file) % 2 === 1;
      const plank = planks[isDark ? 1 : 0];
      const ox = Math.floor(hash(file, rank, 5) * (plankW - square));
      const oy = Math.floor(hash(file, rank, 6) * (plankH - square));
      const flip = hash(file, rank, 7) > 0.5;
      const x = file * square;
      const y = rank * square;
      ctx.save();
      if (flip) {
        ctx.translate(x + square, y);
        ctx.scale(-1, 1);
        ctx.drawImage(plank, ox, oy, square, square, 0, 0, square, square);
      } else {
        ctx.drawImage(plank, ox, oy, square, square, x, y, square, square);
      }
      ctx.restore();
      const shift = hash(file, rank, 8) - 0.5;
      ctx.fillStyle = shift > 0 ? `rgba(255,236,200,${shift * 0.09})` : `rgba(40,20,5,${-shift * 0.12})`;
      ctx.fillRect(x, y, square, square);
    }
  }
  return board;
}

/* ------------------------------------------------------------------ */
/* Procedural royal marble                                             */
/* ------------------------------------------------------------------ */

function paintMarbleSlab(base: RGB, vein: RGB, highlight: RGB, size: number, seed: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  const data = image.data;
  let p = 0;
  for (let y = 0; y < size; y++) {
    const ny = (y / size) * 4;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 4;
      const warp = noise(nx * 1.4, ny * 1.4, seed) * 2.2 + noise(nx * 3.1, ny * 3.1, seed + 3) * 0.7;
      const wave = Math.abs(Math.sin((nx * 1.15 + ny * 0.85 + warp) * Math.PI));
      const streak = Math.pow(1 - wave, 5.2);
      const cloud = noise(nx * 2.2, ny * 2.2, seed + 7);
      let r = base[0] + (highlight[0] - base[0]) * (cloud - 0.5) * 0.45;
      let g = base[1] + (highlight[1] - base[1]) * (cloud - 0.5) * 0.45;
      let b = base[2] + (highlight[2] - base[2]) * (cloud - 0.5) * 0.45;
      r = r + (vein[0] - r) * streak * 0.55;
      g = g + (vein[1] - g) * streak * 0.55;
      b = b + (vein[2] - b) * streak * 0.55;
      data[p++] = Math.max(0, Math.min(255, r));
      data[p++] = Math.max(0, Math.min(255, g));
      data[p++] = Math.max(0, Math.min(255, b));
      data[p++] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function paintMarbleBoard(size: number): HTMLCanvasElement {
  const square = Math.round(size / 8);
  const board = document.createElement('canvas');
  board.width = square * 8;
  board.height = square * 8;
  const ctx = board.getContext('2d')!;
  const slabSize = square * 3;
  const lightSlab = paintMarbleSlab([232, 228, 219], [166, 160, 148], [248, 246, 240], slabSize, 21);
  const darkSlab = paintMarbleSlab([74, 80, 91], [156, 148, 128], [100, 108, 122], slabSize, 63);
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const slab = (rank + file) % 2 === 1 ? darkSlab : lightSlab;
      const ox = Math.floor(hash(file, rank, 19) * (slabSize - square));
      const oy = Math.floor(hash(file, rank, 23) * (slabSize - square));
      ctx.drawImage(slab, ox, oy, square, square, file * square, rank * square, square, square);
    }
  }
  return board;
}

const proceduralCache = new Map<string, Promise<string>>();

function cachedCanvasTexture(key: string, paint: (size: number) => HTMLCanvasElement): Promise<string> {
  let cached = proceduralCache.get(key);
  if (!cached) {
    cached = new Promise<string>((resolve) => {
      const size = Math.min(1024, Math.max(640, Math.ceil((Math.min(window.innerWidth, 760) * (window.devicePixelRatio || 1)) / 8) * 8));
      const canvas = paint(size);
      canvas.toBlob(
        (blob) => resolve(blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png')),
        'image/webp',
        0.92,
      );
    });
    proceduralCache.set(key, cached);
  }
  return cached;
}

export const woodTextureUrl = (): Promise<string> => cachedCanvasTexture('wood', paintWoodBoard);
export const marbleTextureUrl = (): Promise<string> => cachedCanvasTexture('marble', paintMarbleBoard);

/** Two-tone SVG boards, with sleek neon grid accents for the Obsidian interactive theme. */
export function flatTextureUrl(theme: BoardTheme): string {
  let dark = '';
  for (let rank = 0; rank < 8; rank++)
    for (let file = 0; file < 8; file++)
      if ((rank + file) % 2 === 1) dark += `M${file} ${rank}h1v1h-1z`;
  if (theme.id === 'obsidian') {
    let grid = '';
    for (let i = 1; i < 8; i++) grid += `M${i} 0v8M0 ${i}h8`;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">` +
      `<path fill="${theme.light}" d="M0 0h8v8H0z"/>` +
      `<path fill="${theme.dark}" d="${dark}"/>` +
      `<path stroke="#22d3ee" stroke-opacity="0.18" stroke-width="0.025" fill="none" d="${grid}"/>` +
      `</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges"><path fill="${theme.light}" d="M0 0h8v8H0z"/><path fill="${theme.dark}" d="${dark}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Resolves the final background texture for any theme id. */
export function resolveBoardTexture(theme: BoardTheme): Promise<string> | string {
  if (theme.id === 'wood') return woodTextureUrl();
  if (theme.id === 'marble') return marbleTextureUrl();
  return flatTextureUrl(theme);
}
