/**
 * Personal Chess Coach Diagnosis: turns analysed games (Chess.com, Lichess, and in-app),
 * mistake cards, and skills into:
 *  1) Your #1 weakness to fix first + direct targeted drill
 *  2) Your #1 strength to sharpen into a weapon + concrete growth path
 *  3) Adaptive daily/weekly focus blocks that integrate seamlessly with 30 / 60 / 90m plans
 */
import { isTacticMotif, MOTIF_AR, type Motif } from '@/coach/motifs';
import type { BlockKind, GameRecord, MistakeCard, ProgressRecord, UserProfile } from '@/db/dojoDb';
import type { Phase } from './chessUtils';
import { buildInsights, type Insights, type OpeningRow } from './insights';
import type { OpeningProgress } from './openings';
import { computeSkills, SKILL_NAME, strongestSkill, weakestSkill, type Skill, type SkillId } from './skills';

export interface CoachFocusItem {
  title: string;
  detail: string;
  actionLabel: string;
  route: string;
  blockKind: BlockKind;
  skillId?: SkillId;
  motif?: Motif;
}

export interface WeekDayFocus {
  /** 0 = Saturday … 6 = Friday (matches weekStart in session.ts). */
  dayIndex: number;
  dayName: string;
  tag: 'weakness' | 'core' | 'strength';
  label: string;
  kind: BlockKind;
  today: boolean;
}

export interface AdaptiveHints {
  /** Primary daily focus block (replaces generic filler in 30m & 60m, and leads 90m). */
  focusKind: BlockKind;
  /** Secondary skill-building block for 90m (and alternating days). */
  extraKind: BlockKind;
  /** Whether today's tactics block should pre-filter to a leaking motif from real games. */
  tacticMotif?: Motif;
  /** Whether a 1000+ player needs a quick hanging-piece vision drill because of blunders. */
  hangingAlert: boolean;
  /** One-line Arabic explanation shown on the daily session hero. */
  reason: string;
}

export interface CoachReport {
  analysedGames: number;
  onlineGames: number;
  skills: Skill[];
  insights: Insights;
  weakness: CoachFocusItem | null;
  strength: CoachFocusItem | null;
  bestOpening: OpeningRow | null;
  weakOpening: OpeningRow | null;
  weekSchedule: WeekDayFocus[];
  adaptive: AdaptiveHints;
}

const WEEK_DAYS = ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'] as const;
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
    action: 'العب 10+5 بانضباط',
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
    action: 'ادرس أدوار الأساتذة',
    tip: 'افتتاحياتك قوية ومنظمة — نمِّها بدراسة خطط الأساتذة بعد الافتتاح لتستغل أفضليتك المبكرة.',
  },
  middlegame: {
    blockKind: 'masters',
    route: '/masters',
    action: 'خمّن نقلات الأساتذة',
    tip: 'إحساسك بوسط المباراة ممتاز — اصقله بأدوار الأساتذة ودروس تحويل الأفضلية لإنهاء الخصوم بثقة.',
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
  profile: Pick<UserProfile, 'rating' | 'tacticsRating'>;
  games: readonly GameRecord[];
  cards: readonly MistakeCard[];
  progress: readonly ProgressRecord[];
  endgames: ReadonlyMap<string, { solved: boolean }>;
  openings: ReadonlyMap<string, OpeningProgress>;
  now?: number;
}

/** Saturday = 0 … Friday = 6. */
export const arabicDayIndex = (now = Date.now()): number => (new Date(now).getDay() + 1) % 7;

export function buildCoachReport({ profile, games, cards, progress, endgames, openings, now = Date.now() }: CoachReportInput): CoachReport {
  const skills = computeSkills({ profile, games, progress, endgames, openings });
  const insights = buildInsights(games, cards);
  const analysed = games.filter((g) => !g.deletedAt && g.analysis && g.source !== 'endgame' && g.sans.length >= 10);
  const onlineGames = analysed.filter((g) => Boolean(g.site)).length;

  const weakSkill = weakestSkill(skills);
  const strongSkill = strongestSkill(skills);
  const topMotif = insights.motifs[0] ?? null;
  const hangingCount = insights.motifs.find((m) => m.motif === 'hangingPiece')?.count ?? 0;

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
      .sort((a, b) => a.score - b.score || a.accuracy - b.accuracy || b.games - a.games)[0] ?? null;

  // --- 1. Diagnose #1 Weakness ---
  let weakness: CoachFocusItem | null = null;
  const hangingAlert = hangingCount >= 3 || (topMotif?.motif === 'hangingPiece' && hangingCount >= 2);

  if (weakSkill) {
    const fix = SKILL_FIX[weakSkill.id];
    let route = fix.route;
    let actionLabel = fix.action;
    let detail = fix.tip;
    let blockKind = fix.blockKind;
    let motif: Motif | undefined;

    if (weakSkill.id === 'blunders' && topMotif) {
      motif = topMotif.motif;
      if (topMotif.motif === 'hangingPiece') {
        detail = `تكرّرت أخطاء «القطعة المعلّقة» (${topMotif.count} مرة) في مبارياتك. 5 دقائق على ماسح القطع المعلّقة ستوقف نزيف النقاط سريعًا.`;
        route = '/vision?tab=hanging';
        actionLabel = 'ماسح القطع المعلّقة';
        blockKind = 'vision';
      } else if (isTacticMotif(topMotif.motif)) {
        detail = `أكثر ما يكلّفك نقاطًا الآن هو «${MOTIF_AR[topMotif.motif]}» (${topMotif.count} مرة). تدرّب على نفس النمط مباشرة لتغلقه.`;
        route = `/tactics?motif=${topMotif.motif}`;
        actionLabel = `تدرّب على ${MOTIF_AR[topMotif.motif]}`;
        blockKind = 'tactics';
      }
    } else if (weakSkill.id === 'openings' && weakOpening) {
      detail = `دقتك في الافتتاح تحتاج تثبيتًا — خصوصًا «${weakOpening.name}» (${Math.round(weakOpening.score * 100)}% نقاط في ${weakOpening.games} مباريات).`;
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
      detail: `ظهر هذا الخطأ ${topMotif.count} مرات في مبارياتك المحللة. علاجه الآن أسرع طريق لرفع مستواك.`,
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
  if (strongSkill) {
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
      detail: `حققت فيه ${Math.round(bestOpening.score * 100)}% نقاط بدقة ${Math.round(bestOpening.accuracy)}%. نمِّ هذا السلاح بدراسة أدوار الأساتذة والخطوط الأعمق.`,
      actionLabel: 'ادرس أدوار الأساتذة',
      route: '/masters',
      blockKind: 'masters',
    };
  } else if (bestPhase && (!weakPhase || bestPhase.phase !== weakPhase.phase)) {
    const growKind: BlockKind = bestPhase.phase === 'endgame' ? 'endgames' : bestPhase.phase === 'opening' ? 'masters' : 'calculation';
    strength = {
      title: `${PHASE_AR[bestPhase.phase]} (${Math.round(bestPhase.accuracy)}%)`,
      detail: `أعلى دقة عندك في ${PHASE_AR[bestPhase.phase]}. نمِّ هذه القوة بتدريبات أعمق لتحولها لميزة حاسمة ضد خصوم أعلى.`,
      actionLabel: growKind === 'endgames' ? 'نهايات متقدمة' : growKind === 'masters' ? 'أدوار الأساتذة' : 'تدريب الحساب',
      route: growKind === 'endgames' ? '/endgames' : growKind === 'masters' ? '/masters' : '/calculation',
      blockKind: growKind,
    };
  }

  // --- 3. Build 7-day Progressive Weekly Plan (65% Weakness/Core + 25% Strength Growth) ---
  const todayIdx = arabicDayIndex(now);
  const weakKind: BlockKind = weakness?.blockKind ?? (profile.rating >= 1000 ? 'strategy' : 'tactics');
  const strengthKind: BlockKind = strength?.blockKind ?? (profile.rating >= 1200 ? 'masters' : 'calculation');
  const weakClean: BlockKind = weakKind === 'tactics' ? (hangingAlert ? 'vision' : 'calculation') : weakKind;

  const KIND_LABEL: Record<BlockKind, string> = {
    vision: 'قطع معلّقة',
    tactics: 'تكتيك وحساب',
    calculation: 'حساب وتصوّر',
    strategy: 'استراتيجية',
    openings: 'افتتاحيات',
    endgames: 'نهايات',
    masters: 'أدوار الأساتذة',
    play: 'مباراة',
    review: 'مراجعة',
  };

  // Rotating 7-day spine: Weakness appears 2x/week, Core pillars fill 3–4 days, Strength growth gets 1–2 days.
  const rawDays: { tag: WeekDayFocus['tag']; kind: BlockKind }[] = [
    { tag: 'weakness', kind: weakClean }, // Saturday: attack #1 weakness fresh
    { tag: 'core', kind: 'openings' }, // Sunday: openings
    { tag: 'core', kind: profile.rating >= 1000 ? 'strategy' : 'endgames' }, // Monday: strategy / endgames
    { tag: 'weakness', kind: weakClean === 'endgames' ? 'calculation' : weakClean }, // Tuesday: reinforce weakness
    { tag: 'core', kind: 'endgames' }, // Wednesday: endgames SRS
    { tag: 'strength', kind: strengthKind }, // Thursday: sharpen your #1 strength!
    { tag: 'core', kind: profile.rating >= 1000 ? 'calculation' : 'openings' }, // Friday: calculation & review
  ];

  const weekSchedule: WeekDayFocus[] = rawDays.map((d, dayIndex) => ({
    dayIndex,
    dayName: WEEK_DAYS[dayIndex],
    tag: d.tag,
    kind: d.kind,
    label: KIND_LABEL[d.kind],
    today: dayIndex === todayIdx,
  }));

  const todaySlot = weekSchedule[todayIdx];
  const secondarySlot = weekSchedule[(todayIdx + 2) % 7];
  const trainableMotif = topMotif && isTacticMotif(topMotif.motif) ? topMotif.motif : undefined;

  let reason: string;
  if (weakness && todaySlot.tag === 'weakness') {
    reason = `مركّزة اليوم على علاج أضعف نقطة عندك: ${weakness.title}`;
  } else if (strength && todaySlot.tag === 'strength') {
    reason = `يوم تنمية نقطة قوتك: ${strength.title} لتحويلها لسلاحك`;
  } else if (weakness) {
    reason = `خطة اليوم المتوالية: ${todaySlot.label} + استمرار علاج ${weakness.title}`;
  } else {
    reason = `خطة اليوم المتوالية: ${todaySlot.label} وتكتيك ومباراة ومراجعة`;
  }

  const adaptive: AdaptiveHints = {
    focusKind: todaySlot.kind,
    extraKind: secondarySlot.kind === todaySlot.kind ? (todaySlot.kind === 'strategy' ? 'calculation' : 'strategy') : secondarySlot.kind,
    tacticMotif: trainableMotif,
    hangingAlert,
    reason,
  };

  return {
    analysedGames: analysed.length,
    onlineGames,
    skills,
    insights,
    weakness,
    strength,
    bestOpening,
    weakOpening,
    weekSchedule,
    adaptive,
  };
}

/** Builds the exact AdaptiveHints for any chosen day of the week (today, yesterday, or any day in the 7-day strip). */
export function adaptiveForDay(report: CoachReport, dayIndex: number): AdaptiveHints {
  const safeIdx = ((dayIndex % 7) + 7) % 7;
  const slot = report.weekSchedule[safeIdx];
  if (!slot || slot.today) return report.adaptive;
  const secondary = report.weekSchedule[(safeIdx + 2) % 7];
  const extraKind = secondary.kind === slot.kind ? (slot.kind === 'strategy' ? 'calculation' : 'strategy') : secondary.kind;
  let reason: string;
  if (report.weakness && slot.tag === 'weakness') {
    reason = `جلسة ${slot.dayName}: علاج أضعف نقطة عندك (${report.weakness.title})`;
  } else if (report.strength && slot.tag === 'strength') {
    reason = `جلسة ${slot.dayName}: تنمية نقطة قوتك (${report.strength.title})`;
  } else {
    reason = `جلسة ${slot.dayName}: محور «${slot.label}» + تكتيك وتطبيق ومراجعة`;
  }
  return {
    ...report.adaptive,
    focusKind: slot.kind,
    extraKind,
    reason,
  };
}
