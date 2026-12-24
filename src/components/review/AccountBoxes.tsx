import { Check, CircleAlert, Download, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { countNoun } from '@/coach/arabic';
import { Button, Card, cx, ProgressBar, Segmented, Toggle } from '@/components/ui';
import { useAnalysisQueue } from '@/lib/analysisQueue';
import { ACCOUNT_FIELD, cleanUsername, deepScanOnline, fetchLatest, FetchGamesError, scanLinkedAccounts, SITE_NAME, trimFetchedWaiting, type Site } from '@/lib/onlineGames';
import { followOnlineLevel } from '@/lib/level';
import { markChecked } from '@/lib/newGames';
import { updateSettings, useSettings } from '@/lib/settings';

type Status = { kind: 'idle' } | { kind: 'busy' } | { kind: 'ok' | 'bad'; text: string };

const TINT: Record<Site, string> = { chesscom: '#81b64c', lichess: '#d7d2c9' };

/** One box per site: type the name, confirm, and the latest games land in the list below. */
export function AccountBoxes() {
  const settings = useSettings();
  const queue = useAnalysisQueue();
  const [refreshTick, setRefreshTick] = useState(0);
  const [scanStatus, setScanStatus] = useState<Status>({ kind: 'idle' });
  const scanAbort = useRef<AbortController | null>(null);
  useEffect(() => () => scanAbort.current?.abort(), []);
  const hasSavedAccount = Boolean(settings.chesscomUser || settings.lichessUser);

  const changeCount = (fetchCount: number) => {
    const prev = settings.fetchCount;
    void (async () => {
      await updateSettings({ fetchCount });
      if (fetchCount < prev) await trimFetchedWaiting(fetchCount);
      else if (fetchCount > prev && hasSavedAccount) setRefreshTick((n) => n + 1);
    })();
  };

  const runDeepScan = async () => {
    if (!hasSavedAccount || scanStatus.kind === 'busy') return;
    scanAbort.current?.abort();
    const control = new AbortController();
    scanAbort.current = control;
    setScanStatus({ kind: 'busy' });
    try {
      const { found, queued, level } = await scanLinkedAccounts(settings, 15, markChecked, control.signal);
      if (control.signal.aborted) return;
      const set = level ? `ضبطت مستواك على ${level.mine}، والبوت الآن بمستوى خصومك (${level.theirs}). ` : '';
      setScanStatus({
        kind: 'ok',
        text: set + (queued
          ? `جاري تحليل ${countNoun(queued, 'مباراة', 'مباراتين', 'مباريات', 'مباراة')} في الخلفية لتشخيص نقاط ضعفك وقوتك وخطتك (دون زحمة قائمة المراجعة).`
          : `آخر ${countNoun(found, 'مباراة', 'مباراتين', 'مباريات', 'مباراة')} محلّلة بالفعل وتقرير المدرب محدّث!`),
      });
    } catch (error) {
      if (control.signal.aborted) return;
      setScanStatus({ kind: 'bad', text: error instanceof FetchGamesError ? error.message : 'تعذر إكمال الفحص العميق.' });
    }
  };

  return (
    <Card
      title="هات مبارياتك"
      icon={Download}
      action={
        <Segmented<number>
          label="كم مباراة"
          value={settings.fetchCount}
          onChange={changeCount}
          className="w-32"
          options={[
            { value: 3, label: '3' },
            { value: 5, label: '5' },
            { value: 10, label: '10' },
          ]}
        />
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <AccountBox site="chesscom" refreshTick={refreshTick} />
        <AccountBox site="lichess" refreshTick={refreshTick} />
      </div>
      <div className="mt-2 border-t border-white/6 pt-2">
        <Toggle
          checked={settings.rapidOnlyFetch}
          onChange={(rapidOnlyFetch) => void updateSettings({ rapidOnlyFetch })}
          label="مباريات رابيد فقط (تجاهل الـ 3 دقائق والبولت)"
          hint="في المباريات السريعة تأتي الأخطاء من ضيق الوقت، فلا تصلح لقياس مستواك."
        />
      </div>
      {hasSavedAccount && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-brand/10 px-3 py-2.5">
          <div className="min-w-0 basis-full text-sm text-soft sm:flex-1 sm:basis-0">
            <b className="text-ink">تشخيص المدرب العميق:</b> يحلّل آخر 15 مباراة (10 دقائق فأكثر)، ويقارنك بخصومك فيها، ثم يضبط مستواك ومستوى البوت وخطتك.
          </div>
          <Button size="sm" variant="soft" className="max-sm:w-full" icon={scanStatus.kind === 'busy' ? LoaderCircle : Sparkles} disabled={scanStatus.kind === 'busy'} onClick={() => void runDeepScan()}>
            {scanStatus.kind === 'busy' ? 'جارٍ الجلب…' : 'فحص 15 مباراة'}
          </Button>
          {scanStatus.kind !== 'idle' && scanStatus.kind !== 'busy' && (
            <p role="status" className={cx('w-full text-xs font-semibold', scanStatus.kind === 'bad' ? 'text-[#ff9d98]' : 'text-brand-hi')}>
              {scanStatus.text}
            </p>
          )}
          {queue.gameId && (
            <div className="w-full pt-1">
              <div className="mb-1 flex justify-between text-xs font-bold text-brand-hi">
                <span>جارٍ تحليل المباريات ({Math.min(queue.done + 1, Math.max(1, queue.total))} من {Math.max(1, queue.total)})</span>
                <span className="num">{Math.round(queue.progress * 100)}%</span>
              </div>
              <ProgressBar value={(queue.done + queue.progress) / Math.max(1, queue.total)} />
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-sm text-mute">
        يكفي اسم المستخدم، بدون كلمة مرور. تصل آخر {countNoun(settings.fetchCount, 'مباراة', 'مباراتين', 'مباريات', 'مباراة')} وتُحلَّل وحدها. (مباريات البوتات في Chess.com لا ينشرها الموقع تلقائيًا — يمكنك لصقها عبر <bdi dir="ltr">PGN</bdi>.)
      </p>
    </Card>
  );
}

function AccountBox({ site, refreshTick }: { site: Site; refreshTick: number }) {
  const settings = useSettings();
  const saved = settings[ACCOUNT_FIELD[site]];
  const [name, setName] = useState(saved);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const abort = useRef<AbortController | null>(null);
  const lastTick = useRef(refreshTick);

  useEffect(() => setName(saved), [saved]);
  useEffect(() => () => abort.current?.abort(), []);

  const user = cleanUsername(name);
  const changed = user.toLowerCase() !== saved.toLowerCase();
  const busy = status.kind === 'busy';

  const run = useCallback(
    async (countOverride?: number) => {
      if (!user) return;
      abort.current?.abort();
      const control = new AbortController();
      abort.current = control;
      setStatus({ kind: 'busy' });
      const count = countOverride ?? settings.fetchCount;
      try {
        const isFirstLink = user.toLowerCase() !== saved.toLowerCase();
        if (isFirstLink) {
          // On linking a new account, immediately run a 15-game Rapid scan + calibrate level & bot Elo!
          try {
            const { found, queued } = await deepScanOnline(site, user, 15, count, control.signal);
            await updateSettings({ [ACCOUNT_FIELD[site]]: user });
            markChecked(site, user);
            const level = await followOnlineLevel(true);
            const set = level ? `ضبطت مستواك على ${level.mine} والبوت على ${level.theirs}. ` : '';
            setStatus({
              kind: 'ok',
              text: `${set}${queued ? `تم جلب ${countNoun(found, 'مباراة رابيد', 'مباراتين رابيد', 'مباريات رابيد', 'مباراة رابيد')} وبدأ تشخيص نقاط ضعفك وقوتك.` : `آخر ${countNoun(found, 'مباراة', 'مباراتين', 'مباريات', 'مباراة')} جاهزة ومحلّلة.`}`,
            });
            return;
          } catch (deepErr) {
            if (control.signal.aborted || settings.rapidOnlyFetch) throw deepErr;
          }
        }
        const { found, added } = await fetchLatest(site, user, count, control.signal, false, settings.rapidOnlyFetch);
        if (user !== saved) await updateSettings({ [ACCOUNT_FIELD[site]]: user });
        markChecked(site, user);
        if (added) await followOnlineLevel(false).catch(() => null);
        setStatus({
          kind: 'ok',
          text: added
            ? `${added === 1 ? 'وصلت مباراة جديدة' : `وصلت ${countNoun(added, '', 'مباراتان جديدتان', 'مباريات جديدة', 'مباراة جديدة')}`}، والتحليل بدأ.`
            : site === 'chesscom'
              ? `لا جديد الآن: آخر ${countNoun(found, 'مباراة', 'مباراتين', 'مباريات', 'مباراة')} عندك. (قد يتأخر Chess.com دقيقة بعد نهاية المباراة، ولا ينشر مباريات البوتات)`
              : `لا جديد: آخر ${countNoun(found, 'مباراة', 'مباراتين', 'مباريات', 'مباراة')} عندك بالفعل.`,
        });
      } catch (error) {
        if (control.signal.aborted) return;
        setStatus({ kind: 'bad', text: error instanceof FetchGamesError ? error.message : 'حدث خطأ غير متوقع. حاول مرة أخرى.' });
      }
    },
    [saved, settings.fetchCount, settings.rapidOnlyFetch, site, user],
  );

  // When the user increases fetchCount (e.g. 3 → 5), fetch the saved account right away.
  useEffect(() => {
    if (refreshTick === lastTick.current) return;
    lastTick.current = refreshTick;
    if (saved && !changed) void run(settings.fetchCount);
  }, [refreshTick, saved, changed, run, settings.fetchCount]);

  return (
    <form
      className="flex flex-col gap-2 rounded-xl bg-black/20 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void run();
      }}
    >
      <label htmlFor={`user-${site}`} className="flex items-center gap-2 font-extrabold">
        <span className="size-2.5 rounded-full" style={{ background: TINT[site] }} aria-hidden />
        <bdi dir="ltr">{SITE_NAME[site]}</bdi>
        {saved && !changed && <Check size={16} className="text-brand" aria-label="محفوظ" />}
      </label>
      <div className="flex gap-2">
        <input
          id={`user-${site}`}
          className="field min-w-0 flex-1"
          dir="ltr"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={80}
          placeholder="username"
          readOnly={busy}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setStatus({ kind: 'idle' });
          }}
        />
        <Button type="submit" variant={changed || !saved ? 'primary' : 'soft'} disabled={!user || busy} className="shrink-0">
          {busy ? <LoaderCircle size={20} className="animate-spin" aria-label="جارٍ الجلب" /> : changed || !saved ? 'تأكيد' : <RefreshCw size={19} aria-label="هات الجديد" />}
        </Button>
      </div>
      {status.kind !== 'idle' && (
        <p role="status" className={cx('flex items-start gap-1.5 text-sm font-semibold', status.kind === 'bad' ? 'text-[#ff9d98]' : status.kind === 'ok' ? 'text-brand-hi' : 'text-mute')}>
          {status.kind === 'bad' && <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />}
          {status.kind === 'busy' ? 'أجلب المباريات…' : status.text}
        </p>
      )}
    </form>
  );
}
