import { useState, type ReactNode } from 'react';
import { Card, cx } from '@/components/ui';
import { Solver, type SolverResult, type SolverTask } from './Solver';

/** Several tasks in a row, one after the other, with a dot for each. */
export function SolverRun({
  tasks,
  title,
  note,
  onResult,
  onDone,
}: {
  tasks: readonly SolverTask[];
  title: ReactNode;
  /** One line under the dots: what counts as a pass. */
  note?: ReactNode;
  onResult: (index: number, result: SolverResult) => void;
  onDone: (scores: number[]) => void;
}) {
  const [index, setIndex] = useState(0);
  const [scores, setScores] = useState<number[]>([]);
  const last = index >= tasks.length - 1;
  return (
    <Solver
      key={tasks[index].key}
      task={tasks[index]}
      antiGuess={false}
      title={title}
      lessonLinks={false}
      nextLabel={last ? 'النتيجة' : 'التالي'}
      onResult={(result) => {
        setScores((s) => [...s, result.score]);
        onResult(index, result);
      }}
      onNext={() => (last ? onDone(scores) : setIndex(index + 1))}
      extra={
        <Card>
          <div className="flex items-center gap-3">
            <span className="flex flex-1 gap-1.5" role="img" aria-label={`${index + 1} من ${tasks.length}`}>
              {tasks.map((t, i) => (
                <span key={t.key} className={cx('h-2.5 flex-1 rounded-full', i < scores.length ? (scores[i] === 1 ? 'bg-brand' : scores[i] > 0 ? 'bg-gold' : 'bg-danger') : i === index ? 'bg-white/45' : 'bg-white/14')} />
              ))}
            </span>
            <span className="num text-sm font-bold text-soft">
              {index + 1}/{tasks.length}
            </span>
          </div>
          {note && <p className="mt-2 text-sm text-mute">{note}</p>}
        </Card>
      }
    />
  );
}
