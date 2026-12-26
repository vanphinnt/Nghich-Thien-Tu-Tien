// ============================================================================
// STAGE 13 – EQUIPMENT GRADE UPGRADE USING THIÊN TÀI ĐỊA BẢO (PURE DATA)
// Zero engine/component imports (strict SR01b layer boundary compliance).
//
// Canonical 6-grade chain:
//   pham -> hoang -> huyen -> dia -> thien -> tien
//
// Rules strictly enforced:
//   - Per-item `maxPotentialGrade` (NOT all Phàm can reach Tiên!).
//   - Step-by-step ONLY (no skipping grades).
//   - No low-tier mats for high-tier upgrades — uses REAL Thiên Tài Địa Bảo IDs.
//   - Escalating spirit stone cost & player realm gates.
//   - Clean stat recalculation from original base template (ZERO compounding!).
// ============================================================================

import type { CoreStats, ItemDef } from '../../types/game';
import type { ItemGrade } from '../../types/item';
import { WCBR_GRADE_BUDGET_BANDS } from '../wcbr/worldCultivationBalanceData';

export const CANONICAL_GRADE_CHAIN: readonly ItemGrade[] = [
  'pham',
  'hoang',
  'huyen',
  'dia',
  'thien',
  'tien',
];

export const ITEM_GRADE_LABEL: Record<ItemGrade, string> = {
  pham: 'Phàm',
  hoang: 'Hoàng',
  huyen: 'Huyền',
  dia: 'Địa',
  thien: 'Thiên',
  tien: 'Tiên',
};

export interface GradeUpgradeStepMaterial {
  itemId: string;
  label: string;
  qty: number;
  sourceHint: string;
}

export interface GradeUpgradeStepRecipe {
  fromGrade: ItemGrade;
  toGrade: ItemGrade;
  requiredRealm: number;
  spiritStones: number;
  materials: GradeUpgradeStepMaterial[];
}

export const GRADE_UPGRADE_STEP_RECIPES: Record<Exclude<ItemGrade, 'tien'>, GradeUpgradeStepRecipe> = {
  pham: {
    fromGrade: 'pham',
    toGrade: 'hoang',
    requiredRealm: 0,
    spiritStones: 120,
    materials: [
      { itemId: 'tinh_thiet', label: 'Huyền Tinh Thiết', qty: 2, sourceHint: 'Khai khoáng Đông Lâm / Phường thị' },
      { itemId: 'kham_kim_tinh', label: 'Kim Tinh Thạch', qty: 1, sourceHint: 'Mỏ quặng & cửa hàng luyện khí' },
      { itemId: 'yeu_dan_1', label: 'Yêu Đan Hạ Phẩm', qty: 1, sourceHint: 'Săn yêu thú Luyện Khí' },
    ],
  },
  hoang: {
    fromGrade: 'hoang',
    toGrade: 'huyen',
    requiredRealm: 1,
    spiritStones: 380,
    materials: [
      { itemId: 'han_ngoc', label: 'Băng Phách Hàn Ngọc', qty: 2, sourceHint: 'Bắc Huyền / Bí cảnh sơ cấp' },
      { itemId: 'xich_linh_chi', label: 'Xích Linh Chi', qty: 1, sourceHint: 'Linh dược sơn cốc / Tông môn' },
      { itemId: 'yeu_dan_2', label: 'Yêu Đan Trung Phẩm', qty: 1, sourceHint: 'Săn yêu thú Trúc Cơ – Kim Đan' },
    ],
  },
  huyen: {
    fromGrade: 'huyen',
    toGrade: 'dia',
    requiredRealm: 2,
    spiritStones: 1100,
    materials: [
      { itemId: 'loi_kim', label: 'Tử Lôi Tinh Kim', qty: 2, sourceHint: 'Tây Kim Chiến Khư / Di tích' },
      { itemId: 'thien_nien_sam', label: 'Thiên Niên Huyết Sâm', qty: 1, sourceHint: 'Nam Viêm / Đấu giá cao cấp' },
      { itemId: 'yeu_dan_3', label: 'Yêu Đan Thượng Phẩm', qty: 1, sourceHint: 'Săn yêu thú Nguyên Anh – Hóa Thần' },
    ],
  },
  dia: {
    fromGrade: 'dia',
    toGrade: 'thien',
    requiredRealm: 4,
    spiritStones: 3200,
    materials: [
      { itemId: 'p5_tinh_thach_hon_don', label: 'Hỗn Độn Linh Tinh', qty: 2, sourceHint: 'Bí cảnh cao giai / Thương Hải' },
      { itemId: 'w5_kt_tinh_ha_ngoc', label: 'Tinh Hà Ngọc Khoáng', qty: 2, sourceHint: 'Bắc Huyền cổ tích / Tây Kim' },
      { itemId: 'w5_kl_huyen_loi_kim', label: 'Huyền Lôi Mẫu Kim', qty: 1, sourceHint: 'Lôi vực Tây Kim / Thương Hải' },
    ],
  },
  thien: {
    fromGrade: 'thien',
    toGrade: 'tien',
    requiredRealm: 6,
    spiritStones: 9500,
    materials: [
      { itemId: 'w5_kt_hon_don_nguyen_thach', label: 'Hỗn Độn Nguyên Thạch', qty: 2, sourceHint: 'Thương Hải vực sâu / Cấm địa' },
      { itemId: 'w5_kl_tien_thiet_mau', label: 'Cổ Tiên Thiết Mẫu', qty: 1, sourceHint: 'Trảm Tiên Cấm Vực' },
      { itemId: 'w5_lq_cuu_chuyen_dao', label: 'Cửu Chuyển Thiên Đào', qty: 1, sourceHint: 'Bồng Lai ngoại vi / Đại cơ duyên' },
    ],
  },
};

export function getGradeIndex6(grade: ItemGrade): number {
  const idx = CANONICAL_GRADE_CHAIN.indexOf(grade);
  return idx >= 0 ? idx : 0;
}

export function getNextGradeStep(grade: ItemGrade): ItemGrade | null {
  const idx = getGradeIndex6(grade);
  if (idx >= CANONICAL_GRADE_CHAIN.length - 1) return null;
  return CANONICAL_GRADE_CHAIN[idx + 1];
}

/**
 * Infers per-item maximum upgrade potential based on origin, rarity, set lineage, and exclusiveness.
 * Guarantees modest starter gear stays modest while relics/boss/set items hold deeper potential.
 */
export function inferEquipmentMaxPotentialGrade(item: ItemDef): {
  maxPotentialGrade: ItemGrade;
  upgradeOriginTag: string;
} {
  const currentGrade: ItemGrade = item.grade ?? 'pham';
  const curIdx = getGradeIndex6(currentGrade);

  if (item.category !== 'phap_bao' || !item.equipSlot) {
    return { maxPotentialGrade: currentGrade, upgradeOriginTag: 'Không nâng phẩm' };
  }
  if (item.completeness && item.completeness !== 'complete') {
    return { maxPotentialGrade: currentGrade, upgradeOriginTag: 'Phôi / mảnh vỡ' };
  }
  if (currentGrade === 'tien') {
    return { maxPotentialGrade: 'tien', upgradeOriginTag: 'Đỉnh phong Tiên phẩm' };
  }

  let boost = 1;
  let tag = 'Pháp bảo thông dụng';

  if (item.isSectStarterGear) {
    boost = 1;
    tag = 'Trang bị nhập môn (tối đa +1 phẩm)';
  } else if (item.isSpecialRelic || item.exclusiveBossId) {
    boost = 3;
    tag = 'Cổ bảo / Di vật Thủ lĩnh (+3 phẩm)';
  } else if (item.setId) {
    boost = item.setTier === 'thuong' ? 3 : 2;
    tag = `Trang bị Bộ (${item.setTier === 'thuong' ? 'Thượng +3' : 'Chuẩn +2'} phẩm)`;
  } else if (item.isSectExclusive) {
    boost = 2;
    tag = 'Chế tác Tông môn (+2 phẩm)';
  } else if (item.specialEffects && item.specialEffects.length > 0) {
    boost = 2;
    tag = 'Linh bảo có đặc hiệu (+2 phẩm)';
  } else if (item.subGrade === 'cuc' || item.subGrade === 'thuong') {
    boost = 2;
    tag = 'Phôi chất thượng/cực (+2 phẩm)';
  }

  const maxIdx = Math.min(CANONICAL_GRADE_CHAIN.length - 1, curIdx + boost);
  return {
    maxPotentialGrade: CANONICAL_GRADE_CHAIN[maxIdx],
    upgradeOriginTag: tag,
  };
}

export function getGradeUpgradeRecipeForItem(
  item: ItemDef,
  currentGrade: ItemGrade
): GradeUpgradeStepRecipe | null {
  if (currentGrade === 'tien') return null;
  const maxPot = item.maxPotentialGrade ?? inferEquipmentMaxPotentialGrade(item).maxPotentialGrade;
  if (getGradeIndex6(currentGrade) >= getGradeIndex6(maxPot)) return null;
  return GRADE_UPGRADE_STEP_RECIPES[currentGrade];
}

/**
 * Cleanly computes upgraded base stats directly from the ORIGINAL item template
 * and the target grade midpoint ratio vs original grade midpoint.
 * Guarantees ZERO double-counting or compounding on repeated upgrades!
 */
export function computeItemStatsAtGrade(
  item: ItemDef,
  targetGrade: ItemGrade
): Partial<CoreStats> {
  if (!item.statBonus) return {};
  const origGrade: ItemGrade = item.grade ?? 'pham';
  if (targetGrade === origGrade) return { ...item.statBonus };

  const origBand = WCBR_GRADE_BUDGET_BANDS[origGrade];
  const targetBand = WCBR_GRADE_BUDGET_BANDS[targetGrade];
  const origMid = (origBand.min + origBand.max) / 2;
  const targetMid = (targetBand.min + targetBand.max) / 2;
  const ratio = Math.max(1.0, targetMid / Math.max(1, origMid));

  const out: Partial<CoreStats> = {};
  for (const [k, v] of Object.entries(item.statBonus) as Array<[keyof CoreStats, number]>) {
    if (typeof v === 'number' && v > 0) {
      out[k] = Math.max(v + 1, Math.round(v * ratio));
    } else if (typeof v === 'number' && v < 0) {
      out[k] = v;
    }
  }
  return out;
}
