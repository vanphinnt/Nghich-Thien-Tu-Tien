// ============================================================================
// PERFECTED TECHNIQUE MANIFESTATION DATA ("VIÊN MÃN DỊ HÓA")
// Covers ALL techniques with gradeTier >= 'huyen' (strictly null for pham/hoang):
//   - Cultivation techniques (`cultivation`): individualized PerfectedCultivationEffect
//     (distinct mechanics, explicit active_only/permanent scope, stackGroup & cap;
//      NEVER bypasses secondary Qi absorption cap).
//   - Combat & Secret Art (`combat` | `secret_art`): exclusive Perfected SkillDef
//     (`isPerfectedExclusive: true`, strictly stronger than base skills,
//      monotonically scaled huyen < dia < thien < thanh < than < tien).
// ============================================================================

import { ALL_TECHNIQUES } from './gameData';
import { inferTechniqueKind } from './items/techniqueMetaConfig';
import type { GradeTier, SubGrade } from './tierSystem';
import type {
  ElementType,
  PerfectedCultivationEffect,
  PerfectedCultivationEffectKind,
  PerfectedEffectScope,
  PerfectedTechniqueManifestation,
  SkillDef,
  TechniqueCategoryTag,
  TechniqueDef,
} from '../types/game';

export const PERFECTED_ELIGIBLE_GRADES: readonly GradeTier[] = [
  'huyen',
  'dia',
  'thien',
  'thanh',
  'than',
  'tien',
];

const GRADE_TIER_ORDER: Record<GradeTier, number> = {
  pham: 0,
  hoang: 1,
  huyen: 2,
  dia: 3,
  thien: 4,
  thanh: 5,
  than: 6,
  tien: 7,
};

const SUB_GRADE_INDEX: Record<SubGrade, number> = {
  ha: 0,
  trung: 1,
  thuong: 2,
  cuc: 3,
};

export function isTechniquePerfectedEligible(tech?: Pick<TechniqueDef, 'gradeTier' | 'grade'> | null): boolean {
  if (!tech) return false;
  const tier = tech.gradeTier ?? 'pham';
  return GRADE_TIER_ORDER[tier] >= GRADE_TIER_ORDER.huyen;
}

function stableHash(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

const ELEMENT_TITLE_PREFIX: Record<ElementType, string[]> = {
  Kim: ['Canh Kim Phá Thiên', 'Thái Bạch Kiếm Vận', 'Sắc Kim Đoạn Mạch'],
  Mộc: ['Thanh Đế Trường Xuân', 'Cổ Mộc Tức Sinh', 'Bách Thảo Thông Linh'],
  Thủy: ['Huyền Minh Triều Tịch', 'Thượng Thiện Nhược Thủy', 'Thương Hải Quy Nguyên'],
  Hỏa: ['Phần Thiên Chân Diễm', 'Chu Tước Tái Sinh', 'Xích Dương Luyện Tâm'],
  Thổ: ['Hậu Thổ Tải Vật', 'Bất Động Sơn Nhạc', 'Hoàng Đình Trấn Nguyên'],
  Phong: ['Cửu Thiên Ngự Phong', 'Vô Ảnh Tật Hành', 'Thanh Phong Hóa Hình'],
  Lôi: ['Cửu Tiêu Thần Lôi', 'Tử Điện Phá Tà', 'Thiên Phạt Lôi Ấn'],
  Băng: ['Huyền Băng Vĩnh Phong', 'Hàn Uyên Ngưng Phách', 'Tuyết Vực Vô Trần'],
  Quang: ['Thái Dương Chân Chiếu', 'Tịnh Quang Phổ Độ', 'Hạo Nhiên Chính Khí'],
  Ám: ['U Minh Độ Ảnh', 'Hắc Uyên Thôn Phệ', 'Vô Gian Ám Vực'],
  Vô: ['Hỗn Nguyên Quy Chân', 'Thái Sơ Đạo Ý', 'Vạn Pháp Quy Tông'],
};

const SKILL_NOUN_BY_TAG: Record<TechniqueCategoryTag, string[]> = {
  kiem_quyet: ['Tuyệt Kiếm Trảm', 'Vô Thượng Kiếm Khí', 'Nhất Kiếm Phá Không'],
  dao_quyet: ['Cuồng Đao Đoạn Nhạc', 'Bá Đạo Trảm Hồn', 'Trường Đao Phá Trận'],
  chien_dau: ['Ngũ Hành Dị Tượng', 'Thiên Địa Pháp Tướng', 'Phá Quân Nhất Kích'],
  than_phap: ['Vô Ảnh Thân Pháp', 'Súc Địa Thành Thốn', 'Huyễn Ảnh Độn Pháp'],
  luyen_the: ['Bất Hoại Kim Thân', 'Cửu Chuyển Chiến Thể', 'Thái Cổ Đạo Thân'],
  tu_luyen: ['Chu Thiên Dị Hóa', 'Đạo Tâm Thông Minh', 'Linh Mạch Cộng Hưởng'],
  cam_ky: ['Cấm Thuật Dị Biến', 'Bí Ấn Huyền Tuyệt', 'Nghịch Thiên Bí Kích'],
  tran_dao: ['Bất Diệt Linh Tráo', 'Huyền Quy Trấn Trận', 'Vạn Pháp Bất Xâm'],
  than_hon: ['Thần Thức Diệt Hồn', 'Thái Ất Định Thần', 'Nguyên Anh Phá Huyễn'],
  ngu_thu: ['Vạn Thú Triều Tông', 'Huyết Mạch Linh Ấn', 'Yêu Hoàng Pháp Tướng'],
  dan_dao: ['Đan Hỏa Phần Thiên', 'Linh Dược Hóa Nguyên', 'Tử Kim Luyện Đan'],
  khong_che: ['Trói Mệnh Thiên Ấn', 'Cấm Cố Không Gian', 'Phong Linh Tuyệt Vực'],
};

interface CultivationTemplateSpec {
  kind: PerfectedCultivationEffectKind;
  scope: PerfectedEffectScope;
  stackGroup: string;
  maxStackCap: number;
  baseByTier: Record<Exclude<GradeTier, 'pham' | 'hoang'>, number>;
  subStep: number;
  buildTitle: (tech: TechniqueDef, variant: number) => string;
  buildDesc: (tech: TechniqueDef, primary: number, secondary?: number) => string;
}

const CULTIVATION_TEMPLATES: CultivationTemplateSpec[] = [
  {
    kind: 'qi_purity',
    scope: 'permanent',
    stackGroup: 'perf_qi_purity',
    maxStackCap: 18,
    baseByTier: { huyen: 2, dia: 3, thien: 5, thanh: 7, than: 9, tien: 12 },
    subStep: 1,
    buildTitle: (t) => `Tẩy Tủy Quy Chân · ${t.name}`,
    buildDesc: (_t, val) => `Vĩnh viễn thanh lọc tạp chất kinh mạch, tăng +${val}% độ thuần linh khí & +${Math.max(1, Math.floor(val / 2))}% độ vững căn cơ.`,
  },
  {
    kind: 'tribulation_resist',
    scope: 'active_only',
    stackGroup: 'perf_tribulation_resist',
    maxStackCap: 28,
    baseByTier: { huyen: 4, dia: 7, thien: 10, thanh: 14, than: 18, tien: 22 },
    subStep: 1,
    buildTitle: (t) => `Hộ Đạo Tị Lôi · ${t.name}`,
    buildDesc: (_t, val) => `Khi vận chuyển công pháp này, tăng +${val}% kháng Thiên Kiếp & giảm ${Math.max(2, Math.floor(val * 0.6))}% tổn thất khi độ kiếp.`,
  },
  {
    kind: 'dao_mind_shield',
    scope: 'active_only',
    stackGroup: 'perf_dao_mind',
    maxStackCap: 22,
    baseByTier: { huyen: 4, dia: 6, thien: 9, thanh: 12, than: 15, tien: 18 },
    subStep: 1,
    buildTitle: (t) => `Thủ Tâm Định Phách · ${t.name}`,
    buildDesc: (_t, val) => `Khi vận chuyển công pháp này, +${val}% kháng Tâm Ma, +${Math.max(2, Math.floor(val * 0.5))} tâm cảnh & ổn định thần thức.`,
  },
  {
    kind: 'status_resist',
    scope: 'active_only',
    stackGroup: 'perf_status_resist',
    maxStackCap: 30,
    baseByTier: { huyen: 5, dia: 8, thien: 11, thanh: 15, than: 20, tien: 25 },
    subStep: 1,
    buildTitle: (t) => `Vạn Tà Bất Xâm · ${t.name}`,
    buildDesc: (_t, val) => `Khi trang bị công pháp này, tăng +${val}% kháng hiệu ứng bất lợi (độc, choáng, thiêu đốt, phong ấn) trong chiến đấu.`,
  },
  {
    kind: 'vital_regen',
    scope: 'active_only',
    stackGroup: 'perf_vital_regen',
    maxStackCap: 15,
    baseByTier: { huyen: 2, dia: 4, thien: 6, thanh: 8, than: 10, tien: 12 },
    subStep: 1,
    buildTitle: (t) => `Sinh Tức Bất Tuyệt · ${t.name}`,
    buildDesc: (_t, val) => `Khi vận chuyển công pháp này, mỗi ngày hồi thêm +${val}% Sinh lực & Linh lực tối đa.`,
  },
  {
    kind: 'lifespan_nourish',
    scope: 'permanent',
    stackGroup: 'perf_lifespan',
    maxStackCap: 180,
    baseByTier: { huyen: 12, dia: 24, thien: 40, thanh: 65, than: 95, tien: 130 },
    subStep: 4,
    buildTitle: (t) => `Dưỡng Thọ Trường Sinh · ${t.name}`,
    buildDesc: (_t, val) => `Viên mãn dị hóa tẩm bổ bản nguyên, vĩnh viễn gia tăng +${val} năm thọ nguyên tối đa (cộng dồn tối đa +180 năm).`,
  },
  {
    kind: 'element_mastery',
    scope: 'active_only',
    stackGroup: 'perf_element_mastery',
    maxStackCap: 32,
    baseByTier: { huyen: 5, dia: 9, thien: 13, thanh: 18, than: 24, tien: 28 },
    subStep: 1,
    buildTitle: (t) => `Ngũ Hành Dị Hóa · ${t.name}`,
    buildDesc: (t, val) => `Khi trang bị công pháp này, tăng +${val}% uy lực pháp thuật thuộc tính ${t.element === 'Vô' ? 'ngũ hành' : t.element}.`,
  },
  {
    kind: 'element_resist',
    scope: 'active_only',
    stackGroup: 'perf_element_resist',
    maxStackCap: 28,
    baseByTier: { huyen: 4, dia: 7, thien: 11, thanh: 15, than: 19, tien: 24 },
    subStep: 1,
    buildTitle: (t) => `Linh Vận Hộ Thể · ${t.name}`,
    buildDesc: (_t, val) => `Khi trang bị công pháp này, tăng +${val}% kháng sát thương ngũ hành & pháp thuật địch.`,
  },
  {
    kind: 'comprehension_accel',
    scope: 'active_only',
    stackGroup: 'perf_comp_accel',
    maxStackCap: 18,
    baseByTier: { huyen: 3, dia: 5, thien: 8, thanh: 11, than: 14, tien: 16 },
    subStep: 1,
    buildTitle: (t) => `Đốn Ngộ Linh Quang · ${t.name}`,
    buildDesc: (_t, val) => `Khi trang bị, cộng +${val} Ngộ tính thực dụng & +${val}% điểm Ngộ Đạo khi đột phá.`,
  },
  {
    kind: 'crit_pierce',
    scope: 'active_only',
    stackGroup: 'perf_crit_pierce',
    maxStackCap: 24,
    baseByTier: { huyen: 4, dia: 7, thien: 10, thanh: 14, than: 18, tien: 21 },
    subStep: 1,
    buildTitle: (t) => `Phá Giáp Trảm Nguyên · ${t.name}`,
    buildDesc: (_t, val) => `Khi trang bị công pháp này, tăng +${val}% xuyên giáp/xuyên kháng & +${Math.max(2, Math.floor(val * 0.6))}% tỷ lệ bạo kích.`,
  },
  {
    kind: 'combat_barrier',
    scope: 'active_only',
    stackGroup: 'perf_combat_barrier',
    maxStackCap: 26,
    baseByTier: { huyen: 5, dia: 8, thien: 12, thanh: 16, than: 20, tien: 24 },
    subStep: 1,
    buildTitle: (t) => `Bất Hoại Chân Nguyên · ${t.name}`,
    buildDesc: (_t, val) => `Khi trang bị, tăng +${val}% phòng ngự hộ thể chiến đấu & +${Math.max(3, Math.floor(val * 0.5))}% hiệu quả né tránh.`,
  },
  {
    kind: 'pill_affinity',
    scope: 'permanent',
    stackGroup: 'perf_pill_affinity',
    maxStackCap: 24,
    baseByTier: { huyen: 3, dia: 5, thien: 8, thanh: 11, than: 15, tien: 20 },
    subStep: 1,
    buildTitle: (t) => `Đan Khí Thông Linh · ${t.name}`,
    buildDesc: (_t, val) => `Vĩnh viễn tăng +${val}% dược hiệu đan dược & hỗ trợ thanh lọc đan độc nhanh hơn.`,
  },
];

function selectCultivationTemplate(tech: TechniqueDef, hash: number): CultivationTemplateSpec {
  const hay = `${tech.id} ${tech.categoryTag ?? ''} ${tech.description}`.toLowerCase();
  if (tech.passiveExtended?.tribulationResistPct || hay.includes('kiếp') || hay.includes('lôi')) {
    return CULTIVATION_TEMPLATES[1];
  }
  if (hay.includes('thọ') || hay.includes('trường sinh') || tech.element === 'Mộc') {
    return hash % 2 === 0 ? CULTIVATION_TEMPLATES[5] : CULTIVATION_TEMPLATES[4];
  }
  if (hay.includes('tâm') || hay.includes('hồn') || tech.categoryTag === 'than_hon') {
    return CULTIVATION_TEMPLATES[2];
  }
  if (tech.passiveExtended?.pillEffPct || hay.includes('đan')) {
    return CULTIVATION_TEMPLATES[11];
  }
  if (tech.categoryTag === 'tran_dao' || tech.categoryTag === 'luyen_the') {
    return hash % 2 === 0 ? CULTIVATION_TEMPLATES[10] : CULTIVATION_TEMPLATES[3];
  }
  if (tech.passiveExtended?.armorPenPct || tech.passiveExtended?.critPct || tech.categoryTag === 'kiem_quyet') {
    return CULTIVATION_TEMPLATES[9];
  }
  if (tech.passiveExtended?.statusResPct) {
    return CULTIVATION_TEMPLATES[3];
  }
  if (tech.element !== 'Vô') {
    const pool = [
      CULTIVATION_TEMPLATES[0],
      CULTIVATION_TEMPLATES[6],
      CULTIVATION_TEMPLATES[7],
      CULTIVATION_TEMPLATES[8],
    ];
    return pool[hash % pool.length];
  }
  return CULTIVATION_TEMPLATES[hash % CULTIVATION_TEMPLATES.length];
}

const SKILL_TIER_MIN_POWER: Record<Exclude<GradeTier, 'pham' | 'hoang'>, number> = {
  huyen: 2.05,
  dia: 2.45,
  thien: 2.9,
  thanh: 3.35,
  than: 3.85,
  tien: 4.4,
};

function buildPerfectedExclusiveSkill(tech: TechniqueDef, hash: number): SkillDef {
  const tier = (tech.gradeTier ?? 'huyen') as Exclude<GradeTier, 'pham' | 'hoang'>;
  const subIdx = SUB_GRADE_INDEX[tech.subGrade ?? 'ha'] ?? 0;
  const tierMinPower = SKILL_TIER_MIN_POWER[tier] + subIdx * 0.08;
  const maxBasePower = tech.skills.reduce((m, s) => Math.max(m, s.powerMult ?? 0), 0);
  const maxBaseMp = tech.skills.reduce((m, s) => Math.max(m, s.mpCost ?? 0), 14);
  const powerMult = Number(Math.max(tierMinPower, maxBasePower * 1.32 + 0.35).toFixed(2));
  const mpCost = Math.max(18, Math.round(maxBaseMp * 1.35 + GRADE_TIER_ORDER[tier] * 4));

  const tag: TechniqueCategoryTag =
    tech.categoryTag ?? (tech.role === 'bi_thuat' ? 'cam_ky' : 'chien_dau');
  const elemPrefixes = ELEMENT_TITLE_PREFIX[tech.element] ?? ELEMENT_TITLE_PREFIX.Vô;
  const nounPool = SKILL_NOUN_BY_TAG[tag] ?? SKILL_NOUN_BY_TAG.chien_dau;
  const skillName = `${elemPrefixes[hash % elemPrefixes.length]} · ${nounPool[(hash >> 3) % nounPool.length]}`;

  const isDefenseOrHeal = tag === 'tran_dao' || tech.skills.every((s) => s.type === 'defense' || s.type === 'heal');
  const isMovement = tag === 'than_phap';
  const isSecret = tech.role === 'bi_thuat' || inferTechniqueKind(tech) === 'secret_art';
  const tierIdx = GRADE_TIER_ORDER[tier] - GRADE_TIER_ORDER.huyen; // 0..5

  const ignoreArmorPct = isDefenseOrHeal ? 18 + tierIdx * 4 : 22 + tierIdx * 6 + subIdx * 2;
  const ignoreResPct = isDefenseOrHeal ? 12 + tierIdx * 3 : 18 + tierIdx * 5 + subIdx * 2;
  const isAoe =
    tech.skills.some((s) => s.targetScope === 'all_enemies' || s.type === 'aoe') ||
    tech.element === 'Lôi' ||
    tech.element === 'Hỏa' ||
    (isSecret && hash % 2 === 0);
  const isExecute = !isDefenseOrHeal && (tag === 'kiem_quyet' || tag === 'dao_quyet' || hash % 3 === 1);
  const lifestealBonusPct = tech.element === 'Ám' || tech.element === 'Mộc' || isSecret ? 15 + tierIdx * 4 : 8 + tierIdx * 2;
  const selfShieldPct = isDefenseOrHeal ? 22 + tierIdx * 5 : isSecret || tag === 'luyen_the' ? 12 + tierIdx * 3 : 0;
  const selfHealPct = isDefenseOrHeal ? 18 + tierIdx * 4 : tech.element === 'Mộc' ? 10 + tierIdx * 2 : 0;
  const selfDodgeBuffPct = isMovement ? 18 + tierIdx * 4 : 0;
  const cleanseDebuffs = isDefenseOrHeal || tech.element === 'Quang' ? 1 + Math.floor(tierIdx / 2) : 0;

  const debuffOptions: NonNullable<SkillDef['effect']>[] = [
    {
      id: 'armor_break',
      name: 'Phá Giáp Dị Hóa',
      turns: 2 + Math.floor(tierIdx / 3),
      value: 20 + tierIdx * 5,
      chance: 0.9,
      isBuff: false,
      target: 'enemy',
      element: tech.element,
    },
    {
      id: 'burn',
      name: 'Chân Diễm Thiêu Tâm',
      turns: 3,
      value: 14 + tierIdx * 4,
      chance: 0.85,
      isBuff: false,
      target: 'enemy',
      element: 'Hỏa',
    },
    {
      id: 'freeze',
      name: 'Huyền Băng Ngưng Trệ',
      turns: 2,
      value: 18 + tierIdx * 3,
      chance: 0.72,
      isBuff: false,
      target: 'enemy',
      element: 'Băng',
    },
    {
      id: 'stun',
      name: 'Lôi Chấn Hôn Mê',
      turns: 1,
      value: 1,
      chance: 0.55 + tierIdx * 0.04,
      isBuff: false,
      target: 'enemy',
      element: 'Lôi',
    },
    {
      id: 'heavy_wound',
      name: 'Kiếm Khí Trọng Thương',
      turns: 3,
      value: 15 + tierIdx * 4,
      chance: 0.88,
      isBuff: false,
      target: 'enemy',
      element: tech.element,
    },
    {
      id: 'weak',
      name: 'Hấp Nguyên Suy Nhược',
      turns: 2,
      value: 18 + tierIdx * 4,
      chance: 0.85,
      isBuff: false,
      target: 'enemy',
      element: tech.element,
    },
  ];

  let chosenEffect = debuffOptions[hash % debuffOptions.length];
  if (tech.element === 'Hỏa') chosenEffect = debuffOptions[1];
  else if (tech.element === 'Băng') chosenEffect = debuffOptions[2];
  else if (tech.element === 'Lôi') chosenEffect = debuffOptions[3];
  else if (tag === 'kiem_quyet' || tag === 'dao_quyet') chosenEffect = debuffOptions[4];
  else if (isDefenseOrHeal) {
    chosenEffect = {
      id: 'shield',
      name: 'Dị Hóa Chân Nguyên Tráo',
      turns: 2,
      value: 25 + tierIdx * 6,
      chance: 1.0,
      isBuff: true,
      target: 'self',
      element: tech.element,
    };
  }

  const mechanicsTags: string[] = [];
  if (isAoe) mechanicsTags.push('Toàn thể');
  if (isExecute) mechanicsTags.push('Kết liễu mục tiêu thấp HP');
  mechanicsTags.push(`Xuyên giáp ${ignoreArmorPct}% / Xuyên kháng ${ignoreResPct}%`);
  if (lifestealBonusPct > 0) mechanicsTags.push(`Hấp huyết +${lifestealBonusPct}%`);
  if (selfShieldPct > 0) mechanicsTags.push(`Hộ thuẫn +${selfShieldPct}% MaxHP`);
  if (selfHealPct > 0) mechanicsTags.push(`Hồi +${selfHealPct}% HP`);
  if (selfDodgeBuffPct > 0) mechanicsTags.push(`Thân pháp +${selfDodgeBuffPct}% né`);
  if (cleanseDebuffs > 0) mechanicsTags.push(`Thanh tẩy ${cleanseDebuffs} hiệu ứng xấu`);

  return {
    id: `perf_${tech.id}`,
    name: skillName,
    type: isAoe ? 'aoe' : isExecute ? 'execute' : isSecret ? 'spell' : 'attack',
    mpCost,
    powerMult,
    cooldown: tierIdx >= 4 ? 4 : 3,
    targetScope: isAoe ? 'all_enemies' : 'single_enemy',
    element: tech.element,
    elements: tech.supportedElements && tech.supportedElements.length > 0 ? tech.supportedElements : [tech.element],
    minRealm: tech.minRealm,
    reqTechniqueTag: tech.categoryTag,
    ignoreResPct,
    ignoreArmorPct,
    shieldBreak: !isDefenseOrHeal,
    isExecute,
    isPhysical: tag === 'kiem_quyet' || tag === 'dao_quyet' || tag === 'luyen_the',
    lifestealBonusPct,
    selfShieldPct,
    selfHealPct,
    selfDodgeBuffPct,
    cleanseDebuffs,
    isPerfectedExclusive: true,
    parentTechniqueId: tech.id,
    effect: chosenEffect,
    description: `[Viên Mãn Dị Hóa · ${tech.name}] Uy lực ×${powerMult.toFixed(2)}. ${mechanicsTags.join(' · ')}.`,
  };
}

function buildManifestationForTechnique(tech: TechniqueDef): PerfectedTechniqueManifestation | null {
  if (!isTechniquePerfectedEligible(tech)) return null;
  const kind = inferTechniqueKind(tech);
  const tier = (tech.gradeTier ?? 'huyen') as Exclude<GradeTier, 'pham' | 'hoang'>;
  const subIdx = SUB_GRADE_INDEX[tech.subGrade ?? 'ha'] ?? 0;
  const h = stableHash(`${tech.id}:${tier}:${tech.element}:${kind}`);

  if (kind === 'cultivation') {
    const tpl = selectCultivationTemplate(tech, h);
    const baseVal = tpl.baseByTier[tier];
    const primaryValue = baseVal + subIdx * tpl.subStep;
    const secondaryValue = Math.max(1, Math.round(primaryValue * 0.5));
    const title = tpl.buildTitle(tech, h % 3);
    const effect: PerfectedCultivationEffect = {
      id: `perf_eff_${tech.id}`,
      techniqueId: tech.id,
      title,
      description: tpl.buildDesc(tech, primaryValue, secondaryValue),
      kind: tpl.kind,
      scope: tpl.scope,
      stackGroup: tpl.stackGroup,
      maxStackCap: tpl.maxStackCap,
      primaryValue,
      secondaryValue,
      element: tech.element,
    };
    return {
      techniqueId: tech.id,
      gradeTier: tier,
      kind,
      title,
      lore: `Khi "${tech.name}" đạt tới Viên Mãn tuyệt đỉnh, linh mạch dẫn động thiên địa cộng hưởng, ngưng tụ dị hóa "${title}".`,
      cultivationEffect: effect,
    };
  }

  const skill = buildPerfectedExclusiveSkill(tech, h);
  return {
    techniqueId: tech.id,
    gradeTier: tier,
    kind,
    title: skill.name,
    lore: `Đạt cảnh giới Viên Mãn "${tech.name}", sát ý và đạo vận dung hợp thành tuyệt kỹ độc quyền "${skill.name}".`,
    exclusiveSkill: skill,
  };
}

export const PERFECTED_TECHNIQUE_MAP: Record<string, PerfectedTechniqueManifestation> = (() => {
  const map: Record<string, PerfectedTechniqueManifestation> = {};
  for (const tech of ALL_TECHNIQUES) {
    const m = buildManifestationForTechnique(tech);
    if (m) map[tech.id] = m;
  }
  return map;
})();

export function getPerfectedTechniqueManifestation(
  techOrId?: TechniqueDef | string | null
): PerfectedTechniqueManifestation | null {
  if (!techOrId) return null;
  const id = typeof techOrId === 'string' ? techOrId : techOrId.id;
  return PERFECTED_TECHNIQUE_MAP[id] ?? null;
}

export function getPerfectedExclusiveSkillBySkillId(skillId: string): {
  techniqueId: string;
  skill: SkillDef;
} | null {
  if (!skillId.startsWith('perf_')) return null;
  const tid = skillId.slice(5);
  const m = PERFECTED_TECHNIQUE_MAP[tid];
  if (!m?.exclusiveSkill || m.exclusiveSkill.id !== skillId) return null;
  return { techniqueId: tid, skill: m.exclusiveSkill };
}
