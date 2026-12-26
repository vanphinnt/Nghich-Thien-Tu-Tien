// ============================================================================
// STAGE – TECHNIQUE COMPREHENSION REBALANCE: TAXONOMY, CURVES & MIXED CONDITIONS
// Separation of Technique Quality Taxonomy from ItemGrade:
//   - Items collapse thanh/than -> tien in ItemGrade.
//   - Techniques preserve full 8-tier x subGrade quality matrix using both
//     `gradeTier`, `subGrade`, and `quality` fallback so zero manuals misclassify.
// ============================================================================

import {
  ITEM_MAP,
  LOCATIONS,
  LOCATION_MAP,
  REALMS,
  TECHNIQUE_MAP,
} from './gameData';
import { inferTechniqueKind, inferMaxCultivationRealmIndex } from './items/techniqueMetaConfig';
import { ANCIENT_RUINS, SECRET_REALMS } from './phase4Data';
import { ROAMING_BOSS_ENEMIES } from './roamingBossesAndInnsData';
import { STAGE12_INHERITANCES, STAGE12_REALM_META_BY_ID } from './stage12/explorationData';
import type {
  ElementType,
  TechniqueComprehensionLevel,
  TechniqueConditionCategory,
  TechniqueDef,
  TechniqueKind,
  TechniqueQualityKey,
  TechniqueSpecialConditionSpec,
} from '../types/game';

export const COMPREHENSION_MAX_PROGRESS = 100;

export const COMPREHENSION_LEVEL_ORDER: readonly TechniqueComprehensionLevel[] = [
  'nhap_mon',
  'so_thanh',
  'tieu_thanh',
  'dai_thanh',
  'dinh_phong',
  'vien_man',
];

/**
 * Progress % breakpoints [0, 20, 40, 60, 80, 100] and cumulative EXP fractions.
 * Smooth interpolation occurs continuously between breakpoints!
 */
export const COMPREHENSION_PROGRESS_BREAKPOINTS = [0, 20, 40, 60, 80, 100] as const;

/**
 * Cumulative EXP fractions per rank stage:
 * Early ranks advance faster; Đại Thành & Đỉnh Phong -> Viên Mãn are steep and long-term.
 */
export const COMPREHENSION_EXP_STAGE_FRACTIONS = [0, 0.08, 0.22, 0.44, 0.72, 1.0] as const;

/**
 * Smooth interpolation tables (PHẦN 4):
 *  - Cultivation: 1.00× -> 1.15× -> 1.35× -> 1.60× -> 1.80× -> 2.00×
 *  - Combat / Secret Art: +0% -> +15% -> +40% -> +75% -> +110% -> +150%
 */
export const CULTIVATION_MULT_BREAKPOINTS = [1.0, 1.15, 1.35, 1.6, 1.8, 2.0] as const;
export const COMBAT_PCT_BREAKPOINTS = [0, 15, 40, 75, 110, 150] as const;

export const MAX_DAILY_COMPREHENSION_XP_PER_TECH = 18;

/**
 * Simultaneous practice EXP weights:
 *  - Primary technique: 100% (1.0)
 *  - Secondary cultivation technique: 60% (0.60)
 *  - Actively practiced Combat / Secret Art skill cast: 40% (0.40)
 */
export const TECHNIQUE_COMPREHENSION_EXP_WEIGHTS = {
  primary: 1.0,
  secondary: 0.6,
  combat: 0.4,
} as const;

/**
 * Diminishing return multiplier for Global Daily Comprehension EXP Budget by active slot count:
 * 1 slot -> 1.00× (exact single-tech dailyCap compatibility)
 * 2 slots -> 1.55×
 * 3 slots -> 1.95×
 * 4+ slots -> 2.25×
 */
export const COMPREHENSION_GLOBAL_SLOT_SCALE = [1.0, 1.0, 1.55, 1.95, 2.25] as const;

export interface ComprehensionRankMeta {
  level: TechniqueComprehensionLevel;
  label: string;
  shortLabel: string;
  minProgress: number;
  maxProgress: number;
  cultivationMultAtMin: number;
  combatPctAtMin: number;
  color: string;
  perkSummary: string;
}

export const COMPREHENSION_LEVEL_META: Record<TechniqueComprehensionLevel, ComprehensionRankMeta> = {
  nhap_mon: {
    level: 'nhap_mon',
    label: 'Nhập Môn',
    shortLabel: 'Nhập môn',
    minProgress: 0,
    maxProgress: 19,
    cultivationMultAtMin: 1.0,
    combatPctAtMin: 0,
    color: '#a8a29e',
    perkSummary: 'Sơ khuy môn kính, vận hành công pháp ở mức nền tảng (0–19%).',
  },
  so_thanh: {
    level: 'so_thanh',
    label: 'Sơ Thành',
    shortLabel: 'Sơ thành',
    minProgress: 20,
    maxProgress: 39,
    cultivationMultAtMin: 1.15,
    combatPctAtMin: 15,
    color: '#84cc16',
    perkSummary: 'Khí mạch thông thuận, bắt đầu hiển lộ uy năng (20–39%).',
  },
  tieu_thanh: {
    level: 'tieu_thanh',
    label: 'Tiểu Thành',
    shortLabel: 'Tiểu thành',
    minProgress: 40,
    maxProgress: 59,
    cultivationMultAtMin: 1.35,
    combatPctAtMin: 40,
    color: '#eab308',
    perkSummary: 'Thuần thục yếu quyết, linh lực chuyển hóa sắc bén (40–59%).',
  },
  dai_thanh: {
    level: 'dai_thanh',
    label: 'Đại Thành',
    shortLabel: 'Đại thành',
    minProgress: 60,
    maxProgress: 79,
    cultivationMultAtMin: 1.6,
    combatPctAtMin: 75,
    color: '#38bdf8',
    perkSummary: 'Công pháp quán thông, mỗi chiêu thức đều mang đạo vận (60–79%).',
  },
  dinh_phong: {
    level: 'dinh_phong',
    label: 'Đỉnh Phong',
    shortLabel: 'Đỉnh phong',
    minProgress: 80,
    maxProgress: 99,
    cultivationMultAtMin: 1.8,
    combatPctAtMin: 110,
    color: '#c084fc',
    perkSummary: 'Chạm ngưỡng viên mãn, chỉ còn chờ đủ khổ luyện và cơ duyên phá kén (80–99%).',
  },
  vien_man: {
    level: 'vien_man',
    label: 'Viên Mãn',
    shortLabel: 'Viên mãn',
    minProgress: 100,
    maxProgress: 100,
    cultivationMultAtMin: 2.0,
    combatPctAtMin: 150,
    color: '#fbbf24',
    perkSummary: 'Vạn pháp quy nhất! Đạt cực hạn lĩnh ngộ (+100% hấp thu hoặc +150% uy lực chiêu thức) & mở khóa dung hợp.',
  },
};

export interface TechniqueQualityMeta {
  key: TechniqueQualityKey;
  label: string;
  tierOrder: number;
  basePracticeTime: number;
  qualityMultiplier: number;
  stageMultiplier: number;
  practiceDaysRequired: number;
  xpRequired: number;
  dailyXpCap: number;
  requiredConditionCount: number;
  optionalConditionCount: number;
  hasSpecialConditions: boolean;
}

const QUALITY_CONFIG_TABLE: Record<TechniqueQualityKey, Omit<TechniqueQualityMeta, 'key' | 'practiceDaysRequired' | 'hasSpecialConditions'>> = {
  pham_ha: {
    label: 'Phàm cấp Hạ phẩm',
    tierOrder: 1,
    basePracticeTime: 24,
    qualityMultiplier: 0.75,
    stageMultiplier: 1.0,
    xpRequired: 180,
    dailyXpCap: 18,
    requiredConditionCount: 0,
    optionalConditionCount: 0,
  },
  pham_thuong: {
    label: 'Phàm cấp Thượng phẩm',
    tierOrder: 2,
    basePracticeTime: 24,
    qualityMultiplier: 1.0,
    stageMultiplier: 1.0,
    xpRequired: 220,
    dailyXpCap: 18,
    requiredConditionCount: 0,
    optionalConditionCount: 0,
  },
  hoang_ha: {
    label: 'Hoàng cấp Hạ phẩm',
    tierOrder: 3,
    basePracticeTime: 24,
    qualityMultiplier: 1.25,
    stageMultiplier: 1.0,
    xpRequired: 280,
    dailyXpCap: 20,
    requiredConditionCount: 0,
    optionalConditionCount: 0,
  },
  hoang_trung: {
    label: 'Hoàng cấp Trung phẩm',
    tierOrder: 4,
    basePracticeTime: 24,
    qualityMultiplier: 1.68,
    stageMultiplier: 1.12,
    xpRequired: 360,
    dailyXpCap: 22,
    requiredConditionCount: 0,
    optionalConditionCount: 0,
  },
  hoang_thuong: {
    label: 'Hoàng cấp Thượng phẩm',
    tierOrder: 5,
    basePracticeTime: 24,
    qualityMultiplier: 2.1,
    stageMultiplier: 1.2,
    xpRequired: 460,
    dailyXpCap: 24,
    requiredConditionCount: 0,
    optionalConditionCount: 0,
  },
  hoang_cuc: {
    label: 'Hoàng cấp Cực phẩm',
    tierOrder: 6,
    basePracticeTime: 24,
    qualityMultiplier: 2.75,
    stageMultiplier: 1.35,
    xpRequired: 580,
    dailyXpCap: 26,
    requiredConditionCount: 0,
    optionalConditionCount: 0,
  },
  huyen_ha: {
    label: 'Huyền cấp Hạ phẩm',
    tierOrder: 7,
    basePracticeTime: 24,
    qualityMultiplier: 3.45,
    stageMultiplier: 1.45,
    xpRequired: 740,
    dailyXpCap: 28,
    requiredConditionCount: 0,
    optionalConditionCount: 0,
  },
  huyen_trung: {
    label: 'Huyền cấp Trung phẩm',
    tierOrder: 8,
    basePracticeTime: 24,
    qualityMultiplier: 4.2,
    stageMultiplier: 1.6,
    xpRequired: 920,
    dailyXpCap: 30,
    requiredConditionCount: 0,
    optionalConditionCount: 0,
  },
  huyen_thuong: {
    label: 'Huyền cấp Thượng phẩm',
    tierOrder: 9,
    basePracticeTime: 24,
    qualityMultiplier: 5.0,
    stageMultiplier: 1.75,
    xpRequired: 1150,
    dailyXpCap: 32,
    requiredConditionCount: 0,
    optionalConditionCount: 0,
  },
  huyen_cuc: {
    label: 'Huyền cấp Cực phẩm',
    tierOrder: 10,
    basePracticeTime: 24,
    qualityMultiplier: 6.0,
    stageMultiplier: 1.9,
    xpRequired: 1450,
    dailyXpCap: 36,
    requiredConditionCount: 1,
    optionalConditionCount: 1,
  },
  dia_ha: {
    label: 'Địa cấp Hạ phẩm',
    tierOrder: 11,
    basePracticeTime: 24,
    qualityMultiplier: 7.5,
    stageMultiplier: 2.0,
    xpRequired: 1850,
    dailyXpCap: 40,
    requiredConditionCount: 2,
    optionalConditionCount: 1,
  },
  dia_trung: {
    label: 'Địa cấp Trung phẩm',
    tierOrder: 12,
    basePracticeTime: 24,
    qualityMultiplier: 9.0,
    stageMultiplier: 2.2,
    xpRequired: 2300,
    dailyXpCap: 44,
    requiredConditionCount: 2,
    optionalConditionCount: 1,
  },
  dia_thuong: {
    label: 'Địa cấp Thượng phẩm',
    tierOrder: 13,
    basePracticeTime: 24,
    qualityMultiplier: 10.5,
    stageMultiplier: 2.4,
    xpRequired: 2850,
    dailyXpCap: 48,
    requiredConditionCount: 2,
    optionalConditionCount: 1,
  },
  dia_cuc: {
    label: 'Địa cấp Cực phẩm',
    tierOrder: 14,
    basePracticeTime: 24,
    qualityMultiplier: 12.0,
    stageMultiplier: 2.5,
    xpRequired: 3500,
    dailyXpCap: 52,
    requiredConditionCount: 2,
    optionalConditionCount: 1,
  },
  thien_ha: {
    label: 'Thiên cấp Hạ phẩm',
    tierOrder: 15,
    basePracticeTime: 24,
    qualityMultiplier: 14.0,
    stageMultiplier: 2.7,
    xpRequired: 4400,
    dailyXpCap: 56,
    requiredConditionCount: 2,
    optionalConditionCount: 1,
  },
  thien_trung: {
    label: 'Thiên cấp Trung phẩm',
    tierOrder: 16,
    basePracticeTime: 24,
    qualityMultiplier: 16.5,
    stageMultiplier: 2.9,
    xpRequired: 5400,
    dailyXpCap: 60,
    requiredConditionCount: 2,
    optionalConditionCount: 1,
  },
  thien_thuong: {
    label: 'Thiên cấp Thượng phẩm',
    tierOrder: 17,
    basePracticeTime: 24,
    qualityMultiplier: 19.0,
    stageMultiplier: 3.15,
    xpRequired: 6600,
    dailyXpCap: 65,
    requiredConditionCount: 3,
    optionalConditionCount: 2,
  },
  thien_cuc: {
    label: 'Thiên cấp Cực phẩm',
    tierOrder: 18,
    basePracticeTime: 24,
    qualityMultiplier: 22.0,
    stageMultiplier: 3.4,
    xpRequired: 8000,
    dailyXpCap: 70,
    requiredConditionCount: 3,
    optionalConditionCount: 2,
  },
  thanh: {
    label: 'Thánh cấp',
    tierOrder: 19,
    basePracticeTime: 24,
    qualityMultiplier: 27.0,
    stageMultiplier: 3.7,
    xpRequired: 10500,
    dailyXpCap: 78,
    requiredConditionCount: 3,
    optionalConditionCount: 2,
  },
  than: {
    label: 'Thần cấp',
    tierOrder: 20,
    basePracticeTime: 24,
    qualityMultiplier: 33.0,
    stageMultiplier: 4.0,
    xpRequired: 13500,
    dailyXpCap: 86,
    requiredConditionCount: 3,
    optionalConditionCount: 2,
  },
  tien: {
    label: 'Tiên cấp',
    tierOrder: 21,
    basePracticeTime: 24,
    qualityMultiplier: 40.0,
    stageMultiplier: 4.5,
    xpRequired: 18000,
    dailyXpCap: 96,
    requiredConditionCount: 3,
    optionalConditionCount: 2,
  },
};

function inferSubGradeFromTechnique(tech: TechniqueDef): 'ha' | 'trung' | 'thuong' | 'cuc' {
  if (tech.subGrade) return tech.subGrade;
  switch (tech.quality) {
    case 'extreme':
      return 'cuc';
    case 'high':
    case 'refined':
      return 'thuong';
    case 'mid':
      return 'trung';
    case 'low':
    case 'ordinary':
    default:
      return 'ha';
  }
}

/**
 * Dedicated Technique Quality Taxonomy Resolver (completely independent of ItemGrade collapse).
 * Accurately resolves all 8 gradeTiers + subGrade/quality combinations across all 412 techniques.
 */
export function resolveTechniqueQualityKey(tech: TechniqueDef): TechniqueQualityKey {
  const tier = tech.gradeTier ?? 'pham';
  if (tier === 'thanh') return 'thanh';
  if (tier === 'than') return 'than';
  if (tier === 'tien') return 'tien';
  const sub = inferSubGradeFromTechnique(tech);
  if (tier === 'pham') {
    return sub === 'thuong' || sub === 'cuc' ? 'pham_thuong' : 'pham_ha';
  }
  if (tier === 'hoang') return `hoang_${sub}` as TechniqueQualityKey;
  if (tier === 'huyen') return `huyen_${sub}` as TechniqueQualityKey;
  if (tier === 'dia') return `dia_${sub}` as TechniqueQualityKey;
  if (tier === 'thien') return `thien_${sub}` as TechniqueQualityKey;
  return 'pham_ha';
}

export function resolveTechniqueQualityMeta(tech: TechniqueDef): TechniqueQualityMeta {
  const key = resolveTechniqueQualityKey(tech);
  const cfg = QUALITY_CONFIG_TABLE[key];
  const practiceDaysRequired = Math.round(
    cfg.basePracticeTime * cfg.qualityMultiplier * cfg.stageMultiplier
  );
  return {
    key,
    ...cfg,
    practiceDaysRequired,
    hasSpecialConditions: cfg.requiredConditionCount > 0 || cfg.optionalConditionCount > 0,
  };
}

export function isTechniqueHighGrade(tech: TechniqueDef): boolean {
  return resolveTechniqueQualityMeta(tech).hasSpecialConditions;
}

// ============================================================================
// DETERMINISTIC MIXED SPECIAL CONDITIONS FOR HIGH-GRADE TECHNIQUES (>= HUYỀN CỰC)
// Uses ONLY verified existing game data (Locations, Roaming Bosses, Obtainable Materials,
// Secret Realms, Realm Milestones, Ancient Ruins & Stage 12 Inheritances).
// ============================================================================

export const CONDITION_CATEGORY_LABELS: Record<TechniqueConditionCategory, string> = {
  ngo_dao: 'Ngộ Đạo',
  thuc_chien: 'Thực Chiến',
  thien_tai_dia_bao: 'Thiên Tài Địa Bảo',
  bi_canh: 'Bí Cảnh',
  canh_gioi: 'Cảnh Giới',
  truyen_thua: 'Truyền Thừa',
};

function fnv1aHash(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const ELEMENT_LOCATION_KEYWORDS: Record<ElementType, string[]> = {
  Kim: ['kim', 'kiếm', 'đao', 'khoáng', 'chiến'],
  Mộc: ['mộc', 'thảo', 'lâm', 'dược', 'thanh_van'],
  Thủy: ['thủy', 'hải', 'hồ', 'suối', 'tuyền', 'long'],
  Hỏa: ['hỏa', 'viêm', 'lò', 'dung', 'liên', 'tang'],
  Thổ: ['thổ', 'sơn', 'địa', 'côn_lôn', 'động'],
  Phong: ['phong', 'vân', 'đỉnh', 'cốc'],
  Lôi: ['lôi', 'đình', 'bạo', 'thiên'],
  Băng: ['băng', 'tuyết', 'hàn', 'đống'],
  Quang: ['quang', 'nhật', 'thần', 'đài', 'thiên'],
  Ám: ['u_minh', 'ma', 'ám', 'vực', 'cấm'],
  Vô: ['di_tich', 'thiên_co', 'hồn', 'cổ'],
};

const OBTAINABLE_MATERIAL_POOL = [
  { itemId: 'linh_cuc_thao', element: 'Mộc' as ElementType, minRealm: 0 },
  { itemId: 'thanh_tam_thao', element: 'Mộc' as ElementType, minRealm: 0 },
  { itemId: 'tinh_thiet', element: 'Kim' as ElementType, minRealm: 0 },
  { itemId: 'kham_kim_tinh', element: 'Kim' as ElementType, minRealm: 0 },
  { itemId: 'kham_moc_tam', element: 'Mộc' as ElementType, minRealm: 0 },
  { itemId: 'yeu_dan_1', element: 'Vô' as ElementType, minRealm: 0 },
  { itemId: 'xich_linh_chi', element: 'Hỏa' as ElementType, minRealm: 1 },
  { itemId: 'han_ngoc', element: 'Băng' as ElementType, minRealm: 2 },
  { itemId: 'kham_thuy_phach', element: 'Thủy' as ElementType, minRealm: 2 },
  { itemId: 'kham_hoa_hon', element: 'Hỏa' as ElementType, minRealm: 2 },
  { itemId: 'kham_tho_huyen', element: 'Thổ' as ElementType, minRealm: 2 },
  { itemId: 'yeu_dan_2', element: 'Vô' as ElementType, minRealm: 2 },
  { itemId: 'p5_han_tam_tinh', element: 'Băng' as ElementType, minRealm: 2 },
  { itemId: 'lenh_bai_co_tong', element: 'Vô' as ElementType, minRealm: 2 },
  { itemId: 'thien_nien_sam', element: 'Mộc' as ElementType, minRealm: 3 },
  { itemId: 'loi_kim', element: 'Lôi' as ElementType, minRealm: 3 },
  { itemId: 'kham_loi_linh', element: 'Lôi' as ElementType, minRealm: 3 },
  { itemId: 'yeu_dan_3', element: 'Vô' as ElementType, minRealm: 3 },
  { itemId: 'p5_huyet_mach_giao', element: 'Thủy' as ElementType, minRealm: 4 },
  { itemId: 'p5_loi_cot_boss', element: 'Lôi' as ElementType, minRealm: 4 },
  { itemId: 'p5_viem_ma_hach', element: 'Hỏa' as ElementType, minRealm: 4 },
  { itemId: 'ngoc_gian_thai_co', element: 'Vô' as ElementType, minRealm: 4 },
  { itemId: 'p5_manh_co_bao', element: 'Vô' as ElementType, minRealm: 4 },
  { itemId: 'p5_tinh_thach_hon_don', element: 'Vô' as ElementType, minRealm: 6 },
];

const SPECIAL_CONDITIONS_CACHE: Record<string, TechniqueSpecialConditionSpec[]> = {};

function pickSpiritualLocation(tech: TechniqueDef, seed: number) {
  const spiritualTypes = new Set([
    'linh_mach',
    'di_tich',
    'cam_dia',
    'thien_tai_bao',
    'chien_truong_co',
    'son_mach',
    'hang_dong',
    'bien_sau',
  ]);
  const maxDanger = Math.min(10, Math.max(2, (tech.minRealm ?? 0) + 3));
  const minDanger = Math.max(1, (tech.minRealm ?? 0));
  const candidates = LOCATIONS.filter(
    (l) => spiritualTypes.has(l.type) && l.dangerLevel >= minDanger && l.dangerLevel <= maxDanger
  );
  const pool = candidates.length > 0 ? candidates : LOCATIONS.filter((l) => spiritualTypes.has(l.type));
  const keywords = ELEMENT_LOCATION_KEYWORDS[tech.element] ?? [];
  const aligned = pool.filter((l) =>
    keywords.some((kw) => l.id.includes(kw) || l.name.toLowerCase().includes(kw))
  );
  const finalPool = aligned.length > 0 ? aligned : pool;
  return finalPool[seed % finalPool.length] ?? LOCATIONS[0];
}

function pickSecretRealmTarget(tech: TechniqueDef, seed: number) {
  const techMin = tech.minRealm ?? 0;
  const eligible = SECRET_REALMS.filter((sr) => {
    const meta = STAGE12_REALM_META_BY_ID[sr.id];
    const reqRealm = meta?.entryConditions?.minRealm ?? sr.minRealm ?? 0;
    const reqEls = meta?.entryConditions?.requiredElements;
    const elOk = !reqEls || reqEls.length === 0 || reqEls.includes(tech.element);
    return reqRealm <= Math.min(7, techMin + 2) && reqRealm >= Math.max(0, techMin - 2) && elOk;
  });
  const pool = eligible.length > 0
    ? eligible
    : SECRET_REALMS.filter((sr) => (sr.minRealm ?? 0) <= Math.min(7, techMin + 2));
  const safePool = pool.length > 0 ? pool : SECRET_REALMS.slice(0, 4);
  return safePool[seed % safePool.length];
}

function pickMaterialTarget(tech: TechniqueDef, seed: number) {
  const techMin = tech.minRealm ?? 0;
  const verifiedPool = OBTAINABLE_MATERIAL_POOL.filter((entry) => Boolean(ITEM_MAP[entry.itemId]));
  const realmFiltered = verifiedPool.filter(
    (entry) => entry.minRealm <= Math.min(6, techMin + 1) && entry.minRealm >= Math.max(0, techMin - 2)
  );
  const pool = realmFiltered.length > 0 ? realmFiltered : verifiedPool.filter((e) => e.minRealm <= techMin + 1);
  const elemAligned = pool.filter((e) => e.element === tech.element || e.element === 'Vô');
  const finalPool = elemAligned.length > 0 ? elemAligned : pool;
  const picked = finalPool[seed % finalPool.length] ?? verifiedPool[0];
  return {
    item: ITEM_MAP[picked.itemId],
    qty: tech.gradeTier === 'tien' || tech.gradeTier === 'than' ? 2 : 1,
  };
}

function pickCombatBossOrWins(tech: TechniqueDef, seed: number) {
  const techMin = tech.minRealm ?? 0;
  const useBoss = seed % 3 === 0 && techMin >= 1;
  if (useBoss) {
    const bossPool = ROAMING_BOSS_ENEMIES.filter(
      (b) => b.realmIndex >= Math.max(1, techMin - 1) && b.realmIndex <= Math.min(9, techMin + 2)
    );
    if (bossPool.length > 0) {
      const boss = bossPool[seed % bossPool.length];
      return {
        isBoss: true as const,
        boss,
        minEnemyRealm: boss.realmIndex,
        targetCount: 1,
      };
    }
  }
  const minEnemyRealm = Math.max(0, Math.min(8, techMin));
  const targetCount = tech.gradeTier === 'huyen' ? 3 : tech.gradeTier === 'dia' ? 4 : 5;
  return {
    isBoss: false as const,
    boss: null,
    minEnemyRealm,
    targetCount,
  };
}

function pickInheritanceOrRuinTarget(tech: TechniqueDef, seed: number) {
  const techMin = tech.minRealm ?? 0;
  const inhPool = STAGE12_INHERITANCES.filter(
    (inh) => inh.minRealm <= Math.min(6, techMin + 2)
  );
  const ruinPool = ANCIENT_RUINS.filter((r) => (r.minRealm ?? 0) <= Math.min(6, techMin + 2));

  if (inhPool.length > 0 && seed % 2 === 0) {
    const aligned = inhPool.filter((inh) => inh.favoredElements.includes(tech.element));
    const list = aligned.length > 0 ? aligned : inhPool;
    const inh = list[seed % list.length];
    return {
      isStage12Inh: true as const,
      inheritance: inh,
      ruin: null,
    };
  }
  const ruin = (ruinPool.length > 0 ? ruinPool : ANCIENT_RUINS)[seed % (ruinPool.length || ANCIENT_RUINS.length)];
  return {
    isStage12Inh: false as const,
    inheritance: null,
    ruin,
  };
}

function buildConditionSpec(
  tech: TechniqueDef,
  category: TechniqueConditionCategory,
  required: boolean,
  qualityMeta: TechniqueQualityMeta,
  seed: number
): TechniqueSpecialConditionSpec | null {
  const id = `cond_${tech.id}_${category}_${required ? 'req' : 'opt'}`;
  const kind: TechniqueKind = inferTechniqueKind(tech);
  const optionalReward = !required
    ? {
        xpBonus: Math.max(40, Math.round(qualityMeta.xpRequired * 0.06)),
        enlightenmentPoints: qualityMeta.tierOrder >= 15 ? 2 : 1,
        note: `Tâm đắc phụ trợ [${CONDITION_CATEGORY_LABELS[category]}] cho ${tech.name}.`,
      }
    : undefined;

  if (category === 'ngo_dao') {
    const loc = pickSpiritualLocation(tech, seed + 11);
    const locName = LOCATION_MAP[loc.id]?.name ?? loc.name;
    const daysReq = qualityMeta.tierOrder >= 15 ? 5 : 3;
    return {
      id,
      category,
      required,
      title: `Cảm ngộ tại ${locName}`,
      description: `Mang ${tech.name} đến ${locName} (${loc.dangerLevel > 0 ? `mức nguy hiểm ${loc.dangerLevel}` : 'linh địa'}), thám hiểm hoặc tu luyện tĩnh ngộ đủ ${daysReq} ngày để cảm ứng đạo vận tự nhiên.`,
      hint: `Di chuyển tới ${locName}, trang bị ${tech.name} rồi Tu luyện/Bế quan hoặc Thám hiểm tại đây (${daysReq} ngày).`,
      targetCount: daysReq,
      targetLocationId: loc.id,
      optionalReward,
    };
  }

  if (category === 'thuc_chien') {
    const combatSpec = pickCombatBossOrWins(tech, seed + 23);
    if (combatSpec.isBoss && combatSpec.boss) {
      return {
        id,
        category,
        required,
        title: `Trảm cường địch: ${combatSpec.boss.name}`,
        description: `Dùng ${tech.name} xuất chiến và đánh bại Boss lưu động ${combatSpec.boss.name} (${REALMS[combatSpec.boss.realmIndex]?.name}) để nghiệm chứng đạo pháp trong sinh tử.`,
        hint: `Trang bị hoặc thi triển kỹ năng của ${tech.name} khi hạ gục ${combatSpec.boss.name} trên thế giới.`,
        targetCount: 1,
        targetEnemyId: combatSpec.boss.id,
        minEnemyRealm: combatSpec.minEnemyRealm,
        optionalReward,
      };
    }
    const minRealmName = REALMS[combatSpec.minEnemyRealm]?.name ?? 'Luyện Khí';
    return {
      id,
      category,
      required,
      title: `Thực chiến phá địch (${combatSpec.targetCount} trận)`,
      description:
        kind === 'cultivation'
          ? `Vận chuyển ${tech.name} trong chiến đấu thực tế, giành chiến thắng ${combatSpec.targetCount} trận trước đối thủ từ ${minRealmName} trở lên (không tính giao hữu).`
          : `Thi triển chiêu thức của ${tech.name} và chiến thắng ${combatSpec.targetCount} trận trước đối thủ từ ${minRealmName} trở lên (không tính giao hữu).`,
      hint: `Đánh bại ${combatSpec.targetCount} kẻ địch thực chiến từ ${minRealmName} trở lên khi đang trang bị/dùng ${tech.name}.`,
      targetCount: combatSpec.targetCount,
      minEnemyRealm: combatSpec.minEnemyRealm,
      optionalReward,
    };
  }

  if (category === 'thien_tai_dia_bao') {
    const mat = pickMaterialTarget(tech, seed + 37);
    if (!mat.item) return null;
    return {
      id,
      category,
      required,
      title: `Luyện hóa kỳ vật: ${mat.item.name}`,
      description: `Chuẩn bị ${mat.qty}× ${mat.item.name} và dung hợp tinh túy kỳ vật vào mạch vận công của ${tech.name} để khai mở bình cảnh tầng cuối.`,
      hint: `Thu thập ${mat.qty}× ${mat.item.name} trong túi đồ rồi bấm "Cảm ngộ kỳ vật" ngay tại chi tiết công pháp.`,
      targetCount: mat.qty,
      targetItemId: mat.item.id,
      optionalReward,
    };
  }

  if (category === 'bi_canh') {
    const sr = pickSecretRealmTarget(tech, seed + 43);
    const locName = LOCATION_MAP[sr.locationId]?.name ?? sr.locationId;
    return {
      id,
      category,
      required,
      title: `Thông quan bí cảnh: ${sr.name}`,
      description: `Chinh phục hoặc giải mã thông quan ${sr.name} (tại ${locName}) để thu nạp cổ ý hoàn chỉnh cho ${tech.name}.`,
      hint: `Chờ ${sr.name} mở cửa tại ${locName} rồi tiến vào thông quan hoàn toàn.`,
      targetCount: 1,
      targetRealmId: sr.id,
      optionalReward,
    };
  }

  if (category === 'canh_gioi') {
    const maxCultRealm = inferMaxCultivationRealmIndex(tech);
    const desiredOffset = qualityMeta.tierOrder >= 17 ? 2 : 1;
    const rawTarget = Math.min(maxCultRealm, Math.max(1, (tech.minRealm ?? 0) + desiredOffset));
    if (rawTarget > maxCultRealm || rawTarget < 1) return null;
    const realmName = REALMS[rawTarget]?.name ?? `Cảnh giới ${rawTarget}`;
    return {
      id,
      category,
      required,
      title: `Đạt cảnh giới ${realmName}`,
      description: `Tu vi bản thân đạt tới ${realmName} để thần thức và kinh mạch đủ sức gánh vác cực cảnh của ${tech.name}.`,
      hint: `Đột phá lên đại cảnh giới ${realmName} trở lên.`,
      targetCount: 1,
      targetRealmIndex: rawTarget,
      optionalReward,
    };
  }

  if (category === 'truyen_thua') {
    const target = pickInheritanceOrRuinTarget(tech, seed + 59);
    if (target.isStage12Inh && target.inheritance) {
      return {
        id,
        category,
        required,
        title: `Tham ngộ truyền thừa: ${target.inheritance.title}`,
        description: `Tìm hiểu và giải quyết đạo vấn của ${target.inheritance.ancientMasterName} trong ${target.inheritance.title} để bổ khuyết tàn ý cho ${tech.name}.`,
        hint: `Lần theo manh mối tới ${LOCATION_MAP[target.inheritance.locationId]?.name ?? 'di tích'} / bí cảnh liên quan để hoàn thành truyền thừa.`,
        targetCount: 1,
        targetInheritanceId: target.inheritance.id,
        optionalReward,
      };
    }
    if (target.ruin) {
      const ruinLoc = LOCATION_MAP[target.ruin.locationId]?.name ?? 'di tích cổ';
      return {
        id,
        category,
        required,
        title: `Giải mã cổ tích: ${target.ruin.name}`,
        description: `Thăm dò và giải mở cơ quan hoặc tiếp nhận truyền thừa tại ${target.ruin.name} (${ruinLoc}) để hoàn thiện ${tech.name}.`,
        hint: `Di chuyển tới ${ruinLoc}, khám phá ${target.ruin.name} và giải mã cổ trận tại đây.`,
        targetCount: 1,
        targetRuinId: target.ruin.id,
        optionalReward,
      };
    }
  }

  return null;
}

const ORDERED_CATEGORIES_BY_KIND: Record<TechniqueKind, readonly TechniqueConditionCategory[]> = {
  cultivation: ['ngo_dao', 'canh_gioi', 'thien_tai_dia_bao', 'truyen_thua', 'bi_canh', 'thuc_chien'],
  combat: ['thuc_chien', 'bi_canh', 'thien_tai_dia_bao', 'ngo_dao', 'canh_gioi', 'truyen_thua'],
  secret_art: ['truyen_thua', 'thuc_chien', 'bi_canh', 'thien_tai_dia_bao', 'ngo_dao', 'canh_gioi'],
};

/**
 * Generates deterministic, non-duplicated, reachable Mixed Special Conditions
 * ONLY for techniques >= Huyền cấp cực phẩm (Phàm/Hoàng/Huyền Hạ-Thượng always return []).
 */
export function getTechniqueSpecialConditions(tech?: TechniqueDef | null): TechniqueSpecialConditionSpec[] {
  if (!tech) return [];
  if (SPECIAL_CONDITIONS_CACHE[tech.id]) return SPECIAL_CONDITIONS_CACHE[tech.id];

  const meta = resolveTechniqueQualityMeta(tech);
  if (!meta.hasSpecialConditions) {
    SPECIAL_CONDITIONS_CACHE[tech.id] = [];
    return [];
  }

  const kind = inferTechniqueKind(tech);
  const baseOrder = [...ORDERED_CATEGORIES_BY_KIND[kind]];
  const seed = fnv1aHash(tech.id);

  // Deterministically rotate secondary priorities while keeping top natural fit high
  const first = baseOrder[0];
  const rest = baseOrder.slice(1);
  const rot = seed % rest.length;
  const rotated = [first, ...rest.slice(rot), ...rest.slice(0, rot)];

  const result: TechniqueSpecialConditionSpec[] = [];
  const usedCategories = new Set<TechniqueConditionCategory>();
  const usedIds = new Set<string>();

  for (const cat of rotated) {
    if (result.filter((c) => c.required).length >= meta.requiredConditionCount) break;
    if (usedCategories.has(cat)) continue;
    const built = buildConditionSpec(tech, cat, true, meta, seed + result.length * 17);
    if (built && !usedIds.has(built.id)) {
      result.push(built);
      usedCategories.add(cat);
      usedIds.add(built.id);
    }
  }

  for (const cat of rotated) {
    if (result.filter((c) => !c.required).length >= meta.optionalConditionCount) break;
    if (usedCategories.has(cat)) continue;
    const built = buildConditionSpec(tech, cat, false, meta, seed + result.length * 31 + 7);
    if (built && !usedIds.has(built.id)) {
      result.push(built);
      usedCategories.add(cat);
      usedIds.add(built.id);
    }
  }

  SPECIAL_CONDITIONS_CACHE[tech.id] = result;
  return result;
}

export function getTechniqueConditionById(
  techId: string,
  conditionId: string
): TechniqueSpecialConditionSpec | undefined {
  const tech = TECHNIQUE_MAP[techId];
  if (!tech) return undefined;
  return getTechniqueSpecialConditions(tech).find((c) => c.id === conditionId);
}
