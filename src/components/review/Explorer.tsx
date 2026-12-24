import { Chess } from 'chess.js';
import { Check, ChevronRight, Copy, FlipVertical2, Microscope, Play, Sparkles, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { BADGES, BadgeIcon } from '@/components/board/BadgeIcon';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow, type BoardMove, type ChessBoardHandle, type PenColor } from '@/components/board/ChessBoard';
import { EvalBar } from '@/components/board/EvalBar';
import { MoveList, MoveNav } from '@/components/board/MoveList';
import { PenTools } from '@/components/board/PenTools';
import { PlayerBar } from '@/components/board/PlayerBar';
import { CoachText } from '@/components/coach/CoachText';
import { Button, Card, cx, IconButton, Segmented } from '@/components/ui';
import { praiseFor } from '@/coach/offlineCoach';
import { askCoach, llmReady, type CoachRequest } from '@/coach/llmCoach';
import type { GameRecord } from '@/db/dojoDb';
import { formatScore, toWhite, type PositionEval } from '@/engine/evaluation';
import type { GameAnalysis, StoredLine } from '@/engine/gameAnalyzer';
import { engine } from '@/engine/stockfishService';
import { colorOf, fenAfter, moveUci, naturalEnd, numberedLine, pvToSan, sideOf, startMoveNumber, toUci, turnOf, type Side } from '@/lib/chessUtils';
import { useBoardKeys } from '@/lib/hooks';
import { explainMove } from '@/lib/mistakes';
import { useSettings } from '@/lib/settings';
import { playSound, soundForSan } from '@/lib/soundManager';
import { isTimeScramble } from '@/lib/timeControl';
import type { PlayPreset } from '@/pages/PlayPage';
import { EvalGraph } from './EvalGraph';
import { SummaryCard } from './SummaryCard';

type Tab = 'coach' | 'lines' | 'summary';

/** Phase B: the whole game with badges, engine lines, free exploration and "play from here". */
export function Explorer({ game, analysis, initialPly }: { game: GameRecord; analysis: GameAnalysis; initialPly?: number }) {
  const navigate = useNavigate();
  const settings = useSettings();
  const board = useRef<ChessBoardHandle>(null);
  const [ply, setPly] = useState(Math.max(0, Math.min(analysis.moves.length, initialPly ?? 0)));
  const [branch, setBranch] = useState<string[]>([]);
  const [orientation, setOrientation] = useState<Side>(sideOf(game.playerColor));
  const [tab, setTab] = useState<Tab>(initialPly ? 'coach' : 'summary');
  const [pen, setPen] = useState<PenColor | null>(null);
  const [copied, setCopied] = useState<'fen' | 'pgn' | null>(null);
  const [live, setLive] = useState<{ fen: string; lines: StoredLine[]; depth: number } | null>(null);

  const copyText = (kind: 'fen' | 'pgn', value: string) => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopied(kind);
      setTimeout(() => setCopied((c) => (c === kind ? null : c)), 1800);
    });
  };

  const total = analysis.moves.length;
  const baseFen = ply === 0 ? analysis.startFen : ply < total ? analysis.moves[ply].fen : analysis.finalFen;
  const branchFens = useMemo(() => {
    const fens = [baseFen];
    for (const uci of branch) {
      const next = fenAfter(fens[fens.length - 1], uci);
      if (!next) break;
      fens.push(next);
    }
    return fens;
  }, [baseFen, branch]);
  const fen = branchFens[branchFens.length - 1];
  const exploring = branch.length > 0;
  const current = ply > 0 ? analysis.moves[ply - 1] : null;

  const go = (next: number) => {
    const target = Math.max(0, Math.min(total, next));
    if (!exploring && target === ply) return;
    if (target > ply || exploring) {
      const m = analysis.moves[target - 1];
      if (m) playSound(soundForSan(m.san));
    }
    setBranch([]);
    setPly(target);
    // Stepping through the game is the moment the coach's comments are wanted.
    if (tab === 'summary' && target > 0) setTab('coach');
  };
  useBoardKeys({
    prev: () => (exploring ? setBranch((b) => b.slice(0, -1)) : go(ply - 1)),
    next: () => go(ply + 1),
    first: () => go(0),
    last: () => go(total),
    flip: () => setOrientation((o) => (o === 'white' ? 'black' : 'white')),
  });

  const branchEnd = useMemo(() => (exploring ? naturalEnd(new Chess(fen)) : null), [exploring, fen]);

  /* Engine for side lines the game never reached. */
  useEffect(() => {
    if (!exploring) {
      setLive(null);
      return;
    }
    if (branchEnd) {
      setLive({ fen, depth: 0, lines: [] });
      return;
    }
    const abort = new AbortController();
    void engine
      .search({
        fen,
        depth: 16,
        movetime: 6000,
        multiPV: 3,
        priority: 'live',
        signal: abort.signal,
        onLines: (lines, depth) => !abort.signal.aborted && depth >= 6 && setLive({ fen, depth, lines: lines.map((l) => ({ cp: l.cp, mate: l.mate, pv: l.pv.slice(0, 10) })) }),
      })
      .then((res) => {
        if (abort.signal.aborted || !res.lines.length) return;
        setLive({ fen, depth: res.depth, lines: res.lines.map((l) => ({ cp: l.cp, mate: l.mate, pv: l.pv.slice(0, 10) })) });
      });
    return () => abort.abort();
  }, [exploring, branchEnd, fen]);

  const currentLive = live?.fen === fen ? live : null;
  const lines: StoredLine[] = exploring ? (currentLive ? currentLive.lines : []) : ply < total ? analysis.moves[ply].lines : [];
  const value: PositionEval | null = exploring
    ? branchEnd === 'checkmate'
      ? { cp: null, mate: turnOf(fen) === 'w' ? -1 : 1, over: 'mate' }
      : branchEnd
        ? { cp: 0, mate: null, over: 'draw' }
        : lines[0]
          ? toWhite({ cp: lines[0].cp, mate: lines[0].mate }, turnOf(fen))
          : null
    : ply === 0
      ? (analysis.moves[0]?.evalBefore ?? null)
      : (current?.evalAfter ?? null);

  const lastMove = exploring ? ([branch[branch.length - 1].slice(0, 2), branch[branch.length - 1].slice(2, 4)] as const) : current ? ([current.uci.slice(0, 2), current.uci.slice(2, 4)] as const) : null;

  const why = useMemo(() => (current && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(current.badge) ? explainMove(current) : null), [current]);

  const arrows = useMemo<BoardArrow[]>(() => {
    if (exploring) return lines[0]?.pv[0] ? [{ from: lines[0].pv[0].slice(0, 2), to: lines[0].pv[0].slice(2, 4), color: 'green' }] : [];
    if (tab === 'lines')
      return lines
        .slice(0, 3)
        .filter((l) => Boolean(l.pv[0]))
        .map((l, i) => ({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: i === 0 ? 'green' : 'grey' }));
    // After a mistake, show what should have been played instead.
    if (why && current) return [{ from: current.bestUci.slice(0, 2), to: current.bestUci.slice(2, 4), color: 'green' }];
    return [];
  }, [exploring, lines, tab, why, current]);

  const onMove = (m: BoardMove) => {
    const uci = toUci(m);
    const played = moveUci(new Chess(fen), uci);
    if (!played) return board.current?.reset();
    playSound(soundForSan(played.san));
    if (!exploring && ply < total && analysis.moves[ply].uci === uci) setPly(ply + 1);
    else setBranch((b) => [...b, uci]);
  };

  const playFromHere = () => {
    const preset: PlayPreset = { kind: 'position', title: 'أكمل من هذا الوضع', playerColor: colorOf(orientation), startFen: fen, fullStrength: true };
    navigate('/play', { state: { preset } });
  };

  const names = { w: game.white, b: game.black };
  const elo = { w: game.playerColor === 'w' ? game.playerElo : game.opponentElo, b: game.playerColor === 'b' ? game.playerElo : game.opponentElo };
  const bar = (color: 'w' | 'b') => <PlayerBar name={names[color]} rating={elo[color]} color={color} fen={fen} mine={color === game.playerColor} isBot={game.source !== 'import' && color !== game.playerColor} />;
  const bottomColor = colorOf(orientation);

  return (
    <BoardLayout
      top={bar(bottomColor === 'w' ? 'b' : 'w')}
      bottom={bar(bottomColor)}
      evalBar={<EvalBar value={value} orientation={orientation} layout="vertical" />}
      evalStrip={<EvalBar value={value} orientation={orientation} layout="horizontal" />}
      board={
        <ChessBoard
          ref={board}
          fen={fen}
          orientation={orientation}
          lastMove={lastMove}
          movable="turn"
          onMove={onMove}
          arrows={arrows}
          badge={!exploring && current ? { square: current.uci.slice(2, 4), badge: current.badge } : null}
          pen={pen}
        />
      }
      toolbar={
        <div className="flex flex-wrap items-center justify-between">
          <div className="flex items-center">
            {!pen && <IconButton icon={FlipVertical2} label="قلب الرقعة (F)" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} />}
            <PenTools pen={pen} onChange={setPen} onClear={() => board.current?.clearDrawings()} />
          </div>
          <MoveNav current={ply} total={total} onSelect={go} compact={Boolean(pen)} />
        </div>
      }
      side={
        <div className="flex flex-col gap-3">
          <div className="order-3 space-y-1.5 lg:order-none">
            <div className="flex items-center gap-1">
              <IconButton icon={ChevronRight} label="كل المباريات" onClick={() => navigate('/review')} className="-ms-2" />
              <div className="min-w-0 flex-1">
                <h1 className="truncate leading-tight font-extrabold">{analysis.opening?.ar ?? 'مراجعة المباراة'}</h1>
                {analysis.opening && (
                  <p dir="ltr" className="truncate text-end text-xs text-mute">
                    {analysis.opening.eco} · {analysis.opening.en}
                  </p>
                )}
              </div>
              <Button size="sm" icon={Play} onClick={playFromHere}>
                العب من هنا
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <Button size="sm" variant="ghost" icon={Microscope} title="افتح الوضع في رقعة التحليل الحرة" onClick={() => navigate(`/analysis?fen=${encodeURIComponent(fen)}`)}>
                تحليل حر
              </Button>
              <Button size="sm" variant="ghost" icon={copied === 'fen' ? Check : Copy} title="نسخ FEN للوضع الحالي" onClick={() => copyText('fen', fen)}>
                {copied === 'fen' ? 'تم نسخ FEN' : 'نسخ FEN'}
              </Button>
              {game.pgn && (
                <Button size="sm" variant="ghost" icon={copied === 'pgn' ? Check : Copy} title="نسخ PGN للمباراة" onClick={() => copyText('pgn', game.pgn)}>
                  {copied === 'pgn' ? 'تم نسخ PGN' : 'نسخ PGN'}
                </Button>
              )}
            </div>
          </div>

          <div className="order-2 lg:order-none">
            <EvalGraph analysis={analysis} current={ply} onSelect={go} />
          </div>

          <Segmented
            label="قسم المراجعة"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'summary', label: 'الملخص' },
              { value: 'coach', label: 'المدرب' },
              { value: 'lines', label: 'خطوط المحرك' },
            ]}
          />

          {exploring && (
            <div className="flex items-center gap-2 rounded-xl bg-gold/14 px-3 py-2">
              <p dir="ltr" className="min-w-0 flex-1 truncate text-sm font-bold">
                {numberedLine(baseFen, pvToSan(baseFen, branch, 40))}
              </p>
              <Button size="sm" icon={Undo2} onClick={() => setBranch([])}>
                للمباراة
              </Button>
            </div>
          )}

          {tab === 'summary' && <SummaryCard analysis={analysis} player={game.playerColor} />}

          {tab === 'coach' && (
            <Card>
              {current && !exploring ? (
                <>
                  <div className="mb-2 flex items-center gap-2">
                    <BadgeIcon badge={current.badge} className="size-7" />
                    <bdi dir="ltr" className="san text-lg">
                      {current.san}
                    </bdi>
                    <span className="font-bold" style={{ color: BADGES[current.badge].color }}>
                      {BADGES[current.badge].name}
                    </span>
                    <span className="num ltr ms-auto text-sm text-mute">{formatScore(current.evalAfter)}</span>
                  </div>
                  {why && current.color !== game.playerColor && <p className="text-sm text-mute">نقلة خصمك، والشرح من جهته هو:</p>}
                  {why && current.color === game.playerColor && isTimeScramble(game, current.ply) && (
                    <p className="mb-2 rounded-lg bg-gold/14 px-2.5 py-1.5 text-xs font-semibold text-gold">
                      ضغط وقت: حدث هذا الخطأ في وقت ضيّق (مباراة سريعة)، لذلك استبعده المدرب من بنك أخطائك حتى لا يشوّش تقييم مستواك الحقيقي.
                    </p>
                  )}
                  <p className="text-[15px] leading-relaxed">{why ? <CoachText text={why.text} /> : praiseFor(current.badge)}</p>
                  <MasterComment
                    key={current.ply}
                    request={{
                      fen: current.fen,
                      side: current.color === 'w' ? 'white' : 'black',
                      played: current.san,
                      best: current.bestSan,
                      bestLine: pvToSan(current.fen, current.lines[0]?.pv ?? [], 8),
                      replyLine: current.reply ? pvToSan(fenAfter(current.fen, current.uci) ?? current.fen, current.reply.pv, 6) : [],
                      evalBefore: formatScore(current.evalBefore),
                      evalAfter: formatScore(current.evalAfter),
                      motif: why?.motif ?? null,
                      explanation: why?.text ?? praiseFor(current.badge),
                      playerElo: game.playerElo ?? null,
                      isPlayer: current.color === game.playerColor,
                    }}
                    enabled={llmReady(settings)}
                  />
                </>
              ) : (
                <p className="text-soft">{exploring ? 'أنت تجرّب خطًا جديدًا. حرّك القطع بحرية، والمحرك يرد عليك في «خطوط المحرك».' : 'اختر نقلة من القائمة أو تحرّك بالأسهم.'}</p>
              )}
            </Card>
          )}

          {tab === 'lines' && (
            <Card>
              {branchEnd ? (
                <p className="text-sm font-semibold">{branchEnd === 'checkmate' ? `كش مات. فاز ${turnOf(fen) === 'w' ? 'الأسود' : 'الأبيض'}.` : 'انتهى الوضع بالتعادل.'}</p>
              ) : (
                lines.length === 0 && <p className="text-soft">{exploring ? 'المحرك يحسب…' : 'لا توجد خطوط لهذا الوضع.'}</p>
              )}
              <ul className="space-y-1.5">
                {lines.map((l, i) => {
                  const score = toWhite({ cp: l.cp, mate: l.mate }, turnOf(fen));
                  return (
                    <li key={i}>
                      <button type="button" dir="ltr" onClick={() => l.pv[0] && setBranch((b) => [...b, l.pv[0]])} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-white/6">
                        <span className={cx('num w-14 shrink-0 rounded px-1.5 py-0.5 text-center text-sm font-extrabold', (score.mate ?? score.cp ?? 0) >= 0 ? 'bg-[#f4f3f1] text-[#302e2b]' : 'bg-[#4a4743] text-white')}>{formatScore(score)}</span>
                        <span className="truncate text-sm">{numberedLine(fen, pvToSan(fen, l.pv, 8))}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-mute">
                العمق <span className="num">{exploring ? (currentLive?.depth ?? 0) : analysis.depth}</span>. اضغط على خط لتجربته.
              </p>
            </Card>
          )}

          <section className="card order-1 lg:order-none">
            <MoveList
              moves={analysis.moves}
              current={exploring ? -1 : ply}
              onSelect={go}
              firstPly={turnOf(analysis.startFen) === 'b' ? 2 : 1}
              firstMoveNumber={startMoveNumber(analysis.startFen)}
              className="lg:h-[min(30dvh,18rem)]"
            />
          </section>
        </div>
      }
    />
  );
}

/** Optional commentary from the language model chosen in Settings. */
function MasterComment({ request, enabled }: { request: CoachRequest; enabled: boolean }) {
  const [state, setState] = useState<{ status: 'idle' | 'busy' | 'done' | 'error'; text: string }>({ status: 'idle', text: '' });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  if (!enabled) return null;

  const ask = () => {
    abort.current = new AbortController();
    setState({ status: 'busy', text: '' });
    askCoach(request, abort.current.signal)
      .then((text) => setState({ status: 'done', text }))
      .catch((e: unknown) => {
        if (abort.current?.signal.aborted) return;
        setState({ status: 'error', text: e instanceof Error ? e.message : 'تعذر الوصول إلى المدرب الذكي.' });
      });
  };

  return (
    <div className="mt-3 border-t border-white/8 pt-3">
      {state.status === 'done' ? (
        <p className="leading-relaxed" data-selectable>
          <CoachText text={state.text} />
        </p>
      ) : (
        <>
          <Button size="sm" icon={Sparkles} disabled={state.status === 'busy'} onClick={ask}>
            {state.status === 'busy' ? 'الأستاذ يفكر…' : 'تعليق الأستاذ'}
          </Button>
          {state.status === 'error' && <p className="mt-2 text-sm text-danger-hi">{state.text}</p>}
        </>
      )}
    </div>
  );
}
