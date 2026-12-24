import { useLiveQuery } from 'dexie-react-hooks';
import { ClipboardPaste, Crown, EllipsisVertical, FileUp, History, Sparkles, Star, Swords, Trash2, Trophy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { AccountBoxes } from '@/components/review/AccountBoxes';
import { Button, Chip, cx, EmptyState, IconButton, Modal, PageTitle, Segmented, Spinner } from '@/components/ui';
import { countNoun } from '@/coach/arabic';
import { db, softDelete, type GameRecord } from '@/db/dojoDb';
import { warmUpEngine } from '@/engine/stockfishService';
import type { Color } from '@/lib/chessUtils';
import { queueGames, useAnalysisQueue } from '@/lib/analysisQueue';
import { KEEP_ANALYSED, setKeep, shelfDate } from '@/lib/gameShelf';
import { checkNewGames } from '@/lib/newGames';
import { SITE_NAME } from '@/lib/onlineGames';
import { detectSide, parseMany, toGameRecord } from '@/lib/pgn';
import { knownNames, updateSettings, useSettings } from '@/lib/settings';
import { gamePace, PACE_LABEL } from '@/lib/timeControl';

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
  const settings = useSettings();
  const [importing, setImporting] = useState(false);
  const [shown, setShown] = useState(25);
  const games = useLiveQuery(async () => (await db.games.toArray()).filter((g) => !g.deletedAt && !g.archived), []);
  useEffect(warmUpEngine, []);
  useEffect(() => {
    void checkNewGames();
  }, []);

  const { waiting, reviewed, idle } = useMemo(() => {
    const newest = (a: GameRecord, b: GameRecord) => shelfDate(b) - shelfDate(a);
    const open = (games ?? []).filter((g) => g.reviewStatus !== 'done').sort(newest);
    return {
      waiting: open,
      reviewed: (games ?? []).filter((g) => g.reviewStatus === 'done').sort(newest),
      idle: open.filter((g) => !g.analysis && !g.queuedAt && g.sans.length >= 10),
    };
  }, [games]);

  if (!games) return <Spinner />;

  return (
    <div className="mx-auto w-full max-w-3xl p-4 lg:p-6">
      <PageTitle
        title="المراجعة"
        subtitle="صحّح أخطاءك بعقلك أولًا، ثم افتح التحليل الكامل"
        action={
          <Button icon={ClipboardPaste} onClick={() => setImporting(true)}>
            الصق <bdi dir="ltr">PGN</bdi>
          </Button>
        }
      />
      <AccountBoxes />

      {games.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={History}
            title="لا توجد مباريات بعد"
            text="اكتب اسمك في الخانة أعلاه، أو العب مباراة هنا، وستجدها في هذه القائمة."
            action={
              <Button variant="primary" icon={Swords} onClick={() => navigate('/play')}>
                العب مباراة
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {waiting.length > 0 && (
            <GameList
              title="تنتظر مراجعتك"
              count={waiting.length}
              action={
                idle.length > 1 && (
                  <Button size="sm" icon={Sparkles} onClick={() => void queueGames(idle.map((g) => g.id))}>
                    حلّلها كلها
                  </Button>
                )
              }
            >
              {waiting.slice(0, shown).map((g) => (
                <GameRow key={g.id} game={g} onOpen={() => navigate(`/review/${g.id}`)} />
              ))}
            </GameList>
          )}
          {reviewed.length > 0 && (
            <GameList title="راجعتها" count={reviewed.length}>
              {reviewed.slice(0, shown).map((g) => (
                <GameRow key={g.id} game={g} onOpen={() => navigate(`/review/${g.id}`)} />
              ))}
            </GameList>
          )}
          {Math.max(waiting.length, reviewed.length) > shown && (
            <Button className="mx-auto mt-4 flex" onClick={() => setShown((n) => n + 25)}>
              عرض المزيد
            </Button>
          )}
          {settings.tidyGames && (
            <p className="mt-4 flex items-start gap-2 text-sm text-mute">
              <Star size={16} className="mt-1 shrink-0" aria-hidden />
              <span>القائمة تحتفظ بآخر {KEEP_ANALYSED} مباريات محللة، والأقدم يخرج وحده. أخطاؤه تبقى في بنك الأخطاء ونتيجته في تقدّمك. ثبّت بالنجمة ما تريد أن يبقى.</span>
            </p>
          )}
        </>
      )}
      <ImportModal open={importing} onClose={() => setImporting(false)} />
    </div>
  );
}

function GameList({ title, count, action, children }: { title: string; count: number; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-5">
      <header className="mb-2 flex min-h-9 items-center gap-2">
        <h2 className="font-extrabold">{title}</h2>
        <span className="num rounded-full bg-white/8 px-2 text-sm font-bold text-soft">{count}</span>
        <span className="ms-auto">{action}</span>
      </header>
      <ul className="space-y-2">{children}</ul>
    </section>
  );
}

/** "3 دقائق": how long each side had, which tells a blitz game from a serious one. */
function pace(timeControl: string): string {
  const [base, inc] = timeControl.split('+').map(Number);
  if (!timeControl || !Number.isFinite(base)) return '';
  if (base < 60) return `${base} ثانية`;
  return `\u2066${Math.round((base / 60) * 10) / 10}+${inc || 0}\u2069`;
}

function GameRow({ game, onOpen }: { game: GameRecord; onOpen: () => void }) {
  const [sheet, setSheet] = useState<'menu' | 'delete' | null>(null);
  const queue = useAnalysisQueue();
  const Icon = game.outcome === 'win' ? Trophy : game.outcome === 'loss' ? Swords : Crown;
  const opponent = game.playerColor === 'w' ? game.black : game.white;
  const mine = game.analysis ? (game.playerColor === 'w' ? game.analysis.white : game.analysis.black) : null;
  // The mistakes that entered the mistake bank.
  const serious = mine ? mine.badges.blunder + mine.badges.miss : 0;
  const label = { win: 'فوز', loss: 'خسارة', draw: 'تعادل', unknown: 'بلا نتيجة' }[game.outcome];
  const running = queue.gameId === game.id;
  const place = game.site ? SITE_NAME[game.site] : SOURCE[game.source];
  const speed = gamePace(game.timeControl);
  const fastTag = speed !== 'rapid' ? PACE_LABEL[speed] : '';
  const pinLabel = game.keep ? 'إلغاء التثبيت' : 'ثبّت في القائمة';
  const togglePin = () => void setKeep(game.id, !game.keep);
  return (
    <li className="card relative flex items-center overflow-hidden pe-1 transition-colors hover:bg-card-hi sm:pe-1.5">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 p-3 pe-1.5 text-start">
        <span className={cx('grid size-11 shrink-0 place-items-center rounded-lg', game.outcome === 'win' ? 'bg-brand/22 text-brand' : game.outcome === 'loss' ? 'bg-danger/22 text-danger-hi' : 'bg-white/8 text-soft')}>
          <Icon size={22} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className={cx('size-3 shrink-0 rounded-[3px] border', game.playerColor === 'w' ? 'border-white bg-[#f4f1ea]' : 'border-white/45 bg-[#2a2826]')} role="img" aria-label={game.playerColor === 'w' ? 'لعبت بالأبيض' : 'لعبت بالأسود'} />
            <bdi dir={/[\u0600-\u06ff]/.test(opponent) ? 'rtl' : 'ltr'} className="min-w-0 truncate font-bold">
              {opponent}
            </bdi>
            {game.opponentElo && <span className="num shrink-0 text-sm text-mute">{game.opponentElo}</span>}
            {game.keep && <Star size={14} className="shrink-0 fill-gold text-gold sm:hidden" aria-label="مثبتة" />}
          </span>
          <span className="block truncate text-sm text-mute">
            {[label, pace(game.timeControl), fastTag, new Date(game.createdAt).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ')}
            <span className="max-sm:hidden">
              {' · '}
              <bdi>{place}</bdi>
            </span>
          </span>
        </span>
        {mine ? (
          <span className="shrink-0 text-center">
            <span className="num block text-lg leading-tight font-extrabold">{Math.round(mine.accuracy)}%</span>
            <span className={cx('block text-xs', serious && game.reviewStatus !== 'done' ? 'font-bold text-gold' : 'text-mute')}>{serious ? countNoun(serious, 'خطأ واحد', 'خطآن', 'أخطاء', 'خطأ') : 'الدقة'}</span>
          </span>
        ) : running ? (
          <span className="num shrink-0 text-sm font-extrabold text-brand-hi" role="status">
            {Math.round(queue.progress * 100)}%
          </span>
        ) : game.queuedAt ? (
          <Chip className="shrink-0">في الدور</Chip>
        ) : (
          <Chip tone="gold" className="shrink-0">
            بلا تحليل
          </Chip>
        )}
      </button>
      <span className="hidden sm:contents">
        <IconButton icon={Star} label={pinLabel} size={18} className={cx('size-10!', game.keep && 'text-gold! [&_svg]:fill-gold')} onClick={togglePin} />
        <IconButton icon={Trash2} label="حذف المباراة" size={18} className="size-10!" onClick={() => setSheet('delete')} />
      </span>
      <IconButton icon={EllipsisVertical} label="خيارات المباراة" size={20} className="size-10! sm:hidden" onClick={() => setSheet('menu')} />
      {running && (
        <span className="absolute inset-x-0 bottom-0 h-1 bg-black/30" aria-hidden>
          <span className="block h-full bg-brand transition-[width] duration-300" style={{ width: `${queue.progress * 100}%` }} />
        </span>
      )}
      <Modal open={sheet === 'menu'} onClose={() => setSheet(null)} title={opponent}>
        <div className="space-y-2">
          <Button
            block
            icon={Star}
            onClick={() => {
              togglePin();
              setSheet(null);
            }}
          >
            {pinLabel}
          </Button>
          <Button block variant="danger" icon={Trash2} onClick={() => setSheet('delete')}>
            حذف المباراة
          </Button>
        </div>
      </Modal>
      <Modal open={sheet === 'delete'} onClose={() => setSheet(null)} title="حذف المباراة؟">
        <p className="mb-4 text-soft">ستُحذف المباراة وبطاقات الأخطاء المأخوذة منها. لا يمكن التراجع عن ذلك.</p>
        <div className="flex gap-2">
          <Button block onClick={() => setSheet(null)}>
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
  const detected = first ? detectSide(first, knownNames(settings)) : null;
  const chosen = side ?? detected ?? 'w';

  const save = async () => {
    if (!parsed?.games.length || !first) return;
    setBusy(true);
    try {
      // Remember the name behind the chosen side, so the next import needs no question.
      const name = chosen === 'w' ? first.white : first.black;
      if (!detected && /^[\w-]{2,}$/.test(name)) await updateSettings({ usernames: [settings.usernames, name].filter(Boolean).join(', ') });
      const usernames = `${knownNames(settings)}, ${name}`;
      const now = Date.now();
      // Several games at once are analysed in the background; a single one opens at once.
      const many = parsed.games.length > 1;
      const records = parsed.games
        .map((g) => toGameRecord(g, detectSide(g, usernames) ?? chosen))
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((g, i) => ({ ...g, addedAt: now - i, ...(many ? { queuedAt: now + i } : {}) }));
      // A game that is already here keeps its analysis and review.
      const known = await db.games.bulkGet(records.map((r) => r.id));
      await db.games.bulkPut(records.filter((_, i) => !known[i] || known[i]?.deletedAt));
      setText('');
      setSide(null);
      onClose();
      if (records.length === 1) navigate(`/review/${records[0].id}`);
    } finally {
      setBusy(false);
    }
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
