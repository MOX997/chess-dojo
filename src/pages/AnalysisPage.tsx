import { Chess } from 'chess.js';
import { Bot, Check, Copy, Cpu, FlipVertical2, Microscope, Play, RotateCcw, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { BoardLayout } from '@/components/board/BoardLayout';
import { ChessBoard, type BoardArrow, type BoardMove, type ChessBoardHandle, type PenColor } from '@/components/board/ChessBoard';
import { EvalBar } from '@/components/board/EvalBar';
import { MoveList, MoveNav } from '@/components/board/MoveList';
import { PenTools } from '@/components/board/PenTools';
import { Button, Card, cx, IconButton, Modal, Toggle } from '@/components/ui';
import { formatScore, toWhite, type PositionEval } from '@/engine/evaluation';
import type { StoredLine } from '@/engine/gameAnalyzer';
import { engine, warmUpEngine } from '@/engine/stockfishService';
import { colorOf, moveUci, naturalEnd, numberedLine, pvToSan, START_FEN, startMoveNumber, toUci, turnOf, type Side } from '@/lib/chessUtils';
import { useBoardKeys } from '@/lib/hooks';
import { playSound, soundForSan } from '@/lib/soundManager';
import type { PlayPreset } from './PlayPage';

function validFen(raw: string | null): string {
  if (!raw) return START_FEN;
  try {
    return new Chess(raw.trim()).fen();
  } catch {
    return START_FEN;
  }
}

export default function AnalysisPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const board = useRef<ChessBoardHandle>(null);

  const fenParam = params.get('fen');
  const [startFen, setStartFen] = useState<string>(() => validFen(fenParam));
  const [ucis, setUcis] = useState<string[]>([]);
  const [ply, setPly] = useState(0);
  const [orientation, setOrientation] = useState<Side>('white');
  const [engineOn, setEngineOn] = useState(true);
  const [showArrows, setShowArrows] = useState(true);
  const [pen, setPen] = useState<PenColor | null>(null);
  const [live, setLive] = useState<{ fen: string; depth: number; lines: StoredLine[] } | null>(null);
  const [copied, setCopied] = useState<'fen' | 'pgn' | null>(null);
  const [loadOpen, setLoadOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [inputError, setInputError] = useState('');

  useEffect(warmUpEngine, []);

  // Load a new ?fen= when navigating here from Review/Masters while already on /analysis.
  const lastFenParam = useRef(fenParam);
  useEffect(() => {
    if (fenParam === lastFenParam.current) return;
    lastFenParam.current = fenParam;
    if (!fenParam) return;
    setStartFen(validFen(fenParam));
    setUcis([]);
    setPly(0);
    board.current?.clearDrawings();
  }, [fenParam]);

  // Recompute positions, SANs & terminal end states cleanly from startFen + ucis (keeping repetition history).
  const lineData = useMemo(() => {
    const chess = new Chess(startFen);
    const fens = [chess.fen()];
    const ends = [naturalEnd(chess)];
    const moves: { from: string; to: string; san: string; uci: string }[] = [];
    for (const uci of ucis) {
      const m = moveUci(chess, uci);
      if (!m) break;
      moves.push({ from: m.from, to: m.to, san: m.san, uci });
      fens.push(chess.fen());
      ends.push(naturalEnd(chess));
    }
    return { fens, ends, moves, pgn: chess.pgn() };
  }, [startFen, ucis]);

  const total = lineData.moves.length;
  const currentPly = Math.min(ply, total);
  const fen = lineData.fens[currentPly];
  const end = lineData.ends[currentPly];
  const lastMove = currentPly > 0 ? ([lineData.moves[currentPly - 1].from, lineData.moves[currentPly - 1].to] as const) : null;

  useEffect(() => {
    if (!engineOn) {
      setLive(null);
      return;
    }
    if (end) {
      setLive({ fen, depth: 0, lines: [] });
      return;
    }
    const abort = new AbortController();
    void engine
      .search({
        fen,
        depth: 18,
        movetime: 6500,
        multiPV: 3,
        priority: 'live',
        signal: abort.signal,
        onLines: (lines, depth) =>
          !abort.signal.aborted &&
          depth >= 6 &&
          setLive({
            fen,
            depth,
            lines: lines.map((l) => ({ cp: l.cp, mate: l.mate, pv: l.pv.slice(0, 10) })),
          }),
      })
      .then((res) => {
        if (abort.signal.aborted || !res.lines.length) return;
        setLive({
          fen,
          depth: res.depth,
          lines: res.lines.map((l) => ({ cp: l.cp, mate: l.mate, pv: l.pv.slice(0, 10) })),
        });
      });
    return () => abort.abort();
  }, [engineOn, end, fen]);

  const go = (next: number) => {
    const target = Math.max(0, Math.min(total, next));
    if (target > currentPly && lineData.moves[target - 1]) playSound(soundForSan(lineData.moves[target - 1].san));
    setPly(target);
  };

  useBoardKeys({
    prev: () => go(currentPly - 1),
    next: () => go(currentPly + 1),
    first: () => go(0),
    last: () => go(total),
    flip: () => setOrientation((o) => (o === 'white' ? 'black' : 'white')),
  });

  const onMove = (m: BoardMove) => {
    const uci = toUci(m);
    const played = moveUci(new Chess(fen), uci);
    if (!played) return board.current?.reset();
    playSound(soundForSan(played.san));
    // If stepping back and playing a new move, branch from currentPly cleanly
    const prefix = ucis.slice(0, currentPly);
    if (currentPly < total && ucis[currentPly] === uci) {
      setPly(currentPly + 1);
    } else {
      setUcis([...prefix, uci]);
      setPly(prefix.length + 1);
    }
  };

  const currentLive = live?.fen === fen ? live : null;
  const lines = currentLive ? currentLive.lines : [];
  const evalValue: PositionEval | null =
    end === 'checkmate'
      ? { cp: null, mate: turnOf(fen) === 'w' ? -1 : 1, over: 'mate' }
      : end
        ? { cp: 0, mate: null, over: 'draw' }
        : lines[0]
          ? toWhite({ cp: lines[0].cp, mate: lines[0].mate }, turnOf(fen))
          : null;

  const arrows = useMemo<BoardArrow[]>(() => {
    if (!engineOn || !showArrows) return [];
    return lines
      .slice(0, 3)
      .filter((l) => l.pv[0])
      .map((l, i): BoardArrow => ({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: i === 0 ? 'green' : 'grey' }));
  }, [engineOn, showArrows, lines]);

  const copy = (kind: 'fen' | 'pgn', value: string) => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopied(kind);
      setTimeout(() => setCopied((c) => (c === kind ? null : c)), 1600);
    });
  };

  const applyInput = () => {
    const raw = inputText.trim();
    if (!raw) return;
    // Try FEN first
    try {
      const c = new Chess(raw);
      setStartFen(c.fen());
      setUcis([]);
      setPly(0);
      setInputError('');
      setLoadOpen(false);
      return;
    } catch {
      /* Try PGN next */
    }
    try {
      const c = new Chess();
      c.loadPgn(raw);
      const verbose = c.history({ verbose: true });
      const initial = c.header().FEN ? validFen(c.header().FEN) : START_FEN;
      setStartFen(initial);
      setUcis(verbose.map((m) => `${m.from}${m.to}${m.promotion ?? ''}`));
      setPly(verbose.length);
      setInputError('');
      setLoadOpen(false);
    } catch {
      setInputError('تعذر قراءة النص. أدخل FEN صحيحًا أو PGN كاملًا.');
    }
  };

  const resetBoard = () => {
    setStartFen(START_FEN);
    setUcis([]);
    setPly(0);
    board.current?.clearDrawings();
  };

  const launchPlay = (fullStrength: boolean) => {
    const preset: PlayPreset = {
      kind: 'position',
      title: fullStrength ? 'أكمل ضد Stockfish' : 'أكمل من هذا الوضع',
      playerColor: colorOf(orientation),
      startFen: fen,
      fullStrength,
      autoStart: true,
    };
    navigate('/play', { state: { preset } });
  };

  const firstPly = turnOf(startFen) === 'b' ? 2 : 1;
  const firstMoveNumber = startMoveNumber(startFen);

  const title = (
    <div className="flex items-center gap-2">
      <Microscope size={22} className="shrink-0 text-brand-hi" aria-hidden />
      <div className="min-w-0 flex-1">
        <h1 className="truncate leading-tight font-extrabold">رقعة التحليل الحرة</h1>
        <p className="truncate text-xs text-mute">تحليل Stockfish 19 حي بدون إنترنت (3 خطوط)</p>
      </div>
      <Button
        size="sm"
        icon={Upload}
        onClick={() => {
          setInputText(fen);
          setInputError('');
          setLoadOpen(true);
        }}
      >
        FEN / PGN
      </Button>
    </div>
  );

  return (
    <>
      <BoardLayout
        phoneTop={title}
        evalBar={engineOn ? <EvalBar value={evalValue} orientation={orientation} layout="vertical" /> : undefined}
        evalStrip={engineOn ? <EvalBar value={evalValue} orientation={orientation} layout="horizontal" /> : undefined}
        board={
          <ChessBoard
            ref={board}
            fen={fen}
            orientation={orientation}
            lastMove={lastMove}
            movable="turn"
            onMove={onMove}
            arrows={arrows}
            pen={pen}
          />
        }
        toolbar={
          <div className="flex flex-wrap items-center justify-between gap-1">
            <div className="flex items-center">
              {!pen && <IconButton icon={FlipVertical2} label="قلب الرقعة (F)" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} />}
              {!pen && <IconButton icon={RotateCcw} label="الوضع الابتدائي" onClick={resetBoard} />}
              <PenTools pen={pen} onChange={setPen} onClear={() => board.current?.clearDrawings()} />
            </div>
            <MoveNav current={currentPly} total={total} onSelect={go} compact={Boolean(pen)} />
          </div>
        }
        side={
          <div className="space-y-3">
            <div className="hidden lg:block">{title}</div>

            <Card>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-extrabold">
                  <Cpu size={18} className="text-brand-hi" aria-hidden />
                  خطوط Stockfish
                </span>
                <span className="num text-xs text-mute">{!engineOn ? 'متوقف' : end ? '' : currentLive?.depth ? `العمق ${currentLive.depth}` : 'يحسب…'}</span>
              </div>

              <div className="mb-2 flex flex-wrap gap-4 border-b border-white/8 pb-2">
                <Toggle checked={engineOn} onChange={setEngineOn} label="تفعيل المحرك" />
                {engineOn && <Toggle checked={showArrows} onChange={setShowArrows} label="أسهم أفضل النقلات" />}
              </div>

              {engineOn && (
                <ul className="space-y-1.5">
                  {end ? (
                    <li className="py-2 text-sm font-semibold">
                      {end === 'checkmate' ? `كش مات. فاز ${turnOf(fen) === 'w' ? 'الأسود' : 'الأبيض'}.` : end === 'stalemate' ? 'خنق: المباراة تعادل.' : 'المباراة تعادل.'}
                    </li>
                  ) : (
                    lines.length === 0 && <li className="py-2 text-sm text-mute">جارٍ حساب الخطوط…</li>
                  )}
                  {lines.map((l, i) => {
                    const score = toWhite({ cp: l.cp, mate: l.mate }, turnOf(fen));
                    return (
                      <li key={i}>
                        <button
                          type="button"
                          dir="ltr"
                          onClick={() => l.pv[0] && onMove({ from: l.pv[0].slice(0, 2) as BoardMove['from'], to: l.pv[0].slice(2, 4) as BoardMove['to'], promotion: (l.pv[0][4] as BoardMove['promotion']) || undefined })}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-white/6"
                        >
                          <span className={cx('num w-14 shrink-0 rounded px-1.5 py-0.5 text-center text-sm font-extrabold', (score.mate ?? score.cp ?? 0) >= 0 ? 'bg-[#f4f3f1] text-[#302e2b]' : 'bg-[#4a4743] text-white')}>
                            {formatScore(score)}
                          </span>
                          <span className="truncate text-sm">{numberedLine(fen, pvToSan(fen, l.pv, 8))}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card>
              <MoveList
                moves={lineData.moves}
                current={currentPly}
                onSelect={go}
                firstPly={firstPly}
                firstMoveNumber={firstMoveNumber}
                className="lg:max-h-48"
              />
              <div className="mt-3 flex flex-wrap gap-2 border-t border-white/8 pt-3">
                <Button size="sm" variant="primary" icon={Play} className="flex-1" disabled={end !== null} onClick={() => launchPlay(false)}>
                  العب ضد بوت
                </Button>
                <Button size="sm" icon={Bot} className="flex-1" disabled={end !== null} onClick={() => launchPlay(true)}>
                  ضد Stockfish
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                <Button size="sm" variant="ghost" icon={copied === 'fen' ? Check : Copy} onClick={() => copy('fen', fen)}>
                  {copied === 'fen' ? 'تم نسخ FEN' : 'نسخ FEN'}
                </Button>
                {total > 0 && (
                  <Button size="sm" variant="ghost" icon={copied === 'pgn' ? Check : Copy} onClick={() => copy('pgn', lineData.pgn)}>
                    {copied === 'pgn' ? 'تم نسخ PGN' : 'نسخ PGN'}
                  </Button>
                )}
              </div>
            </Card>
          </div>
        }
      />

      <Modal open={loadOpen} onClose={() => setLoadOpen(false)} title="تحميل وضع FEN أو مباراة PGN">
        <div className="space-y-3">
          <p className="text-sm text-soft">ألصق رمز FEN لأي موقف، أو نص PGN كامل لأي مباراة لتحليلها فورًا.</p>
          <textarea
            dir="ltr"
            rows={5}
            className="field font-mono text-xs"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
          />
          {inputError && <p className="text-sm font-semibold text-danger-hi">{inputError}</p>}
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" onClick={applyInput}>
              تحميل الوضع
            </Button>
            <Button
              onClick={() => {
                setInputText(START_FEN);
                setInputError('');
              }}
            >
              الوضع الابتدائي
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
