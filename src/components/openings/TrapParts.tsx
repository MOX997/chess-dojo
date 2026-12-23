import { Check, ChevronLeft, Zap } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { MiniBoard } from '@/components/board/MiniBoard';
import { CoachText } from '@/components/coach/CoachText';
import { Button, cx } from '@/components/ui';
import type { Trap } from '@/data/traps';
import { sideOf } from '@/lib/chessUtils';
import { findLine, type OpeningLine } from '@/lib/openings';
import { trapPosition, trapsOfLine, trapsSolved, useTrapProgress, type TrapProgress } from '@/lib/traps';

const MISTAKES: [one: string, two: string, few: string, many: string] = ['خطأ واحد', 'خطآن', 'أخطاء', 'خطأ'];

/** At the end of a line: what opponents get wrong in it. Nothing for lines without a known mistake. */
export function PunishButton({ line }: { line: OpeningLine }) {
  const navigate = useNavigate();
  const progress = useTrapProgress();
  const traps = trapsOfLine(line);
  if (!traps.length) return null;
  const done = trapsSolved(traps, progress) === traps.length;
  return (
    <Button block icon={done ? Check : Zap} onClick={() => navigate(`/openings/traps?of=${line.id}`)}>
      عاقب الخطأ ({countNoun(traps.length, ...MISTAKES)})
    </Button>
  );
}

/** The mistakes of one opening, each with its position. */
export function TrapList({ of, traps, progress }: { of: string; traps: readonly Trap[]; progress: TrapProgress }) {
  return (
    <ul className="grid gap-2.5 sm:grid-cols-2">
      {traps.map((t) => {
        const p = trapPosition(t);
        const solved = progress.get(t.id) === 1;
        const lineTitle = findLine(t.line)?.line.title;
        return (
          <li key={t.id}>
            <Link to={`/openings/traps?of=${of}&trap=${t.id}`} className="card group flex h-full items-center gap-3 p-2.5 transition-colors hover:bg-card-hi">
              <MiniBoard fen={p.fen} orientation={sideOf(p.side)} className="w-16 shrink-0 rounded-lg ring-1 ring-black/40" />
              <span className="min-w-0 flex-1">
                <span className="block leading-snug font-extrabold">
                  <CoachText text={t.title} />
                </span>
                {lineTitle && (
                  <span className="block truncate text-xs text-soft/80">
                    <CoachText text={lineTitle} />
                  </span>
                )}
                <span className="mt-0.5 block text-sm text-mute">
                  الخصم لعب{' '}
                  <bdi dir="ltr" className="san">
                    {p.mistakeText}
                  </bdi>
                </span>
              </span>
              <span className={cx('grid size-7 shrink-0 place-items-center rounded-full', solved ? 'bg-brand text-white' : 'text-mute')}>{solved ? <Check size={17} aria-label="حللته" /> : <ChevronLeft size={20} aria-hidden />}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** One row on the openings page: all the known mistakes together. */
export function TrapBanner({ traps }: { traps: readonly Trap[] }) {
  const progress = useTrapProgress();
  const solved = trapsSolved(traps, progress);
  return (
    <Link to="/openings/traps" className="card group mt-4 flex min-h-18 items-center gap-3.5 px-4 py-3 transition-colors hover:bg-card-hi">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gold/18 text-gold">
        <Zap size={25} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg leading-tight font-extrabold">عاقب الخطأ</span>
        <span className="block text-sm leading-snug text-mute">
          {solved ? `عاقبت ${solved} من ${countNoun(traps.length, ...MISTAKES)} يقع فيها خصومك` : `${countNoun(traps.length, ...MISTAKES)} يقع فيها الخصوم في افتتاحياتك. اعرف الرد على كل واحد.`}
        </span>
      </span>
      <ChevronLeft size={22} className="shrink-0 text-mute transition-transform group-hover:-translate-x-0.5" aria-hidden />
    </Link>
  );
}
