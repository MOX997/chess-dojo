import { Bot, Lock, SlidersHorizontal } from 'lucide-react';
import { useNavigate } from 'react-router';
import { isolated } from '@/coach/arabic';
import { Button, ProgressBar } from '@/components/ui';
import { DRILL_PASS, type Opening, type OpeningLine, type OpeningProgress } from '@/lib/openings';
import type { PlayPreset } from '@/pages/PlayPage';

/**
 * "Continue the game against the bot": locked until a drill on this line reaches 85%,
 * then starts a game from the last position of the line.
 */
export function ContinueVsBot({ opening, line, progress }: { opening: Opening; line: OpeningLine; progress: OpeningProgress }) {
  const navigate = useNavigate();
  const need = Math.round(DRILL_PASS * 100);
  const best = Math.round(progress.best * 100);

  const open = (autoStart: boolean) => {
    const preset: PlayPreset = {
      kind: 'opening',
      title: isolated(opening.title),
      playerColor: opening.side,
      sans: line.moves.map((m) => m.san),
      autoStart,
    };
    navigate('/play', { state: { preset } });
  };

  if (!progress.passed) {
    return (
      <div className="rounded-xl bg-black/20 p-3">
        <Button size="lg" block icon={Lock} disabled aria-describedby="continue-lock">
          أكمل المباراة ضد البوت
        </Button>
        <div className="mt-2.5 flex items-center gap-3">
          <ProgressBar value={progress.best / DRILL_PASS} tone="gold" className="flex-1" />
          <span className="num ltr text-sm font-bold text-mute">
            {best}% / {need}%
          </span>
        </div>
        <p id="continue-lock" className="mt-1 text-sm text-mute">
          {progress.runs === 0 ? `يفتح بعد أن تعدّي الـ Drill بنسبة ${need}%.` : `أفضل نتيجة لك ${best}%. يفتح عند ${need}%.`}
        </p>
      </div>
    );
  }
  return (
    <div className="flex gap-2">
      <Button variant="primary" size="lg" icon={Bot} className="flex-1" onClick={() => open(true)}>
        أكمل المباراة ضد البوت
      </Button>
      <Button size="lg" icon={SlidersHorizontal} aria-label="اختر قوة البوت والوقت" title="اختر قوة البوت والوقت" onClick={() => open(false)} />
    </div>
  );
}
