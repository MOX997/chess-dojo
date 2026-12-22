import { useLiveQuery } from 'dexie-react-hooks';
import { CircleAlert, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { MiniBoard } from '@/components/board/MiniBoard';
import { BlindReview } from '@/components/review/BlindReview';
import { Explorer } from '@/components/review/Explorer';
import { Button, EmptyState, ProgressBar, Spinner } from '@/components/ui';
import { db, type GameRecord } from '@/db/dojoDb';
import { analyzeGame, type GameAnalysis } from '@/engine/gameAnalyzer';
import { engine } from '@/engine/stockfishService';
import { sideOf, START_FEN } from '@/lib/chessUtils';
import { acquireWakeLock, analysisDepth, releaseWakeLock } from '@/lib/deviceUtils';
import { cardsFromAnalysis, storeCards } from '@/lib/mistakes';
import { useTrainingTimer } from '@/lib/session';

const SCORE = { win: 1, draw: 0.5, loss: 0, unknown: undefined } as const;

export default function ReviewPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const game = useLiveQuery(async () => (await db.games.get(id)) ?? null, [id]);
  useTrainingTimer('review');

  if (game === undefined) return <Spinner />;
  if (game === null || game.deletedAt) {
    return (
      <div className="mx-auto max-w-lg p-4 pt-10">
        <EmptyState icon={CircleAlert} title="لم أجد هذه المباراة" text="ربما حُذفت، أو أنها محفوظة على جهاز آخر." action={<Button onClick={() => navigate('/review')}>كل المباريات</Button>} />
      </div>
    );
  }
  if (!game.analysis) return <Analyzing key={game.id} game={game} />;
  if (game.reviewStatus !== 'done') {
    return (
      <BlindReview
        key={game.id}
        game={game}
        analysis={game.analysis}
        onDone={() => void db.games.update(game.id, { reviewStatus: 'done', updatedAt: Date.now() })}
      />
    );
  }
  return <Explorer key={game.id} game={game} analysis={game.analysis} initialPly={Number(params.get('ply')) || undefined} />;
}

/** Runs the full-game analysis, stores it and fills the mistake bank. */
function Analyzing({ game }: { game: GameRecord }) {
  const [progress, setProgress] = useState({ done: 0, total: game.sans.length + 1 });
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const fens = useRef(game.startFen ?? START_FEN);

  useEffect(() => {
    const abort = new AbortController();
    setError(false);
    void acquireWakeLock();
    void (async () => {
      try {
        const analysis: GameAnalysis | null = await analyzeGame(
          engine,
          {
            startFen: game.startFen,
            sans: game.sans,
            playerColor: game.playerColor,
            opponentElo: game.opponentElo,
            playerScore: SCORE[game.outcome],
            presetPlies: game.presetPlies,
          },
          { depth: analysisDepth(), signal: abort.signal, onProgress: (done, total) => setProgress({ done, total }) },
        );
        if (abort.signal.aborted) return;
        if (!analysis) {
          setError(true);
          return;
        }
        await storeCards(cardsFromAnalysis(game, analysis));
        await db.games.update(game.id, { analysis, reviewStatus: analysis.critical.length ? 'blind' : 'done', updatedAt: Date.now() });
      } catch {
        if (!abort.signal.aborted) setError(true);
      }
    })();
    return () => {
      abort.abort();
      void releaseWakeLock();
    };
  }, [game, attempt]);

  const share = progress.done / Math.max(1, progress.total);
  return (
    <div className="mx-auto max-w-md p-4 pt-8 text-center">
      <MiniBoard fen={fens.current} orientation={sideOf(game.playerColor)} className="mx-auto w-56 opacity-80" />
      {error ? (
        <>
          <h1 className="mt-5 text-xl font-extrabold">توقف التحليل</h1>
          <p className="mb-4 text-soft">لم يستجب المحرك على هذا الجهاز. أغلق التطبيقات المفتوحة ثم حاول مرة أخرى.</p>
          <Button variant="primary" icon={RotateCcw} onClick={() => setAttempt((a) => a + 1)}>
            إعادة التحليل
          </Button>
        </>
      ) : (
        <>
          <h1 className="mt-5 text-xl font-extrabold">أحلل المباراة</h1>
          <p className="mb-5 text-soft">بعدها ستصحّح أهم لحظاتها بنفسك قبل أن ترى رأي المحرك.</p>
          <ProgressBar value={share} />
          <p className="num mt-2 text-sm text-mute">
            {progress.done} من {progress.total} وضعًا
          </p>
        </>
      )}
    </div>
  );
}
