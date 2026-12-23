import { Check, CircleAlert, KeyRound, LogOut, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Button, cx } from '@/components/ui';
import { setPassword, signOut, syncNow, syncState, useSyncInfo } from '@/db/cloudSync';

/** Sets the password of the signed-in account: after a reset link, or to add one to a Google account. */
export function NewPassword({ onDone }: { onDone?: () => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; good?: boolean } | null>(null);
  return (
    <form
      className="space-y-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        void setPassword(value).then((err) => {
          setBusy(false);
          setNote(err ? { text: err } : { text: 'حُفظت. يمكنك الدخول بالبريد وكلمة المرور هذه من أي جهاز.', good: true });
          if (err) return;
          setValue('');
          onDone?.();
        });
      }}
    >
      <div className="flex gap-2">
        <input className="field flex-1" dir="ltr" type="password" autoComplete="new-password" aria-label="كلمة المرور الجديدة" value={value} onChange={(e) => setValue(e.target.value)} />
        <Button type="submit" variant="primary" disabled={busy || value.length < 6}>
          احفظ
        </Button>
      </div>
      <p className={cx('text-sm', note ? (note.good ? 'font-semibold text-brand-hi' : 'font-semibold text-gold') : 'text-mute')}>{note?.text ?? '6 أحرف على الأقل.'}</p>
    </form>
  );
}

/** Who is signed in on this device, and whether the training is safe in the account. */
export function AccountCard() {
  const sync = useSyncInfo();
  const failed = syncState(sync) === 'failed';
  return (
    <div className="space-y-3">
      <div className={cx('flex items-center gap-3 rounded-xl p-3.5', failed ? 'bg-gold/12' : 'bg-brand/14')}>
        <span className={cx('grid size-10 shrink-0 place-items-center rounded-full text-white', failed ? 'bg-gold/70' : 'bg-brand')}>
          {failed ? <CircleAlert size={22} aria-hidden /> : <Check size={22} strokeWidth={3} aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <bdi dir="ltr" className="block truncate font-extrabold">
            {sync.email}
          </bdi>
          <span className="block text-sm leading-snug text-soft">
            {failed
              ? 'لم تكتمل آخر مزامنة. بياناتك محفوظة على هذا الجهاز.'
              : sync.status === 'syncing'
                ? 'يحفظ الآن…'
                : sync.lastAt
                  ? `آخر حفظ في حسابك ${new Date(sync.lastAt).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' })}`
                  : 'كل تمرين يُحفظ في حسابك وحده.'}
          </span>
        </div>
      </div>
      {failed && sync.message && <p className="rounded-xl bg-gold/14 px-3.5 py-2.5 text-sm font-semibold">{sync.message}</p>}
      <div className="flex gap-2">
        <Button className="flex-1" icon={RefreshCw} disabled={sync.status === 'syncing'} onClick={() => void syncNow(true)}>
          زامن الآن
        </Button>
        <Button variant="ghost" icon={LogOut} onClick={() => void signOut()}>
          تسجيل الخروج
        </Button>
      </div>
      <details className="border-t border-white/8 pt-3 text-sm">
        <summary className="flex min-h-8 cursor-pointer items-center gap-2 font-semibold text-soft hover:text-ink">
          <KeyRound size={16} aria-hidden /> كلمة مرور للدخول بالبريد
        </summary>
        <p className="mt-2 mb-2.5 leading-relaxed text-mute">لتغيير كلمة المرور، أو لإضافة واحدة إلى حساب أنشأته بجوجل.</p>
        <NewPassword />
      </details>
    </div>
  );
}

