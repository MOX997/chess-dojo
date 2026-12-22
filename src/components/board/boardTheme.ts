/**
 * Board themes. The default theme is a procedural vertical wood grain painted on a
 * canvas at runtime, so it needs no image files and stays sharp at any size.
 */
export type BoardThemeId = 'wood' | 'green' | 'slate';

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  /** Coordinate text colours: on light squares / on dark squares. */
  coordOnLight: string;
  coordOnDark: string;
  lastMove: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  wood: {
    id: 'wood',
    name: 'خشب طبيعي',
    light: '#cfb68a',
    dark: '#7e5d3b',
    coordOnLight: '#6b4a2b',
    coordOnDark: '#ecd9b4',
    lastMove: 'rgba(229, 175, 45, 0.52)',
  },
  green: {
    id: 'green',
    name: 'أخضر كلاسيك',
    light: '#eeeed2',
    dark: '#769656',
    coordOnLight: '#6a8a4c',
    coordOnDark: '#eeeed2',
    lastMove: 'rgba(247, 236, 89, 0.55)',
  },
  slate: {
    id: 'slate',
    name: 'أزرق هادئ',
    light: '#dee3e6',
    dark: '#8ca2ad',
    coordOnLight: '#6d8592',
    coordOnDark: '#f2f5f6',
    lastMove: 'rgba(155, 199, 0, 0.42)',
  },
};

/* ------------------------------------------------------------------ */
/* Procedural wood                                                     */
/* ------------------------------------------------------------------ */

type RGB = readonly [number, number, number];

interface WoodSpec {
  base: RGB;
  dark: RGB;
  light: RGB;
  seed: number;
  /** How strongly fibres pull away from the base colour. */
  contrast: number;
  /** Multiplier applied inside pores. */
  pore: number;
}

const OAK: WoodSpec = {
  base: [207, 182, 138], // #cfb68a
  dark: [194, 164, 117], // #c2a475
  light: [220, 198, 156], // #dcc69c
  seed: 11,
  contrast: 1.15,
  pore: 0.9,
};

const WALNUT: WoodSpec = {
  base: [126, 93, 59], // #7e5d3b
  dark: [108, 77, 47], // #6c4d2f
  light: [145, 109, 71], // #916d47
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

/** Smooth 2D value noise in 0..1. */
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

/** Paints one long plank with the grain running vertically. */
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
      // Slow sideways drift makes the fibres bend the way real growth rings do.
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

      // Short dark pores, stretched along the grain.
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

/** Cuts a different piece of plank for every square, as a real inlaid board does. */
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
      // Tiny brightness shift so neighbouring planks never look cloned.
      const shift = hash(file, rank, 8) - 0.5;
      ctx.fillStyle = shift > 0 ? `rgba(255,236,200,${shift * 0.09})` : `rgba(40,20,5,${-shift * 0.12})`;
      ctx.fillRect(x, y, square, square);
    }
  }
  return board;
}

let woodUrl: Promise<string> | null = null;

/** Painted once per app launch, then shared by every board on every page. */
export function woodTextureUrl(): Promise<string> {
  woodUrl ??= new Promise<string>((resolve) => {
    const size = Math.min(1024, Math.max(640, Math.ceil((Math.min(window.innerWidth, 760) * (window.devicePixelRatio || 1)) / 8) * 8));
    const canvas = paintWoodBoard(size);
    canvas.toBlob(
      (blob) => resolve(blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png')),
      'image/webp',
      0.94,
    );
  });
  return woodUrl;
}

/** Two-tone SVG boards for the secondary themes. */
export function flatTextureUrl(theme: BoardTheme): string {
  let dark = '';
  for (let rank = 0; rank < 8; rank++)
    for (let file = 0; file < 8; file++)
      if ((rank + file) % 2 === 1) dark += `M${file} ${rank}h1v1h-1z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges"><path fill="${theme.light}" d="M0 0h8v8H0z"/><path fill="${theme.dark}" d="${dark}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
