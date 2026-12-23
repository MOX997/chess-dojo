import { ChevronLeft, LogIn, LogOut } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { countNoun } from '@/coach/arabic';
import { openAccount } from '@/components/auth/accountView';
import { useTrainingData, type TrainingData } from '@/components/dashboard/data';
import { useBadges } from '@/components/layout/badges';
import { navItem, ROADMAP_ITEM, type NavItem } from '@/components/layout/icons';
import { Ring } from '@/components/openings/parts';
import { Button, PageTitle } from '@/components/ui';
import { LESSONS } from '@/data/lessons';
import { MASTER_GAMES } from '@/data/masterGames';
import { STRATEGY_LESSONS } from '@/data/strategy';
import { syncState, useSyncInfo } from '@/db/cloudSync';
import { ENDGAMES } from '@/lib/endgames';
import { lessonsDone, useLessonProgress } from '@/lib/lessons';
import { useMasterProgress } from '@/lib/masterGames';
import { REPERTOIRE } from '@/lib/openings';
import { rankFor } from '@/lib/ranks';
import { needsBoardDrill } from '@/lib/rating';
import { stageOf, stageProgress } from '@/lib/roadmap';
import { useProfile } from '@/lib/settings';
import { strategyDoneCount, useStrategyProgress } from '@/lib/strategy';

interface Row {
  item: NavItem;
  /** A live fact that says where the player stands; the item's hint until data has loaded. */
  text?: ReactNode;
  /** 0–1 drawn as a ring. */
  share?: number;
}

function Hub({ title, subtitle, rows, top }: { title: string; subtitle: string; rows: Row[]; top?: ReactNode }) {
  const badges = useBadges();
  return (
    <div className="mx-auto w-full max-w-4xl p-4 lg:p-6">
      <PageTitle title={title} subtitle={subtitle} />
      {top}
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
                  <span className="mt-0.5 block text-sm leading-snug text-mute">{text || r.hint}</span>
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
  const beginner = needsBoardDrill(rating);
  const item = (to: string) => navItem(to, rating);
  const lines = REPERTOIRE.reduce((n, o) => n + o.lines.length, 0);
  const passed = data ? [...data.openings.values()].filter((p) => p.passed).length : 0;
  const { solved, total } = endgameCounts(data);
  const coords = data?.bestCoordinates ?? 0;
  const bestHanging = data ? Math.max(0, ...data.progress.filter((p) => p.kind === 'visionHanging').map((p) => p.score)) : 0;
  const lessons = lessonsDone(useLessonProgress());
  const strat = strategyDoneCount(useStrategyProgress());
  const masterMap = useMasterProgress();
  const masters = MASTER_GAMES.filter((g) => (masterMap.get(g.id)?.score ?? 0) > 0).length;
  return (
    <Hub
      title="تعلم وتدرّب"
      subtitle="منهج متكامل من 500 حتى 2500: تكتيك، حساب، استراتيجية، افتتاحيات، نهايات، ومباريات الأساتذة"
      rows={[
        { item: item('/lessons'), text: lessons ? `نجحت في ${lessons} من ${countNoun(LESSONS.length, 'درس', 'درسين', 'دروس', 'درسًا')}` : undefined, share: lessons / LESSONS.length },
        { item: item('/calculation'), text: 'تصوّر ذهني بدون تحريك، نقلات مرشّحة، ونقّار الخشب' },
        { item: item('/strategy'), text: strat ? `أتممت ${strat} من ${STRATEGY_LESSONS.length} مبادئ وسط مباراة` : undefined, share: strat / STRATEGY_LESSONS.length },
        { item: item('/openings'), text: data && `نجحت في ${passed} من ${countNoun(lines, 'خط', 'خطين', 'خطوط', 'خطًا')}`, share: passed / lines },
        { item: item('/endgames'), text: data && `حللت ${solved} من ${countNoun(total, 'وضع', 'وضعين', 'أوضاع', 'وضعًا')}`, share: solved / total },
        { item: item('/masters'), text: masters ? `درست ${masters} من ${MASTER_GAMES.length} مباريات خالدة` : undefined, share: masters / MASTER_GAMES.length },
        {
          item: item('/vision'),
          text: beginner ? coords && `أفضل نتيجة ${coords} إحداثيًا في الدقيقة` : bestHanging && `أفضل جولة: ${bestHanging} من 10`,
          share: Math.min(1, beginner ? coords / 12 : bestHanging / 10),
        },
      ]}
    />
  );
}

/** The account at a glance, with the way in or out of it. */
function AccountRow() {
  const sync = useSyncInfo();
  const out = syncState(sync) === 'out';
  return (
    <div className="card mb-3 flex items-center gap-3 p-3">
      <span className="min-w-0 flex-1 ps-1">
        <span className="block font-extrabold">{out ? 'لم تسجّل الدخول' : 'حسابك'}</span>
        {out ? (
          <span className="block text-sm text-mute">ادخل ليُحفظ تدريبك.</span>
        ) : (
          <bdi dir="ltr" className="block truncate text-end text-sm text-mute">
            {sync.email}
          </bdi>
        )}
      </span>
      {out ? (
        <Button variant="primary" icon={LogIn} onClick={() => openAccount()}>
          تسجيل الدخول
        </Button>
      ) : (
        <Button icon={LogOut} onClick={() => openAccount('signOut')}>
          تسجيل الخروج
        </Button>
      )}
    </div>
  );
}

export function MorePage() {
  const data = useTrainingData();
  const profile = useProfile();
  const item = (to: string) => navItem(to, profile.rating);
  const stage = stageOf(profile.rating);
  const seconds = data?.logs.reduce((n, l) => n + (l.deletedAt ? 0 : l.totalSec), 0) ?? 0;
  const rank = rankFor(seconds);
  return (
    <Hub
      title="المزيد"
      subtitle="مبارياتك وتحليلك وأخطاؤك وتقدّمك"
      top={<AccountRow />}
      rows={[
        { item: item('/review') },
        { item: item('/analysis') },
        { item: item('/mistakes'), text: data?.dueCards ? `${countNoun(data.dueCards, 'خطأ واحد مستحق', 'خطآن مستحقان', 'أخطاء مستحقة', 'خطأ مستحقًا')} اليوم` : undefined },
        { item: item('/stats'), text: `رتبتك ${rank.rank.name}. دقتك، وأين تخسر النقاط`, share: rank.progress },
        { item: ROADMAP_ITEM, text: `${stage.name}: ${stage.title}`, share: stageProgress(profile.rating) },
        { item: item('/settings') },
      ]}
    />
  );
}
