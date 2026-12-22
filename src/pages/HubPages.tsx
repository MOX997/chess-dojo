import { ChevronLeft, Route as RouteIcon, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { NAV } from '@/components/layout/icons';
import { PageTitle } from '@/components/ui';

interface Row {
  to: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
}

const pick = (...paths: string[]): Row[] => paths.map((p) => NAV.find((n) => n.to === p)!).filter(Boolean);

function Hub({ title, subtitle, rows }: { title: string; subtitle: string; rows: Row[] }) {
  return (
    <div className="mx-auto w-full max-w-2xl p-4 lg:p-6">
      <PageTitle title={title} subtitle={subtitle} />
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={r.to}>
            <Link to={r.to} className="card flex min-h-18 items-center gap-4 px-4 transition-colors hover:bg-[#2b2926] active:bg-[#2b2926]">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand/16 text-brand">
                <r.icon size={26} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-extrabold leading-tight">{r.label}</span>
                <span className="block text-sm text-mute">{r.hint}</span>
              </span>
              <ChevronLeft size={22} className="text-mute" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const LearnPage = () => <Hub title="تعلم" subtitle="افهم الفكرة، ثم اختبر نفسك" rows={pick('/openings', '/endgames', '/vision')} />;

export const MorePage = () => (
  <Hub
    title="المزيد"
    subtitle="أخطاؤك ومبارياتك وإعداداتك"
    rows={[
      ...pick('/mistakes', '/review'),
      { to: '/roadmap', label: 'خارطة الطريق', hint: 'المراحل الأربع من 1100 إلى 2500', icon: RouteIcon },
      ...pick('/settings'),
    ]}
  />
);
