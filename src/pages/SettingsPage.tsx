import {
  Cloud,
  Copy,
  Dumbbell,
  Download,
  Eye,
  EyeOff,
  Grid3x3,
  Info,
  LogOut,
  RefreshCw,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BOARD_THEMES, type BoardThemeId } from '@/components/board/boardTheme';
import { MiniBoard } from '@/components/board/MiniBoard';
import { Button, Card, Chip, cx, IconButton, Modal, PageTitle, Segmented, Toggle } from '@/components/ui';
import { PROVIDERS, testCoach, type ActiveProvider } from '@/coach/llmCoach';
import { SCHEMA_SQL, signIn, signOut, syncConfigured, syncNow, uploadAllNext, useSyncInfo } from '@/db/cloudSync';
import { dayId, db, exportBackup, importBackup, parseBackup, type LlmProvider, type Secrets, type SessionMode, type Settings } from '@/db/dojoDb';
import { START_FEN } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { isIos, useInstall } from '@/lib/install';
import { loadToday } from '@/lib/session';
import { loadProfile, updateProfile, updateSecrets, updateSettings, useProfile, useSecrets, useSettings } from '@/lib/settings';
import { playSound } from '@/lib/soundManager';

const set = (patch: Partial<Settings>) => void updateSettings(patch);

export default function SettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 lg:p-6">
      <PageTitle title="الإعدادات" />
      <ProfileCard />
      <BoardCard />
      <SoundCard />
      <TrainingCard />
      <CoachCard />
      <BackupCard />
      <SyncCard />
      <InstallCard />
      <AboutCard />
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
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
  const [rating, setRating] = useState(String(profile.rating));
  const [usernames, setUsernames] = useState(profile.settings.usernames);

  useEffect(() => {
    setName(profile.name);
    setRating(String(profile.rating));
    setUsernames(profile.settings.usernames);
  }, [profile.name, profile.rating, profile.settings.usernames]);

  const value = Number(rating);
  const valid = Number.isFinite(value) && value >= 600 && value <= 2800;
  return (
    <Card title="ملفك" icon={UserRound}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="الاسم">
          <input
            className="field"
            maxLength={24}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void updateProfile({ name: name.trim() || 'لاعب الدوجو' })}
          />
        </Field>
        <Field label="تقييمك" hint="عدّله إذا كان بعيدًا عن مستواك الحقيقي.">
          <div className="flex gap-2">
            <input className="field num text-center" dir="ltr" inputMode="numeric" value={rating} onChange={(e) => setRating(e.target.value.replace(/\D/g, '').slice(0, 4))} />
            <Button icon={Save} disabled={!valid || value === profile.rating} aria-label="حفظ التقييم" onClick={() => void updateProfile({ rating: value, peakRating: Math.max(profile.peakRating, value) })} />
          </div>
        </Field>
        <div className="sm:col-span-2">
          <Field label="اسم المستخدم في Chess.com أو Lichess" hint="افصل بين الأسماء بفاصلة. بها أتعرف على لونك عند استيراد PGN.">
            <input
              className="field"
              dir="ltr"
              value={usernames}
              placeholder="username1, username2"
              onChange={(e) => setUsernames(e.target.value)}
              onBlur={() => set({ usernames })}
            />
          </Field>
        </div>
      </div>
    </Card>
  );
}

function BoardCard() {
  const s = useSettings();
  return (
    <Card title="الرقعة" icon={Grid3x3}>
      <div role="radiogroup" aria-label="شكل الرقعة" className="mb-3 grid grid-cols-3 gap-3">
        {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => (
          <button key={id} type="button" role="radio" aria-checked={s.boardTheme === id} onClick={() => set({ boardTheme: id })} className={cx('rounded-xl border-3 p-1 text-center', s.boardTheme === id ? 'border-brand' : 'border-transparent')}>
            <ThemePreview id={id} />
            <span className="mt-1 block text-sm font-bold">{BOARD_THEMES[id].name}</span>
          </button>
        ))}
      </div>
      <Toggle checked={s.coordinates} onChange={(v) => set({ coordinates: v })} label="إظهار الإحداثيات" />
      <Toggle checked={s.legalDots} onChange={(v) => set({ legalDots: v })} label="إظهار النقلات الممكنة" />
      <Toggle checked={s.autoQueen} onChange={(v) => set({ autoQueen: v })} label="ترقية تلقائية إلى وزير" />
    </Card>
  );
}

function ThemePreview({ id }: { id: BoardThemeId }) {
  const theme = BOARD_THEMES[id];
  const active = useSettings().boardTheme === id;
  if (active) return <MiniBoard fen={START_FEN} />;
  return (
    <span
      className="block aspect-square rounded-md"
      style={{ background: `repeating-conic-gradient(${theme.dark} 0% 25%, ${theme.light} 0% 50%) 50% / 25% 25%` }}
      aria-hidden
    />
  );
}

function SoundCard() {
  const s = useSettings();
  return (
    <Card title="الصوت والهاتف" icon={Volume2}>
      <Toggle checked={s.sound} onChange={(v) => set({ sound: v })} label="الأصوات" />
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
        <Button size="sm" disabled={!s.sound} onClick={() => playSound('capture')}>
          جرّب
        </Button>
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
          value={s.sessionMode}
          onChange={(v) => set({ sessionMode: v })}
          options={[
            { value: 30, label: '30 دقيقة' },
            { value: 60, label: '60 دقيقة' },
            { value: 180, label: '3 ساعات' },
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
      <Toggle checked={s.antiGuess} onChange={(v) => set({ antiGuess: v })} label="منع التخمين في التكتيك" hint="تتوقع رد الخصم قبل أن تُلعب نقلتك." />
      <Toggle checked={s.timeCoach} onChange={(v) => set({ timeCoach: v })} label="مدرب الوقت الصامت" hint="إشارة هادئة على ساعتك إذا أطلت التفكير." />
    </Card>
  );
}

/* ------------------------------------------------------------------ */

const MODEL_PRESETS: Record<ActiveProvider, readonly string[]> = {
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  openai: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'],
  anthropic: ['claude-sonnet-4-20250514', 'claude-haiku-4-5-20251001'],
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

  const save = async () => {
    const backup = await exportBackup();
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `chess-dojo-${dayId()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setStatus({ ok: true, text: `حُفظت النسخة. ${contents(backup)}` });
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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const signedIn = Boolean(sync.email) && sync.status !== 'signedOut';

  const enter = async (create: boolean) => {
    setBusy(true);
    setMessage((await signIn(email.trim(), password, create)) ?? '');
    setPassword('');
    setBusy(false);
  };

  return (
    <Card title="مزامنة الكمبيوتر والهاتف" icon={Cloud} action={<Chip>اختياري</Chip>}>
      <Toggle
        checked={s.syncEnabled}
        onChange={(v) => {
          set({ syncEnabled: v });
          setTimeout(() => void syncNow(), 50);
        }}
        label="تفعيل المزامنة"
        hint="عبر مشروع Supabase مجاني تملكه أنت. التطبيق يعمل كاملًا بدونها."
      />
      {s.syncEnabled && (
        <div className="mt-3 space-y-4 border-t border-white/8 pt-4">
          <ol className="list-inside list-decimal space-y-1 text-sm leading-relaxed text-soft">
            <li>
              أنشئ مشروعًا مجانيًا على <bdi dir="ltr">supabase.com</bdi>.
            </li>
            <li>
              افتح <bdi dir="ltr">SQL Editor</bdi>، الصق كود الجدول، واضغط <bdi dir="ltr">Run</bdi>.
            </li>
            <li>
              من <bdi dir="ltr">Project Settings → API Keys</bdi> انسخ الرابط والمفتاح العام إلى هنا.
            </li>
          </ol>
          <Button
            size="sm"
            icon={Copy}
            onClick={() => {
              void navigator.clipboard.writeText(SCHEMA_SQL).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              });
            }}
          >
            {copied ? 'تم النسخ' : 'انسخ كود الجدول (SQL)'}
          </Button>
          <Field label="رابط المشروع">
            <input className="field" dir="ltr" placeholder="https://xxxx.supabase.co" value={s.supabaseUrl} onChange={(e) => set({ supabaseUrl: e.target.value.trim() })} />
          </Field>
          <Field label="المفتاح العام" hint="المفتاح publishable أو anon فقط. لا تضع المفتاح السري service_role.">
            <input className="field font-mono text-sm" dir="ltr" autoComplete="off" spellCheck={false} value={secrets.supabaseAnonKey ?? ''} onChange={(e) => void updateSecrets({ supabaseAnonKey: e.target.value.trim() })} />
          </Field>
          {syncConfigured() &&
            (signedIn ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-black/20 p-3">
                <span className="min-w-0 flex-1">
                  <bdi dir="ltr" className="block truncate font-bold">
                    {sync.email}
                  </bdi>
                  <span className="block text-sm text-mute">
                    {sync.status === 'syncing' ? 'جارٍ المزامنة…' : sync.lastAt ? `آخر مزامنة ${new Date(sync.lastAt).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' })}` : ''}
                  </span>
                </span>
                <Button size="sm" icon={RefreshCw} disabled={sync.status === 'syncing'} onClick={() => void syncNow()}>
                  زامن الآن
                </Button>
                <IconButton icon={LogOut} label="تسجيل الخروج" onClick={() => void signOut()} />
              </div>
            ) : (
              <form
                className="space-y-3 rounded-xl bg-black/20 p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void enter(false);
                }}
              >
                <p className="text-sm text-soft">استخدم نفس الحساب على الجهازين.</p>
                <input className="field" dir="ltr" type="email" autoComplete="email" placeholder="email" aria-label="البريد" value={email} onChange={(e) => setEmail(e.target.value)} />
                <input className="field" dir="ltr" type="password" autoComplete="current-password" placeholder="password" aria-label="كلمة المرور" value={password} onChange={(e) => setPassword(e.target.value)} />
                <div className="flex gap-2">
                  <Button type="submit" variant="primary" className="flex-1" disabled={busy || !email || password.length < 6}>
                    دخول
                  </Button>
                  <Button className="flex-1" disabled={busy || !email || password.length < 6} onClick={() => void enter(true)}>
                    حساب جديد
                  </Button>
                </div>
              </form>
            ))}
          {(message || sync.message) && <p className="rounded-lg bg-gold/14 px-3 py-2 text-sm">{message || sync.message}</p>}
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */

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
    await db.delete();
    localStorage.clear();
    location.assign(import.meta.env.BASE_URL);
  };
  return (
    <Card title="عن التطبيق" icon={Info}>
      <p className="text-sm leading-relaxed text-mute">
        الإصدار <bdi dir="ltr">1.0.0</bdi>. المحرك <bdi dir="ltr">Stockfish 19</bdi> والرقعة <bdi dir="ltr">Chessground</bdi> برخصة <bdi dir="ltr">GPL-3.0</bdi>. الألغاز وأسماء الافتتاحيات من بيانات <bdi dir="ltr">Lichess</bdi> المفتوحة <bdi dir="ltr">(CC0)</bdi>. القطع والرقعة والأصوات رُسمت خصيصًا لهذا التطبيق.
      </p>
      <Button variant="ghost" size="sm" icon={Trash2} className="mt-3 -ms-3 text-danger-hi!" onClick={() => setConfirm(true)}>
        امسح كل بياناتي من هذا الجهاز
      </Button>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="مسح كل البيانات؟">
        <p className="mb-4 text-soft">ستُحذف المباريات والأخطاء والتقدم والإعدادات من هذا الجهاز نهائيًا. احفظ نسخة احتياطية أولًا إن كنت تحتاجها.</p>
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
