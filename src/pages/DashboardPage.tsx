import { useEffect, useMemo, useState } from 'react';
import { CoachReportCard } from '@/components/dashboard/CoachReportCard';
import { useTrainingData } from '@/components/dashboard/data';
import { Greeting, LevelPath, Waiting } from '@/components/dashboard/HomeParts';
import { SessionHero } from '@/components/dashboard/SessionHero';
import { SkillRadar } from '@/components/dashboard/SkillRadar';
import { Card, Spinner } from '@/components/ui';
import { warmUpEngine } from '@/engine/stockfishService';
import { adaptiveForDay, arabicDayIndex, buildCoachReport } from '@/lib/coachReport';
import { streakOf } from '@/lib/session';
import { useProfile } from '@/lib/settings';
import { weakestSkill } from '@/lib/skills';

/** Home: what to do now, personal coach report from your games, how far the road still is, and what waits. */
export default function DashboardPage() {
  const profile = useProfile();
  const data = useTrainingData();
  const todayIdx = arabicDayIndex();
  const [selectedDay, setSelectedDay] = useState<number>(todayIdx);
  useEffect(warmUpEngine, []);
  const report = useMemo(() => (data ? buildCoachReport({ profile, ...data }) : null), [data, profile]);
  const activeAdaptive = useMemo(() => (report ? adaptiveForDay(report, selectedDay) : undefined), [report, selectedDay]);
  if (!data || !report) return <Spinner />;

  return (
    <div className="mx-auto w-full max-w-6xl p-4 lg:p-6">
      <Greeting data={data} streak={streakOf(data.logs).current} />
      <div className="space-y-4">
        <SessionHero
          data={data}
          adaptive={activeAdaptive}
          selectedDay={selectedDay}
          todayIdx={todayIdx}
          weekSchedule={report.weekSchedule}
          onSelectDay={setSelectedDay}
        />
        <CoachReportCard report={report} selectedDay={selectedDay} onSelectDay={setSelectedDay} />
        <div className="grid items-start gap-4 lg:grid-cols-[1.15fr_1fr]">
          <div className="space-y-4">
            <LevelPath rating={profile.rating} />
            <Waiting data={data} weak={report.weakness ? null : weakestSkill(report.skills)} />
          </div>
          <Card title="خريطة مهاراتك">
            <SkillRadar skills={report.skills} />
          </Card>
        </div>
      </div>
    </div>
  );
}
