import { Chess } from 'chess.js';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { kingSquare, parseBoard, type Side } from '@/lib/chessUtils';
import type { GlowPalette } from './boardTheme';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Ring {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
}

interface Beam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  color: string;
  accent: string;
}

interface Props {
  containerRef: RefObject<HTMLDivElement | null>;
  fen: string;
  orientation: Side;
  lastMove: readonly [string, string] | null;
  glow: GlowPalette;
  showCheck: boolean;
  interactive?: boolean;
}

function squareCenter(square: string, size: number, orientation: Side): [number, number] | null {
  if (!square || square.length < 2) return null;
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  const sq = size / 8;
  return [(col + 0.5) * sq, (row + 0.5) * sq];
}

function countPieces(fen: string): number {
  let count = 0;
  for (const p of parseBoard(fen)) if (p) count++;
  return count;
}

function findCheckedKing(fen: string): string | null {
  try {
    const chess = new Chess(fen, { skipValidation: true });
    if (!chess.inCheck()) return null;
    return kingSquare(fen, chess.turn());
  } catch {
    return null;
  }
}

/** The checked king glows for this long after the check, then stays lit without costing any frames. */
const PULSE_MS = 2600;

/**
 * High-contrast 60fps interactive lighting & particle canvas rendered over the board:
 * - Luminous pointer spotlight + hovered square highlight + drag spark trail
 * - Sweeping comet beam + shockwave ring + radial sparks on every move
 * - Dramatic dual-ring capture explosion when a piece is taken
 * - Pulsing crimson-gold corona on the checked King square
 */
export function BoardEffects({ containerRef, fen, orientation, lastMove, glow, showCheck, interactive = true }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({
    particles: [] as Particle[],
    rings: [] as Ring[],
    beams: [] as Beam[],
    pointer: { x: 0, y: 0, active: false, down: false, hover: false, lastSpawn: 0 },
    checkSquare: null as string | null,
    checkSince: 0,
    orientation,
    glow,
    interactive,
    size: 400,
    running: false,
    raf: 0,
    lastTime: 0,
  });
  const startLoopRef = useRef<() => void>(() => undefined);
  const prevMoveRef = useRef<{ key: string; count: number; fen: string }>({
    key: lastMove ? `${lastMove[0]}-${lastMove[1]}|${fen}` : '',
    count: countPieces(fen),
    fen,
  });

  // Keep latest props available inside the animation loop without restarting it.
  stateRef.current.orientation = orientation;
  stateRef.current.glow = glow;
  stateRef.current.interactive = interactive;
  if (!interactive && stateRef.current.pointer.active) {
    stateRef.current.pointer.active = false;
    stateRef.current.pointer.down = false;
    stateRef.current.pointer.hover = false;
    startLoopRef.current();
  }
  const checkSquare = useMemo(() => (showCheck ? findCheckedKing(fen) : null), [fen, showCheck]);
  if (stateRef.current.checkSquare !== checkSquare) {
    stateRef.current.checkSquare = checkSquare;
    stateRef.current.checkSince = performance.now();
  }

  useEffect(() => {
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const canvas = canvasRef.current;
    const host = containerRef.current;
    if (!canvas || !host) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const box = host.getBoundingClientRect();
      const size = Math.max(1, Math.round(box.width));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      stateRef.current.size = size;
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Resizing wipes the canvas, so what stands on it is drawn again.
      startLoopRef.current();
    };

    const draw = (now: number) => {
      const st = stateRef.current;
      const dt = st.lastTime ? Math.min(0.05, (now - st.lastTime) / 1000) : 0.016;
      st.lastTime = now;
      const { size, orientation: orient, glow: pal, pointer } = st;
      const sq = size / 8;

      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // 1. Live pointer spotlight & crisp illuminated tile border (only on interactive boards, never ghost-stuck after touch).
      if (st.interactive && pointer.active && (pointer.down || pointer.hover)) {
        const col = Math.floor(pointer.x / sq);
        const row = Math.floor(pointer.y / sq);
        if (col >= 0 && col < 8 && row >= 0 && row < 8) {
          const tx = col * sq;
          const ty = row * sq;
          ctx.fillStyle = pal.rgba.replace(/[\d.]+\)$/, '0.16)');
          ctx.fillRect(tx, ty, sq, sq);
          ctx.strokeStyle = pal.hex;
          ctx.globalAlpha = pointer.down ? 0.9 : 0.58;
          ctx.lineWidth = pointer.down ? 2.6 : 1.8;
          ctx.strokeRect(tx + 1.5, ty + 1.5, sq - 3, sq - 3);
          ctx.globalAlpha = 1;
        }
        const grad = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, sq * (pointer.down ? 2.4 : 1.9));
        grad.addColorStop(0, pal.rgba.replace(/[\d.]+\)$/, pointer.down ? '0.42)' : '0.26)'));
        grad.addColorStop(0.55, pal.rgba.replace(/[\d.]+\)$/, '0.1)'));
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
      }

      // 2. Pulsing danger aura around a checked king.
      if (st.checkSquare) {
        const kc = squareCenter(st.checkSquare, size, orient);
        if (kc) {
          const pulse = now - st.checkSince < PULSE_MS ? 0.5 + 0.5 * Math.sin((now - st.checkSince) * 0.0068) : 0.5;
          const grad = ctx.createRadialGradient(kc[0], kc[1], sq * 0.1, kc[0], kc[1], sq * (0.85 + pulse * 0.35));
          grad.addColorStop(0, `rgba(255, 60, 48, ${0.42 + pulse * 0.28})`);
          grad.addColorStop(0.6, `rgba(250, 180, 30, ${0.18 + pulse * 0.14})`);
          grad.addColorStop(1, 'rgba(255, 40, 30, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(kc[0] - sq * 1.4, kc[1] - sq * 1.4, sq * 2.8, sq * 2.8);

          ctx.strokeStyle = `rgba(255, 92, 72, ${0.45 + pulse * 0.45})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(kc[0], kc[1], sq * (0.42 + pulse * 0.18), 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 3. Sweeping energy comet beam along the move path.
      for (let i = st.beams.length - 1; i >= 0; i--) {
        const b = st.beams[i];
        b.life += dt;
        if (b.life >= b.maxLife) {
          st.beams.splice(i, 1);
          continue;
        }
        const t = b.life / b.maxLife;
        const alpha = (1 - t) * (1 - t);
        const head = Math.min(1, t * 2.1);
        const tail = Math.max(0, t * 1.35 - 0.35);
        const sx = b.x1 + (b.x2 - b.x1) * tail;
        const sy = b.y1 + (b.y2 - b.y1) * tail;
        const ex = b.x1 + (b.x2 - b.x1) * head;
        const ey = b.y1 + (b.y2 - b.y1) * head;

        const g = ctx.createLinearGradient(sx, sy, ex, ey);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.65, b.color);
        g.addColorStop(1, '#ffffff');
        ctx.strokeStyle = g;
        ctx.globalAlpha = alpha * 0.92;
        ctx.lineWidth = Math.max(2, sq * 0.15 * (1 - t * 0.65));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Luminous comet core orb
        const orb = ctx.createRadialGradient(ex, ey, 0, ex, ey, sq * 0.28);
        orb.addColorStop(0, '#ffffff');
        orb.addColorStop(0.4, b.accent);
        orb.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = orb;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(ex, ey, sq * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // 4. Expanding landing shockwave rings.
      for (let i = st.rings.length - 1; i >= 0; i--) {
        const r = st.rings[i];
        r.life += dt;
        if (r.life >= r.maxLife) {
          st.rings.splice(i, 1);
          continue;
        }
        const t = r.life / r.maxLife;
        const eased = 1 - Math.pow(1 - t, 3);
        const radius = sq * 0.16 + eased * r.maxRadius;
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = (1 - t) * 0.95;
        ctx.lineWidth = Math.max(0.8, r.lineWidth * (1 - t));
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // 5. Radial sparks & embers.
      for (let i = st.particles.length - 1; i >= 0; i--) {
        const p = st.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          st.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.92;
        p.vy *= 0.92;
        const t = p.life / p.maxLife;
        const alpha = 1 - t;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.8, p.size * (1 - t * 0.65)), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.restore();

      // A resting pointer needs no new frames: the next movement starts the loop again.
      const pulsing = st.checkSquare !== null && now - st.checkSince < PULSE_MS;
      const keepAlive = pulsing || st.beams.length > 0 || st.rings.length > 0 || st.particles.length > 0;
      if (keepAlive) {
        st.raf = requestAnimationFrame(draw);
      } else {
        st.running = false;
        st.lastTime = 0;
      }
    };

    const startLoop = () => {
      if (stateRef.current.running) return;
      stateRef.current.running = true;
      stateRef.current.lastTime = 0;
      stateRef.current.raf = requestAnimationFrame(draw);
    };
    startLoopRef.current = startLoop;
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const spawnTrail = (x: number, y: number, strong: boolean) => {
      const now = performance.now();
      if (now - stateRef.current.pointer.lastSpawn < (strong ? 16 : 38)) return;
      stateRef.current.pointer.lastSpawn = now;
      const pal = stateRef.current.glow;
      const n = strong ? 2 : 1;
      for (let i = 0; i < n; i++) {
        stateRef.current.particles.push({
          x: x + (Math.random() - 0.5) * 10,
          y: y + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * (strong ? 55 : 26),
          vy: (Math.random() - 0.5) * (strong ? 55 : 26) - 18,
          life: 0,
          maxLife: strong ? 0.34 : 0.28,
          size: strong ? 3.2 : 2.1,
          color: Math.random() < 0.3 ? '#ffffff' : Math.random() < 0.6 ? pal.hex : pal.accent,
        });
      }
    };

    const updatePoint = (e: PointerEvent) => {
      const box = host.getBoundingClientRect();
      stateRef.current.pointer.x = e.clientX - box.left;
      stateRef.current.pointer.y = e.clientY - box.top;
      stateRef.current.pointer.hover = e.pointerType === 'mouse';
      stateRef.current.pointer.active = e.pointerType === 'mouse' || stateRef.current.pointer.down;
    };

    const onMove = (e: PointerEvent) => {
      if (!stateRef.current.interactive) return;
      if (e.pointerType !== 'mouse' && !stateRef.current.pointer.down) return;
      updatePoint(e);
      spawnTrail(stateRef.current.pointer.x, stateRef.current.pointer.y, stateRef.current.pointer.down);
      startLoop();
    };
    const onDown = (e: PointerEvent) => {
      if (!stateRef.current.interactive) return;
      stateRef.current.pointer.down = true;
      updatePoint(e);
      const { x, y } = stateRef.current.pointer;
      stateRef.current.rings.push({
        x,
        y,
        life: 0,
        maxLife: 0.36,
        maxRadius: stateRef.current.size / 11,
        color: stateRef.current.glow.hex,
        lineWidth: 2.5,
      });
      startLoop();
    };
    const onUp = (e: PointerEvent) => {
      stateRef.current.pointer.down = false;
      if (e.pointerType !== 'mouse') {
        stateRef.current.pointer.active = false;
        stateRef.current.pointer.hover = false;
      }
      startLoop();
    };
    const onLeave = () => {
      stateRef.current.pointer.active = false;
      stateRef.current.pointer.down = false;
      stateRef.current.pointer.hover = false;
      startLoop();
    };

    host.addEventListener('pointermove', onMove, { passive: true });
    host.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    // Android ends a touch this way when it becomes a scroll or a system gesture.
    window.addEventListener('pointercancel', onLeave, { passive: true });
    host.addEventListener('pointerleave', onLeave, { passive: true });

    if (stateRef.current.checkSquare) startLoop();

    return () => {
      ro.disconnect();
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onLeave);
      host.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(stateRef.current.raf);
      stateRef.current.running = false;
    };
  }, [containerRef]);

  // Trigger move energy beam, shockwave, and spark burst on every new move.
  useEffect(() => {
    const newCount = countPieces(fen);
    const key = lastMove ? `${lastMove[0]}-${lastMove[1]}|${fen}` : '';
    const prev = prevMoveRef.current;
    prevMoveRef.current = { key, count: newCount, fen };

    if (!lastMove || key === prev.key || fen === prev.fen) {
      // One frame is enough to draw a new check, or to wipe one that is over.
      startLoopRef.current();
      return;
    }

    const st = stateRef.current;
    const from = squareCenter(lastMove[0], st.size, orientation);
    const to = squareCenter(lastMove[1], st.size, orientation);
    if (!from || !to) return;

    const sq = st.size / 8;
    const captured = newCount < prev.count;
    const checked = Boolean(st.checkSquare);
    const primary = checked ? '#ff3b3b' : glow.hex;
    const secondary = checked ? '#facc15' : glow.accent;

    st.beams.push({
      x1: from[0],
      y1: from[1],
      x2: to[0],
      y2: to[1],
      life: 0,
      maxLife: captured ? 0.44 : 0.34,
      color: primary,
      accent: secondary,
    });

    st.rings.push({
      x: to[0],
      y: to[1],
      life: 0,
      maxLife: captured ? 0.56 : 0.42,
      maxRadius: sq * (captured ? 1.35 : 0.85),
      color: primary,
      lineWidth: captured ? 4.2 : 3,
    });
    if (captured || checked) {
      st.rings.push({
        x: to[0],
        y: to[1],
        life: 0,
        maxLife: 0.72,
        maxRadius: sq * 1.85,
        color: secondary,
        lineWidth: 2.4,
      });
    }

    const count = captured ? 30 : checked ? 22 : 14;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = sq * (captured ? 2.1 + Math.random() * 2.7 : 1.1 + Math.random() * 1.8);
      st.particles.push({
        x: to[0],
        y: to[1],
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: captured ? 0.55 + Math.random() * 0.3 : 0.36 + Math.random() * 0.22,
        size: captured ? 3.2 + Math.random() * 2.8 : 2.1 + Math.random() * 1.8,
        color: i % 4 === 0 ? '#ffffff' : i % 2 === 0 ? primary : secondary,
      });
    }

    startLoopRef.current();
  }, [fen, lastMove, orientation, glow]);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 z-15 h-full w-full" aria-hidden />;
}
