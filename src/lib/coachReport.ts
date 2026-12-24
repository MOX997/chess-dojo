/**
 * Personal Chess Coach Diagnosis & 7-Session Progressive Cycle:
 *  1) Diagnoses #1 Weakness (to fix) and #1 Strength (to grow) cleanly from Rapid/serious games
 *     — protecting the diagnosis from 1-min Bullet & 3-min Blitz time-scramble noise.
 *  2) Organizes training into a calendar-free 7-session cycle (جلسة 1 → جلسة 7 → الدورة التالية)
 *     that advances ONLY when you finish a session, so missing 2 days (or a week) never skips
 *     any pillar and completing all 7 sessions seamlessly starts the next refreshed cycle.
 */
import { countNoun } from '@/coach/arabic';
import { isTacticMotif, MOTIF_AR, type Motif, type TacticMotif } from '@/coach/motifs';
import { LESSONS } from '@/data/lessons';
import { MASTER_GAMES } from '@/data/masterGames';
import { STRATEGY_LESSONS } from '@/data/strategy';
import type { BlockKind, DailyLog, GameRecord, MistakeCard, ProgressRecord, UserProfile } from '@/db/dojoDb';
import type { Phase } from './chessUtils';
import { ENDGAMES, positionKeyOf } from './endgames';
import { buildInsights, type Insights, type OpeningRow } from './insights';
import { bestPhaseOf, compareSides, rankLeaks, worstLeak, type Compared, type Leak } from './leaks';
import { LESSON_PASS } from './lessons';
import { onlineLevel, type OnlineLevel } from './level';
import { nextLine, type OpeningProgress } from './openings';
import { needsBoardDrill } from './rating';
import { stageOf } from './roadmap';
import { BLOCK_SHORT, cycleCreditsOf } from './session';
import { contentRating } from './settings';
import { computeSkills, SKILL_NAME, strongestSkill, weakestSkill, type Skill, type SkillId } from './skills';
import { selectDiagnosticGames, type DiagnosticPaceMode } from './timeControl';

export interface CoachFocusItem {
  title: string;
  detail: string;
  actionLabel: string;
  route: string;
  blockKind: BlockKind;
  skillId?: SkillId;
  motif?: Motif;
}

export interface CycleStep {
  /** 0..6 (الجلسة 1 .. الجلسة 7). */
  stepIndex: number;
  /** 1..7 display number. */
  stepNumber: number;
  /** "جلسة 1" .. "جلسة 7". */
  stepName: string;
  /** Short clear Arabic mission title for this session. */
  title: string;
  /** One-sentence explanation of what this session achieves and why it sits here in the chain. */
  goal: string;
  tag: 'weakness' | 'core' | 'strength';
  label: string;
  kind: BlockKind;
  /** Completed earlier in the current 7-session cycle. */
  done: boolean;
  /** The active step waiting next in the cycle. */
  current: boolean;
}

export interface AdaptiveHints {
  /** Primary focus block (fills the rotating slot in 30m, 60m, and 90m). */
  focusKind: BlockKind;
  /** Secondary skill-building block for 60m/90m when primary already exists in the base plan. */
  extraKind: BlockKind;
  /** Whether today's tactics block should pre-filter to a leaking motif from real games. */
  tacticMotif?: Motif;
  /** Whether a 1000+ player needs a hanging-piece vision drill because of blunders. */
  hangingAlert: boolean;
  /** The points go when a piece of the player is attacked, so calculation trains answering that. */
  threatFocus?: boolean;
  /** True on dedicated weakness-repair steps in the 7-session cycle so drills prioritize real game leaks first. */
  isWeaknessSession?: boolean;
  /** Mission title of the active session in the 7-session sequential chain. */
  stepTitle?: string;
  /** Short coaching goal of the active session in the 7-session sequential chain. */
  stepGoal?: string;
  /** One-line Arabic explanation shown on the session hero. */
  reason: string;
}

export interface CoachReport {
  analysedGames: number;
  onlineGames: number;
  /** Scanned Chess.com rapid rating and median opponent level (anchors player & bot level). */
  online: OnlineLevel | null;
  /** How games were filtered for pace (rapid_only protects against 3-min Blitz distortion). */
  paceMode: DiagnosticPaceMode;
  /** Count of Bullet / Blitz games excluded from diagnosis so they don't skew accuracy/weakness. */
  excludedFastGames: number;
  /** Current 7-session cycle number (1, 2, 3…). */
  cycleNumber: number;
  /** Active step index (0..6) inside the current cycle. */
  currentStep: number;
  /** Total normal cycle sessions completed across history. */
  completedSessions: number;
  skills: Skill[];
  insights: Insights;
  /** The player beside the opponents of the same games. */
  compared: Compared;
  /** Where the points go, habit by habit, beside the opponents of the same games. */
  habits: { title: string; mine: number; theirs: number; route: string }[];
  weakness: CoachFocusItem | null;
  strength: CoachFocusItem | null;
  /** The exact next new lesson / opening / strategy / endgame tailored to the player's current level. */
  nextToLearn: CoachFocusItem | null;
  bestOpening: OpeningRow | null;
  weakOpening: OpeningRow | null;
  cycleSchedule: CycleStep[];
  adaptive: AdaptiveHints;
}

/** Each habit with the drill that trains it. */
const LEAK_FIX: Record<Leak, { title: string; what: string; tip: string; action: string; route: string; blockKind: BlockKind; skillId: SkillId }> = {
  threat: {
    title: 'الرد على التهديد',
    what: 'كانت قطعتك مهددة واخترت ردًا يخسر',
    tip: 'قبل أن ترد قارن ثلاثة حلول: تهرب، أو تحمي، أو تهدد ما هو أغلى.',
    action: 'تدرّب على النقلات المرشّحة',
    route: '/calculation?tab=candidates&focus=threat',
    blockKind: 'calculation',
    skillId: 'blunders',
  },
  hanging: {
    title: 'قطعة بلا حماية',
    what: 'تركت قطعة يأخذها الخصم مجانًا',
    tip: 'قبل أن تترك النقلة اسأل: هل كل قطعي محمية الآن؟',
    action: 'ماسح القطع المعلّقة',
    route: '/vision?tab=hanging',
    blockKind: 'vision',
    skillId: 'blunders',
  },
  free: {
    title: 'فرص لم تأخذها',
    what: 'كانت عند الخصم قطعة مجانية ولم تأخذها',
    tip: 'بعد كل نقلة للخصم انظر أولًا: ماذا ترك بلا حماية؟',
    action: 'تدرّب على القطع المجانية',
    route: '/tactics?motif=hangingPiece',
    blockKind: 'tactics',
    skillId: 'tactics',
  },
  tactic: {
    title: 'التكتيك',
    what: 'حسمت ضربة تكتيكية المباراة ضدك أو فاتتك',
    tip: 'افحص الكشات والأخذات والتهديدات للطرفين قبل كل نقلة.',
    action: 'تدرّب على التكتيك',
    route: '/tactics',
    blockKind: 'tactics',
    skillId: 'tactics',
  },
  king: {
    title: 'أمان الملك',
    what: 'سمحت بهجوم على ملكك أو فاتك مات',
    tip: 'قبل أن تهاجم تأكد أن ملكك مُبيّت وأمامه بيادقه.',
    action: 'تدرّب على المات في نقلتين',
    route: '/tactics?motif=mateIn2',
    blockKind: 'tactics',
    skillId: 'tactics',
  },
  plan: {
    title: 'اختيار الخطة',
    what: 'لعبت في وضع هادئ نقلة أضعفت وضعك كثيرًا',
    tip: 'اسأل: ما أسوأ قطعة عندي؟ ثم حسّنها.',
    action: 'افتح معمل الاستراتيجية',
    route: '/strategy',
    blockKind: 'strategy',
    skillId: 'middlegame',
  },
};
const PHASE_SKILL: Record<Phase, SkillId> = { opening: 'openings', middlegame: 'middlegame', endgame: 'endgames' };

const PHASE_AR: Record<Phase, string> = { opening: 'الافتتاح', middlegame: 'وسط المباراة', endgame: 'النهاية' };

const SKILL_FIX: Record<SkillId, { blockKind: BlockKind; route: string; action: string; tip: string }> = {
  blunders: {
    blockKind: 'vision',
    route: '/vision?tab=hanging',
    action: 'تدرّب على القطع المعلّقة',
    tip: 'أكبر نزيف نقاطك من الأخطاء المباشرة. 5 دقائق يوميًا على ماسح القطع المعلّقة وبنك أخطائك ترفعك أسرع من أي شيء.',
  },
  tactics: {
    blockKind: 'tactics',
    route: '/tactics',
    action: 'تدرّب على التكتيك',
    tip: 'رفع دقة التكتيك والحساب يمنحك انتصارات فورية من فرص الخصوم في وسط المباراة.',
  },
  openings: {
    blockKind: 'openings',
    route: '/openings',
    action: 'ثبّت افتتاحياتك',
    tip: 'تخسر أفضلية مبكرة في الافتتاح. ثبّت أفكار أول 8 نقلات لتدخل وسط المباراة بموقف مريح.',
  },
  middlegame: {
    blockKind: 'strategy',
    route: '/strategy',
    action: 'افتح معمل الاستراتيجية',
    tip: 'تحتاج خطة واضحة بعد الافتتاح: كسر البيادق، تحسين أسوأ قطعة، والوقاية قبل الهجوم.',
  },
  endgames: {
    blockKind: 'endgames',
    route: '/endgames',
    action: 'تدرّب على النهايات',
    tip: 'نقاط كثيرة تضيع في النهايات رغم تفوّقك. إتقان نهايات البيادق والرخاخ يحوّل التعادلات لانتصارات.',
  },
  time: {
    blockKind: 'calculation',
    route: '/play?mode=strict',
    action: 'العب بزيادة وقت',
    tip: 'ضغط الوقت يسرق منك الدقة في النقلات الحاسمة. العب بزيادة وقت ووزّع تفكيرك على المواقف الحرجة.',
  },
};

const SKILL_GROW: Record<SkillId, { blockKind: BlockKind; route: string; action: string; tip: string }> = {
  tactics: {
    blockKind: 'calculation',
    route: '/calculation',
    action: 'عمّق حسابك الذهني',
    tip: 'عينك التكتيكية قوية — حوّلها لسلاح قاتل عبر التصوّر الذهني وحساب 3–4 نقلات بدون تحريك القطع.',
  },
  openings: {
    blockKind: 'masters',
    route: '/masters',
    action: 'ادرس مباريات الأساتذة',
    tip: 'افتتاحياتك قوية ومنظمة — نمِّها بدراسة خطط الأساتذة بعد الافتتاح لتستغل أفضليتك المبكرة.',
  },
  middlegame: {
    blockKind: 'masters',
    route: '/masters',
    action: 'خمّن نقلات الأساتذة',
    tip: 'إحساسك بوسط المباراة ممتاز — اصقله بمباريات الأساتذة ودروس تحويل الأفضلية لإنهاء الخصوم بثقة.',
  },
  endgames: {
    blockKind: 'endgames',
    route: '/endgames',
    action: 'انتقل للنهايات الأعلى',
    tip: 'أنت قوي في النهايات — طوّر سلاحك بنهايات المستوى التالي (لوسينا، فيليدور، الحصن) لتكسب المواقف المتعادلة.',
  },
  blunders: {
    blockKind: 'calculation',
    route: '/calculation',
    action: 'ارفع عمق الحساب',
    tip: 'لعبك هادئ وقليل الأخطاء الفادحة — استثمر ثباتك بتدريب النقلات المرشّحة والحساب العميق لتضغط خصومك.',
  },
  time: {
    blockKind: 'calculation',
    route: '/calculation',
    action: 'استثمر وقتك في الحساب',
    tip: 'إدارتك للوقت ممتازة — استغل هذا التفوّق في حساب أعمق بالمواقف الحاسمة ضد خصوم مستعجلين.',
  },
};

export interface CoachReportInput {
  profile: Pick<UserProfile, 'rating' | 'tacticsRating'> & Partial<Pick<UserProfile, 'settings'>>;
  games: readonly GameRecord[];
  cards: readonly MistakeCard[];
  logs?: readonly DailyLog[];
  progress: readonly ProgressRecord[];
  endgames: ReadonlyMap<string, { solved: boolean }>;
  openings: ReadonlyMap<string, OpeningProgress>;
}

const times = (n: number): string => countNoun(n, 'مرة واحدة', 'مرتين', 'مرات', 'مرة');

/** Picks the single most valuable NEW concept to learn next for the player's current rating stage. */
function pickNextToLearn(
  rating: number,
  openLevel: number,
  progress: readonly ProgressRecord[],
  endgames: ReadonlyMap<string, { solved: boolean }>,
  openings: ReadonlyMap<string, OpeningProgress>,
  weakness: CoachFocusItem | null,
): CoachFocusItem {
  const stage = stageOf(rating);
  const doneLessons = new Map<TacticMotif, number>();
  const doneStrategy = new Set<string>();
  const doneMasters = new Set<string>();
  for (const r of progress) {
    if (r.deletedAt || !r.ref) continue;
    if (r.kind === 'lesson' && isTacticMotif(r.ref)) doneLessons.set(r.ref, Math.max(r.score, doneLessons.get(r.ref) ?? 0));
    if (r.kind === 'strategy' && r.score >= 1) doneStrategy.add(r.ref);
    if (r.kind === 'masterGame' && r.score > 0) doneMasters.add(r.ref);
  }

  const weakTacticLesson =
    weakness?.motif && isTacticMotif(weakness.motif) && (doneLessons.get(weakness.motif) ?? 0) < LESSON_PASS
      ? LESSONS.find((l) => l.motif === weakness.motif)
      : undefined;
  const freshLesson = weakTacticLesson ?? LESSONS.find((l) => (doneLessons.get(l.motif) ?? 0) < LESSON_PASS);
  const freshOpening = nextLine(openings, openLevel);
  const freshStrategy = STRATEGY_LESSONS.find((s) => !doneStrategy.has(s.id));
  const tier = Math.max(1, Math.min(3, stage.id));
  const freshEndgame =
    ENDGAMES.find((d) => d.tier <= tier && d.positions.some((_, i) => !endgames.get(positionKeyOf(d, i))?.solved)) ??
    ENDGAMES.find((d) => d.positions.some((_, i) => !endgames.get(positionKeyOf(d, i))?.solved));
  const freshMaster = MASTER_GAMES.find((m) => !doneMasters.has(m.id));

  const asLesson = (): CoachFocusItem | null =>
    freshLesson
      ? {
          title: `درس جديد: ${MOTIF_AR[freshLesson.motif]}`,
          detail: `${freshLesson.what} فكرة واحدة تلعبها بنفسك ثم 6 ألغاز لتثبيتها.`,
          actionLabel: 'ابدأ الدرس الآن',
          route: `/lessons/${freshLesson.motif}`,
          blockKind: 'tactics',
          motif: freshLesson.motif,
        }
      : null;

  const asOpening = (): CoachFocusItem | null =>
    freshOpening
      ? {
          title: `افتتاح لمستواك: ${freshOpening.opening.title}`,
          detail: `تعلّم خط «${freshOpening.line.title}» بالأفكار والخطط — مناسب لمرحلة ${stage.title}.`,
          actionLabel: 'تعلّم هذا الخط',
          route: `/openings/${freshOpening.line.id}`,
          blockKind: 'openings',
        }
      : null;

  const asStrategy = (): CoachFocusItem | null =>
    freshStrategy
      ? {
          title: `مبدأ وسط مباراة: ${freshStrategy.title}`,
          detail: `${freshStrategy.summary} مع تطبيق عملي مباشر ضد البوت.`,
          actionLabel: 'افتح درس الاستراتيجية',
          route: `/strategy/${freshStrategy.id}`,
          blockKind: 'strategy',
        }
      : null;

  const asEndgame = (): CoachFocusItem | null =>
    freshEndgame
      ? {
          title: `نهاية جديدة: ${freshEndgame.title}`,
          detail: `${freshEndgame.idea} ثبّتها عمليًا ضد Stockfish.`,
          actionLabel: 'تدرّب على النهاية',
          route: `/endgames/${freshEndgame.id}`,
          blockKind: 'endgames',
        }
      : null;

  const asMaster = (): CoachFocusItem | null =>
    freshMaster
      ? {
          title: `مباراة أستاذ: ${freshMaster.title}`,
          detail: `خمّن نقلات ${freshMaster.players} لتفهم الخطط العميقة في وسط المباراة والنهاية.`,
          actionLabel: 'ادرس المباراة',
          route: `/masters/${freshMaster.id}`,
          blockKind: 'masters',
        }
      : null;

  const passedOpenings = [...openings.values()].filter((p) => p.passed).length;
  const candidates = (
    stage.id === 0
      ? [asLesson(), asEndgame(), asOpening()]
      : stage.id === 1
        ? passedOpenings >= 6
          ? [weakTacticLesson ? asLesson() : null, asStrategy(), asLesson(), asEndgame(), asOpening()]
          : [weakTacticLesson ? asLesson() : null, asOpening(), asStrategy(), asLesson(), asEndgame()]
        : stage.id === 2
          ? [asStrategy(), asOpening(), asEndgame(), asMaster()]
          : [asMaster(), asEndgame(), asStrategy(), asOpening()]
  ).filter((x): x is CoachFocusItem => Boolean(x));

  const distinct = candidates.find((c) => c.route !== weakness?.route);
  return (
    distinct ??
    candidates[0] ?? {
      title: 'حساب ذهني أعمق',
      detail: 'أتممت الدروس الأساسية لمستواك — ارفع دقة حسابك بالتصوّر الذهني بدون تحريك القطع.',
      actionLabel: 'ابدأ التصوّر الذهني',
      route: '/calculation',
      blockKind: 'calculation',
    }
  );
}

export function buildCoachReport({ profile, games, cards, logs = [], progress, endgames, openings }: CoachReportInput): CoachReport {
  const skills = computeSkills({ profile, games, progress, endgames, openings });
  const insights = buildInsights(games, cards);
  const diag = selectDiagnosticGames(games, { minPlies: 10 });
  const analysed = diag.games;
  const onlineGames = analysed.filter((g) => Boolean(g.site)).length;
  const online = onlineLevel(games);

  const weakSkill = weakestSkill(skills);
  const strongSkill = strongestSkill(skills);
  const topMotif = insights.motifs[0] ?? null;
  const hangingCount = insights.motifs.find((m) => m.motif === 'hangingPiece')?.count ?? 0;
  // The newest games say what is true now; older ones would hide what has been fixed since.
  const compared = compareSides(analysed.slice(0, 20));
  const leak = worstLeak(compared);
  const lead = bestPhaseOf(compared);

  const measuredPhases = insights.phases.filter((p) => p.moves >= 8);
  const weakPhase = measuredPhases.length >= 2 ? measuredPhases.reduce((a, b) => (b.accuracy < a.accuracy ? b : a)) : null;
  const bestPhase = measuredPhases.length >= 2 ? measuredPhases.reduce((a, b) => (b.accuracy > a.accuracy ? b : a)) : null;

  const qualifiedOpenings = insights.openings.filter((o) => o.games >= 2);
  const bestOpening =
    qualifiedOpenings
      .filter((o) => o.score >= 0.55)
      .sort((a, b) => b.score - a.score || b.accuracy - a.accuracy || b.games - a.games)[0] ?? null;
  const weakOpening =
    qualifiedOpenings
      .filter((o) => o.score <= 0.42)
      .sort((a, b) => a.score - b.score || a.accuracy - b.accuracy || a.games - b.games)[0] ?? null;

  // --- 1. Diagnose #1 Weakness ---
  let weakness: CoachFocusItem | null = null;
  const hangingAlert = hangingCount >= 3 || (topMotif?.motif === 'hangingPiece' && hangingCount >= 2);

  if (leak) {
    const fix = LEAK_FIX[leak];
    const mine = compared.mine[leak]!.count;
    const theirs = compared.theirs[leak]?.count ?? 0;
    const against = theirs < mine ? (theirs ? `، وخصومك ${times(theirs)} فقط` : '، وخصومك ولا مرة') : '';
    const motif = leak === 'tactic' ? insights.motifs.find((m) => m.trainable && m.motif !== 'hangingPiece')?.motif : undefined;
    weakness = {
      title: motif ? `${fix.title}: ${MOTIF_AR[motif]}` : fix.title,
      detail: `${times(mine)} في ${countNoun(compared.games, 'مباراة', 'مباراتين', 'مباريات', 'مباراة')} ${fix.what}${against}. ${fix.tip}`,
      actionLabel: motif ? `تدرّب على ${MOTIF_AR[motif]}` : fix.action,
      route: motif ? `/tactics?motif=${motif}` : fix.route,
      blockKind: fix.blockKind,
      skillId: fix.skillId,
      motif,
    };
  } else if (weakSkill) {
    const fix = SKILL_FIX[weakSkill.id];
    let route = fix.route;
    let actionLabel = fix.action;
    let detail = fix.tip;
    let blockKind = fix.blockKind;
    let motif: Motif | undefined;

    if (weakSkill.id === 'blunders' && topMotif) {
      motif = topMotif.motif;
      if (topMotif.motif === 'hangingPiece') {
        detail = `تكرّرت أخطاء «القطعة المعلّقة» (${times(topMotif.count)}) في مبارياتك. 5 دقائق على ماسح القطع المعلّقة ستوقف نزيف النقاط سريعًا.`;
        route = '/vision?tab=hanging';
        actionLabel = 'ماسح القطع المعلّقة';
        blockKind = 'vision';
      } else if (isTacticMotif(topMotif.motif)) {
        detail = `أكثر ما يكلّفك نقاطًا الآن هو «${MOTIF_AR[topMotif.motif]}» (${times(topMotif.count)}). تدرّب على نفس النمط مباشرة لتغلقه.`;
        route = `/tactics?motif=${topMotif.motif}`;
        actionLabel = `تدرّب على ${MOTIF_AR[topMotif.motif]}`;
        blockKind = 'tactics';
      }
    } else if (weakSkill.id === 'openings' && weakOpening) {
      detail = `دقتك في الافتتاح تحتاج تثبيتًا — خصوصًا «${weakOpening.name}» (${Math.round(weakOpening.score * 100)}% نقاط في ${countNoun(weakOpening.games, 'مباراة واحدة', 'مباراتين', 'مباريات', 'مباراة')}).`;
    } else if (weakSkill.id === 'middlegame' && weakPhase?.phase === 'middlegame') {
      detail = `دقتك في وسط المباراة (${Math.round(weakPhase.accuracy)}%) هي الأضعف مقارنة بباقي المراحل. طبّق دروس الاستراتيجية والحساب.`;
    } else if (weakSkill.id === 'endgames' && weakPhase?.phase === 'endgame') {
      detail = `دقتك في النهايات (${Math.round(weakPhase.accuracy)}%) تضيّع نقاطًا كانت في يدك. إتقان النهايات الأساسية يرفعك فورًا.`;
    }

    weakness = {
      title: `${SKILL_NAME[weakSkill.id]} (${weakSkill.value}%)`,
      detail,
      actionLabel,
      route,
      blockKind,
      skillId: weakSkill.id,
      motif,
    };
  } else if (topMotif) {
    const isHang = topMotif.motif === 'hangingPiece';
    weakness = {
      title: MOTIF_AR[topMotif.motif],
      detail: `ظهر هذا الخطأ ${times(topMotif.count)} في مبارياتك المحللة. علاجه الآن أسرع طريق لرفع مستواك.`,
      actionLabel: isHang ? 'ماسح القطع المعلّقة' : isTacticMotif(topMotif.motif) ? `تدرّب على ${MOTIF_AR[topMotif.motif]}` : 'راجع بنك أخطائك',
      route: isHang ? '/vision?tab=hanging' : isTacticMotif(topMotif.motif) ? `/tactics?motif=${topMotif.motif}` : '/mistakes',
      blockKind: isHang ? 'vision' : 'tactics',
      motif: topMotif.motif,
    };
  } else if (weakPhase) {
    const map: Record<Phase, { kind: BlockKind; route: string; label: string }> = {
      opening: { kind: 'openings', route: '/openings', label: 'ثبّت افتتاحياتك' },
      middlegame: { kind: 'strategy', route: '/strategy', label: 'معمل الاستراتيجية' },
      endgame: { kind: 'endgames', route: '/endgames', label: 'معمل النهايات' },
    };
    const m = map[weakPhase.phase];
    weakness = {
      title: `${PHASE_AR[weakPhase.phase]} (${Math.round(weakPhase.accuracy)}%)`,
      detail: `هذه أضعف مرحلة في مبارياتك حتى الآن. التركيز عليها سيعطيك أكبر قفزة في التقييم.`,
      actionLabel: m.label,
      route: m.route,
      blockKind: m.kind,
    };
  }

  // --- 2. Diagnose #1 Strength + Growth Path ---
  let strength: CoachFocusItem | null = null;
  if (lead && PHASE_SKILL[lead.phase] !== weakness?.skillId) {
    const id = PHASE_SKILL[lead.phase];
    const grow = SKILL_GROW[id];
    strength = {
      title: `${PHASE_AR[lead.phase]}: أدق من خصومك`,
      detail: `دقتك ${Math.round(lead.mine)}% وخصومك ${Math.round(lead.theirs)}% في نفس المباريات. ${grow.tip}`,
      actionLabel: grow.action,
      route: grow.route,
      blockKind: grow.blockKind,
      skillId: id,
    };
  } else if (strongSkill && strongSkill.id !== weakness?.skillId) {
    const grow = SKILL_GROW[strongSkill.id];
    let detail = grow.tip;
    if (strongSkill.id === 'openings' && bestOpening) {
      detail = `الافتتاحيات أقوى نقاطك — خصوصًا «${bestOpening.name}» (${Math.round(bestOpening.score * 100)}% نقاط، دقة ${Math.round(bestOpening.accuracy)}%). ${grow.tip}`;
    } else if (bestOpening) {
      detail = `${grow.tip} وأقوى سلاح افتتاحي عندك الآن: «${bestOpening.name}» (${Math.round(bestOpening.score * 100)}% نقاط).`;
    }
    strength = {
      title: `${SKILL_NAME[strongSkill.id]} (${strongSkill.value}%)`,
      detail,
      actionLabel: grow.action,
      route: grow.route,
      blockKind: grow.blockKind,
      skillId: strongSkill.id,
    };
  } else if (bestOpening) {
    strength = {
      title: `سلاحك: ${bestOpening.name}`,
      detail: `حققت فيه ${Math.round(bestOpening.score * 100)}% نقاط بدقة ${Math.round(bestOpening.accuracy)}%. نمِّ هذا السلاح بدراسة مباريات الأساتذة والخطوط الأعمق.`,
      actionLabel: 'ادرس مباريات الأساتذة',
      route: '/masters',
      blockKind: 'masters',
    };
  } else if (bestPhase && (!weakPhase || bestPhase.phase !== weakPhase.phase)) {
    const growKind: BlockKind = bestPhase.phase === 'endgame' ? 'endgames' : bestPhase.phase === 'opening' ? 'masters' : 'calculation';
    strength = {
      title: `${PHASE_AR[bestPhase.phase]} (${Math.round(bestPhase.accuracy)}%)`,
      detail: `أعلى دقة عندك في ${PHASE_AR[bestPhase.phase]}. نمِّ هذه القوة بتدريبات أعمق لتحولها لميزة حاسمة ضد خصوم أعلى.`,
      actionLabel: growKind === 'endgames' ? 'نهايات متقدمة' : growKind === 'masters' ? 'مباريات الأساتذة' : 'تدريب الحساب',
      route: growKind === 'endgames' ? '/endgames' : growKind === 'masters' ? '/masters' : '/calculation',
      blockKind: growKind,
    };
  }

  // --- 3. Calendar-Free 7-Session Progressive Cycle (advances ONLY when you finish a session!) ---
  const completedSessions = logs.reduce((sum, l) => sum + cycleCreditsOf(l), 0);
  const cycleNumber = Math.floor(completedSessions / 7) + 1;
  const currentStep = completedSessions % 7;

  const weakKind: BlockKind = weakness?.blockKind ?? (profile.rating >= 1000 ? 'vision' : 'tactics');
  const strengthKind: BlockKind = strength?.blockKind ?? (profile.rating >= 1000 ? 'masters' : 'calculation');
  const weakClean: BlockKind = weakKind === 'tactics' ? (hangingAlert ? 'vision' : 'calculation') : weakKind;

  // Calculation, strategy and master games begin after the first steps; until then puzzles do their work.
  const early = needsBoardDrill(profile.rating);
  const fits = (kind: BlockKind): BlockKind => (early && (kind === 'calculation' || kind === 'strategy' || kind === 'masters') ? 'tactics' : kind);

  const rawSteps: { tag: CycleStep['tag']; kind: BlockKind; title: string; goal: string }[] = [
    {
      tag: 'weakness',
      kind: weakClean,
      title: 'أوقف نزيف النقاط',
      goal: weakness
        ? `تبدأ بإصلاح أكبر سبب خسارة في مبارياتك (${weakness.title}) ثم تثبّته بالتكتيك وموقف تطبيقي.`
        : 'تبدأ بحماية قطعك وإيقاف الأخطاء المباشرة قبل أي شيء، ثم تثبّت ذلك بالتكتيك والتطبيق.',
    },
    {
      tag: 'core',
      kind: 'openings',
      title: profile.rating >= 1000 ? 'الافتتاح وخطة ما بعده' : 'تثبيت الافتتاح',
      goal:
        profile.rating >= 1000
          ? 'خط افتتاح واحد + خطة الهجوم ووسط المباراة بعده مباشرة، ثم مباراة تطبيقية من نفس الموقف.'
          : 'خط افتتاح واحد بالأفكار الأساسية + تكتيك وتطبيق عملي ضد البوت.',
    },
    {
      tag: 'core',
      kind: profile.rating >= 1000 ? 'strategy' : 'endgames',
      title: profile.rating >= 1000 ? 'الهجوم ووسط المباراة' : 'أساسيات النهايات',
      goal:
        profile.rating >= 1000
          ? 'كيف تهاجم بعد الافتتاح، تحسين أسوأ قطعة، وكسر البيادق مع تطبيق عملي في وسط المباراة.'
          : 'إتقان النهايات الأساسية ضد Stockfish لتحويل تفوّقك إلى فوز مضمون.',
    },
    {
      tag: 'weakness',
      kind: weakClean === 'strategy' || weakClean === 'endgames' ? 'calculation' : weakClean,
      title: 'حساب أدق وعلاج الضعف',
      goal: 'ترسيخ علاج نقطة ضعفك وتدريب الحساب والتصوّر الذهني قبل لمس القطعة.',
    },
    {
      tag: 'core',
      kind: 'endgames',
      title: 'حسم النهايات العملية',
      goal: 'تثبيت النهايات الأساسية والمتباعدة ضد Stockfish حتى لا تضيع مباريات كسبانة.',
    },
    {
      tag: 'strength',
      kind: strengthKind,
      title: 'طوّر سلاحك الأقوى',
      goal: strength
        ? `تنمية نقطة قوتك (${strength.title}) وتحويلها لسلاح حاسم ضد خصوم أعلى منك.`
        : 'دراسة خطط الأساتذة والحساب الأعمق لرفع سقف لعبك في كل المراحل.',
    },
    {
      tag: 'core',
      kind: profile.rating >= 1000 ? 'calculation' : 'openings',
      title: 'الاختبار الشامل للدورة',
      goal: 'تثبيت كل ما تعلّمته في الدورة: حساب + تكتيك + تطبيق عملي ومراجعة قبل بدء الدورة التالية.',
    },
  ];

  const cycleSchedule: CycleStep[] = rawSteps.map((s, stepIndex) => ({
    stepIndex,
    stepNumber: stepIndex + 1,
    stepName: `جلسة ${stepIndex + 1}`,
    title: s.title,
    goal: s.goal,
    tag: s.tag,
    kind: fits(s.kind),
    label: BLOCK_SHORT[fits(s.kind)],
    done: stepIndex < currentStep,
    current: stepIndex === currentStep,
  }));

  const openLevel = profile.settings ? contentRating({ rating: profile.rating, settings: profile.settings }) : profile.rating;
  const nextToLearn = pickNextToLearn(profile.rating, openLevel, progress, endgames, openings, weakness);
  const trainableMotif =
    weakness?.motif && isTacticMotif(weakness.motif)
      ? weakness.motif
      : insights.motifs.find((m) => m.trainable)?.motif;
  const baseHints = buildStepHints(cycleSchedule, currentStep, weakness, strength, trainableMotif, hangingAlert, leak === 'threat');

  return {
    analysedGames: analysed.length,
    onlineGames,
    online,
    paceMode: diag.mode,
    excludedFastGames: diag.excludedFastCount,
    cycleNumber,
    currentStep,
    completedSessions,
    skills,
    insights,
    compared,
    habits: rankLeaks(compared).map(({ leak: l, mine, theirs }) => ({ title: LEAK_FIX[l].title, mine, theirs, route: LEAK_FIX[l].route })),
    weakness,
    strength,
    nextToLearn,
    bestOpening,
    weakOpening,
    cycleSchedule,
    adaptive: baseHints,
  };
}

/** The pillar by its full name, for sentences. The strip of steps uses the one-word form. */
const PILLAR: Record<BlockKind, string> = {
  vision: 'القطع المعلّقة',
  tactics: 'التكتيك',
  calculation: 'الحساب',
  strategy: 'الخطط ووسط المباراة',
  openings: 'الافتتاحيات',
  endgames: 'النهايات',
  masters: 'مباريات الأساتذة',
  play: 'التطبيق',
  review: 'المراجعة',
};

function buildStepHints(
  schedule: readonly CycleStep[],
  stepIndex: number,
  weakness: CoachFocusItem | null,
  strength: CoachFocusItem | null,
  tacticMotif: Motif | undefined,
  hangingAlert: boolean,
  threatFocus: boolean | undefined,
): AdaptiveHints {
  const safeIdx = ((stepIndex % 7) + 7) % 7;
  const slot = schedule[safeIdx];
  const secondary = schedule[(safeIdx + 2) % 7];
  const extraKind = secondary.kind === slot.kind ? (slot.kind === 'strategy' ? 'calculation' : 'strategy') : secondary.kind;

  let reason: string;
  if (weakness && slot.tag === 'weakness') {
    reason = `${slot.stepName}: علاج نقطة ضعفك، ${weakness.title}`;
  } else if (strength && slot.tag === 'strength') {
    reason = `${slot.stepName}: تنمية نقطة قوتك، ${strength.title}`;
  } else if (weakness) {
    reason = `${slot.stepName}: محور «${PILLAR[slot.kind]}» + استمرار علاج ${weakness.title}`;
  } else {
    reason = `${slot.stepName}: محور «${PILLAR[slot.kind]}» + ${slot.kind === 'tactics' ? '' : 'تكتيك و'}تطبيق ومراجعة`;
  }

  return {
    focusKind: slot.kind,
    extraKind,
    tacticMotif,
    hangingAlert,
    threatFocus,
    isWeaknessSession: slot.tag === 'weakness',
    stepTitle: slot.title,
    stepGoal: slot.goal,
    reason,
  };
}

/** Builds the exact AdaptiveHints for any chosen step (0..6) in the 7-session cycle. */
export function adaptiveForStep(report: CoachReport, stepIndex: number): AdaptiveHints {
  const safeIdx = ((stepIndex % 7) + 7) % 7;
  if (safeIdx === report.currentStep) return report.adaptive;
  return buildStepHints(
    report.cycleSchedule,
    safeIdx,
    report.weakness,
    report.strength,
    report.adaptive.tacticMotif,
    report.adaptive.hangingAlert,
    report.adaptive.threatFocus,
  );
}
