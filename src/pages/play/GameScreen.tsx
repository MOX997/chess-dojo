import { Flag, FlipVertical2, GraduationCap, Handshake, Sparkles, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow, type BoardMove, type ChessBoardHandle, type PenColor, type SquareMark } from '@/components/board/ChessBoard';
import { EvalBar } from '@/components/board/EvalBar';
import { MoveList, MoveNav } from '@/components/board/MoveList';
import { PenTools } from '@/components/board/PenTools';
import { PlayerBar } from '@/components/board/PlayerBar';
import { CoachPanel, CoachSheet, type CoachMessage } from '@/components/coach/CoachPanel';
import { CoachText } from '@/components/coach/CoachText';
import { useImmersive } from '@/components/layout/shellStore';
import { Button, IconButton, Modal } from '@/components/ui';
import type { GameRecord } from '@/db/dojoDb';
import { fenAfter, sideOf, START_FEN, startMoveNumber, toUci, turnOf, type Side } from '@/lib/chessUtils';
import { useBoardKeys } from '@/lib/hooks';
import { useProfile } from '@/lib/settings';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { useGame, type GameConfig, type GameEndState, type ResumeData } from './useGame';

interface Props {
  config: GameConfig;
  resume: ResumeData | null;
  onFinish: (record: Omit<GameRecord, 'updatedAt'>, end: GameEndState) => void;
  /** Extra card in the side panel, e.g. an endgame guide. */
  extra?: React.ReactNode;
}

export function GameScreen({ config, resume, onFinish, extra }: Props) {
  const profile = useProfile();
  const desktop = useIsDesktop();
  const game = useGame(config, resume, onFinish);
  const board = useRef<ChessBoardHandle>(null);
  const mySide = sideOf(config.playerColor);
  const [orientation, setOrientation] = useState<Side>(mySide);
  const [browsePly, setBrowsePly] = useState<number | null>(null);
  const [pen, setPen] = useState<PenColor | null>(null);
  const [confirm, setConfirm] = useState<'resign' | null>(null);
  const [sheet, setSheet] = useState(false);
  const [hintArrows, setHintArrows] = useState<BoardArrow[]>([]);
  const total = game.history.length;
  const over = Boolean(game.end);
  const coached = config.hints || config.guard;

  useImmersive(!over);

  // Jump back to the live position whenever a new move is made while browsing history.
  useEffect(() => {
    setBrowsePly(null);
    setHintArrows([]);
  }, [total]);

  const viewPly = browsePly === null ? total : Math.min(browsePly, total);
  const atLive = browsePly === null || viewPly >= total;
  const shown = viewPly === 0 ? null : game.history[viewPly - 1];
  const fen = atLive ? game.fen : shown ? shown.after : (game.history[0]?.before ?? game.fen);
  const pending = atLive ? game.guard?.move : undefined;
  const shownFen = pending ? (fenAfter(fen, toUci(pending)) ?? fen) : fen;
  const lastMove = pending ? ([pending.from, pending.to] as const) : shown ? ([shown.from, shown.to] as const) : null;
  const myTurn = !over && turnOf(game.fen) === config.playerColor;

  const go = (ply: number) => {
    const clamped = Math.max(0, Math.min(total, ply));
    setBrowsePly(clamped >= total ? null : clamped);
  };
  useBoardKeys({
    prev: () => go(viewPly - 1),
    next: () => go(viewPly + 1),
    first: () => go(0),
    last: () => go(total),
    flip: () => setOrientation((o) => (o === 'white' ? 'black' : 'white')),
  });

  const onMove = (move: BoardMove, meta: { premove: boolean }) => {
    void game.play(move, meta).then((status) => {
      if (status === 'rejected') board.current?.reset();
    });
  };

  useEffect(() => {
    if (game.guard && !desktop) setSheet(true);
  }, [game.guard, desktop]);

  const message = useMemo<CoachMessage | null>(() => {
    if (game.checking) return { tone: 'info', text: 'لحظة، أفحص النقلة…' };
    if (game.guard) return { tone: 'warn', text: game.guard.message };
    if (game.notice) return { tone: 'info', text: game.notice };
    return null;
  }, [game.checking, game.guard, game.notice]);

  const marks = useMemo<Record<string, SquareMark> | undefined>(
    () => (game.guard?.square ? { [game.guard.square]: 'bad' } : undefined),
    [game.guard],
  );

  const closeGuard = (force: boolean) => {
    game.answerGuard(force);
    setSheet(false);
  };

  const coach = coached ? (
    <CoachPanel
      fen={game.fen}
      ply={total}
      myTurn={myTurn && atLive}
      line={game.live?.line ?? null}
      message={message}
      showHints={config.hints && !game.guard}
      onHint={(hints, step) => step === 3 && setHintArrows([{ from: hints.uci.slice(0, 2), to: hints.uci.slice(2, 4), color: 'green' }])}
      onTakeback={() => {
        board.current?.clearPremoves();
        game.takeback();
      }}
      canTakeback={game.canTakeback}
      actions={
        game.guard && (
          <>
            <Button variant="primary" size="sm" icon={Undo2} onClick={() => closeGuard(false)}>
              تراجع وحاول مجددًا
            </Button>
            <Button variant="soft" size="sm" onClick={() => closeGuard(true)}>
              العبها رغم ذلك
            </Button>
          </>
        )
      }
    />
  ) : null;

  const showCaptured = config.source !== 'endgame' && !config.hideCaptured;
  const botBar = (
    <PlayerBar
      name={config.botName}
      rating={config.botElo ?? 'كامل القوة'}
      color={config.playerColor === 'w' ? 'b' : 'w'}
      fen={fen}
      clock={game.clock}
      isBot
      thinking={game.thinking}
      captured={showCaptured}
    />
  );
  const myBar = <PlayerBar name={profile.name} rating={profile.rating} color={config.playerColor} fen={fen} clock={game.clock} mine nudge={game.nudge} captured={showCaptured} />;
  const flipped = orientation !== mySide;
  const firstPly = turnOf(config.startFen ?? START_FEN) === 'b' ? 2 : 1;
  const firstMoveNumber = startMoveNumber(config.startFen);

  // While drawing, only the drawing tools are shown, so everything stays on one row.
  const actions = pen ? (
    <PenTools pen={pen} onChange={setPen} onClear={() => board.current?.clearDrawings()} />
  ) : (
    <div className="flex items-center justify-center gap-0.5">
      {!over && <IconButton icon={Flag} label="انسحاب" onClick={() => setConfirm('resign')} />}
      {!over && config.source !== 'endgame' && <IconButton icon={Handshake} label="عرض تعادل" disabled={game.thinking || game.checking} onClick={() => void game.offerDraw()} />}
      <IconButton icon={FlipVertical2} label="قلب الرقعة (F)" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} />
      <PenTools pen={pen} onChange={setPen} onClear={() => board.current?.clearDrawings()} />
    </div>
  );

  const goalBox = config.goalCard ? (
    <section className="card border border-brand/25 bg-brand/8 p-3.5">
      <div className="flex items-center gap-1.5 text-xs font-extrabold text-brand-hi">
        <Sparkles size={14} aria-hidden />
        <span>{config.goalCard.badge} — هدفك في هذا الموقف</span>
      </div>
      <h3 className="mt-1 text-sm font-extrabold text-ink">
        <CoachText text={config.goalCard.title} />
      </h3>
      <ul className="mt-2 space-y-1 text-xs leading-relaxed text-soft">
        {config.goalCard.goals.map((g, i) => (
          <li key={i} className="flex items-start gap-1.5">
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
            <span>
              <CoachText text={g} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  ) : null;

  return (
    <div className={over ? '' : 'pt-safe lg:pt-0'}>
      <BoardLayout
        top={flipped ? myBar : botBar}
        bottom={flipped ? botBar : myBar}
        evalBar={config.evalBar ? <EvalBar value={game.lastEval} orientation={orientation} layout="vertical" /> : undefined}
        evalStrip={config.evalBar ? <EvalBar value={game.lastEval} orientation={orientation} layout="horizontal" /> : undefined}
        board={
          <ChessBoard
            ref={board}
            fen={shownFen}
            orientation={orientation}
            lastMove={lastMove}
            movable={!over && atLive && !game.guard && !game.checking ? mySide : null}
            premoves={config.premoves && !over && atLive}
            onMove={onMove}
            arrows={hintArrows}
            marks={marks}
            pen={pen}
          />
        }
        toolbar={
          <div className="flex items-center justify-between lg:hidden">
            {actions}
            <MoveNav current={viewPly} total={total} onSelect={go} compact />
          </div>
        }
        below={
          !desktop ? (
            <div className="w-(--board) border-t border-white/6">
              {goalBox && <div className="mx-3 mt-2">{goalBox}</div>}
              {game.notice && (
                <div className="mx-3 mt-2 flex items-center gap-2 rounded-xl bg-gold/16 px-3 py-2 text-sm font-semibold" role="status">
                  <span className="min-w-0 flex-1">{game.notice}</span>
                  <IconButton icon={X} label="إغلاق الإشعار" size={16} className="size-8!" onClick={game.clearNotice} />
                </div>
              )}
              <MoveList moves={game.history} current={viewPly} onSelect={go} firstPly={firstPly} firstMoveNumber={firstMoveNumber} />
              {coached && !over && (
                <button type="button" onClick={() => setSheet(true)} className="mx-3 mt-2 flex w-[calc(100%-1.5rem)] items-center gap-3 rounded-xl bg-card px-3 py-2.5 text-start">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand">
                    <GraduationCap size={24} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 text-sm leading-snug font-semibold">
                    {game.checking ? 'لحظة، أفحص النقلة…' : myTurn ? 'دورك. افحص الكشات والأخذات أولًا.' : 'فكّر في أقوى رد عند الخصم.'}
                  </span>
                  <span className="shrink-0 rounded-lg bg-raised px-3 py-1.5 text-sm font-bold">المدرب</span>
                </button>
              )}
            </div>
          ) : undefined
        }
        side={
          <div className="flex flex-col gap-4">
            {extra}
            {desktop && goalBox}
            {desktop && coach}
            {desktop && !coached && message && <p className="rounded-xl bg-card px-4 py-3 text-sm font-semibold">{message.text}</p>}
            {desktop && (
              <section className="card flex flex-col">
                <h2 className="border-b border-white/6 px-4 py-2.5 font-bold">{config.title ?? 'المباراة'}</h2>
                <MoveList moves={game.history} current={viewPly} onSelect={go} firstPly={firstPly} firstMoveNumber={firstMoveNumber} className="h-[min(38dvh,24rem)]" />
                <div className="space-y-1 border-t border-white/6 p-2">
                  <MoveNav current={viewPly} total={total} onSelect={go} />
                  {actions}
                </div>
              </section>
            )}
          </div>
        }
      />

      <CoachSheet open={sheet && coached && !over && !desktop} onClose={() => (game.guard ? closeGuard(false) : setSheet(false))}>
        {coach}
      </CoachSheet>

      <Modal open={confirm === 'resign'} onClose={() => setConfirm(null)} title="تأكيد الانسحاب">
        <p className="mb-4 text-soft">ستُحسب المباراة خسارة. كثير من المباريات الصعبة تُنقَذ بالدفاع الجيد.</p>
        <div className="flex gap-2">
          <Button variant="primary" block onClick={() => setConfirm(null)}>
            أواصل اللعب
          </Button>
          <Button
            variant="danger"
            block
            onClick={() => {
              setConfirm(null);
              game.resign();
            }}
          >
            انسحب
          </Button>
        </div>
      </Modal>
    </div>
  );
}
