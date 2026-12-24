import { ArrowLeft, Check, Pause } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Button, cx, IconButton } from '@/components/ui';
import { blockTarget } from '@/lib/plan';
import { blockTitle, formatMinutes, nextBlock, pauseSession, useSession } from '@/lib/session';
import { playSound } from '@/lib/soundManager';
import { useIsImmersive } from './shellStore';

/** Slim strip that follows a guided session across pages. */
export function SessionBar() {
  const { log, running } = useSession();
  const immersive = useIsImmersive();
  const navigate = useNavigate();
  const chimedKey = useRef<string | null>(null);
  const advancing = useRef(false);
  const block = running && log ? log.blocks[log.current] : undefined;
  const left = block ? Math.max(0, block.targetSec - block.spentSec) : 1;
  const over = Boolean(block && left === 0);
  const blockKey = log && block ? `${log.id}:${log.round ?? 1}:${log.current}:${block.kind}` : null;

  useEffect(() => {
    if (over && blockKey && chimedKey.current !== blockKey) {
      chimedKey.current = blockKey;
      playSound('puzzleCorrect');
    }
  }, [over, blockKey]);

  if (!running || !log || immersive || !block) return null;
  const last = log.blocks.every((b, i) => b.done || i === log.current);

  const advance = () => {
    if (advancing.current) return;
    advancing.current = true;
    const next = nextBlock();
    if (!next) {
      advancing.current = false;
      navigate('/');
      return;
    }
    void blockTarget(next.kind)
      .then((t) => navigate(t.route))
      .finally(() => {
        advancing.current = false;
      });
  };

  return (
    <div className="glass-bar relative shrink-0 border-b border-black/30 bg-card-hi lg:mx-0">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-1.5">
        <div className="flex gap-1" aria-hidden>
          {log.blocks.map((b, i) => (
            <span key={i} className={cx('size-2 rounded-full', b.done ? 'bg-brand' : i === log.current ? 'bg-gold' : 'bg-white/20')} />
          ))}
        </div>
        <button type="button" onClick={() => void blockTarget(block.kind).then((t) => navigate(t.route))} title="صفحة هذا الجزء" className="min-w-0 flex-1 truncate text-start text-sm font-bold">
          {blockTitle(block)}
        </button>
        <span className={cx('num ltr text-sm font-extrabold', over ? 'text-brand-hi' : 'text-soft')} role="timer">
          {over ? 'انتهى الوقت' : formatMinutes(left)}
        </span>
        <Button size="sm" variant={over ? 'primary' : 'soft'} icon={last ? Check : ArrowLeft} className={cx(over && 'animate-pulse')} onClick={advance}>
          {last ? 'إنهاء' : 'التالي'}
        </Button>
        <IconButton icon={Pause} label="إيقاف الجلسة مؤقتًا" size={18} className="size-9!" onClick={pauseSession} />
      </div>
      <div className="absolute inset-x-0 bottom-0 h-0.5 bg-black/30">
        <div className="h-full bg-brand transition-[width] duration-500" style={{ width: `${Math.min(100, (block.spentSec / block.targetSec) * 100)}%` }} />
      </div>
    </div>
  );
}
