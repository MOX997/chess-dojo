import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { CoachText } from '@/components/coach/CoachText';
import { DrillBoard } from '@/components/openings/DrillBoard';
import { DrillRun } from '@/components/openings/DrillRun';
import { LearnBoard } from '@/components/openings/LearnBoard';
import { OpeningDetail } from '@/components/openings/OpeningDetail';
import { OpeningHub } from '@/components/openings/OpeningHub';
import { TrapRun } from '@/components/openings/TrapRun';
import { IconButton, Segmented } from '@/components/ui';
import { findLine, findOpening, progressOf, useOpeningProgress, type Opening, type OpeningLine, type OpeningProgress } from '@/lib/openings';
import { useTrainingTimer } from '@/lib/session';

type Mode = 'learn' | 'drill';

/** /openings, /openings/italian, /openings/italian-main, /openings/run?set=due and /openings/traps?of=italian share one address space. */
export default function OpeningsPage() {
  const { lineId } = useParams();
  const [params] = useSearchParams();
  const progress = useOpeningProgress();
  useTrainingTimer('openings');

  if (lineId === 'traps') return <TrapRun key={params.toString()} of={params.get('of')} only={params.get('trap')} />;
  if (lineId === 'run') return <DrillRun key={params.get('set')} set={params.get('set') ?? 'mix'} />;
  const opening = findOpening(lineId);
  if (opening) return <OpeningDetail opening={opening} progress={progress} />;
  const found = findLine(lineId);
  if (!found) return <OpeningHub progress={progress} />;
  const initialMode: Mode = params.get('mode') === 'drill' ? 'drill' : 'learn';
  return <LinePage key={`${found.line.id}:${initialMode}`} {...found} progress={progressOf(progress, found.line.id)} initialMode={initialMode} />;
}

/* ------------------------------------------------------------------ */

function LinePage({ opening, line, progress, initialMode }: { opening: Opening; line: OpeningLine; progress: OpeningProgress; initialMode: Mode }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [round, setRound] = useState(0);
  const title = (
    <div className="flex items-center gap-1">
      <IconButton icon={ChevronRight} label="خطوط هذا الافتتاح" onClick={() => navigate(`/openings/${opening.id}`)} className="-ms-2" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate leading-tight font-extrabold">
          <CoachText text={opening.title} />
        </h1>
        <p className="truncate text-sm text-mute">
          <CoachText text={line.title} />
        </p>
      </div>
    </div>
  );
  const tabs = (
    <Segmented<Mode>
      label="وضع التدريب"
      value={mode}
      onChange={(m) => {
        setMode(m);
        setRound((r) => r + 1);
      }}
      options={[
        { value: 'learn', label: 'تعلّم' },
        { value: 'drill', label: 'اختبار (Drill)' },
      ]}
    />
  );
  const props = { opening, line, progress, title, tabs, restart: () => setRound((r) => r + 1) };
  return mode === 'learn' ? (
    <LearnBoard
      key={`learn-${round}`}
      {...props}
      onDrill={() => {
        setMode('drill');
        setRound((r) => r + 1);
      }}
    />
  ) : (
    <DrillBoard key={`drill-${round}`} {...props} onLearn={() => setMode('learn')} />
  );
}
