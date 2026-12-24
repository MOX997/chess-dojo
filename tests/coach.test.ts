import { describe, expect, it } from 'vitest';
import { plain } from '@/coach/arabic';
import { findTactic, materialGain } from '@/coach/motifs';
import { ccaScan, describeIdea, explainMistake, hasOpposition, hintsFor } from '@/coach/offlineCoach';

const cp = (value: number, ...pv: string[]) => ({ cp: value, mate: null, pv });
const mate = (value: number, ...pv: string[]) => ({ cp: null, mate: value, pv });

describe('tactic finder', () => {
  it.each([
    ['loose rook by knight', '4k3/8/8/8/2N5/8/3r4/4K3 w - - 0 1', cp(500, 'c4d2'), 'hangingPiece'],
    ['fork', 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', cp(500, 'b5c7', 'e8d7', 'c7a8'), 'fork'],
    ['loose rook', '8/8/8/8/k7/8/4K3/q6R b - - 0 1', cp(500, 'a1h1'), 'hangingPiece'],
    ['back rank', '6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', mate(1, 'e1e8'), 'backRankMate'],
    ['mate in one', '7k/8/6K1/8/8/8/8/1Q6 w - - 0 1', mate(1, 'b1b8'), 'mateIn1'],
  ])('%s: names it by what it does', (_, fen, line, motif) => {
    expect(findTactic(fen, line.pv, line.mate)?.motif).toBe(motif);
  });

  it('sees a skewer through the king', () => {
    const t = findTactic('q3k3/8/8/8/8/8/8/4K2R w - - 0 1', ['h1h8', 'e8d7', 'h8a8']);
    expect(t?.motif).toBe('skewer');
    expect(t?.targets.map((x) => x.type)).toEqual(['k', 'q']);
  });

  it('counts material only after the opponent has answered', () => {
    // The queen takes a defended pawn: a pawn up for a moment, a queen down in truth.
    const fen = '4k3/3p4/4p3/8/8/8/4Q3/4K3 w - - 0 1';
    expect(materialGain(fen, ['e2e6', 'd7e6'])).toBeLessThan(-700);
    expect(materialGain(fen, ['e2e6'])).toBe(0); // unanswered, but not safe either
  });

  it('counts the last capture of a line when nothing can take back', () => {
    expect(materialGain('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', ['b5c7', 'e8d7', 'c7a8'])).toBe(500);
  });
});

describe('explaining a mistake', () => {
  it('names a piece that was left hanging, and the better move', () => {
    // 1.e4 e5 2.Nf3 Nc6 3.Nxe5?: the knight goes where a knight can take it.
    const out = explainMistake({
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
      playedUci: 'f3e5',
      best: cp(30, 'f1b5', 'a7a6'),
      reply: cp(260, 'c6e5', 'd2d4'),
      ply: 5,
    });
    expect(out.motif).toBe('hangingPiece');
    expect(plain(out.text)).toContain('الحصان على e5');
    expect(plain(out.text)).toContain('Bb5');
    expect(plain(out.hint)).not.toContain('Bb5'); // the first hint never gives the move away
  });

  it('explains a mate that was allowed on the back rank', () => {
    const out = explainMistake({
      fen: '4r1k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1',
      playedUci: 'a2a7',
      best: cp(0, 'g2g3'),
      reply: mate(1, 'e8e1'),
    });
    expect(out.motif).toBe('backRankMate');
    expect(plain(out.text)).toMatch(/كش مات في نقلة واحدة/);
  });

  it('explains a mate that was missed', () => {
    const out = explainMistake({ fen: '6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', playedUci: 'e1e2', best: mate(1, 'e1e8'), reply: cp(-500, 'h7h6') });
    expect(out.title).toBe('مات ضائع');
    expect(plain(out.text)).toContain('Re8#');
  });

  it('explains the opposition in pawn endings', () => {
    const fen = '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1';
    expect(hasOpposition('8/8/8/4k3/8/4K3/4P3/8 b - - 0 1', 'w')).toBe(true);
    expect(hasOpposition(fen, 'w')).toBe(false);
    const idea = describeIdea('8/8/4k3/8/8/3K4/4P3/8 w - - 0 1', cp(300, 'd3e4', 'e6d6'), 80);
    expect(idea.motif).toBe('opposition');
  });

  it('shows the moves when material is lost in a longer sequence', () => {
    const out = explainMistake({
      fen: 'r1b1k2r/pp1pnpp1/2n1pq1p/2b5/4P1Q1/2NB1N1P/PP3PP1/R1BR2K1 b kq - 4 10',
      playedUci: 'd7d6',
      best: cp(20, 'e8g8'),
      reply: cp(270, 'e4e5', 'c6e5', 'f3e5', 'c5f2', 'g1h1', 'e8g8', 'e5g6', 'e7g6'),
      ply: 20,
    });
    expect(plain(out.text)).toContain('e5');
    expect(plain(out.text)).toContain('O-O');
  });
});

describe('live hints', () => {
  it('go from the idea to the piece to the move', () => {
    const h = hintsFor('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', cp(500, 'b5c7', 'e8d7', 'c7a8'));
    expect(h.concept).not.toMatch(/[a-h][1-8]/);
    expect(h.piece).toContain('الحصان');
    expect(plain(h.move)).toContain('Nc7+');
  });

  it('list checks, captures and attacks', () => {
    const scan = ccaScan('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
    expect(scan.checks).toContain('Qxf7#');
    expect(scan.captures).toEqual(expect.arrayContaining(['Qxe5+', 'Bxf7+']));
  });

  it('uses accurate Arabic agreement for skewers, opponent ideas, and open vs half-open files', () => {
    // Skewer: White bishop on c3 moves to b4 checking Black king on d6 with Black knight on f8 behind it -> masculine "فيسقط".
    const skewerIdea = describeIdea('5n2/8/3k4/8/8/2B5/8/4K3 w - - 0 1', cp(500, 'c3b4', 'd6d7', 'b4f8'));
    expect(skewerIdea.motif).toBe('skewer');
    expect(skewerIdea.text).toContain('فيسقط');
    expect(skewerIdea.text).toContain('الحصان');

    // Half-open file (Black still has pawn on c7, White has none on c-file) -> "نصف المفتوح"
    const rookIdea = describeIdea('4k3/2p5/8/8/8/8/4P3/R3K3 w - - 0 1', cp(100, 'a1c1'), 30);
    expect(rookIdea.text).toContain('نصف المفتوح');

    // Opponent perspective should never say "وضعك" or "ملك الخصم" when describing the opponent's reply.
    const oppIdea = describeIdea('8/8/4k3/8/8/3K4/4P3/8 b - - 0 1', cp(200, 'e6d6'), 80, true);
    expect(oppIdea.text).not.toContain('وضعك');
    expect(oppIdea.text).not.toContain('ملك الخصم');
  });
});
