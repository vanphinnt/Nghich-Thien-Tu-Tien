// ============================================================================
// STAGE 9 – CANONICAL FIVE CONTINENTS REALM PROGRESSION & EXCEPTION REGISTRY
// Single source of truth for continent/region realm ceilings, faction level
// caps, NPC breakthrough caps, shop caps, and documented over-tier exceptions.
// Preserves all exact existing continent, region, location, NPC & sect names.
// ============================================================================

import type { ElementType, LocationDef, WorldContinentDef, WorldRegionDef } from '../types/game';
import type { GradeTier } from './tierSystem';
import { GRADE_TIER_ORDER } from './tierSystem';
import { WORLD_CONTINENTS, WORLD_CONTINENT_MAP, WORLD_REGIONS_CLEAN, WORLD_REGION_MAP } from './worldMapData';

export type RealmExceptionKind =
  | 'secluded_master'
  | 'ancient_construct'
  | 'sealed_demon_king'
  | 'remnant_soul'
  | 'forbidden_zone_beast'
  | 'forbidden_zone_boss';

export interface RealmExceptionEntry {
  id: string;
  entityType: 'npc' | 'enemy' | 'boss';
  name: string;
  realmIndex: number;
  continentId: string;
  locationIds: string[];
  kind: RealmExceptionKind;
  kindLabel: string;
  reason: string;
  preserveOriginalRealm: boolean;
  /** When defeated in a lower-tier continent, prefer fragment/remnant loot instead of over-tier complete gear. */
  restrictLootToFragments?: boolean;
}

export interface ContinentProgressionConfig {
  id: string;
  name: string;
  title: string;
  /** Minimum realm recommended to enter normally. */
  recommendedRealmMin: number;
  /** Common everyday cultivation tier range (inclusive) for regular NPCs/monsters/resources. */
  commonRealmMin: number;
  commonRealmMax: number;
  /** Normal upper ceiling for continent inhabitants, normal shops, and regular monster pools. */
  normalMaxRealm: number;
  /** Max realm an NPC residing in this continent can break through to without migrating upward. */
  maxNpcBreakthroughRealm: number;
  /** Max faction level attainable for local non-player sects/clans in this continent. */
  maxFactionLevel: number;
  /** Max realm of complete items normally stocked in local shops / sect treasuries. */
  maxShopItemRealm: number;
  /** Max technique gradeTier normally sold in ordinary city/town markets of this continent. */
  maxShopGradeTier: GradeTier;
  /** Expected danger level range (1..10). */
  dangerMin: number;
  dangerMax: number;
  dominantElements: ElementType[];
  progressionNote: string;
  /** Continent order index (0 = starter, 4 = apex). */
  tierOrder: number;
  /** Next recommended continent IDs for natural upward migration / progression. */
  nextContinentIds: string[];
  /** Stage 12.5 geographic encyclopedia fields (pure data-backed descriptions) */
  terrainAndQi: string;
  factionDistribution: string;
  specialties: string[];
  manualSpecialty: string;
  maxShopManualSummary: string;
}

export const CONTINENT_PROGRESSION_CONFIGS: ContinentProgressionConfig[] = [
  {
    id: 'chau_dong_lam',
    name: 'Đông Lâm Đại Châu',
    title: 'Thanh Mộc Sơn Hà',
    recommendedRealmMin: 0,
    commonRealmMin: 0,
    commonRealmMax: 2,
    normalMaxRealm: 2,
    maxNpcBreakthroughRealm: 2,
    maxFactionLevel: 4,
    maxShopItemRealm: 2,
    maxShopGradeTier: 'hoang',
    dangerMin: 1,
    dangerMax: 4,
    dominantElements: ['Mộc', 'Thủy', 'Thổ'],
    progressionNote: 'Châu khởi đầu, linh khí ôn hòa; phổ biến Luyện Khí – Kim Đan. Một số cấm địa cổ lưu giữ tàn hồn/ma vương vượt cấp.',
    tierOrder: 0,
    nextContinentIds: ['chau_bac_huyen', 'chau_nam_viem'],
    terrainAndQi: 'Đồng bằng trù phú, sơn mạch thanh u và rừng yêu thú xanh thẳm; linh khí ôn hòa, thuận lợi nhập đạo và rèn luyện căn cơ.',
    factionDistribution: 'Quy tụ tông môn sơ – trung cấp (như Thanh Vân Tông), gia tộc tu tiên và các thành trì giao thương ven biên.',
    specialties: ['Thanh Vân Thảo', 'Ngưng Lộ Hoa', 'Thanh Đồng Tinh', 'Ô Thiết Tinh', 'Yêu đan sơ giai'],
    manualSpecialty: 'Công pháp Mộc, Thủy, Thổ nhập môn, dưỡng sinh, đan đạo và kiếm quyết cơ bản (tối đa tới Kim Đan tại Phường Thị).',
    maxShopManualSummary: 'Phàm – Hoàng (tu luyện tối đa Kim Đan)',
  },
  {
    id: 'chau_bac_huyen',
    name: 'Bắc Huyền Băng Vực',
    title: 'Vạn Cổ Tuyết Nguyên',
    recommendedRealmMin: 2,
    commonRealmMin: 2,
    commonRealmMax: 4,
    normalMaxRealm: 4,
    maxNpcBreakthroughRealm: 4,
    maxFactionLevel: 5,
    maxShopItemRealm: 4,
    maxShopGradeTier: 'huyen',
    dangerMin: 2,
    dangerMax: 6,
    dominantElements: ['Băng', 'Thủy', 'Quang'],
    progressionNote: 'Tuyết nguyên hàn lạnh; phổ biến Kim Đan – Hóa Thần. Vĩnh Đống Cấm Uyên ẩn chứa dị thú và tàn hồn Luyện Hư.',
    tierOrder: 1,
    nextContinentIds: ['chau_nam_viem', 'chau_tay_kim'],
    terrainAndQi: 'Hồ băng ngàn năm, tuyết sơn quanh năm bão tuyết và di tích chìm dưới băng; linh khí hàn lạnh tinh thuần.',
    factionDistribution: 'Các băng tông (như Huyền Băng Tông), thế gia ẩn cư vùng hàn cốc và thương thành liên châu Băng Ngân Thành.',
    specialties: ['Băng Tâm Liên', 'Tuyết Phách Sâm', 'Băng Ngân Tinh', 'Huyền Băng Tủy', 'Tinh Hà Ngọc'],
    manualSpecialty: 'Công pháp Băng, Thủy, Quang, khống chế hàn phong và thần hồn kháng ma (tối đa tới Hóa Thần tại Phường Thị).',
    maxShopManualSummary: 'Phàm – Huyền (tu luyện tối đa Hóa Thần)',
  },
  {
    id: 'chau_nam_viem',
    name: 'Nam Viêm Hỏa Vực',
    title: 'Xích Sa Dung Nham',
    recommendedRealmMin: 2,
    commonRealmMin: 2,
    commonRealmMax: 5,
    normalMaxRealm: 5,
    maxNpcBreakthroughRealm: 5,
    maxFactionLevel: 6,
    maxShopItemRealm: 5,
    maxShopGradeTier: 'dia',
    dangerMin: 2,
    dangerMax: 7,
    dominantElements: ['Hỏa', 'Thổ', 'Ám'],
    progressionNote: 'Vùng đất dị hỏa & độc chướng; phổ biến Kim Đan – Luyện Hư. Cửu U Hỏa Vực giam giữ hỏa ma Hợp Thể.',
    tierOrder: 2,
    nextContinentIds: ['chau_tay_kim', 'chau_thuong_hai'],
    terrainAndQi: 'Hoang mạc cát đỏ, núi lửa hoạt động, sông dung nham ngầm và đầm lầy độc chướng; linh khí cuồng bạo giàu hỏa nguyên.',
    factionDistribution: 'Thánh địa đan đạo – luyện khí (như Xích Viêm Tông), thế gia dùng độc vùng chướng lĩnh và thương đội ốc đảo.',
    specialties: ['Viêm Long Thảo', 'Xích Kim Căn', 'Địa Mạch Tinh Hỏa', 'Thanh Liên Tinh Hoa', 'Độc nang dị trùng'],
    manualSpecialty: 'Công pháp Hỏa, Thổ, Ám, luyện đan – luyện khí hỏa hệ và bí thuật độc/chướng (tối đa tới Luyện Hư tại Phường Thị).',
    maxShopManualSummary: 'Phàm – Địa (tu luyện tối đa Luyện Hư)',
  },
  {
    id: 'chau_tay_kim',
    name: 'Tây Kim Chiến Khư',
    title: 'Vạn Kiếm Thiết Lĩnh',
    recommendedRealmMin: 3,
    commonRealmMin: 3,
    commonRealmMax: 6,
    normalMaxRealm: 6,
    maxNpcBreakthroughRealm: 6,
    maxFactionLevel: 7,
    maxShopItemRealm: 6,
    maxShopGradeTier: 'dia',
    dangerMin: 3,
    dangerMax: 8,
    dominantElements: ['Kim', 'Phong', 'Lôi'],
    progressionNote: 'Cổ chiến trường ngập kiếm khí; phổ biến Nguyên Anh – Hợp Thể. Nơi luyện đúc thần binh và tìm mảnh tiên thiết.',
    tierOrder: 3,
    nextContinentIds: ['chau_thuong_hai'],
    terrainAndQi: 'Đồi vạn kiếm gãy, sơn mạch huyền thiết, cổ chiến trường huyết sát và pháo đài cơ quan; linh khí sắc bén nặng sát khí.',
    factionDistribution: 'Kiếm thành, đại tông kiếm tu, thế lực luyện khí cổ và pháo đài cơ quan Thiên Cơ.',
    specialties: ['Kiếm Tinh Thạch', 'Tinh Thần Thái Bạch Kim', 'Huyền Lôi Kim', 'Kiếm Bi Tàn Văn', 'Tiên Thiết Mẫu'],
    manualSpecialty: 'Kiếm quyết, đao quyết, luyện thể kim thiết, công pháp Kim – Phong – Lôi và trận cơ quan (tối đa tới Hợp Thể tại Phường Thị).',
    maxShopManualSummary: 'Phàm – Địa (tu luyện tối đa Hợp Thể)',
  },
  {
    id: 'chau_thuong_hai',
    name: 'Thương Hải Vô Biên',
    title: 'Cửu U Hải Vực',
    recommendedRealmMin: 4,
    commonRealmMin: 4,
    commonRealmMax: 8,
    normalMaxRealm: 8,
    maxNpcBreakthroughRealm: 8,
    maxFactionLevel: 8,
    maxShopItemRealm: 8,
    maxShopGradeTier: 'thien',
    dangerMin: 4,
    dangerMax: 9,
    dominantElements: ['Thủy', 'Lôi', 'Quang'],
    progressionNote: 'Đỉnh cao tu chân giới; phổ biến Hóa Thần – Độ Kiếp, hướng tới Bồng Lai Tiên Vực và con đường phi thăng.',
    tierOrder: 4,
    nextContinentIds: [],
    terrainAndQi: 'Quần đảo liên hoàn, rạn san hô ngũ sắc, vùng biển bão lôi kiếp và vực sâu vạn trượng; linh khí hùng hậu bậc nhất.',
    factionDistribution: 'Đại hải tông, thương cảng liên châu Vạn Tinh và các truyền thừa cổ hải tộc, hướng tới Bồng Lai Tiên Vực.',
    specialties: ['Hải Vân Trúc', 'Bích Hải Tủy', 'Tử Lôi Thủy', 'Long Hồn Thạch', 'Cửu Chuyển Đạo Quả'],
    manualSpecialty: 'Đại điển Thủy, Lôi, Quang, công pháp độ kiếp và truyền thừa cổ cao giai (tối đa tới Độ Kiếp tại Phường Thị; Tiên cấp chỉ rơi từ nguồn đặc biệt).',
    maxShopManualSummary: 'Phàm – Thiên (tu luyện tối đa Độ Kiếp)',
  },
];

export const CONTINENT_PROGRESSION_MAP: Record<string, ContinentProgressionConfig> = Object.fromEntries(
  CONTINENT_PROGRESSION_CONFIGS.map((c) => [c.id, c])
);

/**
 * Canonical registry of documented over-tier NPC, monster, and boss exceptions.
 * Keeps rare lore-justified anomalies intact without breaking regional balance.
 */
export const REALM_EXCEPTIONS: RealmExceptionEntry[] = [
  {
    id: 'npc_co_thanh',
    entityType: 'npc',
    name: 'Cố Thanh Dương',
    realmIndex: 3,
    continentId: 'chau_dong_lam',
    locationIds: ['cam_dia'],
    kind: 'secluded_master',
    kindLabel: 'Cường giả ẩn cư',
    reason: 'Lôi tu tuyệt thế cố ý ẩn cư tại cấm địa Đông Lâm để điều tức thương thế và thử thách kẻ có duyên; gắn liền với tuyến nhân vật cốt lõi.',
    preserveOriginalRealm: true,
  },
  {
    id: 'thach_khoi_loi',
    entityType: 'enemy',
    name: 'Thái Cổ Thạch Khôi Lỗi',
    realmIndex: 3,
    continentId: 'chau_dong_lam',
    locationIds: ['di_tich'],
    kind: 'ancient_construct',
    kindLabel: 'Di tích cổ',
    reason: 'Cơ quan hộ điện do cổ tông để lại trong Di Tích; hoạt động nhờ tàn trận, không thuộc hệ sinh thái yêu thú thường.',
    preserveOriginalRealm: true,
    restrictLootToFragments: true,
  },
  {
    id: 'xich_diem_yeu_vuong',
    entityType: 'boss',
    name: 'Xích Diễm Yêu Vương',
    realmIndex: 4,
    continentId: 'chau_dong_lam',
    locationIds: ['di_tich', 'cam_dia'],
    kind: 'forbidden_zone_boss',
    kindLabel: 'Thủ lĩnh cấm địa / di tích',
    reason: 'Yêu vương bị cổ trận phong ấn tại tầng sâu Di Tích và Cấm Địa Đông Lâm; chỉ xuất hiện ở vùng nguy hiểm đặc biệt.',
    preserveOriginalRealm: true,
    restrictLootToFragments: true,
  },
  {
    id: 'van_kiep_ma_ton',
    entityType: 'boss',
    name: 'Vạn Kiếp Ma Tôn',
    realmIndex: 6,
    continentId: 'chau_dong_lam',
    locationIds: ['cam_dia'],
    kind: 'sealed_demon_king',
    kindLabel: 'Phong ấn cổ đại',
    reason: 'Đại ma đầu thượng cổ bị trấn áp dưới Cấm Địa Đông Lâm, sức mạnh còn sót lại ở cảnh giới Hợp Thể.',
    preserveOriginalRealm: true,
    restrictLootToFragments: true,
  },
  {
    id: 'w5_m_di_bang_tram_thu',
    entityType: 'enemy',
    name: 'Vĩnh Đống Băng Thú',
    realmIndex: 5,
    continentId: 'chau_bac_huyen',
    locationIds: ['loc_bh_vinh_dong_uyen', 'loc_bh_thien_han_thien_tai'],
    kind: 'forbidden_zone_beast',
    kindLabel: 'Dị thú cấm địa',
    reason: 'Dị thú sống sâu trong lõi băng vĩnh cửu tại Vĩnh Đống Cấm Uyên và Cực Hàn Ngọc Trì, vượt nhẹ trần Hóa Thần của Bắc Huyền.',
    preserveOriginalRealm: true,
    restrictLootToFragments: true,
  },
  {
    id: 'w5_m_mv_vinh_dong_ma',
    entityType: 'enemy',
    name: 'Vĩnh Đống Băng Ma',
    realmIndex: 5,
    continentId: 'chau_bac_huyen',
    locationIds: ['loc_bh_vinh_dong_uyen', 'loc_bh_han_ma_dai'],
    kind: 'sealed_demon_king',
    kindLabel: 'Ma vật phong ấn',
    reason: 'Ma vật ngưng tụ từ sát khí cổ đàn băng vực, bị hạn chế trong phạm vi cấm địa Bắc Huyền.',
    preserveOriginalRealm: true,
    restrictLootToFragments: true,
  },
  {
    id: 'w5_m_hn_co_de_tan_hon',
    entityType: 'enemy',
    name: 'Băng Đế Tàn Hồn',
    realmIndex: 5,
    continentId: 'chau_bac_huyen',
    locationIds: ['loc_bh_han_ma_dai', 'loc_bh_tien_bia_dong'],
    kind: 'remnant_soul',
    kindLabel: 'Tàn hồn cổ đế',
    reason: 'Tàn hồn lưu lại từ kỷ nguyên trước tại Hàn Ma Cổ Đàn và Tàn Đế Băng Quật; không rời khỏi di tích.',
    preserveOriginalRealm: true,
    restrictLootToFragments: true,
  },
  {
    id: 'w5_m_mv_cuu_u_hoa_ma',
    entityType: 'enemy',
    name: 'Cửu U Hỏa Ma',
    realmIndex: 6,
    continentId: 'chau_nam_viem',
    locationIds: ['loc_nv_cuu_u_hoa_vuc', 'loc_nv_luan_hoi_huyet'],
    kind: 'forbidden_zone_beast',
    kindLabel: 'Ma vật cấm địa',
    reason: 'Hỏa ma sinh ra từ Kim Ô Tàn Diễm và Luân Hồi Hỏa Khanh sâu trong cấm địa Nam Viêm.',
    preserveOriginalRealm: true,
    restrictLootToFragments: true,
  },
  {
    id: 'w5_m_di_thien_hoa_ky',
    entityType: 'enemy',
    name: 'Thiên Hỏa Cổ Thú',
    realmIndex: 6,
    continentId: 'chau_nam_viem',
    locationIds: ['loc_nv_cuu_u_hoa_vuc', 'loc_nv_kim_o_to'],
    kind: 'forbidden_zone_beast',
    kindLabel: 'Dị thú cấm địa',
    reason: 'Cổ thú canh giữ Kim Ô Tàn Sào và lõi Cửu U Hỏa Vực; chỉ kẻ dám xâm phạm cấm địa mới chạm trán.',
    preserveOriginalRealm: true,
    restrictLootToFragments: true,
  },
  {
    id: 'w5_m_hn_ma_hoang_hon',
    entityType: 'enemy',
    name: 'Ma Hoàng Tàn Hồn',
    realmIndex: 6,
    continentId: 'chau_nam_viem',
    locationIds: ['loc_nv_ma_hoang_dien'],
    kind: 'remnant_soul',
    kindLabel: 'Tàn hồn cổ hoàng',
    reason: 'Tàn hồn ma hoàng ngủ yên tại phế điện tro đen trong cấm khu Nam Viêm.',
    preserveOriginalRealm: true,
    restrictLootToFragments: true,
  },
];

export const REALM_EXCEPTION_MAP: Record<string, RealmExceptionEntry> = Object.fromEntries(
  REALM_EXCEPTIONS.map((e) => [e.id, e])
);

export const KNOWN_FACTION_CONTINENT_MAP: Record<string, string> = {
  thanh_van: 'chau_dong_lam',
  lam_gia: 'chau_dong_lam',
  huyet_nguyet: 'chau_dong_lam',
  u_minh_giao: 'chau_dong_lam',
};

export function getContinentProgression(continentId?: string): ContinentProgressionConfig {
  if (continentId && CONTINENT_PROGRESSION_MAP[continentId]) {
    return CONTINENT_PROGRESSION_MAP[continentId];
  }
  return CONTINENT_PROGRESSION_CONFIGS[0];
}

export function getContinentDef(continentId?: string): WorldContinentDef {
  if (continentId && WORLD_CONTINENT_MAP[continentId]) {
    return WORLD_CONTINENT_MAP[continentId];
  }
  return WORLD_CONTINENTS[0];
}

export function getRegionDef(regionId?: string): WorldRegionDef | undefined {
  return regionId ? WORLD_REGION_MAP[regionId] : undefined;
}

export function getAllRegions(): WorldRegionDef[] {
  return WORLD_REGIONS_CLEAN;
}

export function getMaxNormalRealmForLocation(loc?: LocationDef | null): number {
  if (!loc) return 2;
  const cont = getContinentProgression(loc.continentId);
  const reg = getRegionDef(loc.regionId);
  if (reg) {
    return Math.min(cont.normalMaxRealm, reg.maxRealm);
  }
  return cont.normalMaxRealm;
}

export function getMaxShopRealmForLocation(loc?: LocationDef | null): number {
  if (!loc) return 2;
  if (loc.id === 'pham_nhan_thanh') return 2;
  if (loc.type === 'thon_tran') return 1;
  const cont = getContinentProgression(loc.continentId);
  const reg = getRegionDef(loc.regionId);
  const baseCap = cont.maxShopItemRealm;
  if (loc.urbanTier === 'dai_thanh' || loc.isMajorCity) {
    return baseCap;
  }
  if (reg) {
    return Math.min(baseCap, Math.max(reg.maxRealm, loc.recommendedRealm ?? reg.maxRealm));
  }
  return baseCap;
}

/**
 * Returns max technique gradeTier available in ordinary city/town markets
 * preserving strict urban tier differentiation (dai_thanh > trung_thanh >= tieu_thanh)
 * without ever restricting sect treasuries, secret realms, auctions, or Special Organizations.
 */
export function getMaxShopGradeForLocation(loc?: LocationDef | null): GradeTier {
  if (!loc) return 'hoang';
  const cont = getContinentProgression(loc.continentId);
  const baseOrder = GRADE_TIER_ORDER.indexOf(cont.maxShopGradeTier);
  const safeBaseOrder = baseOrder >= 0 ? baseOrder : 1;
  if (loc.urbanTier === 'dai_thanh' || loc.isMajorCity) {
    return GRADE_TIER_ORDER[safeBaseOrder] ?? 'hoang';
  }
  if (loc.urbanTier === 'trung_thanh') {
    const order = Math.max(0, safeBaseOrder - 1);
    return GRADE_TIER_ORDER[order] ?? 'pham';
  }
  if (loc.urbanTier === 'tieu_thanh' || loc.type === 'thon_tran') {
    const order = Math.max(0, safeBaseOrder - 1 - (safeBaseOrder >= 2 ? 1 : 0));
    return GRADE_TIER_ORDER[order] ?? 'pham';
  }
  return GRADE_TIER_ORDER[safeBaseOrder] ?? 'hoang';
}

export function getLocationRealmProfile(loc: LocationDef): {
  continentId: string;
  continentName: string;
  regionId?: string;
  regionName?: string;
  recommendedMin: number;
  commonMin: number;
  commonMax: number;
  normalMax: number;
  dangerLevel: number;
  isForbiddenZone: boolean;
  exceptionEntries: RealmExceptionEntry[];
} {
  const cont = getContinentProgression(loc.continentId);
  const reg = getRegionDef(loc.regionId);
  const commonMin = reg?.minRealm ?? cont.commonRealmMin;
  const commonMax = Math.min(cont.normalMaxRealm, reg?.maxRealm ?? cont.commonRealmMax);
  const recommendedMin = Math.max(cont.recommendedRealmMin, loc.recommendedRealm ?? commonMin);
  const exceptionEntries = REALM_EXCEPTIONS.filter(
    (ex) => ex.locationIds.includes(loc.id)
  );
  return {
    continentId: cont.id,
    continentName: cont.name,
    regionId: reg?.id,
    regionName: reg?.name,
    recommendedMin,
    commonMin,
    commonMax: Math.max(commonMin, commonMax),
    normalMax: cont.normalMaxRealm,
    dangerLevel: loc.dangerLevel,
    isForbiddenZone: Boolean(loc.isForbiddenZone || loc.type === 'cam_dia'),
    exceptionEntries,
  };
}

export function isDocumentedRealmException(entityId: string): boolean {
  return Boolean(REALM_EXCEPTION_MAP[entityId]);
}

export function getFactionContinentId(factionId: string, territories: string[] = [], locationLookup?: Record<string, LocationDef>): string {
  if (KNOWN_FACTION_CONTINENT_MAP[factionId]) return KNOWN_FACTION_CONTINENT_MAP[factionId];
  if (locationLookup && territories.length > 0) {
    for (const tid of territories) {
      const loc = locationLookup[tid];
      if (loc?.continentId) return loc.continentId;
    }
  }
  return 'chau_dong_lam';
}

export function getMaxFactionLevelForContinent(continentId?: string): number {
  return getContinentProgression(continentId).maxFactionLevel;
}

export function getNextHigherContinents(continentId?: string): ContinentProgressionConfig[] {
  const cont = getContinentProgression(continentId);
  return cont.nextContinentIds
    .map((id) => CONTINENT_PROGRESSION_MAP[id])
    .filter((c): c is ContinentProgressionConfig => Boolean(c));
}

export interface ContinentEncyclopediaProfile {
  config: ContinentProgressionConfig;
  def: WorldContinentDef;
  regions: WorldRegionDef[];
  locationCount: number;
  shopCount: number;
  cityNames: string[];
  sectCount: number;
  sampleSectNames: string[];
  notableLocations: string[];
}

export function getContinentEncyclopediaProfiles(
  locations: LocationDef[],
  sects: Array<{ id: string; name: string; continentId?: string }> = []
): ContinentEncyclopediaProfile[] {
  return CONTINENT_PROGRESSION_CONFIGS.map((config) => {
    const def = getContinentDef(config.id);
    const regions = WORLD_REGIONS_CLEAN.filter((r) => r.continentId === config.id);
    const contLocs = locations.filter((l) => l.continentId === config.id);
    const contSects = sects.filter(
      (s) => (s.continentId ?? KNOWN_FACTION_CONTINENT_MAP[s.id] ?? 'chau_dong_lam') === config.id
    );
    const cityNames = contLocs
      .filter((l) => l.urbanTier === 'dai_thanh' || l.isMajorCity || l.type === 'thanh_tri')
      .map((l) => l.name)
      .slice(0, 6);
    const notableLocations = contLocs
      .filter((l) => l.isForbiddenZone || l.type === 'bi_canh' || l.type === 'di_tich' || l.isMajorCity)
      .map((l) => l.name)
      .slice(0, 6);
    return {
      config,
      def,
      regions,
      locationCount: contLocs.length,
      shopCount: contLocs.filter((l) => l.hasShop).length,
      cityNames,
      sectCount: contSects.length,
      sampleSectNames: contSects.map((s) => s.name).slice(0, 5),
      notableLocations,
    };
  });
}
