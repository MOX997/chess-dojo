import type { LEVELS } from '@/lib/rating';

interface Level {
  name: string;
  text: string;
  /** White moves. A real position that players of this level find about half the time. */
  try: { fen: string; best: [string, string]; idea: string };
}

export const LEVEL_INFO: Record<(typeof LEVELS)[number], Level> = {
  500: {
    name: 'أبدأ الآن',
    text: 'أعرف كيف تتحرك القطع.',
    try: { fen: 'r1bq1rk1/1pb2pp1/n1p1p2p/p2nP1N1/2BP4/P1N5/1PQB1PPP/R4RK1 w - - 0 15', best: ['c2', 'h7'], idea: 'كش مات. الوزير يحميه الحصان.' },
  },
  1000: {
    name: 'مبتدئ',
    text: 'ألعب مباراة كاملة، وأترك أحيانًا قطعة بلا حماية.',
    try: { fen: 'r7/1bq3k1/p5p1/1p2N1Nn/5P1Q/1P6/1P1r2PP/4R1K1 w - - 3 30', best: ['g5', 'e6'], idea: 'شوكة. الحصان يهاجم الملك والوزير معًا.' },
  },
  1500: {
    name: 'متوسط',
    text: 'أرى الشوكات والتثبيتات، وأحسب نقلتين إلى الأمام.',
    try: { fen: '5k2/2p2ppp/1n2p1q1/8/B7/4BP2/P5PP/3R1bK1 w - - 0 23', best: ['e3', 'c5'], idea: 'كش يبعد الملك عن المركز، وبعده القلعة تُميت من {{d8}}.' },
  },
  2000: {
    name: 'متقدم',
    text: 'ألعب بخطة، وأعرف النهايات الأساسية.',
    try: { fen: 'r3kb1r/pp1n1pp1/1qp1p2p/4p1B1/4B3/7Q/PPP2PPP/1R3RK1 w kq - 0 15', best: ['h3', 'e6'], idea: 'تضحية بالوزير، ثم كش مات بالفيل من {{g6}}.' },
  },
  2500: {
    name: 'خبير',
    text: 'أحسب بعمق، وأبحث عن أدق نقلة.',
    try: { fen: 'r1bqr1k1/pp3pp1/3b1n2/4N2Q/8/3B4/PP3PPP/n3R1K1 w - - 2 20', best: ['d3', 'h7'], idea: 'تضحية بالفيل، ثم {{Qxf7+}}، والحصان يُميت من {{g6}}.' },
  },
};
