import { ArrowUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { pieceUrl, resolvePieceSet, type Role } from '@/components/board/pieceSet';
import { Button, cx, Modal } from '@/components/ui';
import { scoped } from '@/lib/players';
import { rankFor, RANKS, trainingTime } from '@/lib/ranks';
import { useSettings } from '@/lib/settings';
import { playSound } from '@/lib/soundManager';

const SEEN = scoped('dojo-rank');

export function RankPiece({ piece, size, dim }: { piece: Role; size: number; dim?: boolean }) {
  const { pieceSet } = useSettings();
  return <img src={pieceUrl(piece, 'white', resolvePieceSet(pieceSet))} width={size} height={size} alt="" className={cx('shrink-0', dim && 'opacity-30 grayscale')} />;
}

/** Shows once, the first time the app opens at a higher rank. */
function Promotion({ index }: { index: number }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem(SEEN);
    if (saved !== null && index > Number(saved)) {
      setOpen(true);
      playSound('promote');
    }
    localStorage.setItem(SEEN, String(index));
  }, [index]);
  const rank = RANKS[index];
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="ترقية!">
      <div className="text-center">
        <div className="mx-auto grid size-36 place-items-center rounded-full bg-gold/16 ring-4 ring-gold/50">
          <RankPiece piece={rank.piece} size={104} />
        </div>
        <p className="mt-4 text-2xl font-black">رتبتك الآن: {rank.name}</p>
        <p className="mb-5 text-soft">{RANKS[index + 1] ? `الترقية القادمة: ${RANKS[index + 1].name}.` : 'وصلت إلى أعلى رتبة في الرقعة.'}</p>
        <Button variant="primary" size="lg" block onClick={() => setOpen(false)}>
          أكمل الطريق
        </Button>
      </div>
    </Modal>
  );
}

/** "4 س و32 د", for places with one short line. */
const shortTime = (seconds: number): string => {
  const total = Math.max(1, Math.ceil(seconds / 60));
  const [h, m] = [Math.floor(total / 60), total % 60];
  return [h ? `${h} س` : '', m ? `${m} د` : ''].filter(Boolean).join(' و');
};

/** One line under the greeting: the rank, and what is missing for the next one. */
export function RankStrip({ seconds }: { seconds: number }) {
  const state = rankFor(seconds);
  return (
    <>
      <Link to="/stats" className="mt-1.5 inline-flex max-w-full items-center gap-2 rounded-full bg-card py-1 ps-1.5 pe-3 text-sm font-semibold text-soft hover:text-ink">
        <RankPiece piece={state.rank.piece} size={26} />
        <span className="truncate">
          <b className="text-ink">{state.rank.name}</b>
          {state.next && <span className="num">، باقي {shortTime(state.left)} للترقية</span>}
        </span>
      </Link>
      <Promotion index={state.index} />
    </>
  );
}

/** The whole career on one row, for the statistics page. */
export function RankCard({ seconds }: { seconds: number }) {
  const state = rankFor(seconds);
  return (
    <section className="card relative overflow-hidden bg-[radial-gradient(110%_130%_at_100%_0%,rgb(247_198_49/0.18),transparent_60%)] p-4 lg:p-5">
      <div className="flex items-center gap-4">
        <div className="grid size-22 shrink-0 place-items-center rounded-2xl bg-black/25 ring-1 ring-gold/30">
          <RankPiece piece={state.rank.piece} size={68} />
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-sm font-bold text-gold">رتبتك</span>
          <h2 className="text-2xl leading-tight font-black">{state.rank.name}</h2>
          <p className="text-sm text-soft">{state.next ? `باقي ${trainingTime(state.left)} من التدريب للترقية إلى ${state.next.name}` : 'أعلى رتبة في الرقعة'}</p>
        </div>
      </div>
      <ol className="mt-5 flex items-end" aria-label="كل الرتب">
        {RANKS.map((r, i) => (
          <li key={r.piece} className={cx('flex items-end', i > 0 && 'flex-1')}>
            {i > 0 && (
              <span className="mx-1 mb-[2.1rem] h-1.5 flex-1 overflow-hidden rounded-full bg-black/35 sm:mx-2" aria-hidden>
                <span className="block h-full rounded-full bg-gold" style={{ width: `${(i <= state.index ? 1 : i === state.index + 1 ? state.progress : 0) * 100}%` }} />
              </span>
            )}
            <span className="flex flex-col items-center">
              <RankPiece piece={r.piece} size={i === state.index ? 38 : 30} dim={i > state.index} />
              <span className={cx('text-xs font-bold', i === state.index ? 'text-gold' : 'text-mute')}>{r.name}</span>
              <span className="num text-[11px] leading-4 text-mute">{r.hours ? `${r.hours} س` : '0'}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export const Better = ({ up }: { up: boolean }) => <ArrowUp size={14} className={cx('inline', up ? 'text-brand-hi' : 'rotate-180 text-danger-hi')} aria-hidden />;
