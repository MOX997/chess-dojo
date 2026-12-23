import {
  Cloud,
  Copy,
  Crown,
  Download,
  Dumbbell,
  Eye,
  EyeOff,
  Grid3x3,
  Image as ImageIcon,
  Info,
  Layers,
  LogIn,
  Palette,
  RefreshCw,
  Save,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  UserRound,
  Users,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccountCard } from '@/components/auth/AccountCard';
import { openAccount } from '@/components/auth/accountView';
import { BOARD_THEMES, flatTextureUrl, GLOW_PALETTES, resolveBoardTheme, type BoardThemeId, type GlowColorId } from '@/components/board/boardTheme';
import { MiniBoard } from '@/components/board/MiniBoard';
import { PIECE_SETS, pieceDataUrl, resolvePieceSet, type PieceSetId } from '@/components/board/pieceSet';
import { LEVEL_INFO } from '@/components/rating/levels';
import { RatingPicker } from '@/components/rating/RatingPicker';
import { Button, Card, Chip, cx, IconButton, Modal, PageTitle, ProgressBar, Segmented, Toggle } from '@/components/ui';
import { PROVIDERS, testCoach, type ActiveProvider } from '@/coach/llmCoach';
import { SCHEMA_SQL, setAuthGate, syncState, uploadAllNext, useSyncInfo, usingBuiltInSync } from '@/db/cloudSync';
import { dayId, db, exportBackup, importBackup, parseBackup, type AppIconId, type LlmProvider, type Secrets, type SessionMode, type Settings } from '@/db/dojoDb';
import { START_FEN } from '@/lib/chessUtils';
import { APK_URL, checkForUpdate, openUpdate, updateStore, type UpdatePhase } from '@/lib/appUpdate';
import { APP_NAME, APP_VERSION, DEFAULT_PLAYER } from '@/lib/brand';
import { haptic } from '@/lib/deviceUtils';
import { isIos, useInstall } from '@/lib/install';
import { isNative, lastAutoBackup, saveTextFile, setNativeAppIcon, shareTextFile } from '@/lib/native';
import { cleanUsername } from '@/lib/onlineGames';
import { activePlayer, addPlayer, forgetPlayer, readPlayers, switchPlayer } from '@/lib/players';
import { nearestLevel } from '@/lib/rating';
import { loadToday } from '@/lib/session';
import { antiGuessMode, loadProfile, normalizeSessionMode, updateCustomWallpaper, updateProfile, updateSecrets, updateSettings, useCustomWallpaper, useProfile, useSecrets, useSettings } from '@/lib/settings';
import { playSound } from '@/lib/soundManager';
import { useStore } from '@/lib/store';
import { prepareCustomWallpaper, resolveSurface, WALLPAPERS, wallpaperThumbUrl, wallpaperUrl, type Surface, type WallpaperFit, type WallpaperId } from '@/lib/wallpapers';

const set = (patch: Partial<Settings>) => void updateSettings(patch);

export default function SettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 lg:p-6">
      <PageTitle title="الإعدادات" />
      <SyncCard />
      <ProfileCard />
      <PlayersCard />
      <section className="space-y-4" aria-label="قسم المظهر والخلفيات والقطع">
        <div className="flex items-center gap-2 px-1 pt-2">
          <Palette size={20} className="text-brand" aria-hidden />
          <h2 className="text-base font-extrabold text-soft">المظهر والخلفيات والقطع</h2>
        </div>
        <AppIconCard />
        <LookCard />
        <WallpaperCard />
        <PiecesCard />
        <BoardCard />
      </section>
      <SoundCard />
      <TrainingCard />
      <CoachCard />
      <BackupCard />
      {isNative() ? <UpdateCard /> : <InstallCard />}
      <AboutCard />
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm leading-snug text-mute">{hint}</span>}
    </label>
  );
}

function ProfileCard() {
  const profile = useProfile();
  const [name, setName] = useState(profile.name);
  const [rating, setRating] = useState<number | null>(null);
  const [chesscom, setChesscom] = useState(profile.settings.chesscomUser);
  const [lichess, setLichess] = useState(profile.settings.lichessUser);

  useEffect(() => {
    setName(profile.name);
    setChesscom(profile.settings.chesscomUser);
    setLichess(profile.settings.lichessUser);
  }, [profile.name, profile.settings.chesscomUser, profile.settings.lichessUser]);

  return (
    <Card title="ملفك" icon={UserRound}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="الاسم">
          <input
            className="field"
            maxLength={24}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void updateProfile({ name: name.trim() || DEFAULT_PLAYER })}
          />
        </Field>
        <div>
          <span className="mb-1.5 block font-bold">تقييمك</span>
          <button type="button" className="field flex items-center justify-between gap-3 text-start transition-colors hover:border-brand" onClick={() => setRating(profile.rating)}>
            <span>
              <bdi className="num text-lg font-black">{profile.rating}</bdi> <span className="text-sm text-mute">{LEVEL_INFO[nearestLevel(profile.rating)].name}</span>
            </span>
            <span className="text-sm font-bold text-brand-hi">عدّله</span>
          </button>
          <span className="mt-1 block text-sm leading-snug text-mute">يتغير وحده مع مبارياتك الصارمة.</span>
        </div>
        <Field label={<>اسمك في <bdi dir="ltr">Chess.com</bdi></>} hint="منه تصل آخر مبارياتك إلى صفحة المراجعة.">
          <input className="field" dir="ltr" autoCapitalize="none" spellCheck={false} value={chesscom} placeholder="username" onChange={(e) => setChesscom(e.target.value)} onBlur={() => set({ chesscomUser: cleanUsername(chesscom) })} />
        </Field>
        <Field label={<>اسمك في <bdi dir="ltr">Lichess</bdi></>} hint="اتركه فارغًا إذا لم يكن عندك حساب.">
          <input className="field" dir="ltr" autoCapitalize="none" spellCheck={false} value={lichess} placeholder="username" onChange={(e) => setLichess(e.target.value)} onBlur={() => set({ lichessUser: cleanUsername(lichess) })} />
        </Field>
      </div>
      <Modal open={rating !== null} onClose={() => setRating(null)} title="تقييمك">
        {rating !== null && (
          <>
            <RatingPicker value={rating} onChange={setRating} chesscom={profile.settings.chesscomUser} onChesscom={(user) => set({ chesscomUser: user })} />
            <Button
              variant="primary"
              size="lg"
              block
              className="mt-4 mb-2"
              disabled={rating === profile.rating}
              onClick={() => {
                void updateProfile({ rating, peakRating: Math.max(profile.peakRating, rating) });
                setRating(null);
              }}
            >
              احفظ التقييم
            </Button>
          </>
        )}
      </Modal>
    </Card>
  );
}

/** Everyone on this device gets a separate rating, separate games and separate settings. */
function PlayersCard() {
  const profile = useProfile();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const players = readPlayers().list.map((p) => (p.id === activePlayer() ? { ...p, name: profile.name } : p));
  return (
    <Card title="اللاعبون على هذا الجهاز" icon={Users}>
      <ul className="flex flex-wrap gap-2">
        {players.map((p) => {
          const active = p.id === activePlayer();
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={active}
                disabled={active}
                onClick={() => switchPlayer(p.id)}
                className={cx('flex min-h-12 items-center gap-2.5 rounded-full border-2 py-1 ps-1.5 pe-4 font-bold disabled:cursor-default', active ? 'border-brand bg-brand/14' : 'border-white/10 hover:border-white/30')}
              >
                <span className={cx('grid size-9 place-items-center rounded-full text-lg font-black', active ? 'bg-brand text-white' : 'bg-raised text-soft')} aria-hidden>
                  {(p.name || DEFAULT_PLAYER).trim().charAt(0)}
                </span>
                {p.name || DEFAULT_PLAYER}
              </button>
            </li>
          );
        })}
        <li>
          <button type="button" onClick={() => setAdding(true)} className="flex min-h-12 items-center gap-2 rounded-full border-2 border-dashed border-white/20 py-1 ps-3 pe-4 font-bold text-soft hover:border-white/40 hover:text-ink">
            <UserPlus size={19} aria-hidden /> لاعب جديد
          </button>
        </li>
      </ul>
      <p className="mt-3 text-sm text-mute">لكل لاعب تقييمه ومبارياته وإعداداته، ولا يختلط شيء بغيره.</p>
      <Modal open={adding} onClose={() => setAdding(false)} title="لاعب جديد">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addPlayer(name.trim() || DEFAULT_PLAYER);
          }}
        >
          <Field label="اسمه">
            <input className="field" maxLength={24} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </Field>
          <p className="mt-2 mb-4 text-sm text-mute">يختار مستواه في الشاشة التالية، ويمكنك الرجوع إلى لاعبك من هنا في أي وقت.</p>
          <Button type="submit" variant="primary" size="lg" block>
            ابدأ به
          </Button>
        </form>
      </Modal>
    </Card>
  );
}

const LOOKS: { id: Surface; name: string; text: string; pane: string }[] = [
  { id: 'solid', name: 'عادي', text: 'كروت داكنة ثابتة', pane: 'bg-[#21201d]' },
  { id: 'glass', name: 'زجاجي', text: 'الخلفية تلمع من وراء الزجاج', pane: 'border border-white/20 bg-[rgb(22_21_20/0.42)] backdrop-blur-[5px] backdrop-saturate-150' },
  { id: 'clear', name: 'شفاف', text: 'الخلفية ظاهرة كما هي', pane: 'border border-white/25 bg-[rgb(10_10_9/0.3)]' },
];

const APP_ICON_OPTIONS: readonly { id: AppIconId; name: string; text: string; img: string }[] = [
  { id: 'luffy', name: 'أيقونة لوفي', text: 'بيدق لوفي بطاقية القش 4K', img: 'icons/icon-192.png' },
  { id: 'classic', name: 'الأيقونة الكلاسيكية', text: 'البيدق بالتاج الذهبي والخلفية الخضراء', img: 'icons/classic-192.png' },
];

/** Switches the app icon inside the app (and on the Android home screen via activity-alias). */
function AppIconCard() {
  const { appIcon } = useSettings();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; needsApk?: boolean } | null>(null);
  const native = isNative();

  const pick = async (id: AppIconId) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    await updateSettings({ appIcon: id });
    if (native) {
      const ok = await setNativeAppIcon(id);
      setNote(
        ok
          ? { text: 'تم تغيير الأيقونة داخل التطبيق وعلى شاشة الموبايل الرئيسية (قد تستغرق ثانية لتظهر على الشاشة).' }
          : { text: 'تغيّرت داخل التطبيق. لتغيير أيقونة الشاشة الرئيسية على الموبايل ثبّت آخر نسخة APK مرة واحدة.', needsApk: true },
      );
    } else {
      setNote({ text: 'تم تغيير الأيقونة داخل التطبيق وفي شريط المتصفح.' });
    }
    setBusy(false);
  };

  return (
    <Card title="أيقونة التطبيق" icon={Crown}>
      <div role="radiogroup" aria-label="أيقونة التطبيق" className="grid grid-cols-2 gap-3">
        {APP_ICON_OPTIONS.map((opt) => {
          const active = appIcon === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={busy}
              onClick={() => void pick(opt.id)}
              className={cx(
                'flex flex-col items-center gap-2 rounded-2xl border-2 p-3 text-center transition-all',
                active ? 'border-brand bg-brand/12 shadow-[0_6px_20px_rgb(0_0_0/0.25)]' : 'border-white/8 bg-black/20 hover:border-white/20',
              )}
            >
              <img
                src={`${import.meta.env.BASE_URL}${opt.img}`}
                alt=""
                width={72}
                height={72}
                draggable={false}
                className="size-18 rounded-2xl shadow-lg"
              />
              <span className="block text-sm font-extrabold text-ink">{opt.name}</span>
              <span className="block text-xs leading-snug text-mute">{opt.text}</span>
            </button>
          );
        })}
      </div>
      {note && (
        <p role="status" className="mt-3 rounded-xl bg-black/20 px-3 py-2 text-xs leading-relaxed font-semibold text-brand-hi">
          {note.text}{' '}
          {note.needsApk && (
            <a href={APK_URL} target="_blank" rel="noreferrer" className="underline">
              تحميل أحدث APK
            </a>
          )}
        </p>
      )}
      <p className="mt-2.5 text-xs text-mute">
        {native
          ? 'التبديل يغيّر اللوجو داخل التطبيق وأيقونة التطبيق على شاشة موبايلك الرئيسية معًا.'
          : 'على تطبيق الأندرويد (APK) تتبدّل الأيقونة داخل التطبيق وعلى شاشة الموبايل الرئيسية معًا.'}
      </p>
    </Card>
  );
}

/** Solid, frosted glass or see-through, for every page. The previews show the player's own background. */
function LookCard() {
  const s = useSettings();
  const src = wallpaperUrl(s.wallpaper, useCustomWallpaper());
  const current = resolveSurface(s.surface, src !== null);
  return (
    <Card title="شكل الموقع" icon={Layers}>
      <div role="radiogroup" aria-label="شكل الموقع" className="grid grid-cols-3 gap-2 sm:gap-3">
        {LOOKS.map((look) => (
          <button
            key={look.id}
            type="button"
            role="radio"
            aria-checked={current === look.id}
            onClick={() => set({ surface: look.id })}
            className={cx('overflow-hidden rounded-xl border-2 bg-black/25 text-start transition-colors', current === look.id ? 'border-brand' : 'border-white/8 hover:border-white/25')}
          >
            <span className={cx('relative grid aspect-[4/3] w-full place-items-center overflow-hidden', !src && (look.id === 'solid' ? 'bg-[#302e2b]' : 'aurora'))} aria-hidden>
              {src && <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_30%] opacity-85" />}
              <span className={cx('relative w-[72%] space-y-1.5 rounded-lg p-2 shadow-lg', look.pane)}>
                <span className="block h-1.5 w-2/3 rounded-full bg-white/85" />
                <span className="block h-1.5 w-full rounded-full bg-white/40" />
                <span className="block h-3 w-1/2 rounded bg-brand" />
              </span>
            </span>
            <span className="block px-2 pt-1.5 text-sm font-extrabold sm:px-2.5">{look.name}</span>
            <span className="block px-2 pb-2 text-xs leading-snug text-mute sm:px-2.5">{look.text}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-mute">يشمل كل الصفحات، والرقعة تبقى كما هي.</p>
    </Card>
  );
}

function WallpaperCard() {
  const s = useSettings();
  const custom = useCustomWallpaper();
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setError('');
    try {
      const dataUrl = await prepareCustomWallpaper(f);
      await updateCustomWallpaper(dataUrl);
      set({ wallpaper: 'custom' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر قراءة الصورة.');
    }
    if (file.current) file.current.value = '';
  };

  const select = (id: WallpaperId) => {
    setError('');
    set({ wallpaper: id });
  };

  return (
    <Card title="خلفية التطبيق" icon={ImageIcon}>
      <p className="mb-3 text-sm text-soft">اختر خلفية لوفي أو المجرة أو الخلفية العادية، أو ارفع أي صورة من جهازك.</p>
      <div role="radiogroup" aria-label="خلفية التطبيق" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {WALLPAPERS.map((w) => {
          const active = s.wallpaper === w.id;
          const src = wallpaperThumbUrl(w.id, '');
          return (
            <button
              key={w.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => select(w.id)}
              className={cx(
                'group overflow-hidden rounded-xl border-2 bg-black/25 text-start transition-colors',
                active ? 'border-brand' : 'border-white/8 hover:border-white/25',
              )}
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#1e1d1b]">
                {src ? (
                  <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105" />
                ) : (
                  <div className="grid h-full w-full place-items-center bg-gradient-to-br from-[#302e2b] to-[#21201d] text-xs font-bold text-mute">
                    بدون صورة
                  </div>
                )}
                <span className="absolute top-1.5 start-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-bold text-ink">
                  {w.tag}
                </span>
              </div>
              <span className="block truncate px-2.5 py-2 text-sm font-bold">{w.name}</span>
            </button>
          );
        })}

        {custom && (
          <button
            type="button"
            role="radio"
            aria-checked={s.wallpaper === 'custom'}
            onClick={() => select('custom')}
            className={cx(
              'group overflow-hidden rounded-xl border-2 bg-black/25 text-start transition-colors',
              s.wallpaper === 'custom' ? 'border-brand' : 'border-white/8 hover:border-white/25',
            )}
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#21201d]">
              <img src={custom} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
              <span className="absolute top-1.5 start-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-bold text-ink">من جهازك</span>
            </div>
            <span className="block truncate px-2.5 py-2 text-sm font-bold">صورتك الخاصة</span>
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" icon={Upload} onClick={() => file.current?.click()}>
          {custom ? 'غيّر صورتك الخاصة' : 'ارفع صورة خلفية من جهازك'}
        </Button>
        {custom && (
          <Button
            size="sm"
            variant="ghost"
            icon={Trash2}
            onClick={() => {
              void updateCustomWallpaper('');
              if (s.wallpaper === 'custom') set({ wallpaper: 'none' });
            }}
          >
            احذف الصورة
          </Button>
        )}
        <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
      </div>
      {error && <p className="mt-2 text-sm text-danger-hi">{error}</p>}

      {s.wallpaper !== 'none' && (
        <div className="mt-4 space-y-3 border-t border-white/8 pt-3">
          <div>
            <div className="mb-1.5 text-sm font-semibold">حجم الصورة</div>
            <Segmented<WallpaperFit>
              label="حجم الصورة"
              value={s.wallpaperFit}
              onChange={(wallpaperFit) => set({ wallpaperFit })}
              options={[
                { value: 'whole', label: 'كاملة' },
                { value: 'fill', label: 'تملأ الشاشة' },
              ]}
            />
          </div>
          <div>
            <div className="mb-1 flex justify-between text-sm font-semibold">
              <span>وضوح الخلفية</span>
              <span className="num text-mute">{Math.round(s.wallpaperOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              dir="ltr"
              min={0.15}
              max={0.9}
              step={0.05}
              value={s.wallpaperOpacity}
              aria-label="وضوح الخلفية"
              onChange={(e) => set({ wallpaperOpacity: Number(e.target.value) })}
              className="h-7 w-full accent-brand"
            />
          </div>
          <div>
            <div className="mb-1 flex justify-between text-sm font-semibold">
              <span>ضبابية الخلفية</span>
              <span className="num text-mute">{s.wallpaperBlur === 0 ? 'واضحة' : `${s.wallpaperBlur}px`}</span>
            </div>
            <input
              type="range"
              dir="ltr"
              min={0}
              max={12}
              step={1}
              value={s.wallpaperBlur}
              aria-label="ضبابية الخلفية"
              onChange={(e) => set({ wallpaperBlur: Number(e.target.value) })}
              className="h-7 w-full accent-brand"
            />
          </div>
        </div>
      )}
    </Card>
  );
}

function PiecesCard() {
  const s = useSettings();
  const activeSet = resolvePieceSet(s.pieceSet);
  const previews = useMemo(
    () =>
      (Object.keys(PIECE_SETS) as PieceSetId[]).map((id) => ({
        meta: PIECE_SETS[id],
        wk: pieceDataUrl('king', 'white', id),
        bk: pieceDataUrl('king', 'black', id),
        wn: pieceDataUrl('knight', 'white', id),
        bq: pieceDataUrl('queen', 'black', id),
      })),
    [],
  );

  return (
    <Card title="ثيم القطع" icon={Crown} action={<Chip tone="brand">بدون صليب</Chip>}>
      <p className="mb-3 text-sm text-soft">أطقم احترافية عالمية مُعدّلة بالكامل بدون أي صليب في الملك أو الفيل.</p>
      <div role="radiogroup" aria-label="ثيم القطع" className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {previews.map(({ meta, wk, bk, wn, bq }) => {
          const active = activeSet === meta.id;
          return (
            <button
              key={meta.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => set({ pieceSet: meta.id })}
              className={cx(
                'rounded-xl border-2 bg-black/25 p-2 text-start transition-colors',
                active ? 'border-brand bg-brand/12' : 'border-white/8 hover:border-white/25',
              )}
            >
              <div
                className="mb-2 grid grid-cols-4 items-center justify-items-center overflow-hidden rounded-lg p-1.5"
                style={{
                  background:
                    meta.id === 'neon'
                      ? 'linear-gradient(135deg, #2b3545 0%, #151922 100%)'
                      : 'repeating-conic-gradient(#7e5d3b 0% 25%, #cfb68a 0% 50%) 50% / 50% 100%',
                }}
                aria-hidden
              >
                <img src={wk} alt="" className="size-10 object-contain drop-shadow" />
                <img src={bk} alt="" className="size-10 object-contain drop-shadow" />
                <img src={wn} alt="" className="size-9 object-contain drop-shadow" />
                <img src={bq} alt="" className="size-9 object-contain drop-shadow" />
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="min-w-0 text-start text-sm leading-tight font-bold">{meta.name}</span>
                <span className={cx('shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold', meta.interactive ? 'bg-brand/22 text-brand-hi' : 'bg-white/10 text-mute')}>
                  {meta.tag}
                </span>
              </div>
            </button>
          );
        })}
      </div>
      <Toggle
        checked={s.interactivePieces}
        onChange={(v) => set({ interactivePieces: v })}
        label="قطع تفاعلية"
        hint="هالة إضاءة وارتفاع ناعم للقطع عند التحديد والتحريك."
      />
    </Card>
  );
}

const GLOW_CHOICES: readonly { id: GlowColorId; label: string; swatch: string }[] = [
  { id: 'auto', label: 'تلقائي', swatch: 'linear-gradient(135deg,#facc15,#ff3b3b,#22d3ee)' },
  { id: 'gold', label: GLOW_PALETTES.gold.name, swatch: GLOW_PALETTES.gold.hex },
  { id: 'haki', label: GLOW_PALETTES.haki.name, swatch: GLOW_PALETTES.haki.hex },
  { id: 'cyan', label: GLOW_PALETTES.cyan.name, swatch: GLOW_PALETTES.cyan.hex },
  { id: 'emerald', label: GLOW_PALETTES.emerald.name, swatch: GLOW_PALETTES.emerald.hex },
];

function BoardCard() {
  const s = useSettings();
  const activeBoard = resolveBoardTheme(s.boardTheme).id;
  return (
    <Card title="ثيم الرقعة والإضاءة التفاعلية" icon={Grid3x3}>
      <div role="radiogroup" aria-label="شكل الرقعة" className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
          const theme = BOARD_THEMES[id];
          const active = activeBoard === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => set({ boardTheme: id })}
              className={cx(
                'rounded-xl border-2 bg-black/20 p-1.5 text-center transition-colors',
                active ? 'border-brand bg-brand/10' : 'border-white/8 hover:border-white/25',
              )}
            >
              <ThemePreview id={id} />
              <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
                <span className="min-w-0 text-start text-sm leading-tight font-bold">{theme.name}</span>
                <span className={cx('shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold', theme.interactive ? 'bg-brand/22 text-brand-hi' : 'bg-white/10 text-mute')}>
                  {theme.tag}
                </span>
              </div>
            </button>
          );
        })}
      </div>
      <Toggle
        checked={s.interactiveBoard}
        onChange={(v) => set({ interactiveBoard: v })}
        label="إضاءة ومؤثرات تفاعلية على الرقعة"
        hint="شعاع يتبع النقلة، شرر وانفجار ضوئي عند الأكل، نبض للكش وإضاءة للمربع تحت لمسك."
      />
      {(s.interactiveBoard || resolveBoardTheme(s.boardTheme).interactive) && (
        <div className="my-2.5 border-t border-white/8 pt-2.5">
          <div className="mb-2 text-sm font-semibold">لون الإضاءة والشرر</div>
          <div role="radiogroup" aria-label="لون الإضاءة" className="flex flex-wrap gap-2">
            {GLOW_CHOICES.map((g) => {
              const active = (s.glowColor ?? 'auto') === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => set({ glowColor: g.id })}
                  className={cx(
                    'flex min-h-9 items-center gap-2 rounded-full border-2 px-3 text-sm font-bold transition-colors',
                    active ? 'border-brand bg-white/10 text-ink' : 'border-white/10 bg-black/25 text-soft hover:border-white/25',
                  )}
                >
                  <span className="size-3.5 shrink-0 rounded-full" style={{ background: g.swatch }} aria-hidden />
                  {g.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <Toggle checked={s.coordinates} onChange={(v) => set({ coordinates: v })} label="إظهار الإحداثيات" />
      <Toggle checked={s.legalDots} onChange={(v) => set({ legalDots: v })} label="إظهار النقلات الممكنة" />
      <Toggle checked={s.autoQueen} onChange={(v) => set({ autoQueen: v })} label="ترقية تلقائية إلى وزير" />
    </Card>
  );
}

function ThemePreview({ id }: { id: BoardThemeId }) {
  const theme = BOARD_THEMES[id];
  const active = useSettings().boardTheme === id;
  if (active) return <MiniBoard fen={START_FEN} themeId={id} />;
  return (
    <span
      className="block aspect-square rounded-md bg-cover"
      style={{ backgroundImage: `url("${flatTextureUrl(theme)}")` }}
      aria-hidden
    />
  );
}

function SoundCard() {
  const s = useSettings();
  return (
    <Card title="الصوت والهاتف" icon={Volume2}>
      <Toggle checked={s.sound} onChange={(v) => set({ sound: v })} label="الأصوات" hint="أصوات خشب جافة وحادة بأسلوب Chess.com." />
      <div className={cx('flex items-center gap-3 py-1', !s.sound && 'opacity-40')}>
        <input
          type="range"
          dir="ltr"
          min={0.1}
          max={1}
          step={0.1}
          value={s.volume}
          disabled={!s.sound}
          aria-label="مستوى الصوت"
          onChange={(e) => set({ volume: Number(e.target.value) })}
          onPointerUp={() => playSound('move')}
          className="h-8 flex-1 accent-brand"
        />
      </div>
      <div className={cx('mb-2 flex flex-wrap gap-1.5', !s.sound && 'opacity-40')}>
        {(
          [
            ['move', 'حركة'],
            ['capture', 'أكل'],
            ['check', 'كش'],
            ['castle', 'تبييت'],
          ] as const
        ).map(([snd, label]) => (
          <Button key={snd} size="sm" disabled={!s.sound} onClick={() => playSound(snd)}>
            {label}
          </Button>
        ))}
      </div>
      <Toggle
        checked={s.vibration}
        onChange={(v) => {
          set({ vibration: v });
          if (v) setTimeout(() => haptic('capture'), 60);
        }}
        label="الاهتزاز"
        hint="على هواتف أندرويد فقط. آيفون لا يسمح به للمواقع."
      />
      <Toggle checked={s.wakeLock} onChange={(v) => set({ wakeLock: v })} label="إبقاء الشاشة مضاءة أثناء المباراة" />
    </Card>
  );
}

function TrainingCard() {
  const s = useSettings();
  return (
    <Card title="التدريب" icon={Dumbbell}>
      <div className="mb-3">
        <div className="mb-1.5 font-semibold">الجلسة اليومية</div>
        <Segmented<SessionMode>
          label="مدة الجلسة"
          value={normalizeSessionMode(s.sessionMode)}
          onChange={(v) => set({ sessionMode: v })}
          options={[
            { value: 30, label: '30 دقيقة' },
            { value: 60, label: '60 دقيقة' },
            { value: 90, label: '90 دقيقة' },
          ]}
        />
      </div>
      <div className="mb-2">
        <div className="mb-1.5 font-semibold">حارس الأخطاء</div>
        <Segmented<Settings['blunderGuard']>
          label="حارس الأخطاء"
          value={s.blunderGuard}
          onChange={(v) => set({ blunderGuard: v })}
          options={[
            { value: 'auto', label: 'تلقائي حتى 1500' },
            { value: 'on', label: 'دائمًا' },
            { value: 'off', label: 'مغلق' },
          ]}
        />
      </div>
      <Toggle checked={s.antiTilt} onChange={(v) => set({ antiTilt: v })} label="قفل التوتر" hint="لا تبدأ مباراة صارمة ثانية قبل مراجعة أخطاء الأولى." />
      <div className="my-2">
        <div className="mb-1.5 font-semibold">منع التخمين في التكتيك</div>
        <Segmented<'auto' | 'on' | 'off'>
          label="منع التخمين"
          value={antiGuessMode(s.antiGuess)}
          onChange={(v) => set({ antiGuess: v })}
          options={[
            { value: 'auto', label: 'تلقائي من 1100' },
            { value: 'on', label: 'دائمًا' },
            { value: 'off', label: 'مغلق' },
          ]}
        />
        <p className="mt-1 text-sm text-mute">تتوقّع رد الخصم قبل أن تُلعب نقلتك لبناء عضلة الحساب مبكرًا.</p>
      </div>
      <Toggle checked={s.tidyGames} onChange={(v) => set({ tidyGames: v })} label="تنظيف قائمة المباريات" hint="بعد 10 مباريات محللة يخرج الأقدم وحده. أخطاؤه ونتيجته تبقى محفوظة." />
      <Toggle checked={s.timeCoach} onChange={(v) => set({ timeCoach: v })} label="مدرب الوقت الصامت" hint="إشارة هادئة على ساعتك إذا أطلت التفكير." />
    </Card>
  );
}

/* ------------------------------------------------------------------ */

const MODEL_PRESETS: Record<ActiveProvider, readonly string[]> = {
  gemini: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-argon'],
  openai: ['gpt-5.4-mini', 'gpt-5.5', 'gpt-6-luna'],
  anthropic: ['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6'],
  ollama: ['llama3.1', 'qwen2.5:14b', 'gemma3:12b'],
};

function CoachCard() {
  const s = useSettings();
  const secrets = useSecrets();
  const [show, setShow] = useState(false);
  const [test, setTest] = useState<{ status: 'idle' | 'busy' | 'ok' | 'bad'; text: string }>({ status: 'idle', text: '' });
  const provider = s.llmProvider;
  const active = provider === 'none' ? null : PROVIDERS[provider];

  const run = () => {
    setTest({ status: 'busy', text: '' });
    testCoach()
      .then((text) => setTest({ status: 'ok', text }))
      .catch((e: unknown) => setTest({ status: 'bad', text: e instanceof Error ? e.message : 'تعذر الاتصال.' }));
  };

  return (
    <Card title="تعليق الأستاذ بالذكاء الاصطناعي" icon={Sparkles} action={<Chip>اختياري</Chip>}>
      <p className="mb-3 text-sm leading-relaxed text-soft">المدرب الأساسي يعمل بدون إنترنت دائمًا. هذا يضيف تعليقًا أعمق في المراجعة باستخدام مفتاحك أنت. المفتاح يبقى على هذا الجهاز ولا يدخل في النسخ الاحتياطي.</p>
      <Field label="المزوّد">
        <select
          className="field"
          value={provider}
          onChange={(e) => {
            set({ llmProvider: e.target.value as LlmProvider });
            setTest({ status: 'idle', text: '' });
          }}
        >
          <option value="none">بدون</option>
          {(Object.keys(PROVIDERS) as ActiveProvider[]).map((p) => (
            <option key={p} value={p}>
              {PROVIDERS[p].name}
            </option>
          ))}
        </select>
      </Field>
      {provider !== 'none' && active && (
        <div className="mt-3 space-y-3">
          {active.keyField ? (
            <Field
              label="مفتاح API"
              hint={
                <a href={active.keyUrl} target="_blank" rel="noreferrer" className="text-brand-hi underline">
                  احصل على مفتاح من {active.name}
                </a>
              }
            >
              <div className="flex gap-2">
                <input
                  className="field font-mono text-sm"
                  dir="ltr"
                  type={show ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={active.keyHint}
                  value={String(secrets[active.keyField] ?? '')}
                  onChange={(e) => void updateSecrets({ [active.keyField as keyof Secrets]: e.target.value.trim() } as Partial<Omit<Secrets, 'id'>>)}
                />
                <IconButton icon={show ? EyeOff : Eye} label={show ? 'إخفاء المفتاح' : 'إظهار المفتاح'} onClick={() => setShow(!show)} className="bg-raised" />
              </div>
            </Field>
          ) : (
            <Field
              label="عنوان Ollama"
              hint={
                /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? (
                  'شغّل Ollama على نفس الجهاز، ثم اختبر الاتصال.'
                ) : (
                  <>
                    شغّل Ollama على نفس الجهاز، واضبط متغير البيئة <bdi dir="ltr" className="font-mono">OLLAMA_ORIGINS={location.origin}</bdi> حتى يقبل طلبات هذا الموقع.
                  </>
                )
              }
            >
              <input className="field" dir="ltr" value={s.ollamaUrl} onChange={(e) => set({ ollamaUrl: e.target.value })} />
            </Field>
          )}
          <Field label="الموديل" hint="اختر من القائمة أو اكتب اسم أي موديل متاح عند المزوّد.">
            <input
              className="field"
              dir="ltr"
              list={`models-${provider}`}
              spellCheck={false}
              value={s.llmModel[provider]}
              onChange={(e) => set({ llmModel: { ...s.llmModel, [provider]: e.target.value.trim() } })}
            />
            <datalist id={`models-${provider}`}>
              {MODEL_PRESETS[provider].map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </Field>
          <Button icon={Sparkles} disabled={test.status === 'busy'} onClick={run}>
            {test.status === 'busy' ? 'جارٍ الاختبار…' : 'اختبر الاتصال'}
          </Button>
          {test.text && <p className={cx('rounded-lg px-3 py-2 text-sm', test.status === 'ok' ? 'bg-brand/16' : 'bg-danger/18')}>{test.text}</p>}
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */

const contents = (b: Awaited<ReturnType<typeof exportBackup>>): string => `المباريات: ${b.games.length}، بطاقات الأخطاء: ${b.mistakeCards.length}، أيام التدريب: ${b.dailyLogs.length}.`;

function BackupCard() {
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Awaited<ReturnType<typeof exportBackup>> | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (share = false) => {
    setStatus(null);
    try {
      const backup = await exportBackup();
      const name = `luffy-chess-${dayId()}.json`;
      const text = JSON.stringify(backup);
      const where = await (share ? shareTextFile(name, text) : saveTextFile(name, text));
      if (where === 'cancelled') return;
      const place = { download: 'حُفظت النسخة في مجلد التنزيلات.', documents: 'حُفظت النسخة على الهاتف في Documents ثم LuffyChess.', shared: 'أُرسلت النسخة إلى التطبيق الذي اخترته.' }[where];
      setStatus({ ok: true, text: `${place} ${contents(backup)}` });
    } catch {
      setStatus({ ok: false, text: 'تعذر حفظ النسخة. جرّب مرة أخرى، أو أرسلها إلى تطبيق آخر.' });
    }
  };

  const read = async (f: File | undefined) => {
    if (!f) return;
    try {
      setPending(parseBackup(await f.text()));
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : 'تعذر قراءة الملف.' });
    }
    if (file.current) file.current.value = '';
  };

  const restore = async (mode: 'merge' | 'replace') => {
    if (!pending) return;
    const n = await importBackup(pending, mode);
    uploadAllNext();
    await loadProfile();
    await loadToday();
    setPending(null);
    setStatus({ ok: true, text: `تمت الاستعادة. عدد السجلات: ${n}.` });
  };

  return (
    <Card title="النسخ الاحتياطي" icon={Save}>
      <p className="mb-3 text-sm text-soft">ملف واحد فيه مبارياتك وأخطاؤك وتقدمك. انقله إلى جهاز آخر واستعده هناك.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="primary" icon={Download} onClick={() => void save()}>
          احفظ نسخة
        </Button>
        <Button icon={Upload} onClick={() => file.current?.click()}>
          استعد نسخة
        </Button>
      </div>
      {isNative() && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-black/20 px-3 py-2">
          <p className="min-w-0 flex-1 text-sm text-soft">
            نسخة تلقائية كل يوم في Documents ثم LuffyChess.
            {lastAutoBackup() > 0 && <span className="block text-xs text-mute">آخرها {new Date(lastAutoBackup()).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>}
          </p>
          <Button size="sm" icon={Share2} onClick={() => void save(true)}>
            أرسلها
          </Button>
        </div>
      )}
      <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void read(e.target.files?.[0])} />
      {status && <p className={cx('mt-3 text-sm font-semibold', status.ok ? 'text-brand-hi' : 'text-danger-hi')}>{status.text}</p>}
      <Modal open={Boolean(pending)} onClose={() => setPending(null)} title="استعادة النسخة">
        {pending && (
          <>
            <p className="mb-4 text-soft">
              <span className="mb-2 block font-bold text-ink">{contents(pending)}</span>
              الدمج يُبقي الأحدث من كل سجل، والاستبدال يمسح بيانات هذا الجهاز أولًا.
            </p>
            <div className="space-y-2.5">
              <Button variant="primary" block onClick={() => void restore('merge')}>
                دمج مع بياناتي
              </Button>
              <Button variant="danger" block onClick={() => void restore('replace')}>
                استبدال كل البيانات
              </Button>
            </div>
          </>
        )}
      </Modal>
    </Card>
  );
}

/* ------------------------------------------------------------------ */

function SyncCard() {
  const s = useSettings();
  const secrets = useSecrets();
  const sync = useSyncInfo();
  const [copied, setCopied] = useState(false);
  const state = syncState(sync);
  const builtIn = usingBuiltInSync();

  return (
    <Card
      title="حسابك"
      icon={Cloud}
      action={state === 'failed' && <Chip tone="gold">لم يُحفظ بعد</Chip>}
    >
      {state === 'out' ? (
        <>
          <p className="mb-3 leading-relaxed text-soft">ادخل بنفس الحساب على كل أجهزتك. تدريبك ومبارياتك وإعداداتك تُحفظ فيه، وترجع كما تركتها على أي جهاز جديد.</p>
          <Button variant="primary" size="lg" block icon={LogIn} onClick={() => openAccount()}>
            تسجيل الدخول أو حساب جديد
          </Button>
        </>
      ) : (
        <AccountCard />
      )}

      <details className="mt-3 border-t border-white/8 pt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-mute hover:text-ink">
          إعدادات السيرفر المتقدمة ({builtIn ? 'سيرفر Luffy Chess الجاهز' : 'سيرفر مخصّص'})
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-xs leading-relaxed text-mute">اترك الخانتين فارغتين لاستخدام سيرفر التطبيق الجاهز، أو أدخل بيانات مشروع Supabase خاص بك.</p>
          <Field label="رابط المشروع (اختياري)">
            <input className="field" dir="ltr" placeholder="سيرفر Luffy Chess التلقائي" value={s.supabaseUrl} onChange={(e) => set({ supabaseUrl: e.target.value.trim() })} />
          </Field>
          <Field label="المفتاح العام (اختياري)" hint="المفتاح publishable أو anon فقط. لا تضع service_role.">
            <input className="field font-mono text-sm" dir="ltr" autoComplete="off" spellCheck={false} placeholder="مربوط تلقائيًا" value={secrets.supabaseAnonKey ?? ''} onChange={(e) => void updateSecrets({ supabaseAnonKey: e.target.value.trim() })} />
          </Field>
          <Button
            size="sm"
            variant="ghost"
            icon={Copy}
            onClick={() => {
              void navigator.clipboard.writeText(SCHEMA_SQL).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              });
            }}
          >
            {copied ? 'تم نسخ SQL' : 'انسخ كود الجدول (للسيرفر الخاص فقط)'}
          </Button>
        </div>
      </details>
    </Card>
  );
}

/* ------------------------------------------------------------------ */

/** The Android app brings its own updates. This card only shows where that stands. */
function UpdateCard() {
  const { phase, version, progress } = useStore(updateStore, (s) => s);
  const name = <bdi className="num font-bold text-ink">{version}</bdi>;
  const pct = Math.round(progress * 100);
  const text: Record<UpdatePhase, ReactNode> = {
    current: <>عندك آخر نسخة: {name}. أي تحديث جديد ينزل ويشتغل تلقائيًا داخل التطبيق بدون إعادة تثبيت APK.</>,
    checking: 'أبحث عن نسخة أحدث…',
    downloading: <>تنزل الآن النسخة {name} ({pct}%). أكمل تدريبك عادي.</>,
    ready: <>النسخة {name} جاهزة، وستعمل وحدها تلقائيًا بدون إعادة تثبيت.</>,
    install: <>النسخة {name} تحتاج تثبيتًا مرة واحدة. بياناتك تبقى كما هي.</>,
    offline: 'تعذر الاتصال. سأحاول وحدي تلقائيًا عند عودة الإنترنت.',
  };
  return (
    <Card title="التحديث التلقائي" icon={RefreshCw}>
      <p className="leading-relaxed text-soft" aria-live="polite">
        {text[phase]}
      </p>
      {phase === 'downloading' && <ProgressBar value={progress} className="mt-3" />}
      {phase === 'ready' && (
        <Button variant="primary" block className="mt-3" onClick={() => void openUpdate()}>
          شغّل النسخة {name} الآن
        </Button>
      )}
      {phase === 'install' && (
        <a href={APK_URL} target="_blank" rel="noreferrer" className="btn btn-primary mt-3 w-full">
          <Download size={20} aria-hidden className="shrink-0" />
          نزّل ملف التثبيت
        </a>
      )}
      {(phase === 'current' || phase === 'offline') && (
        <Button size="sm" icon={RefreshCw} className="mt-3" onClick={() => void checkForUpdate()}>
          افحص الآن
        </Button>
      )}
    </Card>
  );
}

function InstallCard() {
  const { ready, installed, install } = useInstall();
  return (
    <Card title="تثبيت التطبيق" icon={Smartphone}>
      {installed ? (
        <p className="text-soft">التطبيق مثبت ويعمل بدون إنترنت.</p>
      ) : ready ? (
        <Button variant="primary" block icon={Download} onClick={() => void install()}>
          ثبّت على هذا الجهاز
        </Button>
      ) : isIos() ? (
        <p className="leading-relaxed text-soft">
          في Safari: اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية». بعدها يعمل كتطبيق كامل وبدون إنترنت.
        </p>
      ) : (
        <p className="leading-relaxed text-soft">
          في Chrome على الهاتف: القائمة ⋮ ثم «إضافة إلى الشاشة الرئيسية». على الكمبيوتر: أيقونة التثبيت في شريط العنوان.
        </p>
      )}
    </Card>
  );
}

function AboutCard() {
  const [confirm, setConfirm] = useState(false);
  const wipe = async () => {
    setAuthGate(true);
    await db.delete();
    forgetPlayer(activePlayer());
  };
  return (
    <Card title="عن التطبيق" icon={Info}>
      <p className="text-sm leading-relaxed text-mute">
        <bdi dir="ltr">{`${APP_NAME} ${APP_VERSION}`}</bdi>. المحرك <bdi dir="ltr">Stockfish 19</bdi> والرقعة <bdi dir="ltr">Chessground</bdi> وأطقم القطع الأساسية (<bdi dir="ltr">Dubrovny, Maestro, Staunty, Kosal</bdi>) برخصة <bdi dir="ltr">GPL-3.0</bdi>، والقطع معدّلة بدون صليب. الألغاز وأسماء الافتتاحيات من بيانات <bdi dir="ltr">Lichess</bdi> المفتوحة <bdi dir="ltr">(CC0)</bdi>.
      </p>
      <Button variant="ghost" size="sm" icon={Trash2} className="mt-3 -ms-3 text-danger-hi!" onClick={() => setConfirm(true)}>
        امسح كل بياناتي من هذا الجهاز
      </Button>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="مسح كل البيانات؟">
        <p className="mb-4 text-soft">ستُحذف مبارياتك وأخطاؤك وتقدمك وإعداداتك من هذا الجهاز نهائيًا.{readPlayers().list.length > 1 && ' بيانات اللاعبين الآخرين تبقى.'} احفظ نسخة احتياطية أولًا إن كنت تحتاجها.</p>
        <div className="flex gap-2">
          <Button variant="primary" block onClick={() => setConfirm(false)}>
            إلغاء
          </Button>
          <Button variant="danger" block onClick={() => void wipe()}>
            امسح كل شيء
          </Button>
        </div>
      </Modal>
    </Card>
  );
}
