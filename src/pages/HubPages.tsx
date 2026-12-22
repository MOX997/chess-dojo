import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { useTrainingData, type TrainingData } from '@/components/dashboard/data';
import { useBadges } from '@/components/layout/badges';
import { NAV, ROADMAP_ITEM, type NavItem } from '@/components/layout/icons';
import { Ring } from '@/components/openings/parts';
import { PageTitle } from '@/components/ui';
import { LESSONS } from '@/data/lessons';
import { ENDGAMES } from '@/lib/endgames';
import { needsBoardDrill } from '@/lib/rating';
import { lessonsDone, useLessonProgress } from '@/lib/lessons';
import { REPERTOIRE } from '@/lib/openings';
import { rankFor } from '@/lib/ranks';
import { stageOf, stageProgress } from '@/lib/roadmap';
import { useProfile } from '@/lib/settings';

interface Row {
  item: NavItem;
  /** A live fact that says where the player stands; the item's hint until data has loaded. */
  text?: ReactNode;
  /** 0–1 drawn as a ring. */
  share?: number;
}

const item = (to: string): NavItem => NAV.find((n) => n.to === to)!;

function Hub({ title, subtitle, rows }: { title: string; subtitle: string; rows: Row[] }) {
  const badges = useBadges();
  return (
    <div className="mx-auto w-full max-w-4xl p-4 lg:p-6">
      <PageTitle title={title} subtitle={subtitle} />
      <ul className="grid gap-3 sm:grid-cols-2">
        {rows.map(({ item: r, text, share }) => {
          const count = badges[r.to] ?? 0;
          return (
            <li key={r.to}>
              <Link
                to={r.to}
                className="card group relative flex min-h-23 items-center gap-4 overflow-hidden p-4 transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0"
                style={{ backgroundImage: `radial-gradient(120% 130% at 100% 0%, color-mix(in srgb, ${r.color} 20%, transparent), transparent 62%)` }}
              >
                <span className="relative grid size-14 shrink-0 place-items-center rounded-2xl" style={{ background: `color-mix(in srgb, ${r.color} 24%, transparent)`, color: r.color }}>
                  <r.icon size={29} aria-hidden />
                  {count > 0 && (
                    <span className="num absolute -top-1.5 -end-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-gold px-1 text-xs font-black text-[#302e2b]" aria-label={`${count} في انتظارك`}>
                      {Math.min(count, 99)}
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg leading-tight font-extrabold">{r.title ?? r.label}</span>
                  <span className="mt-0.5 block text-sm leading-snug text-mute">{text ?? r.hint}</span>
                </span>
                {share !== undefined ? (
                  <Ring value={share} size={50} stroke={5} color={r.color} label={`${Math.round(share * 100)}%`}>
                    <span className="num text-xs font-extrabold">{Math.round(share * 100)}%</span>
                  </Ring>
                ) : (
                  <ChevronLeft size={22} className="shrink-0 text-mute transition-transform group-hover:-translate-x-0.5" aria-hidden />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function endgameCounts(data: TrainingData | undefined): { solved: number; total: number } {
  const total = ENDGAMES.reduce((n, d) => n + d.positions.length, 0);
  return { solved: data ? [...data.endgames.values()].filter((e) => e.solved).length : 0, total };
}

export function LearnPage() {
  const data = useTrainingData();
  const { rating } = useProfile();
  const lines = REPERTOIRE.reduce((n, o) => n + o.lines.length, 0);
  const passed = data ? [...data.openings.values()].filter((p) => p.passed).length : 0;
  const { solved, total } = endgameCounts(data);
  const coords = data?.bestCoordinates ?? 0;
  const lessons = lessonsDone(useLessonProgress());
  return (
    <Hub
      title="تعلم"
      subtitle="افهم الفكرة، ثم اختبر نفسك"
      rows={[
        { item: item('/lessons'), text: lessons ? `نجحت في ${lessons} من ${countNoun(LESSONS.length, 'درس', 'درسين', 'دروس', 'درسًا')}` : undefined, share: lessons / LESSONS.length },
        { item: item('/openings'), text: data && `نجحت في ${passed} من ${countNoun(lines, 'خط', 'خطين', 'خطوط', 'خطًا')}`, share: passed / lines },
        { item: item('/endgames'), text: data && `حللت ${solved} من ${countNoun(total, 'وضع', 'وضعين', 'أوضاع', 'وضعًا')}`, share: solved / total },
        ...(needsBoardDrill(rating) ? [{ item: item('/vision'), text: coords ? `أفضل نتيجة ${coords} إحداثيًا في الدقيقة` : undefined, share: Math.min(1, coords / 12) }] : []),
      ]}
    />
  );
}

export function MorePage() {
  const data = useTrainingData();
  const profile = useProfile();
  const stage = stageOf(profile.rating);
  const seconds = data?.logs.reduce((n, l) => n + (l.deletedAt ? 0 : l.totalSec), 0) ?? 0;
  const rank = rankFor(seconds);
  return (
    <Hub
      title="المزيد"
      subtitle="مبارياتك وأخطاؤك وتقدّمك"
      rows={[
        { item: item('/review') },
        { item: item('/mistakes'), text: data?.dueCards ? `${countNoun(data.dueCards, 'خطأ واحد مستحق', 'خطآن مستحقان', 'أخطاء مستحقة', 'خطأ مستحقًا')} اليوم` : undefined },
        { item: item('/stats'), text: `رتبتك ${rank.rank.name}. دقتك، وأين تخسر النقاط`, share: rank.progress },
        { item: ROADMAP_ITEM, text: `${stage.name}: ${stage.title}`, share: stageProgress(profile.rating) },
        { item: item('/settings') },
      ]}
    />
  );
}
