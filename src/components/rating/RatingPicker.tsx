import { Download, Minus, Plus } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { LogoIcon } from '@/components/layout/Logo';
import { Button, cx, IconButton } from '@/components/ui';
import { cleanUsername, chessComRating } from '@/lib/onlineGames';
import { LEVELS, nearestLevel, RATING_MAX, RATING_MIN } from '@/lib/rating';
import { LEVEL_INFO } from './levels';

const [LOW, HIGH] = [LEVELS[0], LEVELS[LEVELS.length - 1]];
const STEP = 50;
const clamp = (n: number): number => Math.min(RATING_MAX, Math.max(RATING_MIN, n));

/**
 * The player's rating on the same road the home page shows: drag the pawn, tap a level, or type
 * the number. With a Chess.com name the real rating comes by itself.
 */
export function RatingPicker({ value, onChange, chesscom, onChesscom }: { value: number; onChange: (value: number) => void; chesscom?: string; /** A name whose rating was found. */ onChesscom?: (name: string) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const id = useId();
  const level = nearestLevel(value);
  const info = LEVEL_INFO[level];
  const at = (Math.min(HIGH, Math.max(LOW, value)) - LOW) / (HIGH - LOW);
  const commit = () => onChange(clamp(Math.round(Number(text)) || value));

  return (
    <div>
      <div className="flex items-center justify-center gap-3">
        <IconButton icon={Minus} label={`أقل بـ ${STEP}`} className="bg-raised" disabled={value <= RATING_MIN} onClick={() => onChange(clamp(value - STEP))} />
        <input
          id={id}
          aria-label="التقييم"
          dir="ltr"
          inputMode="numeric"
          className="num w-40 rounded-xl bg-transparent text-center text-6xl leading-none font-black outline-none focus:bg-well"
          value={text}
          onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 4))}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commit())}
          onFocus={(e) => e.target.select()}
        />
        <IconButton icon={Plus} label={`أكثر بـ ${STEP}`} className="bg-raised" disabled={value >= RATING_MAX} onClick={() => onChange(clamp(value + STEP))} />
      </div>
      <p className="mt-1.5 text-center leading-snug" aria-live="polite">
        <b className="text-lg">{info.name}</b>
        <span className="block min-h-6 text-soft">{info.text}</span>
      </p>

      <div className="relative mt-10 h-11">
        <span className="absolute inset-x-5.5 top-1/2 h-2.5 -translate-y-1/2 rounded-full bg-black/40">
          <span className="absolute inset-y-0 start-0 rounded-full bg-gold" style={{ width: `${at * 100}%` }} />
          {LEVELS.map((n, i) => (
            <span key={n} className="absolute top-1/2" style={{ insetInlineStart: `${i * 25}%` }}>
              <span className={cx('absolute size-4.5 translate-x-1/2 -translate-y-1/2 rounded-full border-[3px]', value >= n ? 'border-gold bg-gold' : 'border-raised-hi bg-card')} />
            </span>
          ))}
          <span className="absolute bottom-0 translate-x-1/2" style={{ insetInlineStart: `${at * 100}%` }}>
            <LogoIcon size={52} aria-hidden />
          </span>
        </span>
        {/* The real control lies over the drawing, so keys and screen readers work as on any slider. */}
        <input type="range" min={LOW} max={HIGH} step={STEP} value={Math.min(HIGH, Math.max(LOW, value))} aria-label="اسحب إلى مستواك" aria-valuetext={`${value}، ${info.name}`} onChange={(e) => onChange(Number(e.target.value))} className="rating-range absolute inset-x-0 -top-10 h-21 w-full" />
      </div>
      <div className="flex justify-between">
        {LEVELS.map((n) => (
          <button key={n} type="button" aria-pressed={value === n} onClick={() => onChange(n)} className={cx('num min-h-9 w-11 rounded-lg text-sm font-extrabold transition-colors hover:bg-white/8', n === level ? 'text-gold' : 'text-mute')}>
            {n}
          </button>
        ))}
      </div>

      {onChesscom && <FromChessCom name={chesscom ?? ''} onFound={(name, rating) => (onChesscom(name), onChange(clamp(rating)))} />}
    </div>
  );
}

function FromChessCom({ name, onFound }: { name: string; onFound: (name: string, rating: number) => void }) {
  const [user, setUser] = useState(name);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; good?: boolean } | null>(null);
  const bring = async () => {
    const clean = cleanUsername(user);
    if (!clean) return;
    setBusy(true);
    setNote(null);
    try {
      const { rating, pace } = await chessComRating(clean);
      onFound(clean, rating);
      setNote({ text: `تقييمك في ${pace}: ${rating} — سيحلّل المدرب آخر 15 مباراة رابيد تلقائيًا لبناء خطتك.`, good: true });
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : 'تعذر الوصول إلى الموقع.' });
    }
    setBusy(false);
  };
  return (
    <form
      className="mt-3 border-t border-white/8 pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        void bring();
      }}
    >
      <label className="mb-1 block text-sm font-bold" htmlFor="rating-chesscom">
        تلعب على <bdi dir="ltr">Chess.com</bdi>؟ هات تقييمك منه
      </label>
      <div className="flex gap-2">
        <input id="rating-chesscom" className="field flex-1" dir="ltr" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="username" value={user} onChange={(e) => setUser(e.target.value)} />
        <Button type="submit" icon={Download} disabled={busy || !user.trim()}>
          {busy ? 'لحظة…' : 'هاته'}
        </Button>
      </div>
      {note && <p className={cx('mt-1.5 text-sm font-semibold', note.good ? 'text-brand-hi' : 'text-gold')}>{note.text}</p>}
    </form>
  );
}
