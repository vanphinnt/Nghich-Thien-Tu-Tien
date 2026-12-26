// ============================================================================
// PERFECTED TECHNIQUE MANIFESTATION ENGINE ("VIÊN MÃN DỊ HÓA")
// Runtime enforcement for:
//   1. Active vs Permanent Perfected Cultivation Effects with stackGroup caps.
//   2. Exclusive Perfected Combat/Secret Art Skills (permanent unlock, castable
//      ONLY when parent technique is currently equipped).
//   3. Zero bypass of secondary Qi absorption cap.
// ============================================================================

import { TECHNIQUE_MAP } from '../data/gameData';
import {
  getPerfectedExclusiveSkillBySkillId,
  getPerfectedTechniqueManifestation,
} from '../data/perfectedTechniqueData';
import { getTechniqueComprehensionStatus } from './techniqueComprehension';
import type {
  PerfectedCultivationEffect,
  PlayerState,
  SkillDef,
  TechniqueDef,
} from '../types/game';

export interface PerfectedAggregateEffects {
  unlockedTechIds: string[];
  activePerfectedEffects: PerfectedCultivationEffect[];
  permanentPerfectedEffects: PerfectedCultivationEffect[];
  appliedEffects: PerfectedCultivationEffect[];
  qiPurityPct: number;
  foundationStabilityBonus: number;
  tribulationResistPct: number;
  heartDemonResistPct: number;
  mindsetBonus: number;
  statusResPct: number;
  dailyVitalRegenPct: number;
  lifespanBonusYears: number;
  elementDmgPct: number;
  elementResPct: number;
  comprehensionBonus: number;
  enlightenmentPct: number;
  armorPenPct: number;
  critPct: number;
  combatDefPct: number;
  evaPct: number;
  pillEffPct: number;
  breakthroughBonusPct: number;
}

export function getEquippedTechniqueIdSet(player: PlayerState): Set<string> {
  const set = new Set<string>();
  if (player.activeTechniqueId) set.add(player.activeTechniqueId);
  for (const sid of player.secondaryTechniqueIds ?? []) {
    if (sid) set.add(sid);
  }
  if (player.activeSecretArtId) set.add(player.activeSecretArtId);
  return set;
}

/**
 * Checks whether a technique has permanently unlocked Viên Mãn Dị Hóa
 * (either persisted in `player.perfectedTechniques` or already Triple-Lock Viên Mãn).
 */
export function isPerfectedTechniqueUnlocked(player: PlayerState, techId: string): boolean {
  if (!techId) return false;
  const manifestation = getPerfectedTechniqueManifestation(techId);
  if (!manifestation) return false;
  if (player.perfectedTechniques?.[techId]) return true;
  const tech = TECHNIQUE_MAP[techId];
  if (!tech) return false;
  return getTechniqueComprehensionStatus(player, tech).isVienMan;
}

/**
 * Returns unlocked exclusive perfected skills that are ALSO currently usable
 * (parent technique is presently equipped in primary, secondary, or secret art slot).
 */
export function getCastablePerfectedExclusiveSkills(
  player: PlayerState
): Array<{ technique: TechniqueDef; skill: SkillDef }> {
  const equipped = getEquippedTechniqueIdSet(player);
  const results: Array<{ technique: TechniqueDef; skill: SkillDef }> = [];
  for (const tid of equipped) {
    const tech = TECHNIQUE_MAP[tid];
    if (!tech) continue;
    if (!isPerfectedTechniqueUnlocked(player, tid)) continue;
    const manifestation = getPerfectedTechniqueManifestation(tech);
    if (!manifestation?.exclusiveSkill) continue;
    results.push({ technique: tech, skill: manifestation.exclusiveSkill });
  }
  return results;
}

export function canCastPerfectedExclusiveSkill(
  player: PlayerState,
  skill: SkillDef
): { ok: boolean; reason?: string; parentTech?: TechniqueDef } {
  if (!skill.isPerfectedExclusive) {
    return { ok: true };
  }
  const resolved =
    (skill.parentTechniqueId ? TECHNIQUE_MAP[skill.parentTechniqueId] : undefined) ??
    (() => {
      const hit = getPerfectedExclusiveSkillBySkillId(skill.id);
      return hit ? TECHNIQUE_MAP[hit.techniqueId] : undefined;
    })();
  if (!resolved) {
    return { ok: false, reason: 'Tuyệt kỹ Viên Mãn không hợp lệ.' };
  }
  if (!isPerfectedTechniqueUnlocked(player, resolved.id)) {
    return {
      ok: false,
      parentTech: resolved,
      reason: `Chưa đạt Viên Mãn "${resolved.name}" để mở khóa chiêu thức Dị Hóa.`,
    };
  }
  const equipped = getEquippedTechniqueIdSet(player);
  if (!equipped.has(resolved.id)) {
    return {
      ok: false,
      parentTech: resolved,
      reason: `Cần trang bị "${resolved.name}" để thi triển tuyệt kỹ Viên Mãn.`,
    };
  }
  return { ok: true, parentTech: resolved };
}

/**
 * Aggregates all active_only (only when equipped) and permanent (once unlocked)
 * Perfected Cultivation Effects, strictly bounded per stackGroup `maxStackCap`.
 */
export function computePerfectedCultivationAggregate(player: PlayerState): PerfectedAggregateEffects {
  const equipped = getEquippedTechniqueIdSet(player);
  const candidateIds = new Set<string>([
    ...equipped,
    ...(player.knownTechniqueIds ?? []),
    ...Object.keys(player.perfectedTechniques ?? {}),
    ...Object.keys(player.techniqueComprehension ?? {}),
  ]);

  const unlockedTechIds: string[] = [];
  const activePerfectedEffects: PerfectedCultivationEffect[] = [];
  const permanentPerfectedEffects: PerfectedCultivationEffect[] = [];
  const appliedEffects: PerfectedCultivationEffect[] = [];
  const stackTotals: Record<string, number> = {};

  for (const tid of candidateIds) {
    if (!isPerfectedTechniqueUnlocked(player, tid)) continue;
    unlockedTechIds.push(tid);
    const m = getPerfectedTechniqueManifestation(tid);
    const eff = m?.cultivationEffect;
    if (!eff) continue;

    if (eff.scope === 'permanent') {
      permanentPerfectedEffects.push(eff);
    } else if (equipped.has(tid)) {
      activePerfectedEffects.push(eff);
    } else {
      continue;
    }

    appliedEffects.push(eff);
    const curGroupVal = stackTotals[eff.stackGroup] ?? 0;
    stackTotals[eff.stackGroup] = Math.min(eff.maxStackCap, curGroupVal + eff.primaryValue);
  }

  const getGroup = (g: string) => stackTotals[g] ?? 0;
  const qiPurityPct = getGroup('perf_qi_purity');
  const tribulationResistPct = getGroup('perf_tribulation_resist');
  const heartDemonResistPct = getGroup('perf_dao_mind');
  const statusResPct = getGroup('perf_status_resist');
  const dailyVitalRegenPct = getGroup('perf_vital_regen');
  const lifespanBonusYears = getGroup('perf_lifespan');
  const elementDmgPct = getGroup('perf_element_mastery');
  const elementResPct = getGroup('perf_element_resist');
  const comprehensionBonus = getGroup('perf_comp_accel');
  const armorPenPct = getGroup('perf_crit_pierce');
  const combatDefPct = getGroup('perf_combat_barrier');
  const pillEffPct = getGroup('perf_pill_affinity');

  const mindsetBonus = Math.floor(heartDemonResistPct * 0.5);
  const breakthroughBonusPct =
    appliedEffects.length > 0
      ? Math.min(12, Math.round(qiPurityPct * 0.25 + mindsetBonus * 0.2))
      : 0;

  return {
    unlockedTechIds,
    activePerfectedEffects,
    permanentPerfectedEffects,
    appliedEffects,
    qiPurityPct,
    foundationStabilityBonus: Math.floor(qiPurityPct * 0.5),
    tribulationResistPct,
    heartDemonResistPct,
    mindsetBonus,
    statusResPct,
    dailyVitalRegenPct,
    lifespanBonusYears,
    elementDmgPct,
    elementResPct,
    comprehensionBonus,
    enlightenmentPct: comprehensionBonus,
    armorPenPct,
    critPct: Math.floor(armorPenPct * 0.6),
    combatDefPct,
    evaPct: Math.floor(combatDefPct * 0.5),
    pillEffPct,
    breakthroughBonusPct,
  };
}
