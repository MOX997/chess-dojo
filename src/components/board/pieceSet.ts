/**
 * Original bold-outlined piece set, drawn as vectors in a 100x100 box.
 * Every piece is one silhouette plus a rim shade, so white stays crisp and
 * black stays a readable charcoal with visible inner detail.
 */
export type Role = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';
export type PieceColor = 'white' | 'black';

const OUTLINE = '#1e1e1e';

interface Drawing {
  /** Closed shapes that make up the silhouette. */
  body: string[];
  /** Inner lines: collars, creases, manes. */
  lines: string[];
  /** Small solid marks such as the knight's eye. */
  dots?: string[];
}

const BASE = 'M20 91.5c-1.4 0-2.4-1.1-2.3-2.5l.5-5.2c.3-3 2.7-5.1 5.7-5.1h52.200c3 0 5.400 2.100 5.700 5.100l.5 5.200c.1 1.400-.9 2.500-2.300 2.500z';

const DRAWINGS: Record<Role, Drawing> = {
  pawn: {
    body: [
      'M26 91.500c-1.400 0-2.400-1.100-2.300-2.500l.4-4.300c.200-2.500 1.900-4.400 4.200-5 7.700-2.200 12.300-9.700 13.600-21.700h16.200c1.300 12 5.900 19.500 13.600 21.700 2.300.6 4 2.500 4.200 5l.4 4.300c.1 1.400-.9 2.500-2.300 2.500z',
      'M36.500 58.200c-2.500 0-4.100-1.700-4.100-3.800 0-2 1.400-3.500 3.500-3.800l5.600-.8h17l5.600.8c2.100.3 3.500 1.800 3.500 3.800 0 2.100-1.600 3.800-4.100 3.800z',
      'M50 19.500c8.900 0 16 7 16 15.700S58.900 51 50 51s-16-7.100-16-15.800 7.100-15.700 16-15.700z',
    ],
    lines: ['M29.500 81.500h41'],
  },
  rook: {
    body: [
      BASE,
      'M28.500 79l3.200-33.500h36.600L71.500 79z',
      'M24.800 15.500h10.400c1 0 1.800.8 1.800 1.800v6.200h7.600v-6.200c0-1 .8-1.800 1.800-1.800h7.200c1 0 1.800.8 1.800 1.800v6.200H63v-6.200c0-1 .8-1.800 1.800-1.800h10.400c1 0 1.800.8 1.800 1.800v16.900c0 1.200-.5 2.300-1.300 3.100l-7.900 8H32.200l-7.900-8c-.8-.8-1.300-1.900-1.300-3.100V17.300c0-1 .8-1.800 1.800-1.800z',
    ],
    lines: ['M26 34.500h48', 'M31.500 46h37', 'M29.500 68.500h41'],
  },
  knight: {
    body: [
      BASE,
      'M29.500 79c-1.200-10.500 3.400-17.200 9.700-23 4.600-4.200 7.300-7.200 7.600-11.700-5.200 4.300-10.700 5.300-15.200 6.300-2.300 3.900-5.700 6.500-9.600 6.200-4.700-.4-8.200-4.600-8.500-9.800-.2-3.500 1.300-6.300 3.300-9.300 4.500-6.700 8.700-11.400 11.700-16.200 1.600-2.600 2.700-5.200 4.700-7.200l-.4-7.600c-.1-1.500 1.600-2.400 2.800-1.500l9 6.500C68 12.500 82.500 30.500 82.500 57c0 8.500-1.600 15.500-3.800 22z',
    ],
    lines: [
      'M55.500 20.500C67.500 27 73.500 41 72.500 60',
      'M31.600 50.600c2.700-.9 5.200-2.300 7.400-4.300',
    ],
    dots: ['M38.300 26.400c2.200-1.700 5.300-1.500 7 .3-1.200 2.600-5 3.500-7.300 1.900-.7-.5-.5-1.600.3-2.200z', 'M20.600 45.300c1-1.200 2.700-1.300 3.500-.3.7 1-.1 2.700-1.600 3-1.700.3-2.900-1.400-1.900-2.700z'],
  },
  bishop: {
    body: [
      BASE,
      'M37 79c1.400-6.500 2.200-12.500 2.300-18.500h21.400c.1 6 .9 12 2.300 18.500z',
      'M34.500 61.500c-2.300 0-3.900-1.500-3.900-3.500s1.500-3.400 3.600-3.600l5.100-.6h21.400l5.100.6c2.100.2 3.600 1.600 3.600 3.600s-1.600 3.500-3.900 3.500z',
      'M50 18c9.500 6.300 18.200 15.500 18.200 25 0 5.200-2.600 9-6.700 11.500h-23c-4.100-2.500-6.700-6.300-6.700-11.500C31.800 33.500 40.500 24.300 50 18z',
      'M50 8.200c3.500 0 6.300 2.700 6.300 6.100S53.500 20.400 50 20.400s-6.300-2.700-6.300-6.100 2.800-6.100 6.300-6.100z',
    ],
    lines: ['M59 26.500L45.500 44.500'],
  },
  queen: {
    body: [
      BASE,
      'M28.500 79l-3.200-13.500h49.400L71.500 79z',
      'M25.500 66.500L13.200 32.200c-.7-2 1.700-3.500 3.200-2l13.300 13.300 2.900-22c.3-2.200 3.200-2.600 4.100-.6l9.700 20.300 1.700-24.300c.2-2.300 3.600-2.300 3.800 0l1.700 24.300 9.700-20.300c.9-2 3.800-1.600 4.100.6l2.900 22 13.300-13.300c1.500-1.500 3.900 0 3.200 2L74.500 66.500z',
      'M12.800 23.700a5.300 5.300 0 1 1 0 10.600 5.300 5.300 0 0 1 0-10.600z',
      'M33.200 13.200a5.300 5.300 0 1 1 0 10.600 5.300 5.300 0 0 1 0-10.600z',
      'M50 8.200a5.600 5.600 0 1 1 0 11.200 5.600 5.600 0 0 1 0-11.200z',
      'M66.800 13.200a5.300 5.300 0 1 1 0 10.600 5.300 5.300 0 0 1 0-10.600z',
      'M87.200 23.700a5.300 5.300 0 1 1 0 10.600 5.300 5.300 0 0 1 0-10.600z',
    ],
    lines: ['M27 66.200c14.500-4.200 31.500-4.200 46 0'],
  },
  king: {
    body: [
      BASE,
      'M28.500 79l-3-13.500h49L71.500 79z',
      'M50 41.500c4.700-7.700 11.900-12 19.700-12 9.800 0 17.300 7 17.300 16.300 0 8.600-5.500 14.700-12 20.700H25c-6.500-6-12-12.100-12-20.700 0-9.300 7.500-16.300 17.300-16.300 7.800 0 15 4.300 19.700 12z',
      'M50 26.500c5 4.300 7.400 8.700 7.400 12.900 0 4.900-3 8.900-7.400 14.100-4.400-5.200-7.400-9.200-7.400-14.100 0-4.200 2.400-8.600 7.400-12.900z',
      'M46.800 7.500h6.400c.8 0 1.400.6 1.400 1.400v4.300h4.300c.8 0 1.400.6 1.400 1.400v5.600c0 .8-.6 1.400-1.400 1.400h-4.300v5.600c0 .8-.6 1.400-1.400 1.400h-6.400c-.8 0-1.400-.6-1.400-1.400v-5.600h-4.300c-.8 0-1.400-.6-1.400-1.400v-5.600c0-.8.6-1.400 1.400-1.400h4.300V8.900c0-.8.6-1.400 1.400-1.400z',
    ],
    lines: ['M26.500 66.200c14.500-4.200 32.500-4.200 47 0', 'M50 53.500v9.500'],
  },
};

const PALETTE = {
  white: { fill: '#fcfcfc', top: '#ffffff', shade: '#dcdcdc', rim: '#ffffff', line: OUTLINE, detail: OUTLINE },
  black: { fill: '#5b5d60', top: '#686a6d', shade: '#484a4d', rim: '#7f8185', line: OUTLINE, detail: '#1b1c1e' },
} as const;

export function pieceSvg(role: Role, color: PieceColor): string {
  const d = DRAWINGS[role];
  const c = PALETTE[color];
  const shapes = d.body.map((path) => `<path d="${path}"/>`).join('');
  const lines = d.lines.map((path) => `<path d="${path}"/>`).join('');
  const dots = (d.dots ?? []).map((path) => `<path d="${path}"/>`).join('');
  // The rim shade is the silhouette minus a copy of itself nudged to the upper left.
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    `<defs>` +
    `<linearGradient id="g" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${c.top}"/><stop offset=".55" stop-color="${c.fill}"/><stop offset="1" stop-color="${c.fill}"/></linearGradient>` +
    `<filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.5"/></filter>` +
    `<clipPath id="c">${shapes}</clipPath>` +
    `<mask id="m"><path fill="#fff" d="M0 0h100v100H0z"/><g fill="#000" transform="translate(-8 -3)">${shapes}</g></mask>` +
    `<mask id="h"><path fill="#fff" d="M0 0h100v100H0z"/><g fill="#000" transform="translate(4 3)">${shapes}</g></mask>` +
    `</defs>` +
    `<g filter="url(#s)" opacity=".38" transform="translate(.8 2.4)">${shapes}</g>` +
    `<g fill="${c.line}" stroke="${c.line}" stroke-width="5.6" stroke-linejoin="round">${shapes}</g>` +
    `<g fill="url(#g)">${shapes}</g>` +
    `<g clip-path="url(#c)"><path mask="url(#m)" fill="${c.shade}" d="M0 0h100v100H0z"/><path mask="url(#h)" fill="${c.rim}" opacity=".75" d="M0 0h100v100H0z"/></g>` +
    `<g fill="none" stroke="${c.line}" stroke-width="2.800" stroke-linejoin="round" stroke-linecap="round">${shapes}</g>` +
    `<g fill="none" stroke="${c.detail}" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round">${lines}</g>` +
    `<g fill="${c.detail}">${dots}</g>` +
    `</svg>`
  );
}

export function pieceDataUrl(role: Role, color: PieceColor): string {
  return `data:image/svg+xml,${encodeURIComponent(pieceSvg(role, color))}`;
}

const ROLES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];

/** Installs one stylesheet that paints every chessground piece. */
export function installPieceSet(): void {
  if (document.getElementById('dojo-pieces')) return;
  const style = document.createElement('style');
  style.id = 'dojo-pieces';
  style.textContent = (['white', 'black'] as const)
    .flatMap((color) =>
      ROLES.map((role) => `piece.${role}.${color},.pc-${color}-${role}{background-image:url("${pieceDataUrl(role, color)}")}`),
    )
    .join('\n');
  document.head.appendChild(style);
}
