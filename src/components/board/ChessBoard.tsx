import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Dests, Key, SquareClasses } from '@lichess-org/chessground/types';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { Undo2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from 'react';
import type { MoveBadge } from '@/engine/gameAnalyzer';
import { colorOf, legalDests, turnOf, type Side } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { useSettings } from '@/lib/settings';
import { playSound } from '@/lib/soundManager';
import { BadgeIcon } from './BadgeIcon';
import { BoardEffects } from './BoardEffects';
import { flatTextureUrl, resolveBoardTheme, resolveBoardTexture, resolveGlow } from './boardTheme';
import { BoardCoordinates } from './BoardCoordinates';
import { installPieceSet } from './pieceSet';
import { applyPremoves, type Premove } from './premoves';
import { PromotionDialog } from './PromotionDialog';

export type ArrowColor = 'green' | 'red' | 'blue' | 'gold' | 'grey';
export interface BoardArrow {
  from: string;
  /** Leave out to highlight a single square. */
  to?: string;
  color: ArrowColor;
}
export type SquareMark = 'good' | 'bad' | 'gold' | 'blue' | 'ring';
export type PenColor = 'green' | 'red' | 'blue' | 'yellow';

export interface BoardMove {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
}

export interface ChessBoardHandle {
  /** Puts the pieces back to the `fen` prop, for a move that was not accepted. */
  reset(): void;
  clearDrawings(): void;
  clearPremoves(): void;
}

export interface ChessBoardProps {
  fen: string;
  orientation?: Side;
  lastMove?: readonly [string, string] | null;
  /** The side the user may move. Leave out for a board that is only looked at. */
  movable?: Side | 'turn' | null;
  onMove?: (move: BoardMove, meta: { premove: boolean }) => void;
  /** Lets the user queue moves while the opponent is thinking. */
  premoves?: boolean;
  arrows?: readonly BoardArrow[];
  marks?: Readonly<Record<string, SquareMark>>;
  badge?: { square: string; badge: MoveBadge } | null;
  /** Arrow/pen mode for touch screens. */
  pen?: PenColor | null;
  onDraw?: (shapes: { from: string; to?: string }[]) => void;
  onSquareTap?: (square: Square) => void;
  coordinates?: boolean;
  coordinatesOpacity?: number;
  hidePieces?: boolean;
  /** Highlight a king that stands in check. On by default. */
  showCheck?: boolean;
  className?: string;
  ref?: Ref<ChessBoardHandle>;
  label?: string;
}

const AUTO_BRUSH: Record<ArrowColor, string> = { green: 'coachGreen', red: 'coachRed', blue: 'coachBlue', gold: 'coachGold', grey: 'coachGrey' };
const FILL: Record<string, string> = {
  green: '#eb8a1f',
  red: '#d23b33',
  blue: '#3f8fd0',
  yellow: '#7aa93f',
  coachGreen: '#7fb52f',
  coachRed: '#d23b33',
  coachBlue: '#3f8fd0',
  coachGold: '#f0b429',
  coachGrey: '#5d5a55',
};
const brush = (key: string, opacity = 0.92, lineWidth = 11) => ({ key, color: FILL[key], opacity, lineWidth });

const squareSvg = (color: string, opacity = 0.62): string => `<rect width="100" height="100" fill="${color}" opacity="${opacity}"/>`;

/** Shapes without a destination become filled squares under the pieces. */
function asSquares(shapes: DrawShape[]): DrawShape[] {
  for (const s of shapes) {
    if (s.dest || s.customSvg || !s.brush) continue;
    s.customSvg = { html: squareSvg(FILL[s.brush] ?? '#eb8a1f'), center: 'orig' };
    s.below = true;
  }
  return shapes;
}

function toAutoShapes(arrows: readonly BoardArrow[]): DrawShape[] {
  return asSquares(arrows.map((a) => ({ orig: a.from as Key, dest: a.to as Key | undefined, brush: AUTO_BRUSH[a.color] })));
}

export function ChessBoard({
  fen,
  orientation = 'white',
  lastMove = null,
  movable = null,
  onMove,
  premoves = false,
  arrows,
  marks,
  badge = null,
  pen = null,
  onDraw,
  onSquareTap,
  coordinates,
  coordinatesOpacity = 1,
  hidePieces = false,
  showCheck = true,
  className,
  ref,
  label = 'رقعة الشطرنج',
}: ChessBoardProps) {
  const settings = useSettings();
  const theme = resolveBoardTheme(settings.boardTheme);
  const glow = resolveGlow(theme, settings.glowColor);
  const host = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const cg = useRef<Api | null>(null);
  const [texture, setTexture] = useState<string>(() => (theme.id === 'wood' || theme.id === 'marble' ? '' : flatTextureUrl(theme)));
  const [queue, setQueue] = useState<Premove[]>([]);
  const queueRef = useRef<Premove[]>([]);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square; color: Side; premove: boolean } | null>(null);
  const interactive = movable !== null;
  const lockTouch = interactive || Boolean(onMove) || Boolean(pen) || Boolean(onSquareTap);
  const boardFx = settings.interactiveBoard || Boolean(theme.interactive);
  const pieceFx = settings.interactivePieces || settings.pieceSet === 'neon';

  const setPremoveQueue = useCallback((next: Premove[]) => {
    queueRef.current = next;
    setQueue(next);
  }, []);

  /* Active piece set stylesheet. */
  useEffect(() => {
    installPieceSet(settings.pieceSet);
  }, [settings.pieceSet]);

  /* Texture for the chosen theme. */
  useEffect(() => {
    let live = true;
    const resolved = resolveBoardTexture(theme);
    if (typeof resolved === 'string') setTexture(resolved);
    else void resolved.then((url) => live && setTexture(url));
    return () => {
      live = false;
    };
  }, [theme]);

  /* Derived position data. */
  const position = useMemo(() => {
    let chess: Chess | null = null;
    try {
      chess = new Chess(fen, { skipValidation: true });
    } catch {
      /* A half-typed FEN: show the pieces and allow no moves. */
    }
    return { chess, turn: turnOf(fen) === 'w' ? ('white' as Side) : ('black' as Side) };
  }, [fen]);
  const moverSide: Side | null = movable === 'turn' ? position.turn : movable;
  const canMoveNow = interactive && !pen && moverSide === position.turn && queue.length === 0;
  const dests = useMemo<Dests>(() => (canMoveNow && position.chess ? legalDests(position.chess) : new Map()), [canMoveNow, position]);

  /* The latest props, for callbacks that chessground keeps for its whole life. */
  const live = useRef({ onMove, onDraw, fen, position, moverSide, settings, premoves, lockTouch });
  live.current = { onMove, onDraw, fen, position, moverSide, settings, premoves, lockTouch };

  const lastFrom = lastMove?.[0];
  const lastTo = lastMove?.[1];
  const marksKey = useMemo(
    () => (marks ? Object.entries(marks).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}:${v}`).join('|') : ''),
    [marks],
  );
  const lastPlacement = useRef('');

  const sync = useCallback(
    (forceFen = false) => {
      const api = cg.current;
      if (!api) return;
      api.state.dom.bounds.clear();
      const list = queueRef.current;
      const classes: SquareClasses = new Map();
      if (marksKey) {
        for (const pair of marksKey.split('|')) {
          const [square, mark] = pair.split(':');
          if (square && mark) classes.set(square as Key, `mark-${mark}`);
        }
      }
      for (const m of list) {
        classes.set(m.from as Key, 'premove');
        classes.set(m.to as Key, 'premove');
      }
      const shapes = api.state.drawable.shapes;
      const placement = hidePieces ? '8/8/8/8/8/8/8/8' : list.length ? applyPremoves(fen, list) : fen;
      const fenChanged = forceFen || placement !== lastPlacement.current;
      lastPlacement.current = placement;
      const premoving = premoves && interactive && !pen && moverSide !== null && (moverSide !== position.turn || list.length > 0);
      api.set({
        ...(fenChanged ? { fen: placement } : {}),
        orientation,
        // With moves queued the board must keep treating the user as "waiting", even for the instant it is their turn.
        turnColor: premoving && moverSide ? (moverSide === 'white' ? 'black' : 'white') : position.turn,
        check: showCheck && !hidePieces && !list.length && position.chess?.inCheck() ? position.turn : false,
        lastMove: lastFrom && lastTo ? [lastFrom as Key, lastTo as Key] : undefined,
        highlight: { custom: classes },
        movable: { color: interactive && !pen && moverSide ? moverSide : undefined, dests },
        premovable: { enabled: premoving },
        drawable: { shapes },
      });
    },
    [fen, orientation, lastFrom, lastTo, marksKey, position, moverSide, interactive, premoves, pen, dests, hidePieces, showCheck],
  );

  const syncRef = useRef(sync);
  syncRef.current = sync;

  /* Create the board once. */
  useLayoutEffect(() => {
    if (!host.current) return;
    let lastSelected: string | undefined;
    const api = Chessground(host.current, {
      fen: '8/8/8/8/8/8/8/8',
      coordinates: false,
      animation: { enabled: true, duration: 120 },
      disableContextMenu: true,
      blockTouchScroll: true,
      jsHover: true,
      highlight: { lastMove: true, check: true },
      movable: {
        free: false,
        color: undefined,
        showDests: true,
        rookCastle: false,
        events: {
          after: (orig, dest) => handleUserMove(orig as Square, dest as Square, false),
        },
      },
      premovable: {
        enabled: false,
        showDests: true,
        events: {
          set: (orig, dest) => {
            api.state.premovable.current = undefined;
            handleUserMove(orig as Square, dest as Square, true);
          },
        },
      },
      draggable: {
        enabled: true,
        distance: typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 8 : 4,
        showGhost: true,
      },
      drawable: {
        enabled: true,
        visible: true,
        defaultSnapToValidMove: false,
        eraseOnMovablePieceClick: true,
        brushes: {
          green: brush('green'),
          red: brush('red'),
          blue: brush('blue'),
          yellow: brush('yellow'),
          coachGreen: brush('coachGreen'),
          coachRed: brush('coachRed'),
          coachBlue: brush('coachBlue'),
          coachGold: brush('coachGold'),
          coachGrey: brush('coachGrey', 0.55, 9),
        },
        onChange: (shapes) => {
          asSquares(shapes);
          live.current.onDraw?.(shapes.map((s) => ({ from: s.orig, to: s.dest })));
        },
      },
      events: {
        select: (key) => {
          // A tap on an empty square with nothing selected cancels the queue, as on the big sites.
          const wasSelected = lastSelected;
          lastSelected = api.state.selected;
          if (!wasSelected && !api.state.selected && queueRef.current.length && !api.state.pieces.has(key)) {
            setPremoveQueue([]);
          }
        },
      },
    });
    cg.current = api;

    function handleUserMove(from: Square, to: Square, premove: boolean) {
      // Chessground has already moved the piece visually; clear cached placement so sync() always reconciles if fen stays unchanged.
      lastPlacement.current = '';
      const { position: p, settings: s, moverSide: side } = live.current;
      const board = premove && queueRef.current.length ? new Chess(applyPremoves(live.current.fen, queueRef.current), { skipValidation: true }) : p.chess;
      const piece = board?.get(from);
      let dest = to;
      // Chessground allows king-onto-corner-rook castling premoves (e1->h1); normalize to standard king destination (e1->g1).
      if (premove && piece?.type === 'k') {
        const castling: Partial<Record<string, Square>> =
          piece.color === 'w' && from === 'e1'
            ? { h1: 'g1', a1: 'c1' }
            : piece.color === 'b' && from === 'e8'
              ? { h8: 'g8', a8: 'c8' }
              : {};
        if (castling[to]) dest = castling[to]!;
      }
      const promotes = piece?.type === 'p' && (dest[1] === '8' || dest[1] === '1');
      if (premove) {
        // A premoved pawn always becomes a queen: there is no time to choose.
        setPremoveQueue([...queueRef.current, { from, to: dest, promotion: promotes ? 'q' : undefined }]);
        playSound('premove');
        haptic('tap');
        return;
      }
      if (promotes && !s.autoQueen && side) {
        setPromotion({ from, to: dest, color: side, premove: false });
        return;
      }
      live.current.onMove?.({ from, to: dest, promotion: promotes ? 'q' : undefined }, { premove: false });
    }

    return () => {
      api.destroy();
      cg.current = null;
      lastPlacement.current = '';
    };
    // The board is created once; later changes go through sync().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Push every change to chessground. */
  useLayoutEffect(() => sync(), [sync, queue]);

  /* Clear cached board bounds after first paint in case headers or bars settled asynchronously. */
  useEffect(() => {
    const raf = requestAnimationFrame(() => cg.current?.state.dom.bounds.clear());
    return () => cancelAnimationFrame(raf);
  }, []);

  /* Play the first queued move the moment it is our turn. */
  const servedFen = useRef('');
  useEffect(() => {
    if (!queue.length || !moverSide || !position.chess) return;
    if (moverSide !== position.turn || servedFen.current === fen) return;
    const [next, ...rest] = queueRef.current;
    const legal = position.chess.moves({ verbose: true, square: next.from }).some((m) => m.to === next.to);
    if (!legal) {
      servedFen.current = fen;
      setPremoveQueue([]);
      playSound('illegal');
      return;
    }
    // One frame apart, so the opponent's move is seen before ours answers it.
    const timer = setTimeout(() => {
      servedFen.current = fen;
      setPremoveQueue(rest);
      live.current.onMove?.({ from: next.from, to: next.to, promotion: next.promotion }, { premove: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [fen, queue, moverSide, position, setPremoveQueue]);

  useEffect(() => {
    if (!premoves && queueRef.current.length) setPremoveQueue([]);
  }, [premoves, setPremoveQueue]);

  /* Coach arrows. */
  useEffect(() => {
    cg.current?.setAutoShapes(toAutoShapes(arrows ?? []));
  }, [arrows]);

  /* A new position starts with a clean board. */
  useEffect(() => {
    if (servedFen.current !== fen) servedFen.current = '';
    cg.current?.setShapes([]);
    setPromotion(null);
  }, [fen]);

  useImperativeHandle(
    ref,
    () => ({
      reset: () => {
        setPromotion(null);
        syncRef.current(true);
      },
      clearDrawings: () => cg.current?.setShapes([]),
      clearPremoves: () => setPremoveQueue([]),
    }),
    [setPremoveQueue],
  );

  /* ---------------------------------------------------------------- */
  /* Touch & bounds accuracy: fresh rect before every tap/drag         */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let start: [number, number] | null = null;
    // Capture phase runs BEFORE chessground reads s.dom.bounds(), so any vertical shift
    // from headers/bars/scrolls can never cause a 1-square hitbox offset.
    const refreshBounds = () => {
      cg.current?.state.dom.bounds.clear();
    };
    const onStart = (e: TouchEvent) => {
      refreshBounds();
      const t = e.touches[0];
      start = t ? [t.clientX, t.clientY] : null;
    };
    const onMoveTouch = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!start || !t) return;
      if (Math.hypot(t.clientX - start[0], t.clientY - start[1]) > 10) el.classList.add('touch-lift');
    };
    const onBoardTouchMove = (e: TouchEvent) => {
      // Stop Android WebView / mobile browsers from scrolling the page while dragging or touching a playable board.
      if (live.current.lockTouch && e.touches.length === 1 && e.cancelable) e.preventDefault();
    };
    const onEnd = () => {
      start = null;
      el.classList.remove('touch-lift');
    };
    // Chessground does not bind touchcancel; cancel any interrupted drag so the next tap works cleanly.
    const onCancel = () => {
      onEnd();
      if (cg.current?.state.draggable.current) cg.current.cancelMove();
    };
    el.addEventListener('touchstart', onStart, { capture: true, passive: true });
    el.addEventListener('touchmove', onBoardTouchMove, { passive: false });
    el.addEventListener('mousedown', refreshBounds, { capture: true, passive: true });
    window.addEventListener('touchmove', onMoveTouch, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart, true);
      el.removeEventListener('touchmove', onBoardTouchMove);
      el.removeEventListener('mousedown', refreshBounds, true);
      window.removeEventListener('touchmove', onMoveTouch);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onCancel);
    };
  }, []);

  /* ---------------------------------------------------------------- */
  /* Squares from pointer positions: pen mode and tap drills           */
  /* ---------------------------------------------------------------- */

  const squareAt = useCallback(
    (e: { clientX: number; clientY: number }): Square | null => {
      const box = root.current?.getBoundingClientRect();
      if (!box) return null;
      let file = Math.floor(((e.clientX - box.left) / box.width) * 8);
      let row = Math.floor(((e.clientY - box.top) / box.height) * 8);
      if (file < 0 || file > 7 || row < 0 || row > 7) return null;
      if (orientation === 'black') {
        file = 7 - file;
        row = 7 - row;
      }
      return `${String.fromCharCode(97 + file)}${8 - row}` as Square;
    },
    [orientation],
  );

  const drawing = useRef<{ from: Square; base: DrawShape[] } | null>(null);
  const drawTo = (to: Square | null, commit: boolean) => {
    const api = cg.current;
    const current = drawing.current;
    if (!api || !current || !pen) return;
    const dest = to && to !== current.from ? (to as Key) : undefined;
    const same = (s: DrawShape) => s.orig === current.from && s.dest === dest;
    const shape: DrawShape = { orig: current.from as Key, dest, brush: pen };
    const erase = commit && current.base.some((s) => same(s) && s.brush === pen);
    const next = asSquares([...current.base.filter((s) => !same(s)), ...(erase ? [] : [shape])]);
    api.setShapes(next);
    if (commit) {
      drawing.current = null;
      onDraw?.(next.map((s) => ({ from: s.orig, to: s.dest })));
    }
  };
  const penHandlers = {
    onPointerDown: (e: ReactPointerEvent) => {
      const from = squareAt(e);
      if (!from) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drawing.current = { from, base: [...(cg.current?.state.drawable.shapes ?? [])] };
      drawTo(from, false);
    },
    onPointerMove: (e: ReactPointerEvent) => drawTo(squareAt(e), false),
    onPointerUp: (e: ReactPointerEvent) => drawTo(squareAt(e), true),
    onPointerCancel: () => {
      if (drawing.current) cg.current?.setShapes(drawing.current.base);
      drawing.current = null;
    },
  };

  const showCoords = coordinates ?? settings.coordinates;

  return (
    <div
      ref={root}
      role="group"
      aria-label={label}
      className={`dojo-board ${lockTouch ? '' : 'passive'} ${settings.legalDots ? '' : 'no-dots'} ${boardFx ? 'interactive-board' : ''} ${pieceFx ? 'interactive-pieces' : ''} ${theme.interactive ? 'board-themed-glow' : ''} ${theme.darkSquares ? 'dark-squares' : ''} ${className ?? ''}`}
      style={{
        ['--last-move' as string]: theme.lastMove,
        ['--board-glow' as string]: glow.rgba,
        ['--glow-hex' as string]: glow.hex,
        ['--glow-accent' as string]: glow.accent,
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (queueRef.current.length) setPremoveQueue([]);
      }}
    >
      <div className="texture" style={{ backgroundImage: texture ? `url("${texture}")` : `url("${flatTextureUrl(theme)}")` }} />
      {showCoords && <BoardCoordinates orientation={orientation} theme={theme} opacity={coordinatesOpacity} />}
      <div ref={host} className="cg-wrap" />
      {boardFx && !hidePieces && (
        <BoardEffects containerRef={root} fen={fen} orientation={orientation} lastMove={lastMove} glow={glow} showCheck={showCheck} interactive={interactive} />
      )}
      {badge && <BoardBadge {...badge} orientation={orientation} />}
      {pen && <div className="absolute inset-0 z-20 cursor-crosshair touch-none" {...penHandlers} />}
      {onSquareTap && !pen && (
        <div
          className="absolute inset-0 z-20 cursor-pointer touch-none"
          onPointerDown={(e) => {
            const square = squareAt(e);
            if (square) onSquareTap(square);
          }}
        />
      )}
      {queue.length > 0 && (
        <button
          type="button"
          dir="rtl"
          onClick={() => setPremoveQueue([])}
          className="absolute top-full left-1/2 z-30 mt-1.5 inline-flex min-h-8 -translate-x-1/2 items-center gap-1.5 rounded-full bg-danger px-3 text-xs font-bold whitespace-nowrap text-white shadow-lg"
        >
          <Undo2 size={14} aria-hidden />
          إلغاء المسبقة ({queue.length})
        </button>
      )}
      {promotion && (
        <PromotionDialog
          square={promotion.to}
          color={promotion.color}
          orientation={orientation}
          onPick={(piece) => {
            const { from, to } = promotion;
            setPromotion(null);
            onMove?.({ from, to, promotion: piece }, { premove: false });
          }}
          onCancel={() => {
            setPromotion(null);
            syncRef.current(true);
          }}
        />
      )}
    </div>
  );
}

function BoardBadge({ square, badge, orientation }: { square: string; badge: MoveBadge; orientation: Side }) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const x = orientation === 'white' ? file : 7 - file;
  const y = orientation === 'white' ? 7 - rank : rank;
  return (
    <span
      key={square + badge}
      className="pointer-events-none absolute z-10 grid w-[5.6%] animate-pop place-items-center"
      style={{ left: `${Math.min(94.4, (x + 1) * 12.5 - 3.4)}%`, top: `${Math.max(0, y * 12.5 - 2.2)}%` }}
    >
      <BadgeIcon badge={badge} className="w-full drop-shadow-[0_1px_2px_rgb(0_0_0/0.6)]" />
    </span>
  );
}

/** True when it is `side`'s turn in `fen`. */
export const isTurn = (fen: string, side: Side): boolean => turnOf(fen) === colorOf(side);
