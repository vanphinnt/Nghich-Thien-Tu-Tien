// ============================================================================
// STAGE 13 – UNIFIED TECHNIQUE POWER STANDARD (PURE DATA & DETERMINISTIC MATH)
// Zero engine/component imports (strict SR01b layer boundary compliance).
//
// Guarantees:
//   - Single unified formula for ALL techniques (static + dynamic/generated).
//   - Distinct role differentiation across 7 archetypes:
//       tu_luyen, chien_dau, phong_thu, ho_tro, than_phap, luyen_the, bi_thuat
//   - Strict fix for combat techniques mistakenly marked `chu_tu`
//     (e.g. `thanh_van_kiem_quyet` -> combat / phu_tu / chien_dau).
//   - Cultivation techs strictly lead in cultivation speed & breakthrough utility;
//     Combat techs strictly lead in ATK, crit, skill damage & boss DPS;
//     Defense techs strictly lead in DEF, HP, resistance & damage reduction;
//     Support techs strictly lead in MP, healing, pill & enlightenment utility.
//   - Monotonic scaling across grade tiers and inheritance tiers.
//   - Role-adjusted scoring for fair technique comparison in engine & UI.
// ============================================================================

import type {
  CoreStats,
  ExtendedStats,
  InheritanceTier,
  SkillDef,
  TechniqueCategoryTag,
  TechniqueDef,
  TechniqueKind,
  TechniqueRole,
  TechniqueSpecialMeta,
} from '../../types/game';
import type { GradeTier, SubGrade } from '../tierSystem';
import { WCBR_GRADE_BUDGET_BANDS, WCBR_GRADE_ORDER_8 } from '../wcbr/worldCultivationBalanceData';

export type Stage13TechniqueArchetype =
  | 'tu_luyen'
  | 'chien_dau'
  | 'phong_thu'
  | 'ho_tro'
  | 'than_phap'
  | 'luyen_the'
  | 'bi_thuat';

export const STAGE13_ARCHETYPE_LABEL: Record<Stage13TechniqueArchetype, string> = {
  tu_luyen: 'Tu luyện',
  chien_dau: 'Chiến đấu',
  phong_thu: 'Phòng thủ',
  ho_tro: 'Hỗ trợ',
  than_phap: 'Thân pháp',
  luyen_the: 'Luyện thể',
  bi_thuat: 'Bí thuật',
};

const TIER_EDGE: Record<InheritanceTier, number> = {
  nhap_mon: 0.86,
  pho_thong: 0.94,
  tinh_anh: 1.03,
  cao_cap: 1.12,
  co_truyen_thua: 1.22,
  tien_cap: 1.34,
};

const SUB_GRADE_POS: Record<SubGrade, number> = {
  ha: 0.2,
  trung: 0.45,
  thuong: 0.72,
  cuc: 0.94,
};

const GRADE_ORDER_INDEX: Record<GradeTier, number> = {
  pham: 0,
  hoang: 1,
  huyen: 2,
  dia: 3,
  thien: 4,
  thanh: 5,
  than: 6,
  tien: 7,
};

interface ArchetypeWeights {
  cultPosBias: number; // 0..1 position inside WCBR grade cultMult band
  atk: number;
  def: number;
  mp: number;
  skillMult: number;
  cultPct: number;
  critPct: number;
  skillDmgPct: number;
  armorPenPct: number;
  evaPct: number;
  elemResPct: number;
  statusResPct: number;
  pillEffPct: number;
  breakthroughPct: number;
  failLossRedPct: number;
  dmgRedPct: number;
  reflectPct: number;
  bossDmgPct: number;
  lowHpDmgPct: number;
  healBonusPct: number;
  enlightenmentPct: number;
  spd: number;
  maxHp: number;
}

const ARCHETYPE_WEIGHTS: Record<Stage13TechniqueArchetype, ArchetypeWeights> = {
  tu_luyen: {
    cultPosBias: 0.92,
    atk: 0.58,
    def: 1.08,
    mp: 1.25,
    skillMult: 0.86,
    cultPct: 1.0,
    critPct: 0.15,
    skillDmgPct: 0.15,
    armorPenPct: 0,
    evaPct: 0,
    elemResPct: 0.75,
    statusResPct: 0.45,
    pillEffPct: 0.45,
    breakthroughPct: 1.0,
    failLossRedPct: 1.0,
    dmgRedPct: 0.45,
    reflectPct: 0,
    bossDmgPct: 0,
    lowHpDmgPct: 0,
    healBonusPct: 0.35,
    enlightenmentPct: 0.85,
    spd: 0.2,
    maxHp: 0.65,
  },
  chien_dau: {
    cultPosBias: 0.22,
    atk: 1.48,
    def: 0.56,
    mp: 0.72,
    skillMult: 1.28,
    cultPct: 0.0,
    critPct: 1.0,
    skillDmgPct: 1.0,
    armorPenPct: 0.85,
    evaPct: 0,
    elemResPct: 0,
    statusResPct: 0,
    pillEffPct: 0,
    breakthroughPct: 0,
    failLossRedPct: 0,
    dmgRedPct: 0,
    reflectPct: 0,
    bossDmgPct: 1.0,
    lowHpDmgPct: 0.45,
    healBonusPct: 0,
    enlightenmentPct: 0,
    spd: 0.75,
    maxHp: 0.25,
  },
  phong_thu: {
    cultPosBias: 0.54,
    atk: 0.52,
    def: 1.55,
    mp: 0.92,
    skillMult: 0.82,
    cultPct: 0.35,
    critPct: 0,
    skillDmgPct: 0,
    armorPenPct: 0,
    evaPct: 0.2,
    elemResPct: 1.15,
    statusResPct: 0.85,
    pillEffPct: 0,
    breakthroughPct: 0.3,
    failLossRedPct: 0.55,
    dmgRedPct: 1.15,
    reflectPct: 1.0,
    bossDmgPct: 0,
    lowHpDmgPct: 0,
    healBonusPct: 0.25,
    enlightenmentPct: 0,
    spd: 0.1,
    maxHp: 1.35,
  },
  ho_tro: {
    cultPosBias: 0.68,
    atk: 0.62,
    def: 0.82,
    mp: 1.42,
    skillMult: 0.88,
    cultPct: 0.6,
    critPct: 0,
    skillDmgPct: 0,
    armorPenPct: 0,
    evaPct: 0.35,
    elemResPct: 0.55,
    statusResPct: 0.9,
    pillEffPct: 1.15,
    breakthroughPct: 0.65,
    failLossRedPct: 0.6,
    dmgRedPct: 0.3,
    reflectPct: 0,
    bossDmgPct: 0,
    lowHpDmgPct: 0,
    healBonusPct: 1.15,
    enlightenmentPct: 1.0,
    spd: 0.35,
    maxHp: 0.6,
  },
  than_phap: {
    cultPosBias: 0.42,
    atk: 0.92,
    def: 0.72,
    mp: 0.98,
    skillMult: 1.02,
    cultPct: 0.2,
    critPct: 0.65,
    skillDmgPct: 0.4,
    armorPenPct: 0.25,
    evaPct: 1.2,
    elemResPct: 0.25,
    statusResPct: 0.35,
    pillEffPct: 0,
    breakthroughPct: 0,
    failLossRedPct: 0,
    dmgRedPct: 0.15,
    reflectPct: 0,
    bossDmgPct: 0.25,
    lowHpDmgPct: 0,
    healBonusPct: 0,
    enlightenmentPct: 0,
    spd: 1.45,
    maxHp: 0.2,
  },
  luyen_the: {
    cultPosBias: 0.48,
    atk: 1.08,
    def: 1.38,
    mp: 0.58,
    skillMult: 1.05,
    cultPct: 0.25,
    critPct: 0.35,
    skillDmgPct: 0.35,
    armorPenPct: 0.35,
    evaPct: 0,
    elemResPct: 0.85,
    statusResPct: 0.85,
    pillEffPct: 0.2,
    breakthroughPct: 0.25,
    failLossRedPct: 0.5,
    dmgRedPct: 0.85,
    reflectPct: 0.75,
    bossDmgPct: 0.35,
    lowHpDmgPct: 0.75,
    healBonusPct: 0.25,
    enlightenmentPct: 0,
    spd: 0.35,
    maxHp: 1.45,
  },
  bi_thuat: {
    cultPosBias: 0.16,
    atk: 1.56,
    def: 0.52,
    mp: 1.08,
    skillMult: 1.36,
    cultPct: 0,
    critPct: 1.15,
    skillDmgPct: 1.15,
    armorPenPct: 0.95,
    evaPct: 0.3,
    elemResPct: 0,
    statusResPct: 0,
    pillEffPct: 0,
    breakthroughPct: 0,
    failLossRedPct: 0,
    dmgRedPct: 0,
    reflectPct: 0,
    bossDmgPct: 1.2,
    lowHpDmgPct: 1.05,
    healBonusPct: 0,
    enlightenmentPct: 0,
    spd: 0.9,
    maxHp: 0.2,
  },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Classifies any technique deterministically into one of the 7 canonical Stage 13 archetypes.
 * Fixes combat techniques mistakenly tagged as `chu_tu` (including `thanh_van_kiem_quyet`).
 */
export function classifyStage13Archetype(tech: TechniqueDef): Stage13TechniqueArchetype {
  const idLower = tech.id.toLowerCase();
  const nameLower = tech.name.toLowerCase();
  const tag = tech.categoryTag;

  // Explicit canonical fixes for core techniques
  if (idLower === 'thanh_van_kiem_quyet') return 'chien_dau';
  if (idLower.endsWith('_tam_phap')) return 'tu_luyen';
  if (idLower.endsWith('_tuyet_ky')) {
    return tech.role === 'bi_thuat' || tech.techniqueKind === 'secret_art' ? 'bi_thuat' : 'chien_dau';
  }

  if (tech.role === 'bi_thuat' || tag === 'cam_ky' || tech.techniqueKind === 'secret_art') {
    return 'bi_thuat';
  }
  if (tag === 'than_phap' || nameLower.includes('thân pháp') || nameLower.includes('độn pháp') || nameLower.includes('lưu vân bộ')) {
    return 'than_phap';
  }
  if (tag === 'luyen_the' || nameLower.includes('kim cang thể') || nameLower.includes('thần ma thể') || nameLower.includes('bất hoại')) {
    return 'luyen_the';
  }
  if (
    tag === 'dan_dao' ||
    tag === 'tran_dao' ||
    tag === 'than_hon' ||
    tag === 'ngu_thu' ||
    nameLower.includes('dưỡng sinh') ||
    nameLower.includes('đan đạo') ||
    nameLower.includes('khai ngộ')
  ) {
    return 'ho_tro';
  }
  if (
    nameLower.includes('hộ thân') ||
    nameLower.includes('huyền giáp') ||
    nameLower.includes('bàn thạch') ||
    nameLower.includes('phòng ngự') ||
    nameLower.includes('trấn sơn giáp') ||
    (tech.defBonus > tech.atkBonus * 1.45 && tech.techniqueKind !== 'cultivation')
  ) {
    return 'phong_thu';
  }
  if (
    tag === 'kiem_quyet' ||
    tag === 'dao_quyet' ||
    tag === 'chien_dau' ||
    tag === 'khong_che' ||
    tech.techniqueKind === 'combat'
  ) {
    return 'chien_dau';
  }
  return 'tu_luyen';
}

function archetypeToCanonicalFlags(
  archetype: Stage13TechniqueArchetype,
  existing: TechniqueDef
): { role: TechniqueRole; techniqueKind: TechniqueKind; categoryTag: TechniqueCategoryTag } {
  switch (archetype) {
    case 'tu_luyen':
      return { role: 'chu_tu', techniqueKind: 'cultivation', categoryTag: 'tu_luyen' };
    case 'ho_tro':
      return {
        role: existing.role === 'phu_tu' ? 'phu_tu' : 'chu_tu',
        techniqueKind: 'cultivation',
        categoryTag:
          existing.categoryTag === 'dan_dao' ||
          existing.categoryTag === 'tran_dao' ||
          existing.categoryTag === 'than_hon' ||
          existing.categoryTag === 'ngu_thu'
            ? existing.categoryTag
            : 'tu_luyen',
      };
    case 'phong_thu':
      return {
        role: existing.role === 'phu_tu' ? 'phu_tu' : 'chu_tu',
        techniqueKind: existing.techniqueKind === 'combat' ? 'combat' : 'cultivation',
        categoryTag: existing.categoryTag === 'luyen_the' ? 'luyen_the' : 'tu_luyen',
      };
    case 'luyen_the':
      return {
        role: existing.role === 'phu_tu' ? 'phu_tu' : 'chu_tu',
        techniqueKind: existing.techniqueKind === 'combat' ? 'combat' : 'cultivation',
        categoryTag: 'luyen_the',
      };
    case 'than_phap':
      return {
        role: 'phu_tu',
        techniqueKind: 'combat',
        categoryTag: 'than_phap',
      };
    case 'bi_thuat':
      return {
        role: 'bi_thuat',
        techniqueKind: 'secret_art',
        categoryTag: 'cam_ky',
      };
    case 'chien_dau':
    default:
      return {
        role: 'phu_tu',
        techniqueKind: 'combat',
        categoryTag:
          existing.categoryTag === 'kiem_quyet' ||
          existing.categoryTag === 'dao_quyet' ||
          existing.categoryTag === 'khong_che'
            ? existing.categoryTag
            : 'chien_dau',
      };
  }
}

export interface RoleAdjustedTechniqueScore {
  archetype: Stage13TechniqueArchetype;
  archetypeLabel: string;
  cultivationScore: number;
  combatScore: number;
  defenseScore: number;
  supportScore: number;
  totalRoleScore: number;
  primaryDimensionLabel: string;
}

/**
 * Unified role-aware evaluator so comparing a cultivation heart-method vs a combat
 * sword art NEVER relies on naive raw `ATK + DEF + MP`.
 */
export function computeRoleAdjustedTechniqueScore(
  tech: TechniqueDef,
  opts?: { affinityMult?: number }
): RoleAdjustedTechniqueScore {
  const archetype = tech.stage13Archetype ?? classifyStage13Archetype(tech);
  const affMult = opts?.affinityMult ?? 1.0;
  const pExt = tech.passiveExtended ?? {};
  const pStat = tech.passiveStats ?? {};
  const sm = tech.specialMeta ?? {};
  const bestSkill = (tech.skills ?? []).reduce((mx, s) => Math.max(mx, s.powerMult ?? 0), 0);

  const cultivationScore = Math.round(
    (tech.cultivationMult * affMult * 100) +
      (pExt.cultivationPct ?? 0) * 3.8 +
      (sm.breakthroughBonusPct ?? 0) * 6.5 +
      (sm.failLossReductionPct ?? 0) * 1.4 +
      (sm.enlightenmentGainPct ?? 0) * 2.2
  );

  const combatScore = Math.round(
    tech.atkBonus * 2.8 +
      (pStat.atk ?? 0) * 2.0 +
      (pStat.spd ?? 0) * 1.4 +
      (pExt.critPct ?? 0) * 5.2 +
      (pExt.skillDmgPct ?? 0) * 4.4 +
      (pExt.armorPenPct ?? 0) * 4.0 +
      (sm.bossDmgPct ?? 0) * 3.8 +
      (sm.lowHpDmgPct ?? 0) * 2.6 +
      bestSkill * 48
  );

  const defenseScore = Math.round(
    tech.defBonus * 2.8 +
      (pStat.def ?? 0) * 2.0 +
      (pStat.maxHp ?? 0) * 0.35 +
      (pExt.elementResPct ?? 0) * 4.2 +
      (pExt.statusResPct ?? 0) * 3.4 +
      (pExt.evaPct ?? 0) * 3.0 +
      (sm.dmgReductionPct ?? 0) * 6.0 +
      (sm.reflectPct ?? 0) * 3.5
  );

  const supportScore = Math.round(
    tech.mpBonus * 1.15 +
      (pStat.maxMp ?? 0) * 0.8 +
      (pExt.pillEffPct ?? 0) * 4.5 +
      (sm.healBonusPct ?? 0) * 4.0 +
      (sm.enlightenmentGainPct ?? 0) * 4.0 +
      (sm.breakthroughBonusPct ?? 0) * 5.0
  );

  let totalRoleScore = cultivationScore;
  let primaryDimensionLabel = 'Tu luyện';
  if (archetype === 'chien_dau' || archetype === 'bi_thuat') {
    totalRoleScore = Math.round(combatScore * 0.72 + defenseScore * 0.1 + supportScore * 0.08 + cultivationScore * 0.1);
    primaryDimensionLabel = archetype === 'bi_thuat' ? 'Bộc phát bí thuật' : 'Thực chiến';
  } else if (archetype === 'phong_thu' || archetype === 'luyen_the') {
    totalRoleScore = Math.round(defenseScore * 0.62 + combatScore * 0.2 + cultivationScore * 0.12 + supportScore * 0.06);
    primaryDimensionLabel = archetype === 'luyen_the' ? 'Cường thân' : 'Phòng ngự';
  } else if (archetype === 'than_phap') {
    totalRoleScore = Math.round(combatScore * 0.45 + defenseScore * 0.35 + supportScore * 0.1 + cultivationScore * 0.1);
    primaryDimensionLabel = 'Thân pháp';
  } else if (archetype === 'ho_tro') {
    totalRoleScore = Math.round(supportScore * 0.56 + cultivationScore * 0.28 + defenseScore * 0.1 + combatScore * 0.06);
    primaryDimensionLabel = 'Hỗ trợ';
  } else {
    totalRoleScore = Math.round(cultivationScore * 0.68 + defenseScore * 0.14 + supportScore * 0.12 + combatScore * 0.06);
    primaryDimensionLabel = 'Tu luyện';
  }

  return {
    archetype,
    archetypeLabel: STAGE13_ARCHETYPE_LABEL[archetype],
    cultivationScore,
    combatScore,
    defenseScore,
    supportScore,
    totalRoleScore,
    primaryDimensionLabel,
  };
}

function resolveGradeTierSafe(tech: TechniqueDef): GradeTier {
  if (tech.gradeTier && WCBR_GRADE_ORDER_8.includes(tech.gradeTier)) {
    return tech.gradeTier;
  }
  const map: Record<string, GradeTier> = {
    Phàm: 'pham',
    Hoàng: 'hoang',
    Huyền: 'huyen',
    Địa: 'dia',
    Thiên: 'thien',
    Thánh: 'thanh',
    Thần: 'than',
    Tiên: 'tien',
  };
  return map[tech.rarity] ?? 'pham';
}

function scaleSkillsByStandard(
  skills: SkillDef[],
  archetype: Stage13TechniqueArchetype,
  gradeIdx: number,
  tierEdge: number,
  minRealm: number
): SkillDef[] {
  const w = ARCHETYPE_WEIGHTS[archetype];
  const baseSkillScale = 1.15 + gradeIdx * 0.34 + minRealm * 0.08;
  return skills.map((sk, idx) => {
    const slotBonus = idx === 0 ? 1.0 : idx === 1 ? 1.18 : 1.3;
    const typeMult =
      sk.type === 'execute'
        ? 1.18
        : sk.type === 'elemental'
          ? 1.05
          : sk.type === 'defense' || sk.type === 'heal' || sk.type === 'support'
            ? 0.92
            : 1.0;
    const targetPower = round2(
      Math.max(1.05, Math.min(8.5, baseSkillScale * w.skillMult * slotBonus * typeMult * (0.9 + (tierEdge - 0.85) * 0.45)))
    );
    const mpCost = Math.max(
      10,
      Math.round((14 + gradeIdx * 10 + minRealm * 9 + idx * 8) * (archetype === 'bi_thuat' ? 1.15 : 1.0))
    );
    return {
      ...sk,
      powerMult: targetPower,
      mpCost,
    };
  });
}

const GRADE_BUDGET_MIN_REALM_FLOOR: Record<GradeTier, number> = {
  pham: 0,
  hoang: 0,
  huyen: 0,
  dia: 2,
  thien: 4,
  thanh: 6,
  than: 7,
  tien: 8,
};

/**
 * Regenerates a single technique strictly from the unified Stage 13 standard.
 * Idempotent: calling twice yields identical values with zero drift or compounding.
 */
export function regenerateTechniqueByStandard(tech: TechniqueDef): TechniqueDef {
  const archetype = classifyStage13Archetype(tech);
  const w = ARCHETYPE_WEIGHTS[archetype];
  const gradeTier = resolveGradeTierSafe(tech);
  const gradeIdx = GRADE_ORDER_INDEX[gradeTier];
  const subGrade: SubGrade = tech.subGrade ?? (tech.quality === 'extreme' ? 'cuc' : tech.quality === 'high' ? 'thuong' : tech.quality === 'mid' || tech.quality === 'refined' ? 'trung' : 'ha');
  const subPos = SUB_GRADE_POS[subGrade] ?? 0.45;
  const inheritanceTier: InheritanceTier = tech.inheritanceTier ?? 'pho_thong';
  const tierEdge = TIER_EDGE[inheritanceTier] ?? 1.0;
  const band = WCBR_GRADE_BUDGET_BANDS[gradeTier];
  const minRealm = Math.max(0, Math.min(9, tech.minRealm ?? 0));
  const effMinRealm = Math.max(minRealm, GRADE_BUDGET_MIN_REALM_FLOOR[gradeTier]);
  const maxRealm = Math.max(effMinRealm, tech.maxCultivationRealmIndex ?? minRealm + 2);

  // 1. Cultivation Multiplier strictly inside WCBR grade band, ordered by archetype role
  const cultPos = Math.max(0.06, Math.min(0.98, w.cultPosBias * 0.65 + subPos * 0.25 + (tierEdge - 0.86) * 0.22));
  const cultivationMult = round2(band.cultMultMin + (band.cultMultMax - band.cultMultMin) * cultPos);

  // 2. Core linear bonuses scaled by gradeTier, realm span, inheritanceTier & archetype role
  const baseBudget = (18 + Math.pow(gradeIdx + 1, 1.55) * 18) * (1 + effMinRealm * 0.18 + (maxRealm - effMinRealm) * 0.04) * tierEdge;
  const atkBonus = Math.max(4, Math.round(baseBudget * 0.36 * w.atk));
  const defBonus = Math.max(4, Math.round(baseBudget * 0.34 * w.def));
  const mpBonus = Math.max(12, Math.round(baseBudget * 0.72 * w.mp));

  // 3. Passive Core Stats
  const passiveStats: Partial<CoreStats> = {};
  if (w.atk >= 1.2) passiveStats.atk = Math.max(4, Math.round(atkBonus * 0.42));
  if (w.def >= 1.0) passiveStats.def = Math.max(4, Math.round(defBonus * 0.42));
  if (w.mp >= 1.0) passiveStats.maxMp = Math.max(12, Math.round(mpBonus * 0.45));
  if (w.maxHp >= 0.6) passiveStats.maxHp = Math.max(25, Math.round(baseBudget * 1.45 * w.maxHp));
  if (w.spd >= 0.5) passiveStats.spd = Math.max(2, Math.round((4 + gradeIdx * 3) * w.spd * tierEdge));

  // 4. Passive Extended Stats strictly reflecting archetype identity
  const passiveExtended: ExtendedStats = {};
  const tierFactor = 1 + gradeIdx * 0.38;
  const sectEdge = tech.isSectExclusive ? 1.12 : 1.0;
  if (w.cultPct > 0) passiveExtended.cultivationPct = Math.min(48, Math.max(3, Math.round(6 * w.cultPct * tierFactor * sectEdge)));
  if (w.critPct > 0) passiveExtended.critPct = Math.min(34, Math.max(2, Math.round(4.5 * w.critPct * tierFactor * sectEdge)));
  if (w.skillDmgPct > 0) passiveExtended.skillDmgPct = Math.min(44, Math.max(3, Math.round(5.5 * w.skillDmgPct * tierFactor * sectEdge)));
  if (w.armorPenPct > 0) passiveExtended.armorPenPct = Math.min(32, Math.max(2, Math.round(4 * w.armorPenPct * tierFactor)));
  if (w.evaPct > 0) passiveExtended.evaPct = Math.min(28, Math.max(2, Math.round(4 * w.evaPct * tierFactor)));
  if (w.elemResPct > 0) passiveExtended.elementResPct = Math.min(36, Math.max(3, Math.round(4.5 * w.elemResPct * tierFactor)));
  if (w.statusResPct > 0) passiveExtended.statusResPct = Math.min(32, Math.max(2, Math.round(4 * w.statusResPct * tierFactor)));
  if (w.pillEffPct > 0) passiveExtended.pillEffPct = Math.min(32, Math.max(2, Math.round(4 * w.pillEffPct * tierFactor)));

  // 5. Special Meta preserving custom lore/worldSources while regenerating role mechanics
  const prevMeta = tech.specialMeta ?? {};
  const specialMeta: TechniqueSpecialMeta = {
    ...prevMeta,
  };
  delete specialMeta.breakthroughBonusPct;
  delete specialMeta.failLossReductionPct;
  delete specialMeta.dmgReductionPct;
  delete specialMeta.reflectPct;
  delete specialMeta.bossDmgPct;
  delete specialMeta.lowHpDmgPct;
  delete specialMeta.healBonusPct;
  delete specialMeta.enlightenmentGainPct;

  const metaSectEdge = tech.isSectExclusive ? 1.28 : 1.0;
  if (w.breakthroughPct > 0) specialMeta.breakthroughBonusPct = Math.min(18, Math.max(1, Math.round(2.4 * w.breakthroughPct * (1 + gradeIdx * 0.35) * metaSectEdge)));
  if (w.failLossRedPct > 0) specialMeta.failLossReductionPct = Math.min(38, Math.max(3, Math.round(6.5 * w.failLossRedPct * (1 + gradeIdx * 0.28) * metaSectEdge)));
  if (w.dmgRedPct > 0) specialMeta.dmgReductionPct = Math.min(26, Math.max(1, Math.round(3.8 * w.dmgRedPct * (1 + gradeIdx * 0.42) * metaSectEdge)));
  if (w.reflectPct > 0) specialMeta.reflectPct = Math.min(24, Math.max(2, Math.round(3.5 * w.reflectPct * (1 + gradeIdx * 0.32) * metaSectEdge)));
  if (w.bossDmgPct > 0) specialMeta.bossDmgPct = Math.min(34, Math.max(3, Math.round(5.5 * w.bossDmgPct * (1 + gradeIdx * 0.34) * metaSectEdge)));
  if (w.lowHpDmgPct > 0) specialMeta.lowHpDmgPct = Math.min(32, Math.max(2, Math.round(5 * w.lowHpDmgPct * (1 + gradeIdx * 0.32) * metaSectEdge)));
  if (w.healBonusPct > 0) specialMeta.healBonusPct = Math.min(36, Math.max(2, Math.round(5.5 * w.healBonusPct * (1 + gradeIdx * 0.3) * metaSectEdge)));
  if (w.enlightenmentPct > 0) specialMeta.enlightenmentGainPct = Math.min(30, Math.max(2, Math.round(4.5 * w.enlightenmentPct * (1 + gradeIdx * 0.3) * metaSectEdge)));

  const flags = archetypeToCanonicalFlags(archetype, tech);
  const archLabel = STAGE13_ARCHETYPE_LABEL[archetype];
  specialMeta.strengths =
    archetype === 'tu_luyen'
      ? `Chuyên ${archLabel}: dẫn đầu tốc độ tụ linh (×${cultivationMult.toFixed(2)}), củng cố căn cơ & hỗ trợ đột phá.`
      : archetype === 'chien_dau'
        ? `Chuyên ${archLabel}: ưu thế vượt trội về Công (+${atkBonus}), bạo kích, xuyên giáp & sát thương Boss.`
        : archetype === 'phong_thu'
          ? `Chuyên ${archLabel}: ưu thế vượt trội về Thủ (+${defBonus}), kháng nguyên tố, giảm ST & phản chấn.`
          : archetype === 'ho_tro'
            ? `Chuyên ${archLabel}: tối ưu Linh lực (+${mpBonus}), hiệu quả đan dược, hồi phục & Ngộ Đạo.`
            : archetype === 'than_phap'
              ? `Chuyên ${archLabel}: nổi trội về tốc độ, né tránh & linh hoạt phản kích.`
              : archetype === 'luyen_the'
                ? `Chuyên ${archLabel}: cân bằng khí huyết, phòng ngự & sức chiến đấu bền bỉ.`
                : `Chuyên ${archLabel}: bộc phát sát thương cực hạn, áp chế mạnh khi đối thủ yếu thế hoặc gặp Boss.`;
  specialMeta.limitations =
    tech.isSectExclusive && tech.exclusiveSectName
      ? `Truyền thừa nội bộ ${tech.exclusiveSectName}. ${
          archetype === 'chien_dau' || archetype === 'bi_thuat'
            ? 'Không tối ưu cho tốc độ tụ linh dài hạn.'
            : 'Sát thương bộc phát thua kém công pháp chuyên chiến cùng cấp.'
        }`
      : archetype === 'tu_luyen'
        ? 'Uy lực thực chiến bộc phát kém hơn công pháp chiến đấu cùng phẩm.'
        : archetype === 'chien_dau' || archetype === 'bi_thuat'
          ? 'Hiệu suất tụ linh thấp hơn tâm pháp chủ tu cùng phẩm.'
          : 'Phát huy tối đa khi phối hợp đúng vai trò trong bộ công pháp.';

  const nextSkills = scaleSkillsByStandard(tech.skills ?? [], archetype, gradeIdx, tierEdge, minRealm);

  const normalized: TechniqueDef = {
    ...tech,
    role: flags.role,
    techniqueKind: flags.techniqueKind,
    categoryTag: flags.categoryTag,
    cultivationMult,
    atkBonus,
    defBonus,
    mpBonus,
    passiveStats,
    passiveExtended,
    specialMeta,
    skills: nextSkills,
    stage13Archetype: archetype,
  };

  const score = computeRoleAdjustedTechniqueScore(normalized);
  return {
    ...normalized,
    stage13PowerScore: Math.round(score.cultivationScore + score.combatScore + score.defenseScore + score.supportScore),
    stage13RoleScore: score.totalRoleScore,
  };
}
