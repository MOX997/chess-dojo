import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { CoachReportCard } from '@/components/dashboard/CoachReportCard';
import { useTrainingData } from '@/components/dashboard/data';
import { Greeting, LevelPath, Waiting } from '@/components/dashboard/HomeParts';
import { SessionHero } from '@/components/dashboard/SessionHero';
import { SkillRadar } from '@/components/dashboard/SkillRadar';
import { Card, Spinner } from '@/components/ui';
import { warmUpEngine } from '@/engine/stockfishService';
import { adaptiveForStep, buildCoachReport } from '@/lib/coachReport';
import { enterSession } from '@/lib/plan';
import { streakOf } from '@/lib/session';
import { normalizeSessionMode, useProfile } from '@/lib/settings';
import { weakestSkill } from '@/lib/skills';

/** Home: 7-session progressive cycle, personal coach report from serious games, roadmap, and what waits. */
export default function DashboardPage() {
  const navigate = useNavigate();
  const profile = useProfile();
  const data = useTrainingData();
  /** null means follow the live current step in the 7-session cycle automatically. */
  const [pickedStep, setPickedStep] = useState<number | null>(null);
  useEffect(warmUpEngine, []);
  const report = useMemo(() => (data ? buildCoachReport({ profile, ...data }) : null), [data, profile]);
  const selectedStep = pickedStep ?? report?.currentStep ?? 0;
  const activeAdaptive = useMemo(() => (report ? adaptiveForStep(report, selectedStep) : undefined), [report, selectedStep]);
  if (!data || !report) return <Spinner />;

  const selectStep = (stepIndex: number) => {
    const safe = ((stepIndex % 7) + 7) % 7;
    setPickedStep(safe === report.currentStep ? null : safe);
  };

  const startStep = (stepIndex: number) => {
    const safe = ((stepIndex % 7) + 7) % 7;
    const mode = normalizeSessionMode(profile.settings.sessionMode);
    const hints = adaptiveForStep(report, safe);
    void enterSession(mode, hints, safe !== report.currentStep).then((route) => navigate(route));
  };

  return (
    <div className="mx-auto w-full max-w-6xl p-4 lg:p-6">
      <Greeting data={data} streak={streakOf(data.logs).current} />
      <div className="space-y-4">
        <SessionHero
          data={data}
          adaptive={activeAdaptive}
          selectedStep={selectedStep}
          currentStep={report.currentStep}
          cycleNumber={report.cycleNumber}
          onSelectStep={selectStep}
        />
        <CoachReportCard report={report} selectedStep={selectedStep} onSelectStep={selectStep} onStartStep={startStep} />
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
