import { describe, expect, it } from 'vitest';
import { applyPremoves } from '@/components/board/premoves';

const board = (fen: string) => fen.split(' ')[0];

describe('premove queue preview', () => {
  it('stacks several moves of the same piece', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';
    const out = applyPremoves(fen, [
      { from: 'g1', to: 'f3' },
      { from: 'f3', to: 'e5' },
      { from: 'e2', to: 'e4' },
    ]);
    expect(board(out)).toBe('rnbqkbnr/pppppppp/8/4N3/4P3/8/PPPP1PPP/RNBQKB1R');
  });
  it('moves the rook when a king premoves castling', () => {
    expect(board(applyPremoves('4k3/8/8/8/8/8/8/R3K2R b KQ - 0 1', [{ from: 'e1', to: 'g1' }]))).toBe('4k3/8/8/8/8/8/8/R4RK1');
    expect(board(applyPremoves('r3k2r/8/8/8/8/8/8/4K3 w kq - 0 1', [{ from: 'e8', to: 'c8' }]))).toBe('2kr3r/8/8/8/8/8/8/4K3');
  });
  it('promotes and captures without checking legality yet', () => {
    expect(board(applyPremoves('3r4/4P3/8/8/8/8/8/K6k b - - 0 1', [{ from: 'e7', to: 'd8', promotion: 'q' }]))).toBe('3Q4/8/8/8/8/8/8/K6k');
  });
  it('ignores a queued move whose piece is gone', () => {
    const fen = '8/8/8/8/8/8/8/K6k b - - 0 1';
    expect(board(applyPremoves(fen, [{ from: 'c4', to: 'c5' }]))).toBe(board(fen));
  });
});
