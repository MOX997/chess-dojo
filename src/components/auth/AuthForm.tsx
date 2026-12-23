import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, cx, IconButton, Segmented } from '@/components/ui';
import { APP_LINK_SINCE, requestPasswordReset, signIn, signInWithGoogle, useSyncInfo } from '@/db/cloudSync';
import { APK_URL, compareVersions } from '@/lib/appUpdate';
import { isNative } from '@/lib/native';
import { AUTH_STEP } from './AuthStage';

/** Google's own mark, drawn inline so it also shows offline. */
function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden>
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.28v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.86 8.88 4.75 12 4.75Z" />
    </svg>
  );
}

/** An app installed before the sign-in link existed would leave the player in the browser. */
function useOldApp(): boolean {
  const [old, setOld] = useState(false);
  useEffect(() => {
    if (!isNative()) return;
    void import('@capacitor/app').then(({ App }) => App.getInfo()).then(({ version }) => setOld(compareVersions(version, APP_LINK_SINCE) < 0)).catch(() => undefined);
  }, []);
  return old;
}

export const isEmail = (text: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text.trim());
const MIN_PASSWORD = 6;

type Mode = 'login' | 'signup' | 'forgot';
const COPY: Record<Mode, { title: string; text: string; go: string }> = {
  login: { title: 'أهلًا بعودتك', text: 'ادخل بحسابك، ويرجع آخر ما وصلت إليه على أي جهاز.', go: 'دخول' },
  signup: { title: 'أنشئ حسابك', text: 'تدريبك يُحفظ في حسابك وحده، وتكمله من أي هاتف أو كمبيوتر.', go: 'إنشاء الحساب' },
  forgot: { title: 'كلمة مرور جديدة', text: 'اكتب بريدك، ونرسل إليك رابطًا تختار منه كلمة مرور جديدة.', go: 'أرسل الرابط' },
};

export function AuthForm({ onStep, onSignedIn }: { /** How far along the player is, for the board. */ onStep?: (step: number) => void; onSignedIn?: () => void }) {
  const sync = useSyncInfo();
  const oldApp = useOldApp();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [note, setNote] = useState<{ text: string; good?: boolean } | null>(null);
  const [busy, setBusy] = useState<'google' | 'email' | null>(null);

  const mailOk = isEmail(email);
  const passOk = password.length >= MIN_PASSWORD;
  // Coming back from Google, the account is already being opened before anything is pressed here.
  const entering = sync.status === 'syncing';
  const working = busy !== null || entering;
  const step = working ? AUTH_STEP.enter : mailOk && passOk ? AUTH_STEP.password : mailOk ? AUTH_STEP.email : AUTH_STEP.start;
  useEffect(() => onStep?.(step), [step, onStep]);

  // The browser took over for Google; if the player comes back without finishing, the button works again.
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && setBusy((b) => (b === 'google' ? null : b));
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pageshow', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('pageshow', back);
    };
  }, []);

  useEffect(() => {
    if (sync.message) setBusy((b) => (b === 'google' ? null : b));
  }, [sync.message]);

  const change = (next: Mode) => {
    setMode(next);
    setNote(null);
  };

  const submit = async () => {
    setNote(null);
    if (!mailOk) return setNote({ text: 'اكتب البريد كاملًا، مثل name@gmail.com.' });
    if (mode !== 'forgot' && !passOk) return setNote({ text: `كلمة المرور ${MIN_PASSWORD} أحرف على الأقل.` });
    setBusy('email');
    if (mode === 'forgot') {
      const err = await requestPasswordReset(email.trim());
      setNote(err ? { text: err } : { text: 'أرسلنا الرابط. افتح بريدك واضغط عليه، ثم اكتب كلمة المرور الجديدة.', good: true });
    } else {
      const err = await signIn(email.trim(), password, mode === 'signup');
      if (err) setNote({ text: err, good: /^أرسلنا/.test(err) });
      else onSignedIn?.();
    }
    setBusy(null);
  };

  const google = async () => {
    setNote(null);
    if (oldApp) return setNote({ text: 'google' });
    setBusy('google');
    const err = await signInWithGoogle();
    if (err) {
      setBusy(null);
      setNote({ text: err });
    }
  };

  const copy = COPY[mode];
  const text = note?.text ?? (working ? '' : sync.message);
  return (
    <div>
      <h1 className="text-[1.75rem] leading-tight font-black">{copy.title}</h1>
      <p className="mt-1 leading-relaxed text-balance text-soft">{copy.text}</p>

      {mode === 'forgot' ? (
        <Button variant="ghost" size="sm" icon={ArrowRight} className="-ms-3 mt-3" onClick={() => change('login')}>
          رجوع لتسجيل الدخول
        </Button>
      ) : (
        <>
          <Segmented<Mode>
            className="mt-5"
            label="دخول أو حساب جديد"
            value={mode}
            onChange={change}
            options={[
              { value: 'login', label: 'تسجيل الدخول' },
              { value: 'signup', label: 'حساب جديد' },
            ]}
          />
          <button
            type="button"
            disabled={working}
            onClick={() => void google()}
            className="mt-4 flex min-h-13 w-full items-center justify-center gap-3 rounded-xl bg-white px-4 font-extrabold text-[#1f1f1f] shadow-[0_3px_0_#b9b6b0] transition-transform hover:bg-[#f4f2ee] active:translate-y-0.5 active:shadow-[0_1px_0_#b9b6b0] disabled:opacity-55"
          >
            <GoogleIcon />
            {busy === 'google' ? 'أكمل في صفحة Google…' : mode === 'signup' ? 'التسجيل بحساب Google' : 'الدخول بحساب Google'}
          </button>
          <div className="my-4 flex items-center gap-3 text-sm font-semibold text-mute">
            <span className="h-px flex-1 bg-white/14" />
            أو بالبريد
            <span className="h-px flex-1 bg-white/14" />
          </div>
        </>
      )}

      <form
        noValidate
        className={cx('space-y-3', mode === 'forgot' && 'mt-3')}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="block">
          <span className="mb-1 block text-sm font-bold">البريد الإلكتروني</span>
          <input className="field" dir="ltr" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" placeholder="name@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== 'forgot' && (
          <div>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <label htmlFor="auth-password" className="font-bold">
                كلمة المرور
              </label>
              {mode === 'login' ? (
                <button type="button" className="font-semibold text-brand-hi hover:underline" onClick={() => change('forgot')}>
                  نسيت كلمة المرور؟
                </button>
              ) : (
                <span className={passOk ? 'text-brand-hi' : 'text-mute'}>{MIN_PASSWORD} أحرف على الأقل</span>
              )}
            </div>
            <div className="relative" dir="ltr">
              <input id="auth-password" className="field pe-13!" type={show ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
              <IconButton icon={show ? EyeOff : Eye} label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setShow((v) => !v)} className="absolute! end-0.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>
        )}
        {text && (
          <div role="status" className={cx('rounded-xl px-3.5 py-2.5 text-sm leading-relaxed font-semibold', note?.good ? 'bg-brand/18' : 'bg-gold/14')}>
            {text === 'google' ? (
              <>
                زر Google يحتاج آخر نسخة من التطبيق.{' '}
                <a className="font-extrabold text-brand-hi underline" href={APK_URL}>
                  نزّلها وثبّتها فوق الحالية
                </a>
                ، وبياناتك تبقى كما هي. أو ادخل بالبريد الآن.
              </>
            ) : (
              text
            )}
          </div>
        )}
        <Button type="submit" variant="primary" size="lg" block disabled={working}>
          {busy === 'email' || entering ? 'لحظة…' : copy.go}
        </Button>
      </form>
    </div>
  );
}
