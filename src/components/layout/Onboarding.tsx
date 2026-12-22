import { Download, Smartphone } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { importBackup, parseBackup } from '@/db/dojoDb';
import { loadToday } from '@/lib/session';
import { loadProfile, updateProfile } from '@/lib/settings';
import { LogoIcon } from './icons';

const LEVELS = [
  { rating: 1100, label: 'مبتدئ متقدم', text: 'أعرف القواعد وأترك قطعًا أحيانًا' },
  { rating: 1300, label: 'لاعب هاوٍ', text: 'أرى الشوكات والتثبيتات البسيطة' },
  { rating: 1500, label: 'متوسط', text: 'أحسب نقلتين أو ثلاثًا' },
  { rating: 1800, label: 'قوي', text: 'ألعب بخطة وأعرف نهايات أساسية' },
  { rating: 2100, label: 'متقدم', text: 'أبحث عن الدقة والعمق' },
];

/** First launch: one screen, one decision. */
export function Onboarding() {
  const [name, setName] = useState('');
  const [rating, setRating] = useState(1100);
  const [exact, setExact] = useState('');
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const start = () => {
    const typed = Number(exact);
    const value = Number.isFinite(typed) && typed >= 600 && typed <= 2800 ? Math.round(typed) : rating;
    void updateProfile({
      name: name.trim() || 'لاعب الدوجو',
      rating: value,
      peakRating: value,
      tacticsRating: Math.max(1000, value),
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
      <div className="mx-auto flex min-h-full max-w-lg flex-col justify-center gap-6 px-5 py-10">
        <header className="text-center">
          <LogoIcon size={64} className="mx-auto text-brand" aria-hidden />
          <h1 className="mt-3 text-3xl font-extrabold">دوجو الشطرنج</h1>
          <p className="mt-1 text-soft">مدربك الشخصي من 1100 إلى 2500. يعمل بدون إنترنت.</p>
        </header>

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

        <div className="text-center">
          <Button variant="ghost" size="sm" icon={Download} onClick={() => file.current?.click()}>
            عندي نسخة احتياطية من جهاز آخر
          </Button>
          <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void restore(e.target.files?.[0])} />
          {error && <p className="mt-2 text-sm text-danger-hi">{error}</p>}
          <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-mute">
            <Smartphone size={14} aria-hidden /> بياناتك تبقى على جهازك
          </p>
        </div>
      </div>
    </div>
  );
}
