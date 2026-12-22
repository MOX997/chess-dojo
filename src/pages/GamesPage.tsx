import { useLiveQuery } from 'dexie-react-hooks';
import { ClipboardPaste, Crown, FileUp, History, Swords, Trash2, Trophy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, Chip, cx, EmptyState, IconButton, Modal, PageTitle, Segmented, Spinner } from '@/components/ui';
import { countNoun } from '@/coach/arabic';
import { db, softDelete, type GameRecord } from '@/db/dojoDb';
import { warmUpEngine } from '@/engine/stockfishService';
import type { Color } from '@/lib/chessUtils';
import { detectSide, parseMany, toGameRecord } from '@/lib/pgn';
import { updateSettings, useSettings } from '@/lib/settings';

const SOURCE: Record<GameRecord['source'], string> = {
  strict: 'اختبار صارم',
  sparring: 'مع المدرب',
  opening: 'من الافتتاحيات',
  endgame: 'نهايات',
  position: 'من وضع',
  import: 'مستوردة',
};

export default function GamesPage() {
  const navigate = useNavigate();
  const [importing, setImporting] = useState(false);
  const [shown, setShown] = useState(25);
  const games = useLiveQuery(async () => {
    const rows = await db.games.orderBy('createdAt').reverse().toArray();
    return rows.filter((g) => !g.deletedAt);
  }, []);
  useEffect(warmUpEngine, []);

  if (!games) return <Spinner />;
  const waiting = games.find((g) => g.reviewStatus !== 'done' && g.sans.length >= 10);

  return (
    <div className="mx-auto w-full max-w-3xl p-4 lg:p-6">
      <PageTitle
        title="المراجعة"
        subtitle="صحّح أخطاءك بعقلك أولًا، ثم افتح التحليل الكامل"
        action={
          <Button icon={ClipboardPaste} onClick={() => setImporting(true)}>
            استورد PGN
          </Button>
        }
      />
      {waiting && (
        <button type="button" onClick={() => navigate(`/review/${waiting.id}`)} className="card mb-4 flex w-full items-center gap-3 border border-gold/40 p-4 text-start">
          <History size={28} className="shrink-0 text-gold" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-extrabold">مباراة تنتظر مراجعتك</span>
            <span className="block truncate text-sm text-mute">
              ضد {waiting.playerColor === 'w' ? waiting.black : waiting.white}، {countNoun(Math.ceil(waiting.sans.length / 2), 'نقلة واحدة', 'نقلتان', 'نقلات', 'نقلة')}
            </span>
          </span>
          <span className="rounded-lg bg-brand px-3 py-1.5 text-sm font-bold">راجعها</span>
        </button>
      )}
      {games.length === 0 ? (
        <EmptyState
          icon={History}
          title="لا توجد مباريات بعد"
          text="العب مباراة هنا، أو الصق PGN من Chess.com أو Lichess ليحللها المدرب."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" icon={Swords} onClick={() => navigate('/play')}>
                العب مباراة
              </Button>
              <Button icon={ClipboardPaste} onClick={() => setImporting(true)}>
                استورد PGN
              </Button>
            </div>
          }
        />
      ) : (
        <ul className="space-y-2">
          {games.slice(0, shown).map((g) => (
            <GameRow key={g.id} game={g} onOpen={() => navigate(`/review/${g.id}`)} />
          ))}
        </ul>
      )}
      {games.length > shown && (
        <Button className="mx-auto mt-4 flex" onClick={() => setShown((s) => s + 25)}>
          عرض المزيد
        </Button>
      )}
      <ImportModal open={importing} onClose={() => setImporting(false)} />
    </div>
  );
}

function GameRow({ game, onOpen }: { game: GameRecord; onOpen: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const Icon = game.outcome === 'win' ? Trophy : game.outcome === 'loss' ? Swords : Crown;
  const opponent = game.playerColor === 'w' ? game.black : game.white;
  const mine = game.analysis ? (game.playerColor === 'w' ? game.analysis.white : game.analysis.black) : null;
  const label = { win: 'فوز', loss: 'خسارة', draw: 'تعادل', unknown: 'بلا نتيجة' }[game.outcome];
  return (
    <li className="card flex items-center gap-1 pe-2">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 p-3 text-start">
        <span className={cx('grid size-11 shrink-0 place-items-center rounded-lg', game.outcome === 'win' ? 'bg-brand/22 text-brand' : game.outcome === 'loss' ? 'bg-danger/22 text-danger-hi' : 'bg-white/8 text-soft')}>
          <Icon size={22} aria-label={label} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-bold">{opponent}</span>
            {game.opponentElo && <span className="num text-sm text-mute">({game.opponentElo})</span>}
          </span>
          <span className="block truncate text-sm text-mute">
            {label} · {new Date(game.createdAt).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })} · {SOURCE[game.source]}
          </span>
        </span>
        {mine && game.reviewStatus === 'done' ? (
          <span className="shrink-0 text-center">
            <span className="num block text-lg leading-tight font-extrabold">{Math.round(mine.accuracy)}%</span>
            <span className="block text-xs text-mute">الدقة</span>
          </span>
        ) : (
          <Chip tone="gold" className="shrink-0">
            لم تُراجع
          </Chip>
        )}
      </button>
      <IconButton icon={Trash2} label="حذف المباراة" size={18} onClick={() => setConfirm(true)} />
      <Modal open={confirm} onClose={() => setConfirm(false)} title="حذف المباراة؟">
        <p className="mb-4 text-soft">ستُحذف المباراة وبطاقات الأخطاء المأخوذة منها. لا يمكن التراجع عن ذلك.</p>
        <div className="flex gap-2">
          <Button block onClick={() => setConfirm(false)}>
            إلغاء
          </Button>
          <Button block variant="danger" onClick={() => void softDelete('games', game.id)}>
            حذف
          </Button>
        </div>
      </Modal>
    </li>
  );
}

/* ------------------------------------------------------------------ */

function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const settings = useSettings();
  const file = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [side, setSide] = useState<Color | null>(null);
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => (text.trim() ? parseMany(text) : null), [text]);
  const first = parsed?.games[0];
  const detected = first ? detectSide(first, settings.usernames) : null;
  const chosen = side ?? detected ?? 'w';

  const save = async () => {
    if (!parsed?.games.length || !first) return;
    setBusy(true);
    // Remember the name behind the chosen side, so the next import needs no question.
    const name = chosen === 'w' ? first.white : first.black;
    if (!detected && /^[\w-]{2,}$/.test(name)) await updateSettings({ usernames: [settings.usernames, name].filter(Boolean).join(', ') });
    const usernames = `${settings.usernames}, ${name}`;
    const records = parsed.games.map((g) => toGameRecord(g, detectSide(g, usernames) ?? chosen));
    // A game that is already here keeps its analysis and review.
    const known = await db.games.bulkGet(records.map((r) => r.id));
    await db.games.bulkPut(records.filter((_, i) => !known[i] || known[i]?.deletedAt));
    setBusy(false);
    setText('');
    setSide(null);
    onClose();
    if (records.length === 1) navigate(`/review/${records[0].id}`);
  };

  return (
    <Modal open={open} onClose={onClose} title="استيراد مباراة PGN">
      <p className="mb-3 text-sm text-soft">
        من Chess.com: افتح المباراة، ثم مشاركة، ثم <bdi dir="ltr">PGN</bdi>، وانسخ النص كاملًا. يمكنك لصق أكثر من مباراة.
      </p>
      <textarea
        dir="ltr"
        className="field h-36 resize-none font-mono text-sm"
        aria-label="نص PGN"
        placeholder={'[Event "Live Chess"]\n[White "…"]\n\n1. e4 e5 2. Nf3 …'}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSide(null);
        }}
      />
      <div className="mt-2">
        <Button size="sm" variant="ghost" icon={FileUp} onClick={() => file.current?.click()}>
          أو اختر ملف <bdi dir="ltr">.pgn</bdi>
        </Button>
        <input ref={file} type="file" accept=".pgn,text/plain,application/x-chess-pgn" className="hidden" onChange={(e) => void e.target.files?.[0]?.text().then(setText)} />
      </div>

      {parsed && !parsed.games.length && <p className="mt-3 rounded-lg bg-danger/18 px-3 py-2 text-sm">لم أستطع قراءة هذا النص. تأكد أنه PGN كامل يبدأ من أول نقلة.</p>}
      {first && (
        <div className="mt-3 space-y-3">
          <div className="rounded-lg bg-black/25 px-3 py-2 text-sm">
            {parsed.games.length > 1 ? (
              <>
                وجدت {countNoun(parsed.games.length, 'مباراة واحدة', 'مباراتين', 'مباريات', 'مباراة')}
                {parsed.failed ? `، وتعذرت قراءة ${parsed.failed}` : ''}. حدد لونك في الأولى وسأتعرف عليك في الباقي.
              </>
            ) : (
              <>
                {countNoun(Math.ceil(first.sans.length / 2), 'نقلة واحدة', 'نقلتان', 'نقلات', 'نقلة')}، النتيجة <bdi dir="ltr">{first.result}</bdi>
              </>
            )}
          </div>
          <div>
            <div className="mb-1.5 font-bold">أنت من؟</div>
            <Segmented<Color>
              label="لونك"
              value={chosen}
              onChange={setSide}
              options={[
                { value: 'w', label: `${first.white} (أبيض)` },
                { value: 'b', label: `${first.black} (أسود)` },
              ]}
            />
          </div>
        </div>
      )}
      <Button variant="primary" size="lg" block className="mt-4" disabled={!first || busy} onClick={() => void save()}>
        {parsed && parsed.games.length > 1 ? 'استورد المباريات' : 'استورد وابدأ المراجعة'}
      </Button>
    </Modal>
  );
}
