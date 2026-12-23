import { ArrowRight, Cloud, Download, Smartphone, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AuthForm } from '@/components/auth/AuthModal';
import { Button, Card } from '@/components/ui';
import { syncState, useSyncInfo } from '@/db/cloudSync';
import { importBackup, parseBackup } from '@/db/dojoDb';
import { APP_NAME, APP_TAGLINE, DEFAULT_PLAYER } from '@/lib/brand';
import { activePlayer, readPlayers, switchPlayer } from '@/lib/players';
import { loadToday } from '@/lib/session';
import { getProfile, loadProfile, updateProfile } from '@/lib/settings';
import { LogoIcon } from './Logo';

const LEVELS = [
  { rating: 500, label: 'أبدأ الآن', text: 'أعرف كيف تتحرك القطع' },
  { rating: 1000, label: 'مبتدئ', text: 'ألعب مباراة كاملة وأترك قطعًا بلا حماية' },
  { rating: 1500, label: 'متوسط', text: 'أرى الشوكات والتثبيتات وأحسب نقلتين' },
  { rating: 2000, label: 'متقدم', text: 'ألعب بخطة وأعرف النهايات الأساسية' },
  { rating: 2500, label: 'خبير', text: 'أبحث عن الدقة والعمق' },
];

/** First launch: Step 1 = Sign in / Sign up (syncs existing progress automatically), Step 2 = Name & Rating. */
export function Onboarding() {
  const [step, setStep] = useState<'auth' | 'level'>('auth');
  const sync = useSyncInfo();
  // Back from Google with a new account: nothing was saved under it yet, so the level is next.
  const entered = syncState(sync) !== 'out' && sync.status !== 'syncing';
  useEffect(() => {
    if (entered && !getProfile().onboarded) setStep('level');
  }, [entered]);
  const [name, setName] = useState(() => readPlayers().list.find((p) => p.id === activePlayer())?.name ?? '');
  const [rating, setRating] = useState(1000);
  const [exact, setExact] = useState('');
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const start = () => {
    const typed = Number(exact);
    const value = Number.isFinite(typed) && typed >= 300 && typed <= 2800 ? Math.round(typed) : rating;
    void updateProfile({
      name: name.trim() || DEFAULT_PLAYER,
      rating: value,
      peakRating: value,
      tacticsRating: Math.max(400, value),
      onboarded: true,
    });
  };

  const restore = async (f: File | undefined) => {
    if (!f) return;
    try {
      await importBackup(parseBackup(await f.text()), 'replace');
      await loadProfile();
      await loadToday();
      await updateProfile({ onboarded: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر قراءة الملف.');
    }
  };

  return (
    <div className="pt-safe pb-safe relative z-10 h-dvh overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-lg flex-col justify-center gap-5 px-5 py-10">
        <header className="text-center">
          <LogoIcon size={86} className="mx-auto" aria-hidden />
          <h1 className="mt-3 text-3xl font-extrabold">{APP_NAME}</h1>
          <p className="mt-1 text-soft">{APP_TAGLINE}. من أول نقلة حتى مستوى 2500.</p>
        </header>

        {step === 'auth' ? (
          <>
            <Card title="1. سجّل دخولك لحفظ ومزامنة تقدّمك" icon={Cloud}>
              <AuthForm
                onSignedIn={() => {
                  // If an existing cloud profile was synced, App renders the Dashboard automatically;
                  // otherwise this is a brand-new account so proceed to Step 2 (name & rating).
                  if (!getProfile().onboarded) setStep('level');
                }}
              />
            </Card>

            <div className="space-y-2 text-center">
              <Button variant="ghost" block icon={UserRound} onClick={() => setStep('level')}>
                المتابعة بدون حساب الآن (ضيف)
              </Button>
              <Button variant="ghost" size="sm" icon={Download} onClick={() => file.current?.click()}>
                عندي نسخة احتياطية من جهاز آخر
              </Button>
              <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void restore(e.target.files?.[0])} />
              {error && <p className="mt-2 text-sm text-danger-hi">{error}</p>}
              {readPlayers().list.length > 1 && (
                <Button variant="ghost" size="sm" onClick={() => switchPlayer(readPlayers().list.find((p) => p.id !== activePlayer())!.id)}>
                  ارجع إلى اللاعب السابق
                </Button>
              )}
              <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-mute">
                <Smartphone size={14} aria-hidden /> يمكنك ربط حسابك لاحقًا في أي وقت من الأعلى أو الإعدادات
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="text-sm font-extrabold text-brand-hi">الخطوة 2 من 2 · اختر مستواك</span>
              <Button variant="ghost" size="sm" icon={ArrowRight} onClick={() => setStep('auth')}>
                رجوع للتسجيل
              </Button>
            </div>

            <div>
              <label htmlFor="name" className="mb-1.5 block font-bold">
                اسمك
              </label>
              <input id="name" className="field" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="يظهر بجانب ساعتك" />
            </div>

            <fieldset>
              <legend className="mb-1.5 font-bold">مستواك الآن</legend>
              <div className="space-y-1.5" role="radiogroup">
                {LEVELS.map((l) => (
                  <button
                    key={l.rating}
                    type="button"
                    role="radio"
                    aria-checked={rating === l.rating && !exact}
                    onClick={() => {
                      setRating(l.rating);
                      setExact('');
                    }}
                    className={`flex min-h-13 w-full items-center gap-3 rounded-xl border-2 bg-card px-4 text-start ${rating === l.rating && !exact ? 'border-brand' : 'border-transparent'}`}
                  >
                    <span className="num w-12 text-lg font-extrabold text-brand-hi">{l.rating}</span>
                    <span>
                      <span className="block font-bold leading-tight">{l.label}</span>
                      <span className="block text-sm text-mute">{l.text}</span>
                    </span>
                  </button>
                ))}
              </div>
              <label className="mt-3 flex items-center gap-3 text-sm text-soft">
                أو اكتب تقييمك بالضبط
                <input className="field num w-28! text-center" dir="ltr" inputMode="numeric" value={exact} placeholder="1240" onChange={(e) => setExact(e.target.value.replace(/\D/g, '').slice(0, 4))} />
              </label>
            </fieldset>

            <Button variant="primary" size="lg" block onClick={start}>
              ابدأ التدريب
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
