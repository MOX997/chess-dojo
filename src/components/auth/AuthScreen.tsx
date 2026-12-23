import { LogOut, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LogoIcon } from '@/components/layout/Logo';
import { Button, IconButton, Modal } from '@/components/ui';
import { signOut, syncState, useSyncInfo } from '@/db/cloudSync';
import { APP_NAME } from '@/lib/brand';
import { AccountCard, NewPassword } from './AccountCard';
import { closeAccount, useAccountView } from './accountView';
import { AuthForm } from './AuthForm';
import { AuthBoard, AuthStage } from './AuthStage';

export function Brand() {
  return (
    <p className="mb-5 flex items-center gap-2.5 text-lg font-black max-sm:hidden">
      <LogoIcon size={34} aria-hidden />
      {APP_NAME}
    </p>
  );
}

/** Signing in and signing up, on a page of their own. */
export function AuthScreen({ onSignedIn, footer }: { onSignedIn?: () => void; footer?: ReactNode }) {
  const [step, setStep] = useState(0);
  return (
    <AuthStage band board={<AuthBoard step={step} />}>
      <Brand />
      <AuthForm onStep={setStep} onSignedIn={onSignedIn} />
      {footer}
    </AuthStage>
  );
}

/** Opened from anywhere with openAccount(): the sign-in page, the account once signed in, or signing out. */
export function AccountDialog() {
  const sync = useSyncInfo();
  const view = useAccountView();
  if (sync.recovery && syncState(sync) !== 'out')
    return (
      <Modal open onClose={closeAccount} dismissible={false} title="اكتب كلمة مرور جديدة">
        <NewPassword />
      </Modal>
    );
  if (view === 'signOut') return <SignOutDialog />;
  return view ? <OpenDialog onClose={closeAccount} /> : null;
}

function SignOutDialog() {
  const sync = useSyncInfo();
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={closeAccount} title="تسجيل الخروج؟">
      <p className="leading-relaxed text-soft">
        تخرج من <bdi className="font-bold text-ink">{sync.email}</bdi> على هذا الجهاز فقط. تدريبك محفوظ في حسابك، ويرجع عندما تدخل من جديد.
      </p>
      <div className="mt-4 mb-2 flex gap-2">
        <Button
          variant="danger"
          size="lg"
          icon={LogOut}
          className="flex-1"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            // Signing out activates the auth gate so the app returns cleanly to the full sign-in screen.
            void signOut().then(() => closeAccount());
          }}
        >
          {busy ? 'يحفظ ثم يخرج…' : 'تسجيل الخروج'}
        </Button>
        <Button size="lg" disabled={busy} onClick={closeAccount}>
          إلغاء
        </Button>
      </div>
    </Modal>
  );
}

function OpenDialog({ onClose }: { onClose: () => void }) {
  const sync = useSyncInfo();
  const signedIn = syncState(sync) !== 'out';
  // Decided when it opens, so signing in does not swap one dialog for the other half-way.
  const [askedToSignIn] = useState(!signedIn);
  const done = askedToSignIn ? signedIn && sync.status !== 'syncing' : !signedIn;
  useEffect(() => {
    if (done) onClose();
  }, [done, onClose]);
  if (askedToSignIn) return <FullPage onClose={onClose} />;
  return (
    <Modal open onClose={onClose} title="حسابك">
      <AccountCard />
    </Modal>
  );
}

function FullPage({ onClose }: { onClose: () => void }) {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    page.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return createPortal(
    <div
      ref={page}
      role="dialog"
      aria-modal="true"
      aria-label="تسجيل الدخول"
      tabIndex={-1}
      className="fixed inset-0 z-50 animate-fade bg-(--auth-bg,#302e2b) outline-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <AuthScreen onSignedIn={onClose} />
      <IconButton icon={X} label="إغلاق" onClick={onClose} className="absolute! end-3 top-3 bg-black/45! lg:start-3 lg:end-auto lg:bg-raised!" />
    </div>,
    document.body,
  );
}
