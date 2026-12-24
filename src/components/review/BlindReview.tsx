import { Chess } from 'chess.js';
import { ArrowLeft, Brain, CircleCheck, CircleX, Eye, EyeOff, Lock } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow, type BoardMove, type ChessBoardHandle, type PenColor, type SquareMark } from '@/components/board/ChessBoard';
import { EvalBar } from '@/components/board/EvalBar';
import { PenTools } from '@/components/board/PenTools';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Chip, cx } from '@/components/ui';
import { countMoves, ltr } from '@/coach/arabic';
import type { GameRecord } from '@/db/dojoDb';
import { winPct } from '@/engine/evaluation';
import { acceptableMoves, type GameAnalysis } from '@/engine/gameAnalyzer';
import { engine } from '@/engine/stockfishService';
import { fenAfter, moveNumberAt, pvToSan, sideOf, toUci, uciToSan } from '@/lib/chessUtils';
import { haptic } from '@/lib/deviceUtils';
import { explainMove } from '@/lib/mistakes';
import { playSound } from '@/lib/soundManager';

/**
 * Phase A: the engine stays hidden while the player finds a better move in each critical
 * moment. Two tries, with a conceptual hint in between.
 */
export function BlindReview({ game, analysis, onDone }: { game: GameRecord; analysis: GameAnalysis; onDone: () => void }) {
  const board = useRef<ChessBoardHandle>(null);
  const moments = useMemo(() => analysis.critical.map((ply) => analysis.moves[ply - 1]).filter(Boolean), [analysis]);
  const [index, setIndex] = useState(0);
  const [tries, setTries] = useState(0);
  const [found, setFound] = useState(0);
  const [verdict, setVerdict] = useState<'right' | 'revealed' | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [flash, setFlash] = useState<Record<string, SquareMark>>({});
  const [pen, setPen] = useState<PenColor | null>(null);
  const searchAbort = useRef<AbortController | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearPending = () => {
    searchAbort.current?.abort();
    searchAbort.current = null;
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  };

  useEffect(() => clearPending, []);

  const move = moments[index];
  const side = sideOf(game.playerColor);
  const why = useMemo(() => (move ? explainMove(move) : null), [move]);

  useEffect(() => {
    if (moments.length === 0) onDone();
  }, [moments.length, onDone]);

  if (!move || !why) return null;

  const previous = analysis.moves[move.ply - 2];
  const number = moveNumberAt(analysis.startFen, move.ply);
  const revealed = verdict !== null;

  const reveal = (kind: 'right' | 'revealed', uci: string | null) => {
    setVerdict(kind);
    setAnswer(uci);
    setNote(null);
    if (kind === 'right') setFound((f) => f + 1);
  };

  const onMove = (m: BoardMove) => {
    const uci = toUci(m);
    clearPending();
    const abort = new AbortController();
    searchAbort.current = abort;
    void (async () => {
      setBusy(true);
      let ok = uci === move.bestUci || acceptableMoves(move).includes(uci);
      const same = uci === move.uci;
      try {
        if (!ok && !same && !move.lines.some((l) => l.pv[0] === uci)) {
          // Not among the stored lines: check terminal mate/draw first, then ask the engine.
          const after = fenAfter(move.fen, uci);
          if (after) {
            const afterChess = new Chess(after);
            if (afterChess.isCheckmate()) {
              ok = true;
            } else if (afterChess.isDraw()) {
              ok = move.winBefore - 50 <= 3;
            } else {
              const result = await engine.search({ fen: after, depth: 12, movetime: 1500, signal: abort.signal });
              if (abort.signal.aborted) return;
              const line = result.lines[0];
              ok = line ? move.winBefore - (100 - winPct(line)) <= 3 : false;
            }
          }
        }
      } catch {
        if (abort.signal.aborted) return;
        ok = false;
      } finally {
        if (!abort.signal.aborted) setBusy(false);
      }
      if (abort.signal.aborted) return;
      if (ok) {
        playSound('puzzleCorrect');
        haptic('success');
        setFlash({ [m.to]: 'good' });
        reveal('right', uci);
        return;
      }
      playSound('puzzleWrong');
      haptic('error');
      setFlash({ [m.to]: 'bad' });
      timers.current.push(
        setTimeout(() => {
          setFlash({});
          board.current?.reset();
        }, 450),
      );
      if (tries + 1 >= 2) {
        setTries(2);
        timers.current.push(setTimeout(() => reveal('revealed', null), 500));
      } else {
        setTries(1);
        setNote(same ? 'هذه نفس نقلة المباراة. ابحث عن فكرة مختلفة.' : null);
      }
    })();
  };

  const next = () => {
    clearPending();
    if (index + 1 >= moments.length) {
      playSound('gameEnd');
      onDone();
      return;
    }
    setIndex(index + 1);
    setTries(0);
    setVerdict(null);
    setAnswer(null);
    setFlash({});
    setNote(null);
    board.current?.clearDrawings();
  };

  const shownUci = answer ?? move.bestUci;
  const fen = revealed ? (fenAfter(move.fen, shownUci) ?? move.fen) : move.fen;
  const pv = move.lines[0]?.pv ?? [move.bestUci];
  const arrows: BoardArrow[] = revealed
    ? [
        { from: shownUci.slice(0, 2), to: shownUci.slice(2, 4), color: 'green' },
        ...(shownUci === pv[0]
          ? pv.slice(1, 3).map((u, i): BoardArrow => ({ from: u.slice(0, 2), to: u.slice(2, 4), color: i === 0 ? 'grey' : 'blue' }))
          : []),
      ]
    : [];
  const line = pvToSan(move.fen, pv, 6);

  return (
    <BoardLayout
      evalBar={<EvalBar value={revealed ? move.evalBefore : null} orientation={side} layout="vertical" hidden={!revealed} />}
      evalStrip={<EvalBar value={revealed ? move.evalBefore : null} orientation={side} layout="horizontal" hidden={!revealed} />}
      top={
        <div className="flex h-11 items-center gap-2">
          <Chip tone={revealed ? 'brand' : 'gold'}>
            {revealed ? <Eye size={14} aria-hidden /> : <EyeOff size={14} aria-hidden />} {revealed ? 'رأي المحرك' : 'المحرك مخفي'}
          </Chip>
          <span className="flex-1 text-center font-bold">
            اللحظة <span className="num">{index + 1}</span> من <span className="num">{moments.length}</span>
          </span>
          <span className="flex gap-1.5" aria-hidden>
            {moments.map((_, i) => (
              <span key={i} className={cx('h-2 w-6 rounded-full', i < index || (i === index && revealed) ? 'bg-brand' : i === index ? 'bg-gold' : 'bg-white/15')} />
            ))}
          </span>
        </div>
      }
      board={
        <ChessBoard
          ref={board}
          fen={fen}
          orientation={side}
          lastMove={revealed ? ([shownUci.slice(0, 2), shownUci.slice(2, 4)] as const) : previous ? ([previous.uci.slice(0, 2), previous.uci.slice(2, 4)] as const) : null}
          movable={!revealed && !busy && Object.keys(flash).length === 0 ? side : null}
          onMove={onMove}
          marks={flash}
          arrows={arrows}
          pen={pen}
        />
      }
      toolbar={<PenTools pen={pen} onChange={setPen} onClear={() => board.current?.clearDrawings()} />}
      side={
        <section className="card overflow-clip">
          <div className={cx('flex items-start gap-3 p-4', verdict === 'right' && 'bg-brand/14', verdict === 'revealed' && 'bg-danger/14')}>
            <span className={cx('grid size-11 shrink-0 place-items-center rounded-full', verdict === 'revealed' ? 'bg-danger' : 'bg-brand')}>
              {verdict === 'right' ? <CircleCheck size={26} aria-hidden /> : verdict === 'revealed' ? <CircleX size={26} aria-hidden /> : <Brain size={26} aria-hidden />}
            </span>
            <div className="min-w-0 flex-1" aria-live="polite">
              <h2 className="text-sm font-bold text-mute">
                {revealed ? why.title : 'صحّحها بعقلك'} · نقلة <span className="num">{number}</span>
              </h2>
              <p className="leading-relaxed font-semibold">
                {verdict === 'right' ? (
                  <CoachText text={answer === move.bestUci ? `ممتاز! ${ltr(move.bestSan)} هي النقلة الأقوى.` : `فكرة ممتازة! ${ltr(uciToSan(move.fen, answer!))} بنفس قوة نقلة المحرك تقريبًا.`} />
                ) : verdict === 'revealed' ? (
                  <CoachText text={`النقلة الأفضل كانت ${ltr(move.bestSan)}.`} />
                ) : busy ? (
                  'لحظة، أقارن فكرتك…'
                ) : (
                  <CoachText text={`في المباراة لعبت ${ltr(move.san)} وضاع جزء كبير من فرصك. ما النقلة الأفضل هنا؟`} />
                )}
              </p>
            </div>
          </div>

          {!revealed && (
            <div className="space-y-2.5 border-t border-white/6 p-4">
              {note && <p className="text-sm text-soft">{note}</p>}
              {tries === 1 && (
                <p className="animate-rise rounded-lg bg-gold/15 px-3 py-2 text-[15px] font-semibold">
                  <span className="text-gold">تلميح: </span>
                  {why.hint}
                </p>
              )}
              <p className="flex items-center gap-2 text-sm text-mute">
                <Lock size={15} aria-hidden />
                {tries === 0 ? 'عندك محاولتان. رأي المحرك يظهر بعدهما.' : 'محاولة أخيرة قبل كشف الحل.'}
              </p>
              <Button
                variant="ghost"
                size="sm"
                block
                onClick={() => {
                  clearPending();
                  onDone();
                }}
              >
                تخطي إلى التحليل الكامل
              </Button>
            </div>
          )}

          {revealed && (
            <div className="space-y-3 border-t border-white/6 p-4">
              <p className="text-[15px] leading-relaxed">
                <CoachText text={why.text} />
              </p>
              <p dir="ltr" className="rounded-lg bg-black/25 px-3 py-2 text-sm" data-selectable>
                {line.map((s, i) => (
                  <span key={i} className={cx('san me-2', i % 2 === 0 ? 'text-ink' : 'text-mute')}>
                    {s}
                  </span>
                ))}
              </p>
              <div className="sticky-foot sticky bottom-0 z-10 -mx-4 bg-card px-4 pt-1 pb-3 lg:static lg:pb-1">
                <Button variant="primary" size="lg" block icon={ArrowLeft} onClick={next}>
                  {index + 1 >= moments.length ? 'افتح التحليل الكامل' : 'اللحظة التالية'}
                </Button>
              </div>
              {index + 1 >= moments.length && (
                <p className="text-center text-sm text-mute">
                  وجدت الأفضل في {found} من {moments.length}. بحثك عن {countMoves(moments.length)} بنفسك أنفع من قراءة عشرين.
                </p>
              )}
            </div>
          )}
        </section>
      }
    />
  );
}
