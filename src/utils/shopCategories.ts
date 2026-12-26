// ============================================================================
// STAGE 12.5 – SHARED METADATA-BASED SHOP CATEGORY, FILTER & SORT UTILITIES
// Strict rule: classifies strictly by ItemDef metadata/category/type,
// NEVER by inspecting display names. One item belongs to exactly one primary
// category so switching tabs never duplicates or drops items.
// ============================================================================

import type { ItemDef, Rarity } from '../types/game';
import { GRADE_TIER_ORDER, getRequiredRealmForItem, resolveGradeInfo } from '../data/tierSystem';

export type ShopCategoryId =
  | 'all'
  | 'dan_duoc'
  | 'cong_phap'
  | 'trang_bi'
  | 'nguyen_lieu'
  | 'phu_luc_tieu_hao'
  | 'linh_thu_dac_biet';

export type ShopSortMode =
  | 'default'
  | 'price_asc'
  | 'price_desc'
  | 'rarity_desc'
  | 'realm_asc';

export type ShopPriceRange = 'all' | 'low' | 'mid' | 'high';

export interface ShopCategoryMeta {
  id: ShopCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

export const SHOP_CATEGORY_ORDER: ShopCategoryId[] = [
  'all',
  'dan_duoc',
  'cong_phap',
  'trang_bi',
  'nguyen_lieu',
  'phu_luc_tieu_hao',
  'linh_thu_dac_biet',
];

export const SHOP_CATEGORY_META: Record<ShopCategoryId, ShopCategoryMeta> = {
  all: {
    id: 'all',
    label: 'Tất cả',
    shortLabel: 'Tất cả',
    description: 'Toàn bộ hàng hóa hiện có trong cửa hàng.',
  },
  dan_duoc: {
    id: 'dan_duoc',
    label: 'Đan dược',
    shortLabel: 'Đan dược',
    description: 'Đan hồi phục, tăng tu vi, đột phá, giải độc và hỗ trợ.',
  },
  cong_phap: {
    id: 'cong_phap',
    label: 'Công pháp',
    shortLabel: 'Công pháp',
    description: 'Ngọc giản tu luyện, chiến đấu, thân pháp, luyện thể và bí thuật.',
  },
  trang_bi: {
    id: 'trang_bi',
    label: 'Trang bị',
    shortLabel: 'Trang bị',
    description: 'Vũ khí, phòng cụ, trang sức và pháp bảo.',
  },
  nguyen_lieu: {
    id: 'nguyen_lieu',
    label: 'Nguyên liệu',
    shortLabel: 'Nguyên liệu',
    description: 'Linh dược, khoáng vật, yêu đan, hạt giống, lò luyện và trận bàn.',
  },
  phu_luc_tieu_hao: {
    id: 'phu_luc_tieu_hao',
    label: 'Phù lục & Tiêu hao',
    shortLabel: 'Phù lục',
    description: 'Phù lục và vật phẩm hỗ trợ sử dụng một lần.',
  },
  linh_thu_dac_biet: {
    id: 'linh_thu_dac_biet',
    label: 'Linh thú & Đặc biệt',
    shortLabel: 'Đặc biệt',
    description: 'Linh thú, trứng linh thú và di vật đặc thù.',
  },
};

export const SHOP_RARITY_FILTER_OPTIONS: Array<{ id: 'all' | Rarity; label: string }> = [
  { id: 'all', label: 'Mọi phẩm chất' },
  { id: 'Phàm', label: 'Phàm' },
  { id: 'Hoàng', label: 'Hoàng' },
  { id: 'Huyền', label: 'Huyền' },
  { id: 'Địa', label: 'Địa' },
  { id: 'Thiên', label: 'Thiên' },
  { id: 'Tiên', label: 'Tiên' },
];

export const SHOP_PRICE_FILTER_OPTIONS: Array<{ id: ShopPriceRange; label: string }> = [
  { id: 'all', label: 'Mọi mức giá' },
  { id: 'low', label: 'Dưới 200' },
  { id: 'mid', label: '200 – 1.000' },
  { id: 'high', label: 'Trên 1.000' },
];

export const SHOP_SORT_OPTIONS: Array<{ id: ShopSortMode; label: string }> = [
  { id: 'default', label: 'Mặc định' },
  { id: 'price_asc', label: 'Giá tăng dần' },
  { id: 'price_desc', label: 'Giá giảm dần' },
  { id: 'rarity_desc', label: 'Phẩm chất cao → thấp' },
  { id: 'realm_asc', label: 'Cảnh giới yêu cầu' },
];

/**
 * Classifies an item strictly from its structured category/type metadata.
 * Every item resolves to exactly ONE non-'all' primary category.
 */
export function classifyShopItem(item: ItemDef): Exclude<ShopCategoryId, 'all'> {
  switch (item.category) {
    case 'dan_duoc':
      return 'dan_duoc';
    case 'cong_phap':
      return 'cong_phap';
    case 'phap_bao':
      return 'trang_bi';
    case 'linh_thao':
    case 'khoang_thach':
    case 'yeu_dan':
    case 'hat_giong':
    case 'dan_lo':
    case 'tran_ban':
      return 'nguyen_lieu';
    case 'phu_luc':
      return 'phu_luc_tieu_hao';
    case 'linh_thu':
    case 'di_vat':
      return 'linh_thu_dac_biet';
    default:
      if (item.consumable?.teachTechniqueId) return 'cong_phap';
      if (item.equipSlot) return 'trang_bi';
      if (item.consumable) return 'phu_luc_tieu_hao';
      return 'linh_thu_dac_biet';
  }
}

export function getShopCategoryCounts<T>(
  entries: T[],
  getItem: (entry: T) => ItemDef | undefined
): Record<ShopCategoryId, number> {
  const counts: Record<ShopCategoryId, number> = {
    all: 0,
    dan_duoc: 0,
    cong_phap: 0,
    trang_bi: 0,
    nguyen_lieu: 0,
    phu_luc_tieu_hao: 0,
    linh_thu_dac_biet: 0,
  };
  for (const entry of entries) {
    const item = getItem(entry);
    if (!item) continue;
    counts.all += 1;
    counts[classifyShopItem(item)] += 1;
  }
  return counts;
}

export function getVisibleShopCategories<T>(
  entries: T[],
  getItem: (entry: T) => ItemDef | undefined
): Array<{ meta: ShopCategoryMeta; count: number }> {
  const counts = getShopCategoryCounts(entries, getItem);
  return SHOP_CATEGORY_ORDER.filter((id) => id === 'all' || counts[id] > 0).map((id) => ({
    meta: SHOP_CATEGORY_META[id],
    count: counts[id],
  }));
}

export function filterAndSortShopEntries<T>(
  entries: T[],
  opts: {
    getItem: (entry: T) => ItemDef | undefined;
    getPrice: (entry: T, item: ItemDef) => number;
    category: ShopCategoryId;
    search: string;
    rarity: 'all' | Rarity;
    priceRange: ShopPriceRange;
    sortMode: ShopSortMode;
  }
): T[] {
  const q = opts.search.trim().toLowerCase();
  const filtered = entries.filter((entry) => {
    const item = opts.getItem(entry);
    if (!item) return false;
    if (opts.category !== 'all' && classifyShopItem(item) !== opts.category) {
      return false;
    }
    if (opts.rarity !== 'all' && item.rarity !== opts.rarity) {
      return false;
    }
    if (opts.priceRange !== 'all') {
      const price = opts.getPrice(entry, item);
      if (opts.priceRange === 'low' && price >= 200) return false;
      if (opts.priceRange === 'mid' && (price < 200 || price > 1000)) return false;
      if (opts.priceRange === 'high' && price <= 1000) return false;
    }
    if (q) {
      const nameMatch = item.name.toLowerCase().includes(q);
      const descMatch = item.description.toLowerCase().includes(q);
      const elMatch = (item.element ?? '').toLowerCase().includes(q);
      if (!nameMatch && !descMatch && !elMatch) return false;
    }
    return true;
  });

  if (opts.sortMode === 'default') return filtered;

  return [...filtered].sort((a, b) => {
    const ia = opts.getItem(a);
    const ib = opts.getItem(b);
    if (!ia || !ib) return 0;
    switch (opts.sortMode) {
      case 'price_asc':
        return opts.getPrice(a, ia) - opts.getPrice(b, ib);
      case 'price_desc':
        return opts.getPrice(b, ib) - opts.getPrice(a, ia);
      case 'rarity_desc': {
        const ga = resolveGradeInfo(ia);
        const gb = resolveGradeInfo(ib);
        const oa = GRADE_TIER_ORDER.indexOf(ga.tier);
        const ob = GRADE_TIER_ORDER.indexOf(gb.tier);
        if (ob !== oa) return ob - oa;
        return opts.getPrice(b, ib) - opts.getPrice(a, ia);
      }
      case 'realm_asc': {
        const ra = getRequiredRealmForItem(ia);
        const rb = getRequiredRealmForItem(ib);
        if (ra !== rb) return ra - rb;
        return opts.getPrice(a, ia) - opts.getPrice(b, ib);
      }
      default:
        return 0;
    }
  });
}
