/**
 * Five cross-free vector piece sets drawn in a 100x100 viewBox.
 * None of the sets include a cross on the king or any other piece — kings wear
 * a royal diamond finial or crown instead.
 */
export type Role = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';
export type PieceColor = 'white' | 'black';
export type PieceSetId = 'classic' | 'neo' | 'royal' | 'wooden' | 'neon';

export interface PieceSetMeta {
  id: PieceSetId;
  name: string;
  tag: string;
  interactive?: boolean;
}

export const PIECE_SETS: Record<PieceSetId, PieceSetMeta> = {
  classic: { id: 'classic', name: 'كلاسيك فخم', tag: 'عادي' },
  neo: { id: 'neo', name: 'نيو عصري', tag: 'عادي' },
  royal: { id: 'royal', name: 'ملكي ذهبي', tag: 'فاخر' },
  wooden: { id: 'wooden', name: 'خشب محفور', tag: 'فاخر' },
  neon: { id: 'neon', name: 'نيون تفاعلي', tag: 'تفاعلي', interactive: true },
};

interface Drawing {
  body: string[];
  lines: string[];
  dots?: string[];
}

const BASE = 'M20 91.5c-1.4 0-2.4-1.1-2.3-2.5l.5-5.2c.3-3 2.7-5.1 5.7-5.1h52.2c3 0 5.4 2.1 5.7 5.1l.5 5.2c.1 1.4-.9 2.5-2.3 2.5z';
const NEO_BASE = 'M22 91.5h56c1.8 0 3-1.3 2.8-3l-.9-6.2c-.3-2.1-2.1-3.6-4.2-3.6H24.3c-2.1 0-3.9 1.5-4.2 3.6l-.9 6.2c-.2 1.7 1 3 2.8 3z';

/** Classic bold-outlined silhouettes — king topped with a faceted royal diamond finial (no cross). */
const CLASSIC_DRAWINGS: Record<Role, Drawing> = {
  pawn: {
    body: [
      'M26 91.5c-1.4 0-2.4-1.1-2.3-2.5l.4-4.3c.2-2.5 1.9-4.4 4.2-5 7.7-2.2 12.3-9.7 13.6-21.7h16.2c1.3 12 5.9 19.5 13.6 21.7 2.3.6 4 2.5 4.2 5l.4 4.3c.1 1.4-.9 2.5-2.3 2.5z',
      'M36.5 58.2c-2.5 0-4.1-1.7-4.1-3.8 0-2 1.4-3.5 3.5-3.8l5.6-.8h17l5.6.8c2.1.3 3.5 1.8 3.5 3.8 0 2.1-1.6 3.8-4.1 3.8z',
      'M50 19.5c8.9 0 16 7 16 15.7S58.9 51 50 51s-16-7.1-16-15.8 7.1-15.7 16-15.7z',
    ],
    lines: ['M29.5 81.5h41'],
  },
  rook: {
    body: [
      BASE,
      'M28.5 79l3.2-33.5h36.6L71.5 79z',
      'M24.8 15.5h10.4c1 0 1.8.8 1.8 1.8v6.2h7.6v-6.2c0-1 .8-1.8 1.8-1.8h7.2c1 0 1.8.8 1.8 1.8v6.2H63v-6.2c0-1 .8-1.8 1.8-1.8h10.4c1 0 1.8.8 1.8 1.8v16.9c0 1.2-.5 2.3-1.3 3.1l-7.9 8H32.2l-7.9-8c-.8-.8-1.3-1.9-1.3-3.1V17.3c0-1 .8-1.8 1.8-1.8z',
    ],
    lines: ['M26 34.5h48', 'M31.5 46h37', 'M29.5 68.5h41'],
  },
  knight: {
    body: [
      BASE,
      'M29.5 79c-1.2-10.5 3.4-17.2 9.7-23 4.6-4.2 7.3-7.2 7.6-11.7-5.2 4.3-10.7 5.3-15.2 6.3-2.3 3.9-5.7 6.5-9.6 6.2-4.7-.4-8.2-4.6-8.5-9.8-.2-3.5 1.3-6.3 3.3-9.3 4.5-6.7 8.7-11.4 11.7-16.2 1.6-2.6 2.7-5.2 4.7-7.2l-.4-7.6c-.1-1.5 1.6-2.4 2.8-1.5l9 6.5C68 12.5 82.5 30.5 82.5 57c0 8.5-1.6 15.5-3.8 22z',
    ],
    lines: ['M55.5 20.5C67.5 27 73.5 41 72.5 60', 'M31.6 50.6c2.7-.9 5.2-2.3 7.4-4.3'],
    dots: [
      'M38.3 26.4c2.2-1.7 5.3-1.5 7 .3-1.2 2.6-5 3.5-7.3 1.9-.7-.5-.5-1.6.3-2.2z',
      'M20.6 45.3c1-1.2 2.7-1.3 3.5-.3.7 1-.1 2.7-1.6 3-1.7.3-2.9-1.4-1.9-2.7z',
    ],
  },
  bishop: {
    body: [
      BASE,
      'M37 79c1.4-6.5 2.2-12.5 2.3-18.5h21.4c.1 6 .9 12 2.3 18.5z',
      'M34.5 61.5c-2.3 0-3.9-1.5-3.9-3.5s1.5-3.4 3.6-3.6l5.1-.6h21.4l5.1.6c2.1.2 3.6 1.6 3.6 3.6s-1.6 3.5-3.9 3.5z',
      'M50 18c9.5 6.3 18.2 15.5 18.2 25 0 5.2-2.6 9-6.7 11.5h-23c-4.1-2.5-6.7-6.3-6.7-11.5C31.8 33.5 40.5 24.3 50 18z',
      'M50 8.2c3.5 0 6.3 2.7 6.3 6.1S53.5 20.4 50 20.4s-6.3-2.7-6.3-6.1 2.8-6.1 6.3-6.1z',
    ],
    lines: ['M59 26.5L45.5 44.5'],
  },
  queen: {
    body: [
      BASE,
      'M28.5 79l-3.2-13.5h49.4L71.5 79z',
      'M25.5 66.5L13.2 32.2c-.7-2 1.7-3.5 3.2-2l13.3 13.3 2.9-22c.3-2.2 3.2-2.6 4.1-.6l9.7 20.3 1.7-24.3c.2-2.3 3.6-2.3 3.8 0l1.7 24.3 9.7-20.3c.9-2 3.8-1.6 4.1.6l2.9 22 13.3-13.3c1.5-1.5 3.9 0 3.2 2L74.5 66.5z',
      'M12.8 23.7a5.3 5.3 0 1 1 0 10.6 5.3 5.3 0 0 1 0-10.6z',
      'M33.2 13.2a5.3 5.3 0 1 1 0 10.6 5.3 5.3 0 0 1 0-10.6z',
      'M50 8.2a5.6 5.6 0 1 1 0 11.2 5.6 5.6 0 0 1 0-11.2z',
      'M66.8 13.2a5.3 5.3 0 1 1 0 10.6 5.3 5.3 0 0 1 0-10.6z',
      'M87.2 23.7a5.3 5.3 0 1 1 0 10.6 5.3 5.3 0 0 1 0-10.6z',
    ],
    lines: ['M27 66.2c14.5-4.2 31.5-4.2 46 0'],
  },
  king: {
    body: [
      BASE,
      'M28.5 79l-3-13.5h49L71.5 79z',
      'M50 41.5c4.7-7.7 11.9-12 19.7-12 9.8 0 17.3 7 17.3 16.3 0 8.6-5.5 14.7-12 20.7H25c-6.5-6-12-12.1-12-20.7 0-9.3 7.5-16.3 17.3-16.3 7.8 0 15 4.3 19.7 12z',
      'M50 27.2c5.4 4.1 8 8.4 8 12.6 0 4.8-3.1 8.8-8 14-4.9-5.2-8-9.2-8-14 0-4.2 2.6-8.5 8-12.6z',
      // Royal diamond finial & collar — completely free of any cross.
      'M43.2 24.4h13.6c1.2 0 2.2 1 2.2 2.2v1.8H41v-1.8c0-1.2 1-2.2 2.2-2.2z',
      'M50 7.2l8.4 9.2L50 25.2l-8.4-8.8L50 7.2z',
    ],
    lines: ['M26.5 66.2c14.5-4.2 32.5-4.2 47 0', 'M50 53.5v9.5', 'M50 12.5v7.5'],
  },
};

/** Neo modern geometric silhouettes — sleek 3-point royal crown on the king (no cross). */
const NEO_DRAWINGS: Record<Role, Drawing> = {
  pawn: {
    body: [
      'M25 91.5h50c1.6 0 2.7-1.2 2.5-2.8l-.8-5.4c-.3-2.2-2-3.9-4.2-4.3-7.4-1.5-11.5-8.4-12.6-20.5H40.1c-1.1 12.1-5.2 19-12.6 20.5-2.2.4-3.9 2.1-4.2 4.3l-.8 5.4c-.2 1.6.9 2.8 2.5 2.8z',
      'M37 58.5h26c2.2 0 3.6-1.5 3.6-3.4s-1.4-3.4-3.6-3.4H37c-2.2 0-3.6 1.5-3.6 3.4s1.4 3.4 3.6 3.4z',
      'M50 18.5a16.5 16.5 0 1 1 0 33 16.5 16.5 0 0 1 0-33z',
    ],
    lines: ['M31 82h38'],
  },
  rook: {
    body: [
      NEO_BASE,
      'M30 79l3.6-34h32.8L70 79z',
      'M24 16h11.5v7.5h8.8V16h11.4v7.5h8.8V16H76v18.5l-9.2 10.5H33.2L24 34.5z',
    ],
    lines: ['M27 34.5h46', 'M32.5 70h35'],
  },
  knight: {
    body: [
      NEO_BASE,
      'M29 79c-.4-10.5 4.4-17.8 11.4-23.5 4.2-3.4 6.6-6.2 7.1-10.5-5.6 3.6-10.8 4.8-16.2 5.4-4.2.5-7.6-1.6-9.2-5.4-1.4-3.4-.3-7.6 2.5-11.3 5-6.6 9.8-11.6 13.6-17.9l.5-6.8c.1-1.3 1.7-2 2.8-1.2l7.9 5.9C68.5 14 82 31.2 81.5 58c-.2 7.8-1.4 14.8-3.4 21z',
    ],
    lines: ['M54 20.5c12 6.8 18 20.8 16.8 39.5'],
    dots: ['M38.8 25.8a3.6 3.6 0 1 1 0 7.2 3.6 3.6 0 0 1 0-7.2z'],
  },
  bishop: {
    body: [
      NEO_BASE,
      'M35.5 79l3-19h23l3 19z',
      'M34 60.5h32c2.2 0 3.6-1.4 3.6-3.2s-1.4-3.2-3.6-3.2H34c-2.2 0-3.6 1.4-3.6 3.2s1.4 3.2 3.6 3.2z',
      'M50 18.5c10.2 6.5 17.8 15 17.8 24.8 0 4.6-2.4 8.4-6.3 10.8H38.5c-3.9-2.4-6.3-6.2-6.3-10.8 0-9.8 7.6-18.3 17.8-24.8z',
      'M50 9.2l5.6 5.6-5.6 5.6-5.6-5.6z',
    ],
    lines: ['M58 28L45 45'],
  },
  queen: {
    body: [
      NEO_BASE,
      'M27.5 79l-3.5-12.5h52L72.5 79z',
      'M24.5 66.5L13.5 31l15.5 14 4.8-25 11.2 21 5-27 5 27 11.2-21 4.8 25 15.5-14-11 35.5z',
      'M13.5 23a4.6 4.6 0 1 1 0 9.2 4.6 4.6 0 0 1 0-9.2z',
      'M33.8 12.2a4.6 4.6 0 1 1 0 9.2 4.6 4.6 0 0 1 0-9.2z',
      'M50 7.5a5 5 0 1 1 0 10 5 5 0 0 1 0-10z',
      'M66.2 12.2a4.6 4.6 0 1 1 0 9.2 4.6 4.6 0 0 1 0-9.2z',
      'M86.5 23a4.6 4.6 0 1 1 0 9.2 4.6 4.6 0 0 1 0-9.2z',
    ],
    lines: ['M27.5 67c14-3.5 31-3.5 45 0'],
  },
  king: {
    body: [
      NEO_BASE,
      'M27.5 79l-3-12.5h51L72.5 79z',
      // Tall regal dome & three-pointed imperial crown — zero cross.
      'M24.5 66.5C18 60.2 13.5 53.5 13.5 45.2c0-9.8 7.4-16.7 16.9-16.7 7.9 0 14.7 4.4 19.6 11.6 4.9-7.2 11.7-11.6 19.6-11.6 9.5 0 16.9 6.9 16.9 16.7 0 8.3-4.5 15-11 21.3z',
      'M34.5 28.5L28 14.5l13.2 6.8L50 8.2l8.8 13.1L72 14.5l-6.5 14z',
    ],
    lines: ['M27.5 66.5c14.5-3.8 30.5-3.8 45 0', 'M50 40v22', 'M36 27h28'],
  },
};

interface PaletteEntry {
  fill: string;
  top: string;
  shade: string;
  rim: string;
  line: string;
  detail: string;
  glow?: string;
}

const PALETTES: Record<PieceSetId, Record<PieceColor, PaletteEntry>> = {
  classic: {
    white: { fill: '#fcfcfc', top: '#ffffff', shade: '#dcdcdc', rim: '#ffffff', line: '#1e1e1e', detail: '#1e1e1e' },
    black: { fill: '#5b5d60', top: '#6c6f73', shade: '#434548', rim: '#84878c', line: '#181818', detail: '#161719' },
  },
  neo: {
    white: { fill: '#f4f7fb', top: '#ffffff', shade: '#cfd8e4', rim: '#ffffff', line: '#1c2430', detail: '#2a3545' },
    black: { fill: '#333a45', top: '#475161', shade: '#1f242c', rim: '#7b899e', line: '#101318', detail: '#c9d4e4' },
  },
  royal: {
    white: { fill: '#f6d88a', top: '#fff4cf', shade: '#c79634', rim: '#fff9e6', line: '#3b2608', detail: '#4e330b' },
    black: { fill: '#262b35', top: '#3c4352', shade: '#14171e', rim: '#e8c166', line: '#0d0f14', detail: '#f0c969' },
  },
  wooden: {
    white: { fill: '#eed5a5', top: '#fbf0d8', shade: '#c89f61', rim: '#fff7e5', line: '#3d250f', detail: '#4c2e13' },
    black: { fill: '#6d3f20', top: '#8c5530', shade: '#482610', rim: '#bf8454', line: '#241106', detail: '#d8a675' },
  },
  neon: {
    white: { fill: '#dffbff', top: '#ffffff', shade: '#72d8f0', rim: '#ffffff', line: '#0a3342', detail: '#0891b2', glow: '#22d3ee' },
    black: { fill: '#231b3d', top: '#3c2e6b', shade: '#130e24', rim: '#f59e0b', line: '#0b0816', detail: '#fbbf24', glow: '#a855f7' },
  },
};

function drawingsFor(set: PieceSetId): Record<Role, Drawing> {
  return set === 'neo' || set === 'neon' ? NEO_DRAWINGS : CLASSIC_DRAWINGS;
}

export function pieceSvg(role: Role, color: PieceColor, set: PieceSetId = 'classic'): string {
  const d = drawingsFor(set)[role];
  const c = PALETTES[set][color];
  const shapes = d.body.map((path) => `<path d="${path}"/>`).join('');
  const lines = d.lines.map((path) => `<path d="${path}"/>`).join('');
  const dots = (d.dots ?? []).map((path) => `<path d="${path}"/>`).join('');
  const glow = c.glow
    ? `<g filter="url(#gl)" fill="${c.glow}" opacity=".55">${shapes}</g>`
    : '';
  const glowDef = c.glow
    ? `<filter id="gl" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="3.4"/></filter>`
    : '';

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    `<defs>` +
    `<linearGradient id="g" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${c.top}"/><stop offset=".55" stop-color="${c.fill}"/><stop offset="1" stop-color="${c.fill}"/></linearGradient>` +
    `<filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.5"/></filter>` +
    glowDef +
    `<clipPath id="c">${shapes}</clipPath>` +
    `<mask id="m"><path fill="#fff" d="M0 0h100v100H0z"/><g fill="#000" transform="translate(-8 -3)">${shapes}</g></mask>` +
    `<mask id="h"><path fill="#fff" d="M0 0h100v100H0z"/><g fill="#000" transform="translate(4 3)">${shapes}</g></mask>` +
    `</defs>` +
    glow +
    `<g filter="url(#s)" opacity=".38" transform="translate(.8 2.4)">${shapes}</g>` +
    `<g fill="${c.line}" stroke="${c.line}" stroke-width="5.6" stroke-linejoin="round">${shapes}</g>` +
    `<g fill="url(#g)">${shapes}</g>` +
    `<g clip-path="url(#c)"><path mask="url(#m)" fill="${c.shade}" d="M0 0h100v100H0z"/><path mask="url(#h)" fill="${c.rim}" opacity=".78" d="M0 0h100v100H0z"/></g>` +
    `<g fill="none" stroke="${c.line}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round">${shapes}</g>` +
    `<g fill="none" stroke="${c.detail}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${lines}</g>` +
    `<g fill="${c.detail}">${dots}</g>` +
    `</svg>`
  );
}

export function pieceDataUrl(role: Role, color: PieceColor, set: PieceSetId = 'classic'): string {
  return `data:image/svg+xml,${encodeURIComponent(pieceSvg(role, color, set))}`;
}

const ROLES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
let activeSet: PieceSetId | null = null;

/** Installs or swaps the stylesheet that paints every chessground piece. */
export function installPieceSet(set: PieceSetId = 'classic'): void {
  if (typeof document === 'undefined') return;
  const resolved: PieceSetId = set in PIECE_SETS ? set : 'classic';
  if (activeSet === resolved && document.getElementById('dojo-pieces')) return;
  activeSet = resolved;
  let style = document.getElementById('dojo-pieces') as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = 'dojo-pieces';
    document.head.appendChild(style);
  }
  style.textContent = (['white', 'black'] as const)
    .flatMap((color) =>
      ROLES.map((role) => `piece.${role}.${color},.pc-${color}-${role}{background-image:url("${pieceDataUrl(role, color, resolved)}")}`),
    )
    .join('\n');
}
