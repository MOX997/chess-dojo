import { ArrowLeft, Check, Pause } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Button, cx, IconButton } from '@/components/ui';
import { blockTarget } from '@/lib/plan';
import { blockTitle, formatMinutes, nextBlock, pauseSession, useSession } from '@/lib/session';
import { useIsImmersive } from './shellStore';

/** Slim strip that follows a guided session across pages. */
export function SessionBar() {
  const { log, running } = useSession();
  const immersive = useIsImmersive();
  const navigate = useNavigate();
  if (!running || !log || immersive) return null;
  const block = log.blocks[log.current];
  if (!block) return null;
  const left = Math.max(0, block.targetSec - block.spentSec);
  const over = left === 0;
  const last = log.blocks.filter((b) => !b.done).length <= 1;

  const advance = () => {
    const next = nextBlock();
    if (!next) navigate('/');
    else void blockTarget(next.kind).then((t) => navigate(t.route));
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
        <Button size="sm" variant={over ? 'primary' : 'soft'} icon={last ? Check : ArrowLeft} onClick={advance}>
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
