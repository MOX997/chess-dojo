/**
 * Six professional cross-free chess piece sets served as static SVGs from /public/pieces/.
 * Derived from open-source Lichess sets (GPL-3.0) with every cross removed from kings and bishops.
 */
export type Role = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';
export type PieceColor = 'white' | 'black';
export type PieceSetId = 'dubrovny' | 'maestro' | 'staunty' | 'kosal' | 'royal' | 'neon';

export interface PieceSetMeta {
  id: PieceSetId;
  name: string;
  tag: string;
  interactive?: boolean;
}

export const PIECE_SETS: Record<PieceSetId, PieceSetMeta> = {
  dubrovny: { id: 'dubrovny', name: 'دوبروفنيك الملكي', tag: 'فاخر' },
  maestro: { id: 'maestro', name: 'مايسترو فخم', tag: 'عادي' },
  staunty: { id: 'staunty', name: 'ستونتون 3D', tag: 'عادي' },
  kosal: { id: 'kosal', name: 'كوسال عصري', tag: 'عصري' },
  royal: { id: 'royal', name: 'ملكي ذهبي', tag: 'فاخر' },
  neon: { id: 'neon', name: 'نيون تفاعلي', tag: 'تفاعلي', interactive: true },
};

const LEGACY_MAP: Record<string, PieceSetId> = {
  classic: 'maestro',
  neo: 'kosal',
  wooden: 'staunty',
};

export function resolvePieceSet(set: string | undefined): PieceSetId {
  if (set && set in PIECE_SETS) return set as PieceSetId;
  if (set && set in LEGACY_MAP) return LEGACY_MAP[set];
  return 'maestro';
}

const ROLE_CODE: Record<Role, string> = {
  king: 'K',
  queen: 'Q',
  rook: 'R',
  bishop: 'B',
  knight: 'N',
  pawn: 'P',
};

export function pieceUrl(role: Role, color: PieceColor, set: PieceSetId = 'maestro'): string {
  const resolved = resolvePieceSet(set);
  const c = color === 'white' ? 'w' : 'b';
  return `${import.meta.env.BASE_URL}pieces/${resolved}/${c}${ROLE_CODE[role]}.svg`;
}

/** Alias kept for Settings previews. */
export const pieceDataUrl = pieceUrl;

const ROLES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
let activeSet: PieceSetId | null = null;

/** Installs or swaps the stylesheet that paints every chessground piece. */
export function installPieceSet(set: PieceSetId | string = 'maestro'): void {
  if (typeof document === 'undefined') return;
  const resolved = resolvePieceSet(set);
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
      ROLES.map((role) => `piece.${role}.${color},.pc-${color}-${role}{background-image:url("${pieceUrl(role, color, resolved)}")}`),
    )
    .join('\n');
}
