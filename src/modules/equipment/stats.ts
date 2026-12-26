// ============================================================================
// EQUIPMENT MODULE – EXTENDED STATS & INSTANCE STATE (Canonical Owner)
// Extracted verbatim from src/engine/equipmentFoundation.ts.
// ============================================================================

import { EQUIP_SLOT_ORDER } from "../../data/equipmentData";
import { ITEM_MAP } from "../../data/gameData";
import { getEffectiveMaxDurability } from "../../engine/items/itemStats";
import { PILL_BACKLASH_CONFIG } from "../../engine/items/pillToxicity";

export const MAX_SECONDARY_TECHNIQUES = 2;
import type {
  EquipSlot,
  EquipmentInstanceState,
  CoreStats,
  ExtendedStats,
  PlayerState,
} from "../../types/game";
import { p4Clamp } from "../crafting/primitives";

export function createEmptyExtendedStats(): ExtendedStats {
  return {
    accPct: 0,
    evaPct: 0,
    critPct: 0,
    critResPct: 0,
    armorPenPct: 0,
    statusResPct: 0,
    lifestealPct: 0,
    mpDrainPct: 0,
    skillDmgPct: 0,
    elementDmgPct: 0,
    beastDmgPct: 0,
    tribulationResistPct: 0,
    pillEffPct: 0,
    detectPct: 0,
    cultivationPct: 0,
    beastStatPct: 0,
    magPenPct: 0,
    critDmgPct: 0,
    elementResPct: 0,
    hpRegenFlat: 0,
    mpRegenFlat: 0,
  };
}

export function addExtendedStats(target: ExtendedStats, src?: ExtendedStats): void {
  if (!src) return;
  target.accPct = (target.accPct ?? 0) + (src.accPct ?? 0);
  target.evaPct = (target.evaPct ?? 0) + (src.evaPct ?? 0);
  target.critPct = (target.critPct ?? 0) + (src.critPct ?? 0);
  target.critResPct = (target.critResPct ?? 0) + (src.critResPct ?? 0);
  target.armorPenPct = (target.armorPenPct ?? 0) + (src.armorPenPct ?? 0);
  target.statusResPct = (target.statusResPct ?? 0) + (src.statusResPct ?? 0);
  target.lifestealPct = (target.lifestealPct ?? 0) + (src.lifestealPct ?? 0);
  target.mpDrainPct = (target.mpDrainPct ?? 0) + (src.mpDrainPct ?? 0);
  target.skillDmgPct = (target.skillDmgPct ?? 0) + (src.skillDmgPct ?? 0);
  target.elementDmgPct = (target.elementDmgPct ?? 0) + (src.elementDmgPct ?? 0);
  target.beastDmgPct = (target.beastDmgPct ?? 0) + (src.beastDmgPct ?? 0);
  target.tribulationResistPct = (target.tribulationResistPct ?? 0) + (src.tribulationResistPct ?? 0);
  target.pillEffPct = (target.pillEffPct ?? 0) + (src.pillEffPct ?? 0);
  target.detectPct = (target.detectPct ?? 0) + (src.detectPct ?? 0);
  target.cultivationPct = (target.cultivationPct ?? 0) + (src.cultivationPct ?? 0);
  target.beastStatPct = (target.beastStatPct ?? 0) + (src.beastStatPct ?? 0);
  target.magPenPct = (target.magPenPct ?? 0) + (src.magPenPct ?? 0);
  target.critDmgPct = (target.critDmgPct ?? 0) + (src.critDmgPct ?? 0);
  target.elementResPct = (target.elementResPct ?? 0) + (src.elementResPct ?? 0);
  target.hpRegenFlat = (target.hpRegenFlat ?? 0) + (src.hpRegenFlat ?? 0);
  target.mpRegenFlat = (target.mpRegenFlat ?? 0) + (src.mpRegenFlat ?? 0);
}

export function clampExtendedStats(ext: ExtendedStats): ExtendedStats {
  return {
    accPct: p4Clamp(Math.round(ext.accPct ?? 0), 0, 80),
    evaPct: p4Clamp(Math.round(ext.evaPct ?? 0), 0, 65),
    critPct: p4Clamp(Math.round(ext.critPct ?? 0), 0, 75),
    critResPct: p4Clamp(Math.round(ext.critResPct ?? 0), 0, 65),
    armorPenPct: p4Clamp(Math.round(ext.armorPenPct ?? 0), 0, 70),
    statusResPct: p4Clamp(Math.round(ext.statusResPct ?? 0), 0, 80),
    lifestealPct: p4Clamp(Math.round(ext.lifestealPct ?? 0), 0, 40),
    mpDrainPct: p4Clamp(Math.round(ext.mpDrainPct ?? 0), 0, 35),
    skillDmgPct: p4Clamp(Math.round(ext.skillDmgPct ?? 0), 0, 120),
    elementDmgPct: p4Clamp(Math.round(ext.elementDmgPct ?? 0), 0, 120),
    beastDmgPct: p4Clamp(Math.round(ext.beastDmgPct ?? 0), 0, 100),
    tribulationResistPct: p4Clamp(Math.round(ext.tribulationResistPct ?? 0), 0, 65),
    pillEffPct: p4Clamp(Math.round(ext.pillEffPct ?? 0), 0, 80),
    detectPct: p4Clamp(Math.round(ext.detectPct ?? 0), 0, 85),
    cultivationPct: p4Clamp(Math.round(ext.cultivationPct ?? 0), 0, 100),
    beastStatPct: p4Clamp(Math.round(ext.beastStatPct ?? 0), 0, 100),
    magPenPct: p4Clamp(Math.round(ext.magPenPct ?? 0), 0, 70),
    critDmgPct: p4Clamp(Math.round(ext.critDmgPct ?? 0), 0, 110),
    elementResPct: p4Clamp(Math.round(ext.elementResPct ?? 0), 0, 65),
    hpRegenFlat: p4Clamp(Math.round(ext.hpRegenFlat ?? 0), 0, 500),
    mpRegenFlat: p4Clamp(Math.round(ext.mpRegenFlat ?? 0), 0, 250),
  };
}

export function addCoreStats(target: Partial<CoreStats>, src?: Partial<CoreStats>, mult = 1): void {
  if (!src) return;
  if (src.maxHp) target.maxHp = (target.maxHp ?? 0) + Math.round(src.maxHp * mult);
  if (src.maxMp) target.maxMp = (target.maxMp ?? 0) + Math.round(src.maxMp * mult);
  if (src.atk) target.atk = (target.atk ?? 0) + Math.round(src.atk * mult);
  if (src.def) target.def = (target.def ?? 0) + Math.round(src.def * mult);
  if (src.spd) target.spd = (target.spd ?? 0) + Math.round(src.spd * mult);
  if (src.spiritSense) target.spiritSense = (target.spiritSense ?? 0) + Math.round(src.spiritSense * mult);
  if (src.comprehension) target.comprehension = (target.comprehension ?? 0) + Math.round(src.comprehension * mult);
  if (src.rootBone) target.rootBone = (target.rootBone ?? 0) + Math.round(src.rootBone * mult);
  if (src.luck) target.luck = (target.luck ?? 0) + Math.round(src.luck * mult);
}

export function ensurePhase5Defaults(player: PlayerState): PlayerState {
  const equipmentStates = player.equipmentStates ? { ...player.equipmentStates } : {};
  const secondaryTechniqueIds = Array.isArray(player.secondaryTechniqueIds)
    ? player.secondaryTechniqueIds.filter((id) => typeof id === 'string').slice(0, MAX_SECONDARY_TECHNIQUES)
    : [];
  const activeSecretArtId = typeof player.activeSecretArtId === 'string' ? player.activeSecretArtId : null;
  const techniqueMastery = player.techniqueMastery ? { ...player.techniqueMastery } : {};
  const activePillBuffs = Array.isArray(player.activePillBuffs) ? player.activePillBuffs.map((b) => ({ ...b })) : [];
  const pillCooldowns = player.pillCooldowns ? { ...player.pillCooldowns } : {};
  const overRealmPillSlowdownDays =
    typeof player.overRealmPillSlowdownDays === 'number' && Number.isFinite(player.overRealmPillSlowdownDays)
      ? Math.max(0, player.overRealmPillSlowdownDays)
      : 0;
  const overRealmPillSlowdownPct =
    overRealmPillSlowdownDays > 0 && typeof player.overRealmPillSlowdownPct === 'number'
      ? Math.max(0, Math.min(PILL_BACKLASH_CONFIG.maxSlowdownPct, player.overRealmPillSlowdownPct))
      : 0;

  return {
    ...player,
    equipped: { ...player.equipped },
    equipmentStates,
    secondaryTechniqueIds,
    activeSecretArtId,
    techniqueMastery,
    activePillBuffs,
    pillCooldowns,
    overRealmPillSlowdownDays,
    overRealmPillSlowdownPct,
  };
}

export function getEquipmentInstanceState(
  player: PlayerState,
  slot: EquipSlot,
  itemId: string
): EquipmentInstanceState {
  const existing = player.equipmentStates?.[slot];
  if (existing && Number.isFinite(existing.maxDurability) && existing.maxDurability > 0) {
    return existing;
  }
  const def = ITEM_MAP[itemId];
  const maxDur = def ? getEffectiveMaxDurability(def) : 100;
  return {
    enhanceLevel: 0,
    refineLevel: 0,
    durability: maxDur,
    maxDurability: maxDur,
    socketedStoneId: null,
    appraised: false,
    hiddenAffixIds: [],
  };
}

