import { useEffect, useMemo } from 'react';
import { useTrainingData } from '@/components/dashboard/data';
import { Greeting, LevelPath, Waiting } from '@/components/dashboard/HomeParts';
import { SessionHero } from '@/components/dashboard/SessionHero';
import { SkillRadar } from '@/components/dashboard/SkillRadar';
import { Card, Spinner } from '@/components/ui';
import { warmUpEngine } from '@/engine/stockfishService';
import { streakOf } from '@/lib/session';
import { useProfile } from '@/lib/settings';
import { computeSkills, weakestSkill } from '@/lib/skills';

/** Home: what to do now, how far the road still is, and what waits. */
export default function DashboardPage() {
  const profile = useProfile();
  const data = useTrainingData();
  useEffect(warmUpEngine, []);
  const skills = useMemo(() => (data ? computeSkills({ profile, ...data }) : []), [data, profile]);
  if (!data) return <Spinner />;

  return (
    <div className="mx-auto w-full max-w-6xl p-4 lg:p-6">
      <Greeting data={data} streak={streakOf(data.logs).current} />
      <div className="space-y-4">
        <SessionHero data={data} />
        <div className="grid items-start gap-4 lg:grid-cols-[1.15fr_1fr]">
          <div className="space-y-4">
            <LevelPath rating={profile.rating} />
            <Waiting data={data} weak={weakestSkill(skills)} />
          </div>
          <Card title="خريطة مهاراتك">
            <SkillRadar skills={skills} />
          </Card>
        </div>
      </div>
    </div>
  );
}
