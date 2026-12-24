import { ArrowRight, Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AuthScreen, Brand } from '@/components/auth/AuthScreen';
import { AuthStage } from '@/components/auth/AuthStage';
import { LevelTry } from '@/components/rating/LevelTry';
import { RatingPicker } from '@/components/rating/RatingPicker';
import { Button } from '@/components/ui';
import { setAuthGate, syncState, useAuthGate, useSyncInfo } from '@/db/cloudSync';
import { importBackup, parseBackup } from '@/db/dojoDb';
import { DEFAULT_PLAYER } from '@/lib/brand';
import { checkNewGames } from '@/lib/newGames';
import { activePlayer, addPlayer, readPlayers, switchPlayer } from '@/lib/players';
import { nearestLevel } from '@/lib/rating';
import { loadToday } from '@/lib/session';
import { getProfile, getSettings, loadProfile, updateProfile, updateSettings } from '@/lib/settings';

/** First launch: signing in, which brings back existing training, then the name and rating of a new player. */
export function Onboarding() {
  const [step, setStep] = useState<'auth' | 'level'>('auth');
  const sync = useSyncInfo();
  const authLocked = useAuthGate();
  // Signed in with an account that holds no training yet: the level is next.
  const entered = syncState(sync) === 'ok' && sync.status !== 'syncing';
  useEffect(() => {
    if (!entered) return;
    if (getProfile().onboarded) setAuthGate(false);
    else setStep('level');
  }, [entered]);

  const continueAsGuest = () => {
    // If this device slot belongs to a signed-out account, start a clean guest slot instead of exposing old data.
    if (authLocked && getProfile().onboarded) {
      addPlayer('', () => setAuthGate(false));
      return;
    }
    setAuthGate(false);
    setStep('level');
  };

  return step === 'auth' ? <AuthScreen footer={<Without onGuest={continueAsGuest} />} /> : <LevelStep onBack={entered ? undefined : () => setStep('auth')} />;
}

/** The ways in that need no account. */
function Without({ onGuest }: { onGuest: () => void }) {
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const other = readPlayers().list.find((p) => p.id !== activePlayer());

  const restore = async (f: File | undefined) => {
    if (!f) return;
    try {
      await importBackup(parseBackup(await f.text()), 'replace');
      await loadProfile();
      await loadToday();
      setAuthGate(false);
      await updateProfile({ onboarded: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر قراءة الملف.');
    }
  };
  return (
    <div className="mt-4 text-center">
      <Button block onClick={onGuest}>
        جرّب بدون حساب
      </Button>
      <div className="mt-1.5 flex flex-wrap justify-center">
        <Button variant="ghost" size="sm" icon={Download} onClick={() => file.current?.click()}>
          استعد من ملف نسخة احتياطية
        </Button>
        {other && (
          <Button variant="ghost" size="sm" onClick={() => switchPlayer(other.id, () => setAuthGate(false))}>
            ارجع إلى اللاعب السابق
          </Button>
        )}
      </div>
      <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void restore(e.target.files?.[0])} />
      {error && <p className="text-sm font-semibold text-danger-hi">{error}</p>}
    </div>
  );
}

function LevelStep({ onBack }: { onBack?: () => void }) {
  const [name, setName] = useState(() => readPlayers().list.find((p) => p.id === activePlayer())?.name ?? '');
  const [rating, setRating] = useState(1000);
  const [trying, setTrying] = useState(false);
  const level = nearestLevel(rating);

  const start = async () => {
    await updateProfile({
      name: name.trim() || DEFAULT_PLAYER,
      rating,
      peakRating: rating,
      tacticsRating: Math.max(400, rating),
      onboarded: true,
    });
    // Start the 15-game Rapid diagnosis scan immediately if a Chess.com/Lichess account was linked.
    void checkNewGames();
  };

  return (
    <AuthStage board={<LevelTry level={level} />}>
      {onBack && (
        <Button variant="ghost" size="sm" icon={ArrowRight} className="-ms-3 mt-3 self-start lg:mt-0 lg:mb-2" onClick={onBack}>
          رجوع
        </Button>
      )}
      <div className={onBack ? undefined : 'max-lg:mt-6'}>
        {!onBack && <Brand />}
        <h1 className="text-[1.75rem] leading-tight font-black">ما مستواك الآن؟</h1>
        <p className="mt-1 mb-4 leading-relaxed text-balance text-soft lg:mb-6">منه نختار ألغازك وخصومك. وبعد أول مبارياتك يضبط التقييم نفسه.</p>
      </div>

      <RatingPicker value={rating} onChange={setRating} chesscom={getSettings().chesscomUser} onChesscom={(user) => void updateSettings({ chesscomUser: user })} />

      <div className="mt-4 lg:hidden">
        {trying ? (
          <LevelTry level={level} />
        ) : (
          <Button variant="ghost" size="sm" block onClick={() => setTrying(true)}>
            لست متأكدًا؟ جرّب موقفًا من هذا المستوى
          </Button>
        )}
      </div>

      <label className="mt-4 block">
        <span className="mb-1 block text-sm font-bold">اسمك</span>
        <input className="field" value={name} maxLength={24} autoComplete="given-name" placeholder="يظهر بجانب ساعتك" onChange={(e) => setName(e.target.value)} />
      </label>
      {/* Always in reach on phones, also with the board open. */}
      <div className="sticky bottom-0 -mx-1 mt-2 border-t border-white/8 bg-[#21201d] px-1 pt-2 pb-3 lg:static lg:mx-0 lg:mt-4 lg:border-t-0 lg:bg-transparent lg:p-0">
        <Button variant="primary" size="lg" block onClick={() => void start()}>
          ابدأ التدريب
        </Button>
      </div>
    </AuthStage>
  );
}
