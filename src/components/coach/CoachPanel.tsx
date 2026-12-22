import { Check, ChevronDown, GraduationCap, Lightbulb, TriangleAlert, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button, cx, IconButton } from '@/components/ui';
import { ccaScan, hintsFor, type CoachHints } from '@/coach/offlineCoach';
import type { EngineLine } from '@/engine/uci';
import { CoachText } from './CoachText';

export interface CoachMessage {
  tone: 'info' | 'warn' | 'good';
  text: string;
}

interface Props {
  fen: string;
  ply: number;
  /** The player is on move and may think. */
  myTurn: boolean;
  line: EngineLine | null;
  message: CoachMessage | null;
  /** Buttons under a warning, e.g. take back / play anyway. */
  actions?: ReactNode;
  showHints: boolean;
  onHint?: (hints: CoachHints, step: 1 | 2 | 3) => void;
  onTakeback?: () => void;
  canTakeback?: boolean;
}

/** The coach's card: a message, the CCA checklist and three-step hints. */
export function CoachPanel(props: Props) {
  const { fen, ply, myTurn, line, message, actions, showHints, onHint, onTakeback, canTakeback } = props;
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0);
  const [hints, setHints] = useState<CoachHints | null>(null);

  useEffect(() => {
    setStep(0);
    setHints(null);
  }, [fen]);

  const ask = () => {
    if (!line) return;
    // Freeze the advice at the first click, so it does not change as the engine digs deeper.
    const advice = hints ?? hintsFor(fen, { cp: line.cp, mate: line.mate, pv: line.pv }, ply);
    const next = Math.min(3, step + 1) as 1 | 2 | 3;
    setHints(advice);
    setStep(next);
    onHint?.(advice, next);
  };

  const tone = message?.tone ?? 'info';
  return (
    <section className="card overflow-hidden">
      <div className={cx('flex items-start gap-3 p-4', tone === 'warn' && 'bg-danger/18', tone === 'good' && 'bg-brand/14')}>
        <span className={cx('grid size-11 shrink-0 place-items-center rounded-full', tone === 'warn' ? 'bg-danger' : 'bg-brand')}>
          {tone === 'warn' ? <TriangleAlert size={24} aria-hidden /> : <GraduationCap size={26} aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold text-mute">المدرب</h2>
          <p className="font-semibold leading-relaxed" aria-live="polite">
            <CoachText text={message?.text ?? (myTurn ? 'دورك. افحص الكشات والأخذات والتهديدات قبل أن تلعب.' : 'فكّر في أقوى رد عند الخصم.')} />
          </p>
          {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
        </div>
      </div>

      <CcaChecklist fen={fen} active={myTurn} />

      {showHints && (
        <div className="space-y-2 border-t border-white/6 p-4">
          {hints && step > 0 && (
            <ol className="space-y-1.5 text-sm">
              <li className="rounded-lg bg-black/20 px-3 py-2">
                <CoachText text={hints.concept} />
              </li>
              {step > 1 && (
                <li className="animate-rise rounded-lg bg-black/20 px-3 py-2">
                  <CoachText text={hints.piece} />
                </li>
              )}
              {step > 2 && (
                <li className="animate-rise rounded-lg bg-brand/15 px-3 py-2">
                  <CoachText text={hints.move} />
                </li>
              )}
            </ol>
          )}
          <div className="flex gap-2">
            <Button icon={Lightbulb} className="flex-1" disabled={!myTurn || !line || step === 3} onClick={ask}>
              {step === 0 ? 'تلميح المدرب' : step === 1 ? 'أي قطعة؟' : 'أظهر النقلة'}
            </Button>
            {onTakeback && <IconButton icon={Undo2} label="تراجع عن النقلة" disabled={!canTakeback} onClick={onTakeback} className="bg-raised" />}
          </div>
        </div>
      )}
    </section>
  );
}

const CCA = [
  { id: 'checks', title: 'الكشات', ask: 'هل عندي أو عند الخصم كش قوي؟' },
  { id: 'captures', title: 'الأخذات', ask: 'ماذا يمكن أن يؤخذ؟ ومن يكسب في التبادل؟' },
  { id: 'attacks', title: 'الهجمات', ask: 'ما الذي تهدده كل قطعة بعد هذه النقلة؟' },
] as const;

/** Checks, Captures, Attacks. The counts are revealed only on request, never the moves. */
export function CcaChecklist({ fen, active }: { fen: string; active: boolean }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [reveal, setReveal] = useState(false);
  useEffect(() => {
    setDone({});
    setReveal(false);
  }, [fen]);
  const scan = useMemo(() => (open && reveal && active ? ccaScan(fen) : null), [open, reveal, active, fen]);
  const ticked = CCA.filter((c) => done[c.id]).length;

  return (
    <div className="border-t border-white/6">
      <button type="button" className="flex min-h-11 w-full items-center gap-2 px-4 text-start font-bold" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="flex-1">
          قائمة الفحص <bdi dir="ltr" className="text-mute">CCA</bdi>
        </span>
        <span className="num text-sm text-mute">{ticked}/3</span>
        <ChevronDown size={20} className={cx('text-mute transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div className="space-y-1.5 px-4 pb-4">
          {CCA.map((c) => (
            <button
              key={c.id}
              type="button"
              role="checkbox"
              aria-checked={Boolean(done[c.id])}
              onClick={() => setDone((d) => ({ ...d, [c.id]: !d[c.id] }))}
              className="flex w-full items-center gap-3 rounded-lg bg-black/20 px-3 py-2 text-start"
            >
              <span className={cx('grid size-6 shrink-0 place-items-center rounded-md border-2', done[c.id] ? 'border-brand bg-brand' : 'border-mute')}>
                {done[c.id] && <Check size={16} aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold leading-tight">{c.title}</span>
                <span className="block text-xs text-mute">{c.ask}</span>
              </span>
              {scan && <span className="num rounded-md bg-white/10 px-2 text-sm font-bold">{scan[c.id].length}</span>}
            </button>
          ))}
          {scan ? (
            <p className="text-sm text-mute">{scan.threats.length ? 'والخصم يهدد إحدى قطعك الآن.' : 'لا توجد قطعة لك مهددة الآن.'}</p>
          ) : (
            <Button size="sm" variant="ghost" disabled={!active} onClick={() => setReveal(true)}>
              أظهر العدد للتأكد
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Phone version: the same card in a sheet that leaves the board visible. */
export function CoachSheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="sheet pb-safe fixed inset-x-0 bottom-0 z-40 max-h-[62dvh] animate-rise overflow-y-auto rounded-t-2xl bg-panel p-3 shadow-[0_-10px_30px_rgb(0_0_0/0.5)] lg:hidden">
      <div className="mb-1 flex justify-end">
        <IconButton icon={X} label="إغلاق المدرب" onClick={onClose} />
      </div>
      {children}
    </div>
  );
}
