// ============================================================================
// STAGE 13 – SECT CEILING REBALANCE & THREE-FACTION TRIPOD BALANCE (PURE DATA)
// Zero engine/component imports (strict SR01b layer boundary compliance).
//
// Rules enforced across ALL 5 continents using actual WORLD_CONTINENT_MAP ceiling:
//   - dai_tong   -> min(9, recommendedRealmMax + 1)
//   - trung_tong -> min(9, recommendedRealmMax)
//   - tieu_tong  -> max(0, recommendedRealmMax - 1)
//
// Three-faction tripod per continent (keeping exact 3 dai / 5 trung / 7 tieu):
//   - Exactly 5 Chính đạo, 5 Ma đạo, 5 Trung lập per continent
//   - Exactly 1 Đại Chính, 1 Đại Ma, 1 Đại Trung lập per continent
//   - Coherent allies/rivals, internal NPC rank distributions & elder spreads
// ============================================================================

import type { SectDef, SectTier } from '../../types/game';
import { WORLD_CONTINENT_MAP } from '../worldMapData';

export const STAGE13_ALIGNMENTS = ['Chính đạo', 'Ma đạo', 'Trung lập'] as const;
export type Stage13Alignment = (typeof STAGE13_ALIGNMENTS)[number];

/**
 * Pure dynamic ceiling rule reading the continent's actual recommendedRealmMax.
 * Zero per-continent hardcoded constants.
 */
export function getSectMaxRealmForContinent(
  continentId: string | undefined,
  tier: SectTier | undefined
): number {
  const cont = continentId ? WORLD_CONTINENT_MAP[continentId] : WORLD_CONTINENT_MAP.chau_dong_lam;
  const ceiling = cont?.recommendedRealmMax ?? 2;
  if (tier === 'dai_tong') return Math.min(9, Math.max(0, ceiling + 1));
  if (tier === 'trung_tong') return Math.min(9, Math.max(0, ceiling));
  return Math.max(0, Math.min(9, ceiling - 1));
}

export interface Stage13SectOverride {
  tier?: SectTier;
  alignment?: Stage13Alignment;
  archetype?: string;
  desc?: string;
  discipleCount?: number;
  developmentStatus?: SectDef['developmentStatus'];
}

/**
 * Minimal lore-consistent tier & alignment overrides ensuring every continent has:
 *   - 3 Đại tông (1 Chính, 1 Ma, 1 Trung lập)
 *   - 5 Trung tông (balanced across 3 factions)
 *   - 7 Tiểu tông (balanced across 3 factions)
 *   - Total per continent: 5 Chính đạo, 5 Ma đạo, 5 Trung lập
 * Zero sect IDs changed, zero names broken!
 */
export const STAGE13_SECT_OVERRIDES: Record<string, Stage13SectOverride> = {
  // ── ĐÔNG LÂM ĐẠI CHÂU (recMax=2 -> Đại=3, Trung=2, Tiểu=1) ───────────────
  // Đại: thanh_van (Chính), bach_thao (Trung lập), u_anh (Ma đạo)
  thanh_van: { tier: 'dai_tong', alignment: 'Chính đạo', discipleCount: 2800 },
  sect_dl_d2_bach_thao: {
    tier: 'dai_tong',
    alignment: 'Trung lập',
    discipleCount: 2700,
    desc: 'Thánh địa luyện đan trung lập lớn nhất Đông Lâm Đại Châu, giao thương đan dược bình đẳng với cả Chính, Ma và Trung lập.',
  },
  sect_dl_m5_u_anh: {
    tier: 'dai_tong',
    alignment: 'Ma đạo',
    discipleCount: 2650,
    desc: 'Đại tông ma đạo đứng đầu hắc đạo Đông Lâm, nắm giữ mạng lưới ám ảnh, độc thuật và linh mạch U Minh.',
    developmentStatus: 'hung_thinh',
  },
  sect_dl_d3_thien_co_dl: { tier: 'trung_tong', alignment: 'Trung lập', discipleCount: 1050 },
  // Trung (5): t1(Chính), t2(Chính), t3(Ma), t4(Ma), d3(Trung), wait: let's count exact 5/5/5!
  // Already assigned: Chính=1(D), Trung=2(D,T), Ma=1(D)
  // Need remaining: Chính=+4, Trung=+3, Ma=+4
  sect_dl_t1_thanh_moc: { tier: 'trung_tong', alignment: 'Chính đạo', discipleCount: 980 },
  sect_dl_t2_tu_ha: { tier: 'trung_tong', alignment: 'Chính đạo', discipleCount: 1020 },
  sect_dl_t3_xich_thach: {
    tier: 'trung_tong',
    alignment: 'Ma đạo',
    discipleCount: 990,
    desc: 'Trung tông luyện khí cuồng bạo khai khoáng bằng huyết nô, ngầm cung cấp ma binh cho U Ảnh Các.',
  },
  sect_dl_t4_ngu_linh: {
    tier: 'trung_tong',
    alignment: 'Ma đạo',
    discipleCount: 960,
    desc: 'Trung tông ngự thú hung hãn chuyên thuần hóa yêu thú khát máu trong rừng U Minh.',
  },
  // Tiểu (7): t5, m1, m2, m3, m4, m6, m7 -> need Chính=2, Trung=3, Ma=2
  sect_dl_t5_huyen_phu: { tier: 'tieu_tong', alignment: 'Chính đạo', discipleCount: 310 },
  sect_dl_m1_luc_truc: { tier: 'tieu_tong', alignment: 'Chính đạo', discipleCount: 290 },
  sect_dl_m2_lac_nhat: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 310 },
  sect_dl_m3_bich_thuy: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 280 },
  sect_dl_m4_tung_hac: {
    tier: 'tieu_tong',
    alignment: 'Ma đạo',
    discipleCount: 320,
    desc: 'Tiểu tông ẩn nấp bên sườn Thanh Vân chuyên dùng tà thuật đoạt sinh cơ.',
  },
  sect_dl_m6_thach_dinh: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 300 },
  sect_dl_m7_co_gian: {
    tier: 'tieu_tong',
    alignment: 'Ma đạo',
    discipleCount: 310,
    desc: 'Tiểu tông chuyên sưu tầm cổ giản cấm kỵ và tàn thiên ma đạo từ thời Tàn Cổ.',
  },

  // ── BẮC HUYỀN BĂNG VỰC (recMax=4 -> Đại=5, Trung=4, Tiểu=3) ──────────────
  // Đại: huyen_bang (Chính), bac_minh (Ma), tinh_ha_cac (Trung)
  sect_bh_d1_huyen_bang: { tier: 'dai_tong', alignment: 'Chính đạo', discipleCount: 3200 },
  sect_bh_d2_bac_minh: {
    tier: 'dai_tong',
    alignment: 'Ma đạo',
    discipleCount: 3100,
    desc: 'Đại tông ma đạo tối thượng Bắc Huyền, khống chế hàn sát chi lực đối đầu trực diện Huyền Băng Tông.',
  },
  sect_bh_d3_tinh_ha_cac: {
    tier: 'dai_tong',
    alignment: 'Trung lập',
    discipleCount: 3050,
    desc: 'Đại tông tinh tú trận pháp trung lập nắm giữ khảo cổ Tuyết Vực Cổ Tích và truyền tống liên vùng.',
  },
  // Trung (5): need Chính=2, Trung=1, Ma=2
  sect_bh_t1_bang_ho_cung: { tier: 'trung_tong', alignment: 'Chính đạo', discipleCount: 1120 },
  sect_bh_t3_tuyet_kiem: { tier: 'trung_tong', alignment: 'Chính đạo', discipleCount: 1150 },
  sect_bh_t2_han_phong_mon: { tier: 'trung_tong', alignment: 'Trung lập', discipleCount: 1080 },
  sect_bh_t4_han_thiet: {
    tier: 'trung_tong',
    alignment: 'Ma đạo',
    discipleCount: 1100,
    desc: 'Trung tông luyện khí hàn ma chuyên rèn ma binh hắc thiết cung ứng cho Bắc Minh Thần Giáo.',
  },
  sect_bh_t5_suong_hon: { tier: 'trung_tong', alignment: 'Ma đạo', discipleCount: 1120 },
  // Tiểu (7): need Chính=2, Trung=3, Ma=2
  sect_bh_m1_lam_bang: { tier: 'tieu_tong', alignment: 'Chính đạo', discipleCount: 340 },
  sect_bh_m2_tuyet_lien: { tier: 'tieu_tong', alignment: 'Chính đạo', discipleCount: 320 },
  sect_bh_m3_han_lang: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 350 },
  sect_bh_m4_ngoc_suong: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 330 },
  sect_bh_m5_co_nguyet: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 320 },
  sect_bh_m6_huyen_co: {
    tier: 'tieu_tong',
    alignment: 'Ma đạo',
    discipleCount: 350,
    desc: 'Tiểu tông ma tu đào mộ cổ băng nguyên thu hồi tàn hồn và cấm phù cổ đại.',
  },
  sect_bh_m7_tran_uyen: {
    tier: 'tieu_tong',
    alignment: 'Ma đạo',
    discipleCount: 360,
    desc: 'Tiểu tông huyết chiến canh giữ khe nứt Vĩnh Đống để hấp thu ma khí cực hàn.',
  },

  // ── NAM VIÊM HỎA VỰC (recMax=5 -> Đại=6, Trung=5, Tiểu=4) ────────────────
  // Đại: phan_thien_dan (Chính), van_doc (Ma), xich_viem (Trung) — ALREADY 1/1/1!
  sect_nv_d2_phan_thien_dan: { tier: 'dai_tong', alignment: 'Chính đạo', discipleCount: 3350 },
  sect_nv_d3_van_doc: { tier: 'dai_tong', alignment: 'Ma đạo', discipleCount: 3300 },
  sect_nv_d1_xich_viem: { tier: 'dai_tong', alignment: 'Trung lập', discipleCount: 3400 },
  // Trung (5): need Chính=2, Trung=2, Ma=1
  sect_nv_t2_thanh_lien_coc: { tier: 'trung_tong', alignment: 'Chính đạo', discipleCount: 1180 },
  sect_nv_t4_viem_de_dien: { tier: 'trung_tong', alignment: 'Chính đạo', discipleCount: 1160 },
  sect_nv_t1_hoa_lo: { tier: 'trung_tong', alignment: 'Trung lập', discipleCount: 1200 },
  sect_nv_t3_xich_sa_kiem: { tier: 'trung_tong', alignment: 'Trung lập', discipleCount: 1120 },
  sect_nv_t5_xa_vuong: { tier: 'trung_tong', alignment: 'Ma đạo', discipleCount: 1220 },
  // Tiểu (7): need Chính=2, Trung=2, Ma=3
  sect_nv_m2_chu_duong: { tier: 'tieu_tong', alignment: 'Chính đạo', discipleCount: 350 },
  sect_nv_m3_xich_tang: { tier: 'tieu_tong', alignment: 'Chính đạo', discipleCount: 360 },
  sect_nv_m1_hong_sa: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 370 },
  sect_nv_m5_dung_nham_tran: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 350 },
  sect_nv_m4_viem_the: {
    tier: 'tieu_tong',
    alignment: 'Ma đạo',
    discipleCount: 380,
    desc: 'Tiểu tông ma thể lấy dung nham thiêu cốt luyện huyết sát chi thân.',
  },
  sect_nv_m6_quy_hoa: { tier: 'tieu_tong', alignment: 'Ma đạo', discipleCount: 370 },
  sect_nv_m7_hoa_o: { tier: 'tieu_tong', alignment: 'Ma đạo', discipleCount: 360 },

  // ── TÂY KIM CHIẾN KHƯ (recMax=6 -> Đại=7, Trung=6, Tiểu=5) ───────────────
  // Đại: van_kiem (Chính), huyet_sat (Ma — promoted from trung_tong!), thien_co (Trung)
  sect_tk_d1_van_kiem: { tier: 'dai_tong', alignment: 'Chính đạo', discipleCount: 3600 },
  sect_tk_t4_huyet_sat: {
    tier: 'dai_tong',
    alignment: 'Ma đạo',
    discipleCount: 3500,
    desc: 'Đại tông ma đạo hùng cứ cổ chiến trường Tây Kim, thống lĩnh huyết binh và sát khí ngàn năm đối đầu Vạn Kiếm Thánh Tông.',
    developmentStatus: 'hung_thinh',
  },
  sect_tk_d3_thien_co: { tier: 'dai_tong', alignment: 'Trung lập', discipleCount: 3450 },
  // Trung (5): d2(Chính), t5(Chính), t2(Trung), t3(Trung), t1(Ma)
  sect_tk_d2_tram_ma: { tier: 'trung_tong', alignment: 'Chính đạo', discipleCount: 1280 },
  sect_tk_t5_loi_thiet: { tier: 'trung_tong', alignment: 'Chính đạo', discipleCount: 1240 },
  sect_tk_t2_than_thiet: { tier: 'trung_tong', alignment: 'Trung lập', discipleCount: 1300 },
  sect_tk_t3_co_quan_mon: { tier: 'trung_tong', alignment: 'Trung lập', discipleCount: 1220 },
  sect_tk_t1_bach_kim: {
    tier: 'trung_tong',
    alignment: 'Ma đạo',
    discipleCount: 1260,
    desc: 'Trung tông kiếm tu khát máu chuyên rèn đoản kiếm phá giáp bằng sát khí bạch kim.',
  },
  // Tiểu (7): need Chính=2, Trung=2, Ma=3
  sect_tk_m1_kim_cuong: { tier: 'tieu_tong', alignment: 'Chính đạo', discipleCount: 390 },
  sect_tk_m3_tan_kiem: { tier: 'tieu_tong', alignment: 'Chính đạo', discipleCount: 370 },
  sect_tk_m2_lac_phong: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 380 },
  sect_tk_m4_o_thiet: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 400 },
  sect_tk_m5_van_cot: { tier: 'tieu_tong', alignment: 'Ma đạo', discipleCount: 410 },
  sect_tk_m6_tinh_quang: {
    tier: 'tieu_tong',
    alignment: 'Ma đạo',
    discipleCount: 390,
    desc: 'Tiểu tông ma phù chuyên luyện trận phù tước đoạt thần thức tại chiến khư.',
  },
  sect_tk_m7_tram_tien_tram: {
    tier: 'tieu_tong',
    alignment: 'Ma đạo',
    discipleCount: 380,
    desc: 'Tiểu tông tàn khốc canh giữ ranh giới cấm địa Trảm Tiên, chuyên săn sát tán tu vượt cảnh.',
  },

  // ── THƯƠNG HẢI VÔ BIÊN (recMax=8 -> Đại=9, Trung=8, Tiểu=7) ──────────────
  // Đại: san_ho_de (Chính), hac_trieu (Ma — promoted from tieu_tong!), van_tinh (Trung)
  sect_th_d2_san_ho_de: { tier: 'dai_tong', alignment: 'Chính đạo', discipleCount: 4100 },
  sect_th_m6_hac_trieu: {
    tier: 'dai_tong',
    alignment: 'Ma đạo',
    discipleCount: 4050,
    desc: 'Đại tông ma đạo tối thượng vùng biển sâu Cửu U, thống lĩnh hắc hải thủy khấu và ma tộc vực thẳm.',
    developmentStatus: 'hung_thinh',
  },
  sect_th_d1_van_tinh: { tier: 'dai_tong', alignment: 'Trung lập', discipleCount: 4200 },
  // Trung (5): d3(Chính), t1(Chính), t2(Trung), t3(Trung), t4(Ma)
  sect_th_d3_loi_hai_dien: { tier: 'trung_tong', alignment: 'Chính đạo', discipleCount: 1420 },
  sect_th_t1_san_ho_cung: { tier: 'trung_tong', alignment: 'Chính đạo', discipleCount: 1380 },
  sect_th_t2_thanh_lan_tong: { tier: 'trung_tong', alignment: 'Trung lập', discipleCount: 1400 },
  sect_th_t3_tu_loi_thuyen: { tier: 'trung_tong', alignment: 'Trung lập', discipleCount: 1360 },
  sect_th_t4_tham_hai_mon: {
    tier: 'trung_tong',
    alignment: 'Ma đạo',
    discipleCount: 1440,
    desc: 'Trung tông thâm hải hung hãn lấy huyết tế trận ấn đáy biển khuếch trương quyền lực Hắc Triều.',
  },
  // Tiểu (7): t5, m1, m2, m3, m4, m5, m7 -> need Chính=2, Trung=2, Ma=3
  sect_th_t5_tien_hai_kiem: { tier: 'tieu_tong', alignment: 'Chính đạo', discipleCount: 430 },
  sect_th_m3_hai_tao: { tier: 'tieu_tong', alignment: 'Chính đạo', discipleCount: 410 },
  sect_th_m1_hai_van: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 440 },
  sect_th_m4_bich_trieu: { tier: 'tieu_tong', alignment: 'Trung lập', discipleCount: 420 },
  sect_th_m2_thuy_mau: { tier: 'tieu_tong', alignment: 'Ma đạo', discipleCount: 450 },
  sect_th_m5_phong_loi: {
    tier: 'tieu_tong',
    alignment: 'Ma đạo',
    discipleCount: 440,
    desc: 'Tiểu tông ma phù trên biển bão chuyên cướp bóc thương thuyền bằng phù lôi hắc ám.',
  },
  sect_th_m7_cam_lo: {
    tier: 'tieu_tong',
    alignment: 'Ma đạo',
    discipleCount: 420,
    desc: 'Tiểu tông tà dược nuôi dưỡng độc thảo ngoại vi Bồng Lai để luyện chế cấm đan.',
  },
};

/**
 * Generates realistic internal NPC rank counts summing exactly to `totalDisciples`.
 */
export function buildSectRankDistribution(
  tier: SectTier,
  totalDisciples: number
): Record<string, number> {
  const total = Math.max(40, Math.round(totalDisciples));
  const tongChu = 1;
  const thaiThuong = tier === 'dai_tong' ? 3 : tier === 'trung_tong' ? 1 : 0;
  const truongLao =
    tier === 'dai_tong'
      ? Math.max(12, Math.round(total * 0.012))
      : tier === 'trung_tong'
        ? Math.max(6, Math.round(total * 0.015))
        : Math.max(3, Math.round(total * 0.02));
  const chanTruyen =
    tier === 'dai_tong'
      ? Math.max(36, Math.round(total * 0.045))
      : tier === 'trung_tong'
        ? Math.max(18, Math.round(total * 0.055))
        : Math.max(8, Math.round(total * 0.065));
  const noiMon = Math.round(total * (tier === 'dai_tong' ? 0.17 : tier === 'trung_tong' ? 0.2 : 0.22));
  const ngoaiMon = Math.round(total * (tier === 'dai_tong' ? 0.36 : tier === 'trung_tong' ? 0.38 : 0.42));
  const used = tongChu + thaiThuong + truongLao + chanTruyen + noiMon + ngoaiMon;
  const tapDich = Math.max(10, total - used);
  return {
    'Tông chủ': tongChu,
    'Thái thượng trưởng lão': thaiThuong,
    'Trưởng lão': truongLao,
    'Chân truyền': chanTruyen,
    'Nội môn': noiMon,
    'Ngoại môn': ngoaiMon,
    'Tạp dịch': tapDich,
  };
}

/**
 * Generates realistic multi-tier elders aligned to the sect's rebalanced max realm.
 */
export function buildBalancedElders(
  sectName: string,
  tier: SectTier,
  leaderRealm: number,
  archetype?: string
): Array<{ name: string; role: string; realmIndex: number }> {
  const maxR = Math.max(0, Math.min(9, leaderRealm));
  const sub1 = Math.max(0, maxR - 1);
  const sub2 = Math.max(0, maxR - 2);
  const arch = archetype ?? 'truyền thừa';

  if (tier === 'dai_tong') {
    return [
      { name: `Thái Thượng ${sectName}`, role: 'Thái thượng trưởng lão', realmIndex: maxR },
      { name: `Đại Trưởng Lão ${sectName}`, role: `Trưởng lão truyền công (${arch})`, realmIndex: sub1 },
      { name: `Chấp Pháp Trưởng Lão ${sectName}`, role: 'Trưởng lão chấp pháp', realmIndex: sub1 },
      { name: `Ngoại Vụ Trưởng Lão ${sectName}`, role: 'Chấp sự ngoại môn', realmIndex: sub2 },
    ];
  }
  if (tier === 'trung_tong') {
    return [
      { name: `Thái Thượng ${sectName}`, role: 'Thái thượng trưởng lão', realmIndex: maxR },
      { name: `Đại Trưởng Lão ${sectName}`, role: `Trưởng lão truyền công (${arch})`, realmIndex: sub1 },
      { name: `Chấp Sự ${sectName}`, role: 'Trưởng lão ngoại vụ', realmIndex: sub2 },
    ];
  }
  return [
    { name: `Đại Trưởng Lão ${sectName}`, role: `Hộ pháp trưởng lão (${arch})`, realmIndex: sub1 },
    { name: `Chấp Sự ${sectName}`, role: 'Chấp sự nội vụ', realmIndex: sub2 },
  ];
}

/**
 * Rebuilds allies & rivals per continent cleanly so every faction tripod has
 * authentic coalitions and rivalries with zero dangling or self-references.
 */
export function applyStage13SectRebalance(rawSects: SectDef[]): SectDef[] {
  const updated = rawSects.map((s) => {
    if (s.isNonSectFaction) return { ...s };
    const ov = STAGE13_SECT_OVERRIDES[s.id];
    const tier: SectTier = ov?.tier ?? s.tier ?? 'trung_tong';
    const alignment: Stage13Alignment = ov?.alignment ?? s.alignment;
    const continentId = s.continentId ?? 'chau_dong_lam';
    const leaderRealm = getSectMaxRealmForContinent(continentId, tier);
    const elderRealm = Math.max(0, leaderRealm - 1);
    const eliteDiscipleRealm = Math.max(0, leaderRealm - 2);
    const discipleCount =
      ov?.discipleCount ??
      (tier === 'dai_tong' ? 3200 : tier === 'trung_tong' ? 1150 : 350);
    const joinMinRealm = Math.max(0, Math.min(Math.max(0, leaderRealm - 1), s.joinMinRealm));

    return {
      ...s,
      tier,
      alignment,
      description: ov?.desc ?? s.description,
      developmentStatus: ov?.developmentStatus ?? s.developmentStatus,
      leaderRealm,
      elderRealm,
      eliteDiscipleRealm,
      joinMinRealm,
      discipleCount,
      elders: buildBalancedElders(s.name, tier, leaderRealm, s.archetype),
      rankDistribution: buildSectRankDistribution(tier, discipleCount),
    };
  });

  // Group true sects by continent to wire coherent allies & rivals
  const byContinent = new Map<string, SectDef[]>();
  for (const s of updated) {
    if (s.isNonSectFaction) continue;
    const cid = s.continentId ?? 'chau_dong_lam';
    const arr = byContinent.get(cid) ?? [];
    arr.push(s);
    byContinent.set(cid, arr);
  }

  for (const list of byContinent.values()) {
    const chinh = list.filter((s) => s.alignment === 'Chính đạo');
    const ma = list.filter((s) => s.alignment === 'Ma đạo');
    const trung = list.filter((s) => s.alignment === 'Trung lập');

    const daiChinh = chinh.find((s) => s.tier === 'dai_tong');
    const daiMa = ma.find((s) => s.tier === 'dai_tong');
    const daiTrung = trung.find((s) => s.tier === 'dai_tong');

    for (const s of list) {
      const allies = new Set<string>();
      const rivals = new Set<string>();
      if (s.alignment === 'Chính đạo') {
        if (daiChinh && daiChinh.id !== s.id) allies.add(daiChinh.id);
        if (s.tier === 'dai_tong') {
          chinh.filter((o) => o.id !== s.id && o.tier === 'trung_tong').forEach((o) => allies.add(o.id));
          if (daiMa) rivals.add(daiMa.id);
          ma.filter((o) => o.tier === 'trung_tong').slice(0, 1).forEach((o) => rivals.add(o.id));
        } else if (daiMa) {
          rivals.add(daiMa.id);
        }
      } else if (s.alignment === 'Ma đạo') {
        if (daiMa && daiMa.id !== s.id) allies.add(daiMa.id);
        if (s.tier === 'dai_tong') {
          ma.filter((o) => o.id !== s.id && o.tier === 'trung_tong').forEach((o) => allies.add(o.id));
          if (daiChinh) rivals.add(daiChinh.id);
          chinh.filter((o) => o.tier === 'trung_tong').slice(0, 1).forEach((o) => rivals.add(o.id));
        } else if (daiChinh) {
          rivals.add(daiChinh.id);
        }
      } else {
        if (daiTrung && daiTrung.id !== s.id) allies.add(daiTrung.id);
        if (s.tier === 'dai_tong') {
          trung.filter((o) => o.id !== s.id && o.tier === 'trung_tong').forEach((o) => allies.add(o.id));
        }
      }
      allies.delete(s.id);
      rivals.delete(s.id);
      s.allies = Array.from(allies);
      s.rivals = Array.from(rivals);
    }
  }

  return updated;
}

/**
 * Pure summary helper computing exact three-faction tripod metrics per continent.
 */
export interface ContinentFactionTripodSummary {
  continentId: string;
  totalTrueSects: number;
  maxRealmCeiling: number;
  byAlignment: Record<
    Stage13Alignment,
    {
      sectCount: number;
      daiCount: number;
      trungCount: number;
      tieuCount: number;
      totalDisciples: number;
      maxLeaderRealm: number;
      totalHighTierElders: number;
      avgTerritories: number;
      compositePower: number;
    }
  >;
}

export function summarizeContinentFactionTripod(sects: SectDef[]): ContinentFactionTripodSummary[] {
  const byCont = new Map<string, SectDef[]>();
  for (const s of sects) {
    if (s.isNonSectFaction) continue;
    const cid = s.continentId ?? 'chau_dong_lam';
    const arr = byCont.get(cid) ?? [];
    arr.push(s);
    byCont.set(cid, arr);
  }
  const out: ContinentFactionTripodSummary[] = [];
  for (const [continentId, list] of byCont.entries()) {
    const empty = () => ({
      sectCount: 0,
      daiCount: 0,
      trungCount: 0,
      tieuCount: 0,
      totalDisciples: 0,
      maxLeaderRealm: 0,
      totalHighTierElders: 0,
      avgTerritories: 0,
      compositePower: 0,
    });
    const byAlignment: ContinentFactionTripodSummary['byAlignment'] = {
      'Chính đạo': empty(),
      'Ma đạo': empty(),
      'Trung lập': empty(),
    };
    for (const s of list) {
      const b = byAlignment[s.alignment];
      b.sectCount += 1;
      if (s.tier === 'dai_tong') b.daiCount += 1;
      else if (s.tier === 'trung_tong') b.trungCount += 1;
      else b.tieuCount += 1;
      b.totalDisciples += s.discipleCount ?? 0;
      b.maxLeaderRealm = Math.max(b.maxLeaderRealm, s.leaderRealm ?? 0);
      const dist = s.rankDistribution ?? {};
      b.totalHighTierElders +=
        (dist['Tông chủ'] ?? 1) + (dist['Thái thượng trưởng lão'] ?? 0) + (dist['Trưởng lão'] ?? 0);
      b.avgTerritories += s.controlledLocationIds?.length ?? 1;
      const tierPower = s.tier === 'dai_tong' ? 1000 : s.tier === 'trung_tong' ? 420 : 140;
      b.compositePower += tierPower + (s.leaderRealm ?? 0) * 120 + (s.discipleCount ?? 0) * 0.15;
    }
    for (const al of STAGE13_ALIGNMENTS) {
      const b = byAlignment[al];
      b.avgTerritories = b.sectCount > 0 ? Math.round((b.avgTerritories / b.sectCount) * 100) / 100 : 0;
      b.compositePower = Math.round(b.compositePower);
    }
    out.push({
      continentId,
      totalTrueSects: list.length,
      maxRealmCeiling: WORLD_CONTINENT_MAP[continentId]?.recommendedRealmMax ?? 2,
      byAlignment,
    });
  }
  return out;
}
