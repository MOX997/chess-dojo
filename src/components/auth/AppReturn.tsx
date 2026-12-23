import { useEffect } from 'react';
import { LogoIcon } from '@/components/layout/Logo';
import { APP_LINK } from '@/db/cloudSync';

export const returnCode = (search: string): string | null => new URLSearchParams(search).get('code');

const androidIntentLink = (code: string): string =>
  `intent://login?code=${encodeURIComponent(code)}#Intent;scheme=com.mox997.tarqia;package=com.mox997.tarqia;end`;

/** Google finished in the phone's browser. This page passes its one-time answer to the app that asked. */
export function AppReturn({ code }: { code: string }) {
  const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  const link = isAndroid ? androidIntentLink(code) : `${APP_LINK}?code=${encodeURIComponent(code)}`;
  useEffect(() => {
    // Most browsers go straight back; the button is there for those that want a tap.
    location.replace(link);
  }, [link]);
  return (
    <main className="grid h-dvh place-items-center px-6 text-center">
      <div className="max-w-sm">
        <LogoIcon size={84} className="mx-auto" aria-hidden />
        <h1 className="mt-4 text-2xl font-black">بقيت خطوة واحدة</h1>
        <p className="mt-1.5 leading-relaxed text-soft">ارجع إلى التطبيق ليكتمل الدخول ويصل تدريبك.</p>
        <a href={link} className="btn btn-primary mt-6 min-h-13 w-full text-lg">
          افتح التطبيق
        </a>
        <a href={import.meta.env.BASE_URL} className="mt-4 inline-block text-sm font-semibold text-mute underline">
          أو أكمل على الموقع
        </a>
      </div>
    </main>
  );
}
