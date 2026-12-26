// ============================================================================
// STAGE – TECHNIQUE COMPREHENSION REBALANCE ENGINE (ĐẠI TU LĨNH NGỘ CÔNG PHÁP)
// 1. 0–100 normalized progress scale with 6 ranks:
//    0–19: Nhập Môn | 20–39: Sơ Thành | 40–59: Tiểu Thành
//    60–79: Đại Thành | 80–99: Đỉnh Phong | 100: Viên Mãn
// 2. Smooth linear interpolation between breakpoints:
//    - Cultivation (`cultivation`): 1.00× -> 1.15× -> 1.35× -> 1.60× -> 1.80× -> 2.00× (ONLY Qi absorption)
//    - Combat/Secret Art (`combat` / `secret_art`): +0% -> +15% -> +40% -> +75% -> +110% -> +150%
// 3. Viên Mãn Triple Lock:
//    Requires EXP >= xpRequired AND PracticeTime >= practiceDaysRequired AND All Mandatory Conditions completed.
//    If EXP hits 100% before PracticeTime or Mandatory Conditions finish, progress caps at 99% (Đỉnh Phong).
// 4. World-Time Practice Time ("Khổ luyện") + Anti-Farm Combat & Cultivation EXP.
// 5. Mixed Special Conditions for >= Huyền cấp cực phẩm (reusing World, Secret Realms, Inheritances, Bosses, Materials).
// ============================================================================

import { ENEMY_MAP, ITEM_MAP, LOCATION_MAP, REALMS, TECHNIQUE_MAP } from '../data/gameData';
import { inferTechniqueKind } from '../data/items/techniqueMetaConfig';
import {
  COMBAT_PCT_BREAKPOINTS,
  COMPREHENSION_EXP_STAGE_FRACTIONS,
  COMPREHENSION_GLOBAL_SLOT_SCALE,
  COMPREHENSION_LEVEL_META,
  COMPREHENSION_LEVEL_ORDER,
  COMPREHENSION_MAX_PROGRESS,
  COMPREHENSION_PROGRESS_BREAKPOINTS,
  CULTIVATION_MULT_BREAKPOINTS,
  MAX_DAILY_COMPREHENSION_XP_PER_TECH,
  TECHNIQUE_COMPREHENSION_EXP_WEIGHTS,
  getTechniqueConditionById,
  getTechniqueSpecialConditions,
  resolveTechniqueQualityMeta,
  type TechniqueQualityMeta,
} from '../data/techniqueComprehensionData';
import type {
  LogEntry,
  PerfectedTechniqueRecord,
  PlayerState,
  SkillDef,
  TechniqueComprehensionEntry,
  TechniqueComprehensionLevel,
  TechniqueDef,
  TechniqueSpecialConditionSpec,
  WorldState,
} from '../types/game';
import { getPerfectedTechniqueManifestation } from '../data/perfectedTechniqueData';

export {
  COMPREHENSION_LEVEL_META,
  COMPREHENSION_LEVEL_ORDER,
  COMPREHENSION_MAX_PROGRESS,
  MAX_DAILY_COMPREHENSION_XP_PER_TECH,
  TECHNIQUE_COMPREHENSION_EXP_WEIGHTS,
  getTechniqueSpecialConditions,
  resolveTechniqueQualityMeta,
};

// Backward-compatible legacy alias used as reference default cap for Phàm cấp
export const COMPREHENSION_MAX_XP = 180;

export interface TechniqueConditionView {
  spec: TechniqueSpecialConditionSpec;
  current: number;
  target: number;
  completed: boolean;
  optionalRewardClaimed: boolean;
  canClaimMaterialNow: boolean;
  ownedItemQty: number;
}

export interface TechniqueComprehensionStatus {
  entry: TechniqueComprehensionEntry;
  qualityMeta: TechniqueQualityMeta;
  level: TechniqueComprehensionLevel;
  label: string;
  color: string;
  /** 0..100 normalized effective progress (clamped at 99 until Triple Lock completes) */
  progress: number;
  /** Raw EXP-based 0..100 progress ignoring PracticeTime/Condition gate */
  expProgress: number;
  /** 0..100 within current rank bracket */
  progressPct: number;
  xpCurrent: number;
  xpRequired: number;
  xpNeededForNext: number | null;
  practiceDaysCurrent: number;
  practiceDaysRequired: number;
  practiceDaysRemaining: number;
  practicePct: number;
  isCurrentlyPracticing: boolean;
  activePracticeSlotLabel: string | null;
  cultivationMult: number;
  cultivationBonusPct: number;
  maxCultivationMult: number;
  combatEffectivenessPct: number;
  maxCombatEffectivenessPct: number;
  isVienMan: boolean;
  isTripleLockReady: boolean;
  conditions: TechniqueConditionView[];
  mandatoryConditions: TechniqueConditionView[];
  optionalConditions: TechniqueConditionView[];
  mandatoryCompletedCount: number;
  mandatoryTotalCount: number;
  optionalCompletedCount: number;
  optionalTotalCount: number;
  missingVienManReasons: string[];
  nextLevelLabel: string | null;
  unlockHint: string;
}

/**
 * Linear interpolation across breakpoints [0, 20, 40, 60, 80, 100].
 */
export function interpolateBreakpoints(
  progress: number,
  values: readonly [number, number, number, number, number, number]
): number {
  const p = Math.max(0, Math.min(100, Number.isFinite(progress) ? progress : 0));
  if (p <= 0) return values[0];
  if (p >= 100) return values[5];
  for (let i = 0; i < COMPREHENSION_PROGRESS_BREAKPOINTS.length - 1; i += 1) {
    const x0 = COMPREHENSION_PROGRESS_BREAKPOINTS[i];
    const x1 = COMPREHENSION_PROGRESS_BREAKPOINTS[i + 1];
    if (p >= x0 && p <= x1) {
      const t = (p - x0) / (x1 - x0);
      return values[i] + t * (values[i + 1] - values[i]);
    }
  }
  return values[5];
}

export function computeExpProgressFromXp(xp: number, xpRequired: number): number {
  const safeReq = Math.max(1, xpRequired);
  const ratio = Math.max(0, Math.min(1, (Number.isFinite(xp) ? xp : 0) / safeReq));
  if (ratio <= 0) return 0;
  if (ratio >= 1) return 100;
  for (let i = 0; i < COMPREHENSION_EXP_STAGE_FRACTIONS.length - 1; i += 1) {
    const f0 = COMPREHENSION_EXP_STAGE_FRACTIONS[i];
    const f1 = COMPREHENSION_EXP_STAGE_FRACTIONS[i + 1];
    if (ratio >= f0 && ratio <= f1) {
      const t = (ratio - f0) / Math.max(1e-6, f1 - f0);
      const p0 = COMPREHENSION_PROGRESS_BREAKPOINTS[i];
      const p1 = COMPREHENSION_PROGRESS_BREAKPOINTS[i + 1];
      return Number((p0 + t * (p1 - p0)).toFixed(2));
    }
  }
  return 100;
}

export function getXpThresholdForRank(
  level: TechniqueComprehensionLevel,
  xpRequired: number
): number {
  const idx = COMPREHENSION_LEVEL_ORDER.indexOf(level);
  const safeIdx = idx >= 0 ? idx : 0;
  return Math.round(xpRequired * COMPREHENSION_EXP_STAGE_FRACTIONS[safeIdx]);
}

export function resolveRankFromProgress(
  progress: number,
  tripleLockComplete = false
): TechniqueComprehensionLevel {
  const p = Math.max(0, Math.min(100, Number.isFinite(progress) ? progress : 0));
  if (p >= 100 && tripleLockComplete) return 'vien_man';
  if (p >= 80) return 'dinh_phong';
  if (p >= 60) return 'dai_thanh';
  if (p >= 40) return 'tieu_thanh';
  if (p >= 20) return 'so_thanh';
  return 'nhap_mon';
}

export function resolveComprehensionLevel(
  xp: number,
  tech?: TechniqueDef | null,
  tripleLockComplete = false
): TechniqueComprehensionLevel {
  const req = tech ? resolveTechniqueQualityMeta(tech).xpRequired : COMPREHENSION_MAX_XP;
  const pExp = computeExpProgressFromXp(xp, req);
  const capped = !tripleLockComplete && pExp >= 100 ? 99 : pExp;
  return resolveRankFromProgress(capped, tripleLockComplete);
}

export function isTechniqueConditionSatisfiedByState(
  player: PlayerState,
  tech: TechniqueDef,
  entry: TechniqueComprehensionEntry,
  cond: TechniqueSpecialConditionSpec
): { completed: boolean; current: number } {
  const completedSet = new Set(entry.completedConditionIds ?? []);
  const storedCount = Math.max(0, entry.conditionProgress?.[cond.id] ?? 0);

  if (completedSet.has(cond.id)) {
    return { completed: true, current: cond.targetCount };
  }

  switch (cond.category) {
    case 'canh_gioi': {
      const targetRealm = cond.targetRealmIndex ?? 1;
      const reached = (player.realmIndex ?? 0) >= targetRealm;
      return { completed: reached, current: reached ? 1 : 0 };
    }
    case 'bi_canh': {
      const realmId = cond.targetRealmId;
      const cleared = Boolean(realmId && (player.clearedSecretRealmIds ?? []).includes(realmId));
      return { completed: cleared || storedCount >= cond.targetCount, current: cleared ? cond.targetCount : Math.min(cond.targetCount, storedCount) };
    }
    case 'truyen_thua': {
      if (cond.targetInheritanceId) {
        const outcome = player.explorationState?.inheritanceChains?.[cond.targetInheritanceId]?.outcome;
        const done = outcome === 'accepted' || outcome === 'declined';
        return { completed: done || storedCount >= 1, current: done ? 1 : Math.min(1, storedCount) };
      }
      if (cond.targetRuinId) {
        const rp = player.ruinProgress;
        const solved = Boolean(
          rp?.solvedRuinIds?.includes(cond.targetRuinId) ||
            rp?.claimedInheritanceIds?.some((id) => id.includes(cond.targetRuinId!.replace('ruin_', '')))
        );
        return { completed: solved || storedCount >= 1, current: solved ? 1 : Math.min(1, storedCount) };
      }
      return { completed: storedCount >= cond.targetCount, current: Math.min(cond.targetCount, storedCount) };
    }
    case 'thuc_chien': {
      if (cond.targetEnemyId) {
        const defeatedBoss = (player.defeatedBossIds ?? []).includes(cond.targetEnemyId);
        const cur = defeatedBoss ? cond.targetCount : Math.min(cond.targetCount, storedCount);
        return { completed: cur >= cond.targetCount, current: cur };
      }
      const cur = Math.min(cond.targetCount, storedCount);
      return { completed: cur >= cond.targetCount, current: cur };
    }
    case 'ngo_dao': {
      const cur = Math.min(cond.targetCount, storedCount);
      return { completed: cur >= cond.targetCount, current: cur };
    }
    case 'thien_tai_dia_bao': {
      return { completed: storedCount >= cond.targetCount, current: Math.min(cond.targetCount, storedCount) };
    }
    default: {
      return { completed: storedCount >= cond.targetCount, current: Math.min(cond.targetCount, storedCount) };
    }
  }
}

export function normalizeComprehensionEntry(
  raw?: Partial<TechniqueComprehensionEntry> | null,
  tech?: TechniqueDef | null
): TechniqueComprehensionEntry {
  const qualityMeta = tech ? resolveTechniqueQualityMeta(tech) : null;
  const maxXp = qualityMeta ? qualityMeta.xpRequired : 18_000;
  const xp = Math.max(0, Math.min(maxXp, Number((raw?.xp ?? 0).toFixed(2))));
  const practiceDays =
    typeof raw?.practiceDays === 'number' && Number.isFinite(raw.practiceDays)
      ? Math.max(0, Number(raw.practiceDays.toFixed(2)))
      : 0;

  const completedConditionIds = Array.isArray(raw?.completedConditionIds)
    ? Array.from(new Set(raw.completedConditionIds.filter((id): id is string => typeof id === 'string')))
    : [];

  const claimedOptionalRewardIds = Array.isArray(raw?.claimedOptionalRewardIds)
    ? Array.from(new Set(raw.claimedOptionalRewardIds.filter((id): id is string => typeof id === 'string')))
    : [];

  const conditionProgress: Record<string, number> = {};
  if (raw?.conditionProgress && typeof raw.conditionProgress === 'object') {
    for (const [k, v] of Object.entries(raw.conditionProgress)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        conditionProgress[k] = Number(v.toFixed(2));
      }
    }
  }

  let tripleLockComplete = false;
  if (tech && qualityMeta) {
    const specs = getTechniqueSpecialConditions(tech);
    const reqSpecs = specs.filter((s) => s.required);
    const allReqDone = reqSpecs.every((s) => completedConditionIds.includes(s.id));
    tripleLockComplete =
      xp >= qualityMeta.xpRequired &&
      practiceDays >= qualityMeta.practiceDaysRequired &&
      allReqDone;
  } else {
    // Legacy structural fallback when tech def not provided: never grant free vien_man without practiceDays
    tripleLockComplete = raw?.level === 'vien_man' && practiceDays > 0;
  }

  const level = resolveComprehensionLevel(xp, tech, tripleLockComplete);

  return {
    xp,
    level,
    practiceDays,
    dailyGainDay:
      typeof raw?.dailyGainDay === 'number' && Number.isFinite(raw.dailyGainDay)
        ? Math.max(0, Math.floor(raw.dailyGainDay))
        : undefined,
    dailyGainAmount:
      typeof raw?.dailyGainAmount === 'number' && Number.isFinite(raw.dailyGainAmount)
        ? Math.max(0, Number(raw.dailyGainAmount.toFixed(2)))
        : 0,
    totalDaysTrained:
      typeof raw?.totalDaysTrained === 'number' && Number.isFinite(raw.totalDaysTrained)
        ? Math.max(0, Number(raw.totalDaysTrained.toFixed(2)))
        : 0,
    totalCombatUses:
      typeof raw?.totalCombatUses === 'number' && Number.isFinite(raw.totalCombatUses)
        ? Math.max(0, Math.floor(raw.totalCombatUses))
        : 0,
    conditionProgress: Object.keys(conditionProgress).length > 0 ? conditionProgress : undefined,
    completedConditionIds: completedConditionIds.length > 0 ? completedConditionIds : undefined,
    claimedOptionalRewardIds:
      claimedOptionalRewardIds.length > 0 ? claimedOptionalRewardIds : undefined,
    lastBattleKey: typeof raw?.lastBattleKey === 'string' ? raw.lastBattleKey : undefined,
    lastBattleActionCount:
      typeof raw?.lastBattleActionCount === 'number' && Number.isFinite(raw.lastBattleActionCount)
        ? Math.max(0, Math.floor(raw.lastBattleActionCount))
        : undefined,
    lastBattleXp:
      typeof raw?.lastBattleXp === 'number' && Number.isFinite(raw.lastBattleXp)
        ? Math.max(0, Number(raw.lastBattleXp.toFixed(2)))
        : undefined,
    lastSkillCastId: typeof raw?.lastSkillCastId === 'string' ? raw.lastSkillCastId : undefined,
    comprehensionNotes: Array.isArray(raw?.comprehensionNotes)
      ? raw.comprehensionNotes.filter((n): n is string => typeof n === 'string').slice(-12)
      : undefined,
    vienManUnlockedDay:
      tripleLockComplete && typeof raw?.vienManUnlockedDay === 'number'
        ? raw.vienManUnlockedDay
        : undefined,
  };
}

export function getTechniqueComprehensionEntry(
  player: PlayerState,
  techId?: string | null
): TechniqueComprehensionEntry {
  if (!techId) return normalizeComprehensionEntry();
  return normalizeComprehensionEntry(player.techniqueComprehension?.[techId], TECHNIQUE_MAP[techId]);
}

export function getEquippedTechniqueSlotInfo(
  player: PlayerState,
  techId: string
): { equipped: boolean; slotType: 'primary' | 'secondary' | 'secret_art' | null; slotLabel: string | null } {
  if (player.activeTechniqueId === techId) {
    return { equipped: true, slotType: 'primary', slotLabel: 'Đang Chủ tu' };
  }
  if (player.activeSecretArtId === techId) {
    return { equipped: true, slotType: 'secret_art', slotLabel: 'Đang Bí thuật' };
  }
  if ((player.secondaryTechniqueIds ?? []).includes(techId)) {
    return { equipped: true, slotType: 'secondary', slotLabel: 'Đang Phụ tu' };
  }
  return { equipped: false, slotType: null, slotLabel: null };
}

export function getTechniqueComprehensionStatus(
  player: PlayerState,
  tech: TechniqueDef
): TechniqueComprehensionStatus {
  const qualityMeta = resolveTechniqueQualityMeta(tech);
  const entry = getTechniqueComprehensionEntry(player, tech.id);
  const kind = inferTechniqueKind(tech);
  const specs = getTechniqueSpecialConditions(tech);
  const claimedSet = new Set(entry.claimedOptionalRewardIds ?? []);

  const conditions: TechniqueConditionView[] = specs.map((spec) => {
    const evalState = isTechniqueConditionSatisfiedByState(player, tech, entry, spec);
    const ownedItemQty =
      spec.category === 'thien_tai_dia_bao' && spec.targetItemId
        ? (player.inventory ?? []).find((slot) => slot.itemId === spec.targetItemId)?.qty ?? 0
        : 0;
    return {
      spec,
      current: evalState.current,
      target: spec.targetCount,
      completed: evalState.completed,
      optionalRewardClaimed: claimedSet.has(spec.id),
      canClaimMaterialNow:
        spec.category === 'thien_tai_dia_bao' && !evalState.completed && ownedItemQty >= spec.targetCount,
      ownedItemQty,
    };
  });

  const mandatoryConditions = conditions.filter((c) => c.spec.required);
  const optionalConditions = conditions.filter((c) => !c.spec.required);
  const mandatoryCompletedCount = mandatoryConditions.filter((c) => c.completed).length;
  const mandatoryTotalCount = mandatoryConditions.length;
  const optionalCompletedCount = optionalConditions.filter((c) => c.completed).length;
  const optionalTotalCount = optionalConditions.length;

  const xpCurrent = Math.min(qualityMeta.xpRequired, entry.xp);
  const xpRequired = qualityMeta.xpRequired;
  const practiceDaysCurrent = entry.practiceDays ?? 0;
  const practiceDaysRequired = qualityMeta.practiceDaysRequired;
  const practiceDaysRemaining = Math.max(0, Number((practiceDaysRequired - practiceDaysCurrent).toFixed(1)));
  const practicePct = Math.max(
    0,
    Math.min(100, Math.round((practiceDaysCurrent / Math.max(1, practiceDaysRequired)) * 100))
  );

  const missingVienManReasons: string[] = [];
  if (xpCurrent < xpRequired) {
    missingVienManReasons.push(
      `Thiếu ${Math.ceil(xpRequired - xpCurrent)} EXP lĩnh ngộ (${Math.floor(xpCurrent)}/${xpRequired})`
    );
  }
  if (practiceDaysCurrent < practiceDaysRequired) {
    missingVienManReasons.push(
      `Thiếu ${Math.ceil(practiceDaysRemaining)} ngày khổ luyện (${Math.floor(practiceDaysCurrent)}/${practiceDaysRequired} ngày)`
    );
  }
  for (const mc of mandatoryConditions) {
    if (!mc.completed) {
      missingVienManReasons.push(`Chưa hoàn thành cơ duyên bắt buộc: ${mc.spec.title}`);
    }
  }

  const isTripleLockReady = missingVienManReasons.length === 0;
  const expProgress = computeExpProgressFromXp(xpCurrent, xpRequired);
  const progress = isTripleLockReady ? 100 : Math.min(99, Number(expProgress.toFixed(1)));
  const level = resolveRankFromProgress(progress, isTripleLockReady);
  const meta = COMPREHENSION_LEVEL_META[level];

  const cultivationMult =
    kind === 'cultivation'
      ? Number(interpolateBreakpoints(progress, CULTIVATION_MULT_BREAKPOINTS).toFixed(4))
      : 1;
  const cultivationBonusPct =
    kind === 'cultivation' ? Math.round((cultivationMult - 1) * 100) : 0;

  const combatEffectivenessPct =
    kind === 'cultivation'
      ? 0
      : Math.round(interpolateBreakpoints(progress, COMBAT_PCT_BREAKPOINTS));

  const idx = COMPREHENSION_LEVEL_ORDER.indexOf(level);
  const nextLv =
    idx >= 0 && idx + 1 < COMPREHENSION_LEVEL_ORDER.length
      ? COMPREHENSION_LEVEL_ORDER[idx + 1]
      : null;
  const nextMeta = nextLv ? COMPREHENSION_LEVEL_META[nextLv] : null;

  let progressPct = 100;
  let xpNeededForNext: number | null = null;
  if (nextLv && nextMeta) {
    if (nextLv === 'vien_man' && xpCurrent >= xpRequired) {
      progressPct = 99;
      xpNeededForNext = 0;
    } else {
      const span = Math.max(1, meta.maxProgress + 1 - meta.minProgress);
      progressPct = Math.max(0, Math.min(99, Math.round(((progress - meta.minProgress) / span) * 100)));
      const nextXpTarget = getXpThresholdForRank(nextLv, xpRequired);
      xpNeededForNext = Math.max(0, Math.ceil(nextXpTarget - xpCurrent));
    }
  }

  const slotInfo = getEquippedTechniqueSlotInfo(player, tech.id);
  const unlockHint =
    kind === 'cultivation'
      ? 'Trang bị làm Chủ tu (hoặc Phụ tu) rồi tu luyện / bế quan / vận hành World Time để tích lũy EXP và ngày khổ luyện.'
      : 'Trang bị công pháp/bí thuật, thi triển chiêu thức trước đối thủ xứng tầm và tích lũy ngày khổ luyện để đột phá.';

  return {
    entry: { ...entry, level },
    qualityMeta,
    level,
    label: meta.label,
    color: meta.color,
    progress,
    expProgress,
    progressPct,
    xpCurrent,
    xpRequired,
    xpNeededForNext,
    practiceDaysCurrent,
    practiceDaysRequired,
    practiceDaysRemaining,
    practicePct,
    isCurrentlyPracticing: slotInfo.equipped && !Boolean((player as PlayerState & { gameOver?: boolean }).gameOver),
    activePracticeSlotLabel: slotInfo.slotLabel,
    cultivationMult,
    cultivationBonusPct,
    maxCultivationMult: kind === 'cultivation' ? 2.0 : 1.0,
    combatEffectivenessPct,
    maxCombatEffectivenessPct: kind === 'cultivation' ? 0 : 150,
    isVienMan: level === 'vien_man' && isTripleLockReady,
    isTripleLockReady,
    conditions,
    mandatoryConditions,
    optionalConditions,
    mandatoryCompletedCount,
    mandatoryTotalCount,
    optionalCompletedCount,
    optionalTotalCount,
    missingVienManReasons,
    nextLevelLabel: nextMeta?.label ?? null,
    unlockHint,
  };
}

/**
 * Cultivation absorption multiplier from comprehension.
 * STRICT RULE: ONLY `cultivation` techniques gain Qi absorption bonus (1.00× .. 2.00× smooth interpolated).
 * `combat` and `secret_art` ALWAYS return 1.00× (0%).
 */
export function getTechniqueComprehensionCultivationMult(
  player: PlayerState,
  tech?: TechniqueDef | null
): { mult: number; bonusPct: number; level: TechniqueComprehensionLevel } {
  if (!tech) return { mult: 1, bonusPct: 0, level: 'nhap_mon' };
  const kind = inferTechniqueKind(tech);
  const status = getTechniqueComprehensionStatus(player, tech);
  if (kind !== 'cultivation') {
    return { mult: 1, bonusPct: 0, level: status.level };
  }
  return {
    mult: status.cultivationMult,
    bonusPct: status.cultivationBonusPct,
    level: status.level,
  };
}

/**
 * Combat/skill effectiveness bonus % from technique comprehension (+0% .. +150% smooth interpolated).
 * STRICT RULE: ONLY applies to `combat` / `secret_art` techniques when casting their own skills.
 * `cultivation` techniques return 0%.
 */
export function getTechniqueComprehensionCombatPct(
  player: PlayerState,
  tech?: TechniqueDef | null,
  _skill?: SkillDef | null
): number {
  if (!tech) return 0;
  const kind = inferTechniqueKind(tech);
  if (kind === 'cultivation') return 0;
  return getTechniqueComprehensionStatus(player, tech).combatEffectivenessPct;
}

export function getDailyComprehensionCap(tech?: TechniqueDef | null): number {
  if (!tech) return MAX_DAILY_COMPREHENSION_XP_PER_TECH;
  return resolveTechniqueQualityMeta(tech).dailyXpCap;
}

/**
 * Ensures every known technique has an initialized normalized entry in `techniqueComprehension`.
 */
export function ensureTechniqueComprehensionDefaults(player: PlayerState): PlayerState {
  const known = new Set<string>([
    player.activeTechniqueId || 'dan_khi_quyet',
    ...(player.knownTechniqueIds ?? []),
    ...(player.secondaryTechniqueIds ?? []),
    ...(player.activeSecretArtId ? [player.activeSecretArtId] : []),
  ]);
  const current = player.techniqueComprehension ?? {};
  let changed = !player.techniqueComprehension;
  const nextMap: Record<string, TechniqueComprehensionEntry> = {};

  for (const [tid, raw] of Object.entries(current)) {
    nextMap[tid] = normalizeComprehensionEntry(raw, TECHNIQUE_MAP[tid]);
  }
  for (const tid of known) {
    if (!tid) continue;
    if (!nextMap[tid]) {
      nextMap[tid] = normalizeComprehensionEntry(undefined, TECHNIQUE_MAP[tid]);
      changed = true;
    }
  }
  if (!changed) return player;
  return { ...player, techniqueComprehension: nextMap };
}

/**
 * Advances World Time Practice Days ("Khổ luyện") ONLY for currently equipped active/secondary/secret-art
 * techniques. Deduplicates overlapping slots so a technique never gains 2× time!
 * Unequipped techniques stay paused and retain existing `practiceDays`.
 */
export function advanceTechniquePracticeTime(
  player: PlayerState,
  worldDays: number,
  options?: {
    activity?: 'cultivation' | 'seclusion' | 'combat' | 'explore' | 'realm' | 'rest' | 'idle';
    currentDay?: number;
  }
): {
  player: PlayerState;
  unlockedVienManIds: string[];
} {
  if (!Number.isFinite(worldDays) || worldDays <= 0) {
    return { player, unlockedVienManIds: [] };
  }
  const activity = options?.activity ?? (player.seclusion?.active ? 'seclusion' : 'idle');
  let nextPlayer = ensureTechniqueComprehensionDefaults(player);
  const nextMap = { ...(nextPlayer.techniqueComprehension ?? {}) };
  const visited = new Set<string>();
  const unlockedVienManIds: string[] = [];

  const applyForSlot = (techId: string | undefined | null, slot: 'primary' | 'secondary' | 'secret_art') => {
    if (!techId || visited.has(techId)) return;
    const tech = TECHNIQUE_MAP[techId];
    if (!tech) return;
    visited.add(techId);

    const kind = inferTechniqueKind(tech);
    let weight = 0;
    if (activity === 'cultivation' || activity === 'seclusion') {
      if (slot === 'primary') weight = kind === 'cultivation' ? 1.0 : 0.75;
      else if (slot === 'secondary') weight = kind === 'cultivation' ? 0.65 : 0.45;
      else weight = 0.5;
    } else if (activity === 'combat' || activity === 'realm' || activity === 'explore') {
      if (slot === 'primary') weight = 1.0;
      else if (slot === 'secret_art') weight = 0.9;
      else weight = 0.65;
    } else if (activity === 'rest') {
      weight = slot === 'primary' ? 0.25 : 0.15;
    } else {
      // Passive World Time progression while game is running (unpaused)
      weight = slot === 'primary' ? 0.5 : 0.3;
    }

    const delta = Number((worldDays * weight).toFixed(2));
    if (delta <= 0) return;

    const prevEntry = normalizeComprehensionEntry(nextMap[techId], tech);
    const updatedRaw: TechniqueComprehensionEntry = {
      ...prevEntry,
      practiceDays: Number(((prevEntry.practiceDays ?? 0) + delta).toFixed(2)),
      totalDaysTrained: Number(((prevEntry.totalDaysTrained ?? 0) + delta).toFixed(2)),
    };
    const normalized = normalizeComprehensionEntry(updatedRaw, tech);
    if (normalized.level === 'vien_man' && prevEntry.level !== 'vien_man') {
      if (options?.currentDay !== undefined) {
        normalized.vienManUnlockedDay = options.currentDay;
      }
      unlockedVienManIds.push(techId);
    }
    nextMap[techId] = normalized;
  };

  // Primary takes priority in Set deduplication; invalid duplicates cannot multiply time
  applyForSlot(nextPlayer.activeTechniqueId, 'primary');
  applyForSlot(nextPlayer.activeSecretArtId, 'secret_art');
  for (const secId of nextPlayer.secondaryTechniqueIds ?? []) {
    applyForSlot(secId, 'secondary');
  }

  nextPlayer = syncPerfectedTechniqueUnlocks(
    { ...nextPlayer, techniqueComprehension: nextMap },
    options?.currentDay ?? 1
  ).player;
  return { player: nextPlayer, unlockedVienManIds };
}

export interface EquippedComprehensionSlotInfo {
  tech: TechniqueDef;
  slot: 'primary' | 'secondary' | 'secret_art';
  expWeight: number;
}

/**
 * Returns deduplicated valid equipped techniques eligible for active comprehension practice.
 */
export function getEquippedComprehensionSlots(player: PlayerState): EquippedComprehensionSlotInfo[] {
  const seen = new Set<string>();
  const slots: EquippedComprehensionSlotInfo[] = [];

  const push = (tid: string | undefined | null, slot: 'primary' | 'secondary' | 'secret_art') => {
    if (!tid || seen.has(tid)) return;
    const tech = TECHNIQUE_MAP[tid];
    if (!tech) return;
    seen.add(tid);
    const kind = inferTechniqueKind(tech);
    const expWeight =
      slot === 'primary'
        ? kind === 'cultivation'
          ? TECHNIQUE_COMPREHENSION_EXP_WEIGHTS.primary
          : TECHNIQUE_COMPREHENSION_EXP_WEIGHTS.combat
        : slot === 'secondary'
          ? kind === 'cultivation'
            ? TECHNIQUE_COMPREHENSION_EXP_WEIGHTS.secondary
            : TECHNIQUE_COMPREHENSION_EXP_WEIGHTS.combat
          : TECHNIQUE_COMPREHENSION_EXP_WEIGHTS.combat;
    slots.push({ tech, slot, expWeight });
  };

  push(player.activeTechniqueId, 'primary');
  for (const secId of player.secondaryTechniqueIds ?? []) {
    push(secId, 'secondary');
  }
  push(player.activeSecretArtId, 'secret_art');
  return slots;
}

/**
 * Idempotently records permanent Perfected Technique Manifestation ("Viên Mãn Dị Hóa") unlocks
 * whenever a technique of gradeTier >= 'huyen' completes Triple Lock Viên Mãn.
 * Never revokes an already unlocked entry upon unequip/swap/reload.
 */
export function syncPerfectedTechniqueUnlocks(
  player: PlayerState,
  currentDay = 1
): {
  player: PlayerState;
  newlyUnlockedTechIds: string[];
} {
  const existingPerfected: Record<string, PerfectedTechniqueRecord> = {
    ...(player.perfectedTechniques ?? {}),
  };
  const newlyUnlockedTechIds: string[] = [];
  const compEntries = player.techniqueComprehension ?? {};
  const candidateIds = new Set<string>([
    player.activeTechniqueId,
    ...(player.secondaryTechniqueIds ?? []),
    ...(player.activeSecretArtId ? [player.activeSecretArtId] : []),
    ...(player.knownTechniqueIds ?? []),
    ...Object.keys(compEntries),
  ]);

  for (const tid of candidateIds) {
    if (!tid || existingPerfected[tid]) continue;
    const tech = TECHNIQUE_MAP[tid];
    if (!tech) continue;
    const status = getTechniqueComprehensionStatus(player, tech);
    if (!status.isVienMan) continue;
    const manifestation = getPerfectedTechniqueManifestation(tech);
    if (!manifestation) continue;

    existingPerfected[tid] = {
      techniqueId: tid,
      unlockedDay: status.entry.vienManUnlockedDay ?? currentDay,
      effectId: manifestation.cultivationEffect?.id,
      skillId: manifestation.exclusiveSkill?.id,
    };
    newlyUnlockedTechIds.push(tid);
  }

  if (newlyUnlockedTechIds.length === 0) {
    return { player, newlyUnlockedTechIds };
  }

  let nextLifespan = player.lifespan;
  let nextLifespanBonus = player.lifespanBonus ?? 0;
  let nextQiPurity = player.qiPurity ?? 55;
  let nextStability = player.foundationStability ?? 85;
  for (const tid of newlyUnlockedTechIds) {
    const eff = getPerfectedTechniqueManifestation(tid)?.cultivationEffect;
    if (!eff) continue;
    if (eff.kind === 'lifespan_nourish' && eff.scope === 'permanent') {
      const prevCap = Object.values(player.perfectedTechniques ?? {}).reduce((sum, rec) => {
        const prevEff = getPerfectedTechniqueManifestation(rec.techniqueId)?.cultivationEffect;
        return prevEff?.kind === 'lifespan_nourish' ? sum + prevEff.primaryValue : sum;
      }, 0);
      const added = Math.max(0, Math.min(eff.maxStackCap, prevCap + eff.primaryValue) - Math.min(eff.maxStackCap, prevCap));
      if (added > 0) {
        nextLifespan += added;
        nextLifespanBonus += added;
      }
    } else if (eff.kind === 'qi_purity' && eff.scope === 'permanent') {
      nextQiPurity = Math.min(100, nextQiPurity + eff.primaryValue);
      nextStability = Math.min(100, nextStability + (eff.secondaryValue ?? 1));
    }
  }

  return {
    player: {
      ...player,
      lifespan: nextLifespan,
      lifespanBonus: nextLifespanBonus,
      qiPurity: nextQiPurity,
      foundationStability: nextStability,
      perfectedTechniques: existingPerfected,
    },
    newlyUnlockedTechIds,
  };
}

/**
 * Computes Global Daily Comprehension EXP Budget scaling with diminishing returns
 * by valid equipped slot count (1 -> 1.00×, 2 -> 1.55×, 3 -> 1.95×, 4+ -> 2.25×).
 */
export function getDailyComprehensionBudgetStatus(
  player: PlayerState,
  currentDay: number,
  includeTargetTech?: TechniqueDef | null
): {
  activeSlotCount: number;
  slotDiminishingMult: number;
  baseReferenceCap: number;
  globalDailyCap: number;
  usedToday: number;
  remainingGlobal: number;
} {
  const activeSlots = getEquippedComprehensionSlots(player);
  const activeSlotCount = Math.max(1, activeSlots.length);
  const idx = Math.min(COMPREHENSION_GLOBAL_SLOT_SCALE.length - 1, activeSlotCount);
  const slotDiminishingMult = COMPREHENSION_GLOBAL_SLOT_SCALE[idx];

  let baseReferenceCap = includeTargetTech ? getDailyComprehensionCap(includeTargetTech) : 0;
  for (const s of activeSlots) {
    const cap = getDailyComprehensionCap(s.tech);
    if (cap > baseReferenceCap) baseReferenceCap = cap;
  }
  if (baseReferenceCap <= 0) {
    baseReferenceCap = MAX_DAILY_COMPREHENSION_XP_PER_TECH;
  }

  const globalDailyCap = Math.round(baseReferenceCap * slotDiminishingMult);
  const prevDay = player.dailyComprehensionBudgetDay;
  // Clock rollback protection: currentDay <= prevDay retains same-day usage
  const usedToday =
    prevDay !== undefined && currentDay <= prevDay
      ? Math.max(0, player.dailyComprehensionBudgetUsed ?? 0)
      : 0;
  const remainingGlobal = Math.max(0, globalDailyCap - usedToday);

  return {
    activeSlotCount,
    slotDiminishingMult,
    baseReferenceCap,
    globalDailyCap,
    usedToday,
    remainingGlobal,
  };
}

/**
 * Grants comprehension EXP to a specific known technique, enforcing:
 *   - Must be known/equipped
 *   - Quality-scaled xpRequired ceiling
 *   - Quality-scaled daily cap with clock rollback protection
 *   - Optional practiceDays increment when called standalone
 */
export function grantTechniqueComprehensionXp(
  player: PlayerState,
  techId: string,
  rawGain: number,
  currentDay: number,
  opts?: {
    daysSpan?: number;
    trainedDaysIncrement?: number;
    combatUsesIncrement?: number;
    bypassDailyCap?: boolean;
    requireEquipped?: boolean;
    battleTrack?: {
      battleKey: string;
      nextActionCount: number;
      nextBattleXp: number;
      skillId?: string;
    };
  }
): {
  player: PlayerState;
  gainedXp: number;
  previousLevel: TechniqueComprehensionLevel;
  nextLevel: TechniqueComprehensionLevel;
  leveledUp: boolean;
} {
  const tech = TECHNIQUE_MAP[techId];
  const isEquipped =
    player.activeTechniqueId === techId ||
    player.activeSecretArtId === techId ||
    (player.secondaryTechniqueIds ?? []).includes(techId);
  const isKnown = isEquipped || (player.knownTechniqueIds ?? []).includes(techId);

  if (
    !tech ||
    !isKnown ||
    (opts?.requireEquipped && !isEquipped) ||
    !Number.isFinite(rawGain) ||
    rawGain <= 0
  ) {
    const existing = getTechniqueComprehensionEntry(player, techId);
    return {
      player,
      gainedXp: 0,
      previousLevel: existing.level,
      nextLevel: existing.level,
      leveledUp: false,
    };
  }

  const qualityMeta = resolveTechniqueQualityMeta(tech);
  const prev = getTechniqueComprehensionEntry(player, techId);
  const daysSpan = Math.max(1, Math.round(opts?.daysSpan ?? 1));
  const effectiveEndDay = currentDay + daysSpan - 1;
  const isClockRollback =
    !opts?.bypassDailyCap &&
    ((player.dailyComprehensionBudgetDay !== undefined && effectiveEndDay < player.dailyComprehensionBudgetDay) ||
      (prev.dailyGainDay !== undefined && effectiveEndDay < prev.dailyGainDay));
  if (isClockRollback) {
    return {
      player,
      gainedXp: 0,
      previousLevel: prev.level,
      nextLevel: prev.level,
      leveledUp: false,
    };
  }
  const dailyCap = getDailyComprehensionCap(tech);
  const maxAllowance = dailyCap * daysSpan;
  const sameDayUsed =
    prev.dailyGainDay !== undefined && currentDay <= prev.dailyGainDay
      ? (prev.dailyGainAmount ?? 0)
      : 0;
  const remainingPerTechAllowance = opts?.bypassDailyCap
    ? qualityMeta.xpRequired
    : Math.max(0, maxAllowance - sameDayUsed);

  const globalStatus = getDailyComprehensionBudgetStatus(player, currentDay, tech);
  const remainingGlobalAllowance = opts?.bypassDailyCap
    ? qualityMeta.xpRequired
    : Math.max(0, globalStatus.globalDailyCap * daysSpan - globalStatus.usedToday);

  const headroom = Math.max(0, qualityMeta.xpRequired - prev.xp);
  const actualGain = Number(
    Math.min(rawGain, remainingPerTechAllowance, remainingGlobalAllowance, headroom).toFixed(2)
  );
  const nextXp = Number(Math.min(qualityMeta.xpRequired, prev.xp + actualGain).toFixed(2));

  const nextPracticeDays =
    opts?.trainedDaysIncrement && opts.trainedDaysIncrement > 0
      ? Number(((prev.practiceDays ?? 0) + opts.trainedDaysIncrement).toFixed(2))
      : (prev.practiceDays ?? 0);

  const updatedRaw: TechniqueComprehensionEntry = {
    ...prev,
    xp: nextXp,
    practiceDays: nextPracticeDays,
    dailyGainDay: prev.dailyGainDay !== undefined ? Math.max(prev.dailyGainDay, currentDay) : currentDay,
    dailyGainAmount: opts?.bypassDailyCap
      ? prev.dailyGainAmount ?? 0
      : Number((sameDayUsed + actualGain).toFixed(2)),
    totalDaysTrained: Number(((prev.totalDaysTrained ?? 0) + Math.max(0, opts?.trainedDaysIncrement ?? 0)).toFixed(2)),
    totalCombatUses: (prev.totalCombatUses ?? 0) + Math.max(0, opts?.combatUsesIncrement ?? 0),
    ...(opts?.battleTrack
      ? {
          lastBattleKey: opts.battleTrack.battleKey,
          lastBattleActionCount: opts.battleTrack.nextActionCount,
          lastBattleXp: opts.battleTrack.nextBattleXp,
          lastSkillCastId: opts.battleTrack.skillId ?? prev.lastSkillCastId,
        }
      : {}),
  };

  const nextEntry = normalizeComprehensionEntry(updatedRaw, tech);
  if (nextEntry.level === 'vien_man' && prev.level !== 'vien_man' && !nextEntry.vienManUnlockedDay) {
    nextEntry.vienManUnlockedDay = currentDay;
  }

  const nextBudgetDay =
    player.dailyComprehensionBudgetDay !== undefined
      ? Math.max(player.dailyComprehensionBudgetDay, effectiveEndDay)
      : effectiveEndDay;
  const nextBudgetUsed = opts?.bypassDailyCap
    ? globalStatus.usedToday
    : Number((globalStatus.usedToday + actualGain).toFixed(2));

  const nextPlayer = syncPerfectedTechniqueUnlocks(
    {
      ...player,
      dailyComprehensionBudgetDay: nextBudgetDay,
      dailyComprehensionBudgetUsed: nextBudgetUsed,
      techniqueComprehension: {
        ...(player.techniqueComprehension ?? {}),
        [techId]: nextEntry,
      },
    },
    currentDay
  ).player;

  return {
    player: nextPlayer,
    gainedXp: actualGain,
    previousLevel: prev.level,
    nextLevel: nextEntry.level,
    leveledUp: COMPREHENSION_LEVEL_ORDER.indexOf(nextEntry.level) > COMPREHENSION_LEVEL_ORDER.indexOf(prev.level),
  };
}

/**
 * Grants comprehension EXP from real cultivation / seclusion time.
 * Simultaneous weights:
 *   - Primary cultivation technique: 100% (`1.0`)
 *   - Secondary cultivation techniques (distinct & valid): 60% (`0.60`)
 *   - Combat / Secret Art & unequipped techniques: 0 EXP during meditation.
 * Subject to combined per-tech cap + Global Daily Comprehension Budget.
 */
export function advanceCultivationComprehension(
  player: PlayerState,
  days: number,
  currentDay: number,
  options?: { seclusionBonusMult?: number; includePracticeDays?: boolean }
): {
  player: PlayerState;
  levelUps: Array<{ techId: string; techName: string; from: TechniqueComprehensionLevel; to: TechniqueComprehensionLevel }>;
} {
  if (!Number.isFinite(days) || days <= 0) {
    return { player, levelUps: [] };
  }
  const compStat = Math.max(5, player.stats?.comprehension ?? 10);
  const statFactor = 1 + Math.min(0.45, Math.max(0, (compStat - 10) * 0.012));
  const secMult = Math.max(1, options?.seclusionBonusMult ?? 1);
  const includePractice = options?.includePracticeDays ?? true;
  const dailyXpBase = 2.6 * statFactor * secMult;

  let nextPlayer = ensureTechniqueComprehensionDefaults(player);
  const levelUps: Array<{
    techId: string;
    techName: string;
    from: TechniqueComprehensionLevel;
    to: TechniqueComprehensionLevel;
  }> = [];

  const activeTech = TECHNIQUE_MAP[nextPlayer.activeTechniqueId];
  if (activeTech && inferTechniqueKind(activeTech) === 'cultivation') {
    const res = grantTechniqueComprehensionXp(
      nextPlayer,
      activeTech.id,
      dailyXpBase * days * TECHNIQUE_COMPREHENSION_EXP_WEIGHTS.primary,
      currentDay,
      {
        daysSpan: days,
        trainedDaysIncrement: includePractice ? days : 0,
        requireEquipped: true,
      }
    );
    nextPlayer = res.player;
    if (res.leveledUp) {
      levelUps.push({
        techId: activeTech.id,
        techName: activeTech.name,
        from: res.previousLevel,
        to: res.nextLevel,
      });
    }
  }

  const visitedSec = new Set<string>();
  for (const secId of nextPlayer.secondaryTechniqueIds ?? []) {
    if (!secId || secId === nextPlayer.activeTechniqueId || visitedSec.has(secId)) continue;
    visitedSec.add(secId);
    const secTech = TECHNIQUE_MAP[secId];
    if (!secTech || inferTechniqueKind(secTech) !== 'cultivation') continue;
    const res = grantTechniqueComprehensionXp(
      nextPlayer,
      secTech.id,
      dailyXpBase * days * TECHNIQUE_COMPREHENSION_EXP_WEIGHTS.secondary,
      currentDay,
      {
        daysSpan: days,
        trainedDaysIncrement: includePractice ? Number((days * 0.65).toFixed(2)) : 0,
        requireEquipped: true,
      }
    );
    nextPlayer = res.player;
    if (res.leveledUp) {
      levelUps.push({
        techId: secTech.id,
        techName: secTech.name,
        from: res.previousLevel,
        to: res.nextLevel,
      });
    }
  }

  return { player: nextPlayer, levelUps };
}

/**
 * Computes anti-farm realm difference factor for combat EXP:
 *  - Stronger enemy (realmDiff >= 1): 1.15×
 *  - Equal realm (0): 1.00×
 *  - Slightly weaker (-1): 0.65×
 *  - Much weaker (-2): 0.25×
 *  - Trivial (-3 or lower): 0.05×
 */
export function getCombatRealmDiffFactor(playerRealmIndex: number, enemyRealmIndex: number): number {
  const diff = enemyRealmIndex - playerRealmIndex;
  if (diff >= 1) return 1.15;
  if (diff === 0) return 1.0;
  if (diff === -1) return 0.65;
  if (diff === -2) return 0.25;
  return 0.05;
}

/**
 * Anti-farm combat skill cast comprehension progression (weight = 0.40 of base combat scale).
 * Only equipped/actively cast combat & secret_art techniques earn EXP.
 */
export function advanceCombatActionComprehension(
  player: PlayerState,
  techId: string,
  currentDay: number,
  opts: {
    enemyRealmIndex: number;
    battleKey: string;
    skillId?: string;
    isSpar?: boolean;
    isBoss?: boolean;
  }
): {
  player: PlayerState;
  gainedXp: number;
  leveledUp: boolean;
  techName?: string;
  nextLevel: TechniqueComprehensionLevel;
} {
  const tech = TECHNIQUE_MAP[techId];
  const isEquipped =
    player.activeTechniqueId === techId ||
    player.activeSecretArtId === techId ||
    (player.secondaryTechniqueIds ?? []).includes(techId);
  if (!tech || !isEquipped) {
    return { player, gainedXp: 0, leveledUp: false, nextLevel: 'nhap_mon' };
  }

  const prev = getTechniqueComprehensionEntry(player, techId);
  const sameBattle = prev.lastBattleKey === opts.battleKey;
  const prevActions = sameBattle ? (prev.lastBattleActionCount ?? 0) : 0;
  const prevBattleXp = sameBattle ? (prev.lastBattleXp ?? 0) : 0;

  const perBattleCap = Math.min(28, Math.max(12, Math.round(getDailyComprehensionCap(tech) * 0.55)));
  const remainingBattleHeadroom = Math.max(0, perBattleCap - prevBattleXp);

  // Diminishing returns per cast within same combat; hard cutoff after 6 casts per battle
  const castIdx = prevActions + 1;
  let castFactor = 0;
  if (castIdx <= 2) castFactor = 1.0;
  else if (castIdx <= 4) castFactor = 0.6;
  else if (castIdx <= 6) castFactor = 0.25;
  else castFactor = 0;

  const repeatedSkillFactor =
    sameBattle && opts.skillId && prev.lastSkillCastId === opts.skillId ? 0.65 : 1.0;

  const realmFactor = getCombatRealmDiffFactor(player.realmIndex, opts.enemyRealmIndex);
  const sparFactor = opts.isSpar ? 0.45 : 1.0;
  const bossFactor = opts.isBoss && !opts.isSpar ? 1.2 : 1.0;

  const baseActionXp =
    12.0 *
    TECHNIQUE_COMPREHENSION_EXP_WEIGHTS.combat *
    realmFactor *
    castFactor *
    repeatedSkillFactor *
    sparFactor *
    bossFactor;
  const cappedActionXp = Math.min(baseActionXp, remainingBattleHeadroom);

  const res = grantTechniqueComprehensionXp(player, techId, cappedActionXp, currentDay, {
    daysSpan: 1,
    combatUsesIncrement: 1,
    requireEquipped: true,
    battleTrack: {
      battleKey: opts.battleKey,
      nextActionCount: castIdx,
      nextBattleXp: Number((prevBattleXp + Math.min(cappedActionXp, remainingBattleHeadroom)).toFixed(2)),
      skillId: opts.skillId,
    },
  });

  return {
    player: res.player,
    gainedXp: res.gainedXp,
    leveledUp: res.leveledUp,
    techName: tech.name,
    nextLevel: res.nextLevel,
  };
}

/**
 * Legacy-compatible combat helper.
 */
export function advanceCombatTechniqueComprehension(
  player: PlayerState,
  techId: string,
  currentDay: number,
  amount: number,
  isUse = true
): {
  player: PlayerState;
  gainedXp: number;
  leveledUp: boolean;
  techName?: string;
  nextLevel: TechniqueComprehensionLevel;
} {
  const tech = TECHNIQUE_MAP[techId];
  if (!tech) {
    return { player, gainedXp: 0, leveledUp: false, nextLevel: 'nhap_mon' };
  }
  const res = grantTechniqueComprehensionXp(player, techId, amount, currentDay, {
    daysSpan: 1,
    combatUsesIncrement: isUse ? 1 : 0,
  });
  return {
    player: res.player,
    gainedXp: res.gainedXp,
    leveledUp: res.leveledUp,
    techName: tech.name,
    nextLevel: res.nextLevel,
  };
}

/**
 * Claims an optional condition's small capped bonus ONCE ONLY (idempotent).
 */
function applyOptionalConditionReward(
  player: PlayerState,
  tech: TechniqueDef,
  spec: TechniqueSpecialConditionSpec,
  currentDay: number
): PlayerState {
  if (spec.required || !spec.optionalReward) return player;
  const entry = getTechniqueComprehensionEntry(player, tech.id);
  const claimed = entry.claimedOptionalRewardIds ?? [];
  if (claimed.includes(spec.id)) return player;

  let nextP = player;
  const xpRes = grantTechniqueComprehensionXp(nextP, tech.id, spec.optionalReward.xpBonus, currentDay, {
    daysSpan: 1,
    bypassDailyCap: true,
  });
  nextP = xpRes.player;

  const updatedEntry = getTechniqueComprehensionEntry(nextP, tech.id);
  const nextNotes = Array.from(
    new Set([...(updatedEntry.comprehensionNotes ?? []), spec.optionalReward.note])
  ).slice(-12);

  nextP = {
    ...nextP,
    enlightenment: Math.min(100, (nextP.enlightenment ?? 0) + spec.optionalReward.enlightenmentPoints),
    techniqueComprehension: {
      ...(nextP.techniqueComprehension ?? {}),
      [tech.id]: normalizeComprehensionEntry(
        {
          ...updatedEntry,
          claimedOptionalRewardIds: [...(updatedEntry.claimedOptionalRewardIds ?? []), spec.id],
          comprehensionNotes: nextNotes,
        },
        tech
      ),
    },
  };
  return nextP;
}

/**
 * Evaluates & persists all live Mixed Special Conditions across equipped/known techniques.
 * Ensures newly completed conditions lock cleanly in save state and optional rewards fire max ONCE.
 */
export function syncTechniqueConditions(
  player: PlayerState,
  world: WorldState,
  context?: {
    locationActionDays?: number;
    exploreLocationId?: string;
    victoryEnemyId?: string;
    victoryEnemyRealm?: number;
    victoryWasSpar?: boolean;
    participatedTechIds?: string[];
  },
  logs?: LogEntry[]
): {
  player: PlayerState;
  logs: LogEntry[];
  newlyCompleted: Array<{ techId: string; techName: string; conditionTitle: string; required: boolean }>;
} {
  let nextPlayer = ensureTechniqueComprehensionDefaults(player);
  const nextLogs = logs ? [...logs] : [];
  const newlyCompleted: Array<{
    techId: string;
    techName: string;
    conditionTitle: string;
    required: boolean;
  }> = [];

  const equippedIds = new Set<string>([
    nextPlayer.activeTechniqueId,
    ...(nextPlayer.secondaryTechniqueIds ?? []),
    ...(nextPlayer.activeSecretArtId ? [nextPlayer.activeSecretArtId] : []),
  ]);

  const techIds = Array.from(
    new Set<string>([
      ...equippedIds,
      ...(nextPlayer.knownTechniqueIds ?? []),
    ])
  );

  const participated = new Set(context?.participatedTechIds ?? []);

  for (const tid of techIds) {
    const tech = TECHNIQUE_MAP[tid];
    if (!tech) continue;
    const specs = getTechniqueSpecialConditions(tech);
    if (specs.length === 0) continue;

    let entry = getTechniqueComprehensionEntry(nextPlayer, tid);
    const completedSet = new Set(entry.completedConditionIds ?? []);
    const progMap = { ...(entry.conditionProgress ?? {}) };
    let dirty = false;

    for (const spec of specs) {
      if (completedSet.has(spec.id)) continue;

      // Active context increments
      if (
        spec.category === 'ngo_dao' &&
        spec.targetLocationId &&
        equippedIds.has(tid)
      ) {
        if (context?.locationActionDays && world.locationId === spec.targetLocationId) {
          progMap[spec.id] = Math.min(spec.targetCount, (progMap[spec.id] ?? 0) + context.locationActionDays);
          dirty = true;
        } else if (context?.exploreLocationId === spec.targetLocationId) {
          progMap[spec.id] = Math.min(spec.targetCount, (progMap[spec.id] ?? 0) + 1);
          dirty = true;
        }
      }

      if (
        spec.category === 'thuc_chien' &&
        context?.victoryEnemyId &&
        !context.victoryWasSpar &&
        (equippedIds.has(tid) || participated.has(tid))
      ) {
        if (spec.targetEnemyId) {
          if (context.victoryEnemyId === spec.targetEnemyId) {
            progMap[spec.id] = spec.targetCount;
            dirty = true;
          }
        } else if (
          (context.victoryEnemyRealm ?? 0) >= (spec.minEnemyRealm ?? 0)
        ) {
          progMap[spec.id] = Math.min(spec.targetCount, (progMap[spec.id] ?? 0) + 1);
          dirty = true;
        }
      }

      const draftEntry: TechniqueComprehensionEntry = {
        ...entry,
        conditionProgress: progMap,
        completedConditionIds: Array.from(completedSet),
      };
      const evalState = isTechniqueConditionSatisfiedByState(nextPlayer, tech, draftEntry, spec);
      if (evalState.completed) {
        completedSet.add(spec.id);
        progMap[spec.id] = spec.targetCount;
        dirty = true;
        newlyCompleted.push({
          techId: tid,
          techName: tech.name,
          conditionTitle: spec.title,
          required: spec.required,
        });
      }
    }

    if (dirty) {
      entry = normalizeComprehensionEntry(
        {
          ...entry,
          conditionProgress: progMap,
          completedConditionIds: Array.from(completedSet),
        },
        tech
      );
      nextPlayer = {
        ...nextPlayer,
        techniqueComprehension: {
          ...(nextPlayer.techniqueComprehension ?? {}),
          [tid]: entry,
        },
      };

      // Grant optional rewards max once
      for (const spec of specs) {
        if (!spec.required && completedSet.has(spec.id)) {
          nextPlayer = applyOptionalConditionReward(nextPlayer, tech, spec, world.day);
        }
      }
    }
  }

  for (let i = 0; i < newlyCompleted.length; i++) {
    const nc = newlyCompleted[i];
    nextLogs.unshift({
      id: `log_comp_${world.day}_${nc.techId}_${i}`,
      day: world.day,
      category: 'tu_luyen',
      text: `Cơ duyên công pháp "${nc.techName}": Đã hoàn thành ${nc.required ? 'điều kiện bắt buộc' : 'cơ duyên phụ trợ'} [${nc.conditionTitle}]!`,
    });
  }

  return {
    player: nextPlayer,
    logs: nextLogs.slice(0, 220),
    newlyCompleted,
  };
}

/**
 * Interactive claim for `thien_tai_dia_bao` conditions: consumes the required material cleanly
 * from player inventory and locks the condition permanently on that technique.
 */
export function claimMaterialTechniqueCondition(
  player: PlayerState,
  world: WorldState,
  techId: string,
  conditionId: string
): {
  ok: boolean;
  player: PlayerState;
  message: string;
} {
  const tech = TECHNIQUE_MAP[techId];
  const spec = getTechniqueConditionById(techId, conditionId);
  if (!tech || !spec || spec.category !== 'thien_tai_dia_bao' || !spec.targetItemId) {
    return { ok: false, player, message: 'Điều kiện kỳ vật không hợp lệ.' };
  }

  const isKnown =
    player.activeTechniqueId === techId ||
    player.activeSecretArtId === techId ||
    (player.secondaryTechniqueIds ?? []).includes(techId) ||
    (player.knownTechniqueIds ?? []).includes(techId);

  if (!isKnown) {
    return { ok: false, player, message: 'Cần lĩnh hội công pháp này trước.' };
  }

  const entry = getTechniqueComprehensionEntry(player, techId);
  if ((entry.completedConditionIds ?? []).includes(conditionId)) {
    return { ok: false, player, message: 'Điều kiện kỳ vật này đã hoàn thành từ trước.' };
  }

  const owned = (player.inventory ?? []).find((slot) => slot.itemId === spec.targetItemId)?.qty ?? 0;
  if (owned < spec.targetCount) {
    const itemName = ITEM_MAP[spec.targetItemId]?.name ?? spec.targetItemId;
    return {
      ok: false,
      player,
      message: `Cần ${spec.targetCount}× ${itemName} (hiện có ${owned}).`,
    };
  }

  let remaining = spec.targetCount;
  const nextInventory = [];
  for (const slot of player.inventory ?? []) {
    if (slot.itemId === spec.targetItemId && remaining > 0) {
      const take = Math.min(slot.qty, remaining);
      remaining -= take;
      if (slot.qty - take > 0) {
        nextInventory.push({ ...slot, qty: slot.qty - take });
      }
    } else {
      nextInventory.push(slot);
    }
  }

  const nextEntry = normalizeComprehensionEntry(
    {
      ...entry,
      conditionProgress: {
        ...(entry.conditionProgress ?? {}),
        [conditionId]: spec.targetCount,
      },
      completedConditionIds: Array.from(new Set([...(entry.completedConditionIds ?? []), conditionId])),
    },
    tech
  );

  let nextPlayer: PlayerState = {
    ...player,
    inventory: nextInventory,
    techniqueComprehension: {
      ...(player.techniqueComprehension ?? {}),
      [techId]: nextEntry,
    },
  };

  if (!spec.required) {
    nextPlayer = applyOptionalConditionReward(nextPlayer, tech, spec, world.day);
  }

  const itemName = ITEM_MAP[spec.targetItemId]?.name ?? spec.targetItemId;
  return {
    ok: true,
    player: nextPlayer,
    message: `Đã luyện hóa ${spec.targetCount}× ${itemName}, hoàn thành "${spec.title}" cho ${tech.name}!`,
  };
}
