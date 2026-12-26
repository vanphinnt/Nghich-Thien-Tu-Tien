import {
  BEASTS,
  PHYSIQUE_MAP,
  SPIRIT_ROOT_MAP,
  TALENT_MAP,
  TECHNIQUE_MAP,
} from '../data/gameData';
import type { CoreStats, OwnedBeast, PlayerState, WorldState } from '../types/game';
import { getDaoFortuneAggregate } from './cultivationSystem';
import { getForgedEquipAggregate, getFormationAggregate } from './deepCrafting';
import {
  computeActivePillBuffBonuses,
  computeEquipmentBonuses,
  computeTechniqueBonuses,
} from './equipmentFoundation';
import { computeActiveEquipmentSetBonuses } from './equipmentSetEngine';
import { computePerfectedCultivationAggregate } from './perfectedTechniques';

function clampNum(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function getBeastEffectiveStats(beast: OwnedBeast): {
  atkBonus: number;
  defBonus: number;
  hpBonus: number;
  exploreBonusPct: number;
  effectiveness: number;
} {
  const def = BEASTS.find((b) => b.id === beast.beastId);
  if (!def) {
    return { atkBonus: 0, defBonus: 0, hpBonus: 0, exploreBonusPct: 0, effectiveness: 0 };
  }
  const injury = clampNum(beast.injury ?? 0, 0, 3);
  const injuryMult = injury === 0 ? 1 : injury === 1 ? 0.85 : injury === 2 ? 0.65 : 0.35;
  const loyaltyMult =
    beast.loyalty >= 80 ? 1.1 : beast.loyalty >= 50 ? 1 : beast.loyalty >= 25 ? 0.85 : 0.65;
  const levelMult = 1 + (beast.level - 1) * 0.14;
  const mult = levelMult * loyaltyMult * injuryMult;
  return {
    atkBonus: Math.round(def.atkBonus * mult),
    defBonus: Math.round(def.defBonus * mult),
    hpBonus: Math.round(def.hpBonus * mult),
    exploreBonusPct: Math.round((def.exploreBonus ?? 5) * loyaltyMult * (injury >= 3 ? 0.4 : 1)),
    effectiveness: Math.round(mult * 100),
  };
}

/**
 * Single source of truth for derived Player CoreStats across simulation, livingWorld,
 * beasts, formations, equipment sets, Dao fortunes, traits, and perfected techniques.
 * Never heals current HP/MP; strictly clamps them to `[0, eff.maxHp]` / `[0, eff.maxMp]`.
 */
export function computeEffectiveStatsCore(player: PlayerState, world?: WorldState): CoreStats {
  const base: CoreStats = { ...player.stats };
  const tech = TECHNIQUE_MAP[player.activeTechniqueId];
  if (tech) {
    base.atk += tech.atkBonus;
    base.def += tech.defBonus;
    base.maxMp += tech.mpBonus;
  }

  // Secondary techniques, secret art & passive technique bonuses
  const techBonus = computeTechniqueBonuses(player);
  base.maxHp += techBonus.stats.maxHp ?? 0;
  base.maxMp += techBonus.stats.maxMp ?? 0;
  base.atk += techBonus.stats.atk ?? 0;
  base.def += techBonus.stats.def ?? 0;
  base.spd += techBonus.stats.spd ?? 0;
  base.spiritSense += techBonus.stats.spiritSense ?? 0;
  base.comprehension += techBonus.stats.comprehension ?? 0;
  base.rootBone += techBonus.stats.rootBone ?? 0;
  base.luck += techBonus.stats.luck ?? 0;

  // ALL 12 base equipment slots (includes enhance/refine/socket/appraised; skips durability <= 0)
  const eqBonus = computeEquipmentBonuses(player);
  base.maxHp += eqBonus.stats.maxHp ?? 0;
  base.maxMp += eqBonus.stats.maxMp ?? 0;
  base.atk += eqBonus.stats.atk ?? 0;
  base.def += eqBonus.stats.def ?? 0;
  base.spd += eqBonus.stats.spd ?? 0;
  base.spiritSense += eqBonus.stats.spiritSense ?? 0;
  base.comprehension += eqBonus.stats.comprehension ?? 0;
  base.rootBone += eqBonus.stats.rootBone ?? 0;
  base.luck += eqBonus.stats.luck ?? 0;

  // Forged equipment bonuses (mutually exclusive per slot with player.equipped)
  const forgedAgg = getForgedEquipAggregate(player);
  base.maxHp += forgedAgg.statBonus.maxHp ?? 0;
  base.maxMp += forgedAgg.statBonus.maxMp ?? 0;
  base.atk += forgedAgg.statBonus.atk ?? 0;
  base.def += forgedAgg.statBonus.def ?? 0;
  base.spd += forgedAgg.statBonus.spd ?? 0;
  base.spiritSense += forgedAgg.statBonus.spiritSense ?? 0;
  base.comprehension += forgedAgg.statBonus.comprehension ?? 0;
  base.rootBone += forgedAgg.statBonus.rootBone ?? 0;
  base.luck += forgedAgg.statBonus.luck ?? 0;

  // Active timed pill buffs (non-stacking per stackGroup)
  const pillBonus = computeActivePillBuffBonuses(player);
  base.maxHp += pillBonus.stats.maxHp ?? 0;
  base.maxMp += pillBonus.stats.maxMp ?? 0;
  base.atk += pillBonus.stats.atk ?? 0;
  base.def += pillBonus.stats.def ?? 0;
  base.spd += pillBonus.stats.spd ?? 0;
  base.spiritSense += pillBonus.stats.spiritSense ?? 0;
  base.comprehension += pillBonus.stats.comprehension ?? 0;
  base.rootBone += pillBonus.stats.rootBone ?? 0;
  base.luck += pillBonus.stats.luck ?? 0;

  // Stage 11: Active Equipment Set milestone core stats (3/6/9/12)
  const setBonus = computeActiveEquipmentSetBonuses(player);
  base.maxHp += setBonus.stats.maxHp ?? 0;
  base.maxMp += setBonus.stats.maxMp ?? 0;
  base.atk += setBonus.stats.atk ?? 0;
  base.def += setBonus.stats.def ?? 0;
  base.spd += setBonus.stats.spd ?? 0;
  base.spiritSense += setBonus.stats.spiritSense ?? 0;
  base.comprehension += setBonus.stats.comprehension ?? 0;
  base.rootBone += setBonus.stats.rootBone ?? 0;
  base.luck += setBonus.stats.luck ?? 0;

  if (player.cave?.status !== 'none') {
    base.comprehension += player.cave?.buildings.tang_kinh_cac?.level ?? 0;
  }

  // Active beast bonus (scaled by level, loyalty, injury & evolution)
  for (const ob of player.beasts) {
    if (!ob.active) continue;
    const effBeast = getBeastEffectiveStats(ob);
    base.atk += effBeast.atkBonus;
    base.def += effBeast.defBonus;
    base.maxHp += effBeast.hpBonus;
  }

  // Formation combat modifiers (respect dong_phu scope when world is known)
  const formAgg = getFormationAggregate(player, world);
  if (formAgg.combatAtkPct > 0) {
    base.atk = Math.round(base.atk * (1 + formAgg.combatAtkPct / 100));
  }
  if (formAgg.combatDefPct > 0) {
    base.def = Math.round(base.def * (1 + formAgg.combatDefPct / 100));
  }

  // Dao Fortune bonuses (from Nguyên Anh / Hợp Thể / Độ Kiếp milestones)
  const daoAgg = getDaoFortuneAggregate(player);
  if (daoAgg.hpPct > 0) base.maxHp = Math.round(base.maxHp * (1 + daoAgg.hpPct / 100));
  if (daoAgg.atkPct > 0) base.atk = Math.round(base.atk * (1 + daoAgg.atkPct / 100));
  if (daoAgg.defPct > 0) base.def = Math.round(base.def * (1 + daoAgg.defPct / 100));
  if (daoAgg.luckBonus > 0) base.luck += daoAgg.luckBonus;

  // Stage 11.3 Trait % Bonuses
  const traitPctList = [
    SPIRIT_ROOT_MAP[player.spiritRootId]?.pctBonus,
    PHYSIQUE_MAP[player.physiqueId]?.pctBonus,
    TALENT_MAP[player.talentId]?.pctBonus,
  ];
  let traitHpPct = 0;
  let traitMpPct = 0;
  let traitAtkPct = 0;
  let traitDefPct = 0;
  let traitSpdPct = 0;
  for (const tp of traitPctList) {
    if (!tp) continue;
    traitHpPct += tp.maxHpPct ?? 0;
    traitMpPct += tp.maxMpPct ?? 0;
    traitAtkPct += tp.atkPct ?? 0;
    traitDefPct += tp.defPct ?? 0;
    traitSpdPct += tp.spdPct ?? 0;
  }
  if (traitHpPct > 0) base.maxHp = Math.round(base.maxHp * (1 + traitHpPct / 100));
  if (traitMpPct > 0) base.maxMp = Math.round(base.maxMp * (1 + traitMpPct / 100));
  if (traitAtkPct > 0) base.atk = Math.round(base.atk * (1 + traitAtkPct / 100));
  if (traitDefPct > 0) base.def = Math.round(base.def * (1 + traitDefPct / 100));
  if (traitSpdPct > 0) base.spd = Math.round(base.spd * (1 + traitSpdPct / 100));

  // Viên Mãn Dị Hóa: Active & Permanent Perfected Cultivation Effects
  const perfAgg = computePerfectedCultivationAggregate(player);
  if (perfAgg.comprehensionBonus > 0) base.comprehension += perfAgg.comprehensionBonus;
  if (perfAgg.combatDefPct > 0) base.def = Math.round(base.def * (1 + perfAgg.combatDefPct / 100));

  // Injury penalty
  if (player.injuryLevel > 0) {
    const mult = Math.max(0.55, 1 - player.injuryLevel * 0.14);
    base.atk = Math.max(5, Math.round(base.atk * mult));
    base.def = Math.max(3, Math.round(base.def * mult));
    base.spd = Math.max(5, Math.round(base.spd * mult));
  }
  // Weakened after tribulation / heart demon failure
  if ((player.weakenedDays ?? 0) > 0) {
    base.atk = Math.max(5, Math.round(base.atk * 0.82));
    base.def = Math.max(3, Math.round(base.def * 0.82));
    base.spd = Math.max(5, Math.round(base.spd * 0.82));
  }

  base.hp = Math.max(0, Math.min(base.maxHp, base.hp));
  base.mp = Math.max(0, Math.min(base.maxMp, base.mp));
  return base;
}

export function clampPlayerVitalsCore(player: PlayerState, world?: WorldState): PlayerState {
  const eff = computeEffectiveStatsCore(player, world);
  return {
    ...player,
    stats: {
      ...player.stats,
      hp: Math.max(0, Math.min(eff.maxHp, player.stats.hp)),
      mp: Math.max(0, Math.min(eff.maxMp, player.stats.mp)),
    },
  };
}
