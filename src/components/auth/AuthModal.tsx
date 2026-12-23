import { Check, CircleAlert, Cloud, Eye, EyeOff, LogOut, Mail, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Button, cx, IconButton, Modal } from '@/components/ui';
import { setPassword as savePassword, signIn, signInWithGoogle, signOut, syncNow, syncState, useSyncInfo } from '@/db/cloudSync';
import { isNative } from '@/lib/native';

/** Official Google "G" mark in clean inline SVG (works 100% offline). */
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

/** The Android app signs in by e-mail only, so an account made with Google gets a password here, on the website. */
function AppPassword() {
  const [value, setValue] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [message, setMessage] = useState('');
  const save = async () => {
    setState('busy');
    const err = await savePassword(value);
    setMessage(err ?? 'تم. ادخل من التطبيق بنفس البريد وكلمة المرور هذه.');
    setState(err ? 'idle' : 'done');
    if (!err) setValue('');
  };
  return (
    <details className="rounded-xl bg-black/20 px-3 py-2.5 text-sm">
      <summary className="cursor-pointer font-semibold text-soft hover:text-ink">الدخول من تطبيق الأندرويد</summary>
      <form
        className="mt-2.5 space-y-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p className="leading-relaxed text-mute">التطبيق يدخل بالبريد وكلمة المرور فقط. إن كان حسابك بجوجل فاكتب له كلمة مرور هنا مرة واحدة.</p>
        <div className="flex gap-2">
          <input className="field flex-1" dir="ltr" type="password" autoComplete="new-password" placeholder="كلمة المرور (6 أحرف فأكثر)" aria-label="كلمة مرور للتطبيق" value={value} onChange={(e) => setValue(e.target.value)} />
          <Button type="submit" disabled={state === 'busy' || value.length < 6}>
            احفظ
          </Button>
        </div>
        {message && <p className={cx('rounded-lg px-3 py-2 font-semibold', state === 'done' ? 'bg-brand/16' : 'bg-gold/14')}>{message}</p>}
      </form>
    </details>
  );
}

/** Shared Gmail (Google) + Email/Password login and live sync status form. */
export function AuthForm({ onSignedIn }: { onSignedIn?: () => void }) {
  const sync = useSyncInfo();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<'google' | 'email' | null>(null);

  const state = syncState(sync);
  // Google refuses to sign anyone in inside an app's own window, and would leave them in the browser.
  const google = !isNative();

  const submitEmail = async (create: boolean) => {
    setBusy('email');
    setMessage('');
    const err = await signIn(email.trim(), password, create);
    setBusy(null);
    if (err) {
      setMessage(err);
      return;
    }
    setPassword('');
    onSignedIn?.();
  };

  const submitGoogle = async () => {
    setBusy('google');
    setMessage('');
    const err = await signInWithGoogle();
    setBusy(null);
    if (err) setMessage(err);
  };

  if (state !== 'out') {
    return (
      <div className="space-y-3">
        <div className={cx('flex flex-wrap items-center gap-2.5 rounded-xl border p-3.5', state === 'failed' ? 'border-gold/35 bg-gold/12' : 'border-brand/35 bg-brand/12')}>
          <span className={cx('grid size-10 shrink-0 place-items-center rounded-full text-white', state === 'failed' ? 'bg-gold/70' : 'bg-brand')}>
            {state === 'failed' ? <CircleAlert size={22} aria-hidden /> : <Check size={22} strokeWidth={3} aria-hidden />}
          </span>
          <span className="min-w-0 flex-1">
            <bdi dir="ltr" className="block truncate font-extrabold text-ink">
              {sync.email}
            </bdi>
            <span className="block text-xs font-semibold text-soft">
              {state === 'failed'
                ? 'لم تكتمل آخر مزامنة. بياناتك محفوظة على هذا الجهاز.'
                : sync.status === 'syncing'
                ? 'جارٍ المزامنة الآن…'
                : sync.lastAt
                  ? `متصل تلقائيًا · آخر مزامنة ${new Date(sync.lastAt).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' })}`
                  : 'حسابك مربوط — أي تمرين يتزامن تلقائيًا بين الموبايل والكمبيوتر.'}
            </span>
          </span>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="primary" icon={RefreshCw} disabled={sync.status === 'syncing'} onClick={() => void syncNow(true)}>
              زامن
            </Button>
            <IconButton icon={LogOut} label="تسجيل الخروج" onClick={() => void signOut()} />
          </div>
        </div>
        {(message || sync.message) && <p className="rounded-lg bg-gold/14 px-3 py-2 text-sm font-semibold">{message || sync.message}</p>}
        {google && <AppPassword />}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      <p className="text-sm leading-relaxed text-soft">
        سجّل بنفس الحساب على <b className="text-ink">الموبايل والكمبيوتر</b> ليُحفظ تقدّمك وجلساتك ومبارياتك وتتزامن بين الجهازين تلقائيًا.
      </p>

      {/* 1. Google / Gmail quick sign-in, in the browser only */}
      {google ? (
        <>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void submitGoogle()}
            className="flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-white px-4 py-2.5 font-extrabold text-[#1f1f1f] shadow-md transition-transform hover:bg-white/95 active:translate-y-0.5 disabled:opacity-50"
          >
            <GoogleIcon />
            <span>{busy === 'google' ? 'جارٍ فتح Google…' : 'المتابعة بحساب Google (جيميل)'}</span>
          </button>

          <div className="flex items-center gap-3 text-xs font-bold text-mute">
            <span className="h-px flex-1 bg-white/12" />
            <span>أو بالبريد الإلكتروني</span>
            <span className="h-px flex-1 bg-white/12" />
          </div>
        </>
      ) : (
        <p className="rounded-xl bg-black/20 px-3 py-2.5 text-sm leading-relaxed text-soft">
          حسابك بجوجل؟ افتح الموقع في المتصفح وادخل به، ثم من «حسابك» افتح «الدخول من تطبيق الأندرويد» واكتب كلمة مرور. بعدها ادخل بها هنا.
        </p>
      )}

      {/* 2. Email + Password tabs & form */}
      <div className="grid grid-cols-2 rounded-xl bg-black/25 p-1 text-sm font-bold">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setMessage('');
          }}
          className={cx('min-h-9 rounded-lg transition-colors', mode === 'login' ? 'bg-raised-hi text-ink' : 'text-mute hover:text-ink')}
        >
          تسجيل الدخول
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setMessage('');
          }}
          className={cx('min-h-9 rounded-lg transition-colors', mode === 'signup' ? 'bg-raised-hi text-ink' : 'text-mute hover:text-ink')}
        >
          حساب جديد
        </button>
      </div>

      <form
        className="space-y-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          void submitEmail(mode === 'signup');
        }}
      >
        <input
          className="field"
          dir="ltr"
          type="email"
          autoComplete="email"
          placeholder="example@gmail.com"
          aria-label="البريد الإلكتروني"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <div className="flex gap-2">
          <input
            className="field flex-1"
            dir="ltr"
            type={showPass ? 'text' : 'password'}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            placeholder="كلمة المرور (6 أحرف فأكثر)"
            aria-label="كلمة المرور"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <IconButton icon={showPass ? EyeOff : Eye} label={showPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setShowPass((v) => !v)} className="bg-raised" />
        </div>
        <Button type="submit" variant="primary" size="lg" block icon={Mail} disabled={busy !== null || !email.trim() || password.length < 6}>
          {busy === 'email' ? 'جارٍ الاتصال…' : mode === 'signup' ? 'إنشاء حساب وحفظ التقدّم' : 'دخول ومزامنة التقدّم'}
        </Button>
      </form>

      {(message || sync.message) && <p className="rounded-lg bg-gold/14 px-3 py-2 text-sm font-semibold">{message || sync.message}</p>}
    </div>
  );
}

/** Sleek modal login accessible in 1 tap from anywhere (header, sidebar, onboarding). */
export function AuthModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="حسابك ومزامنة التقدّم">
      <div className="mb-3 flex items-center gap-2 text-xs font-bold text-brand-hi">
        <Cloud size={16} aria-hidden />
        <span>مزامنة تلقائية فورية بين الموبايل والكمبيوتر</span>
      </div>
      <AuthForm onSignedIn={onClose} />
    </Modal>
  );
}
