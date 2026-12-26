// ============================================================================
// THREE CROSS-WORLD SPECIAL ORGANIZATIONS REGISTRY
// - Thiên Ảnh Các (Assassin & Shadow Contract Guild)
// - Vạn Tri Các (Cross-World Intelligence Network)
// - Vạn Bảo Thương Minh (Cross-Continent Merchant Guild & Secret Auctions)
//
// Strictly 1 global entity per organization (NOT 5 per continent),
// hosted on existing major city LOCATIONS (preserving LOCATIONS.length === 223,
// SECTS.length === 76 / 75 true sects, NON_SECT_FACTIONS.length === 19).
// ============================================================================

import type { ContinentId, SpecialOrgDef, SpecialOrgId } from '../types/game';

export interface SpecialOrgExtendedDef extends SpecialOrgDef {
  isSpecialOrg: true;
  themeColor: string;
  accentBg: string;
  motto: string;
  iconKey: 'shadow' | 'intel' | 'merchant';
}

export const SPECIAL_ORGANIZATIONS: SpecialOrgExtendedDef[] = [
  {
    id: 'thien_anh_cac',
    name: 'Thiên Ảnh Các',
    shortName: 'Thiên Ảnh',
    alignment: 'Ma đạo',
    isSpecialOrg: true,
    themeColor: '#f43f5e',
    accentBg: 'rgba(244, 63, 94, 0.12)',
    motto: 'Vô thanh vô ảnh, nhất kích đoạn mệnh.',
    iconKey: 'shadow',
    headquartersLocationId: 'loc_nv_xich_viem_do_thanh',
    hqContinentId: 'chau_nam_viem',
    description:
      'Tổ chức sát thủ xuyên ngũ châu chuyên nhận khế ước ám sát, bảo vệ ám vệ và thanh trừng mục tiêu trong bóng tối. Mọi phân đà liên thông sổ đen toàn giới.',
    perksSummary:
      'Khế ước ám sát mục tiêu thật (có hậu quả kế vị/truy nã), thuê hộ vệ ám vệ chống phục kích, đặt ám sát đối thủ qua sát thủ NPC, giảm phí giao dịch bóng tối.',
    entryCostStones: 180,
    minJoinRealm: 1,
    conflictAlignments: ['Chính đạo'],
    ranks: [
      { rank: 0, title: 'Ảnh Đồng', minContrib: 0, minRealm: 1, discountPct: 0, contractTierMax: 1 },
      { rank: 1, title: 'Hắc Ảnh', minContrib: 80, minRealm: 1, discountPct: 5, contractTierMax: 2 },
      { rank: 2, title: 'Huyết Nhận', minContrib: 220, minRealm: 2, discountPct: 10, contractTierMax: 3 },
      { rank: 3, title: 'Vô Thường Sứ', minContrib: 480, minRealm: 3, discountPct: 15, contractTierMax: 4 },
      { rank: 4, title: 'Thiên Ảnh Trưởng Lão', minContrib: 900, minRealm: 5, discountPct: 22, contractTierMax: 4 },
    ],
    branches: [
      {
        continentId: 'chau_dong_lam',
        locationId: 'pham_nhan_thanh',
        branchName: 'Ám Đàn Đông Lâm (Bình An Thành)',
        stewardNpcName: 'Hắc Diệp Sứ',
      },
      {
        continentId: 'chau_bac_huyen',
        locationId: 'loc_bh_tuyet_ngan_thanh',
        branchName: 'Sương Ảnh Phân Đà (Băng Ngân Thành)',
        stewardNpcName: 'Hàn Tiêu Ảnh',
      },
      {
        continentId: 'chau_nam_viem',
        locationId: 'loc_nv_xich_viem_do_thanh',
        branchName: 'Tổng Đàn Thiên Ảnh (Xích Viêm Đô Thành)',
        stewardNpcName: 'Xích Dạ Các Chủ',
        isHeadquarters: true,
      },
      {
        continentId: 'chau_tay_kim',
        locationId: 'loc_tk_kiem_tong',
        branchName: 'Đoạn Kiếm Ảnh Các (Thiên Kiếm Thành)',
        stewardNpcName: 'Tàn Phong Kiếm Ảnh',
      },
      {
        continentId: 'chau_thuong_hai',
        locationId: 'loc_th_thuong_hai_de_cang',
        branchName: 'U Hải Ảnh Vệ (Thương Hải Đế Cảng)',
        stewardNpcName: 'Thủy Quỷ Lệ',
      },
    ],
  },
  {
    id: 'van_tri_cac',
    name: 'Vạn Tri Các',
    shortName: 'Vạn Tri',
    alignment: 'Trung lập',
    isSpecialOrg: true,
    themeColor: '#38bdf8',
    accentBg: 'rgba(56, 189, 248, 0.12)',
    motto: 'Thiên hạ sự, vô sở bất tri; hư thực tự biện.',
    iconKey: 'intel',
    headquartersLocationId: 'loc_bh_bac_huyen_than_thanh',
    hqContinentId: 'chau_bac_huyen',
    description:
      'Mạng lưới tình báo trung lập xuyên ngũ châu. Chuyên thu thập tin tức sống từ thực trạng chiến sự, tung tích tu sĩ, cảnh báo truy nã, bí cảnh và manh mối truyền thừa.',
    perksSummary:
      'Mở khóa tin tình báo theo cấp bậc (tin đồn → xác thực → kiểm chứng), biết thời hạn & nguồn gốc tin, giảm giá mua tình báo, phát hiện dấu vết bí cảnh/cường giả thật.',
    entryCostStones: 120,
    minJoinRealm: 0,
    ranks: [
      { rank: 0, title: 'Mật Thám Ngoại Vi', minContrib: 0, minRealm: 0, discountPct: 0, intelTierMax: 1 },
      { rank: 1, title: 'Tầm Tung Sứ', minContrib: 60, minRealm: 1, discountPct: 6, intelTierMax: 2 },
      { rank: 2, title: 'Tri Cơ Chưởng Sự', minContrib: 180, minRealm: 2, discountPct: 12, intelTierMax: 3 },
      { rank: 3, title: 'Thiên Cơ Giám Sát', minContrib: 420, minRealm: 3, discountPct: 18, intelTierMax: 3 },
      { rank: 4, title: 'Vạn Tri Trưởng Lão', minContrib: 820, minRealm: 4, discountPct: 25, intelTierMax: 3 },
    ],
    branches: [
      {
        continentId: 'chau_dong_lam',
        locationId: 'loc_dl_thanh_moc_de_thanh',
        branchName: 'Thiên Nhãn Các Đông Lâm (Thanh Mộc Đế Thành)',
        stewardNpcName: 'Liễu Mặc Tri',
      },
      {
        continentId: 'chau_bac_huyen',
        locationId: 'loc_bh_bac_huyen_than_thanh',
        branchName: 'Tổng Các Vạn Tri (Bắc Huyền Thần Thành)',
        stewardNpcName: 'Bạch Tố Cơ',
        isHeadquarters: true,
      },
      {
        continentId: 'chau_nam_viem',
        locationId: 'loc_nv_oc_dao_thanh',
        branchName: 'Sa Mạc Mật Tịch (Xích Sa Ốc Đảo)',
        stewardNpcName: 'Trần Viêm Sách',
      },
      {
        continentId: 'chau_tay_kim',
        locationId: 'loc_tk_thiet_thien_de_thanh',
        branchName: 'Thiết Điệp Phân Các (Thiết Thiên Đế Thành)',
        stewardNpcName: 'Đỗ Thiết Tâm',
      },
      {
        continentId: 'chau_thuong_hai',
        locationId: 'loc_th_van_tinh_cang',
        branchName: 'Tinh Hải Nhãn (Vạn Tinh Hải Cảng)',
        stewardNpcName: 'Hải Vọng Tinh',
      },
    ],
  },
  {
    id: 'van_bao_thuong_minh',
    name: 'Vạn Bảo Thương Minh',
    shortName: 'Vạn Bảo',
    alignment: 'Trung lập',
    isSpecialOrg: true,
    themeColor: '#f59e0b',
    accentBg: 'rgba(245, 158, 11, 0.12)',
    motto: 'Hàng thông ngũ châu, tài tụ tứ hải.',
    iconKey: 'merchant',
    headquartersLocationId: 'loc_th_thuong_hai_de_cang',
    hqContinentId: 'chau_thuong_hai',
    description:
      'Liên minh thương hội xuyên châu duy nhất kiểm soát tuyến thương đoàn vượt biển, đấu giá mật thất và nguồn hàng hữu hạn biến động theo chiến sự và cung cầu.',
    perksSummary:
      'Mua kỳ vật/công pháp vượt giới hạn chợ châu vực (tồn kho hữu hạn), nhận nhiệm vụ hộ tống thương đoàn xuyên châu, chiết khấu theo thương cấp, mở phiên đấu giá mật thất.',
    entryCostStones: 150,
    minJoinRealm: 0,
    ranks: [
      { rank: 0, title: 'Khách Thương', minContrib: 0, minRealm: 0, discountPct: 3 },
      { rank: 1, title: 'Hành Thương Chưởng Quỹ', minContrib: 70, minRealm: 1, discountPct: 8 },
      { rank: 2, title: 'Thương Đoàn Tổng Quản', minContrib: 200, minRealm: 2, discountPct: 13 },
      { rank: 3, title: 'Kim Bài Hội Sư', minContrib: 450, minRealm: 3, discountPct: 18 },
      { rank: 4, title: 'Vạn Bảo Đại Chưởng Quỹ', minContrib: 880, minRealm: 4, discountPct: 24 },
    ],
    branches: [
      {
        continentId: 'chau_dong_lam',
        locationId: 'pham_nhan_thanh',
        branchName: 'Đông Lâm Thương Quán (Bình An Thành)',
        stewardNpcName: 'Tiền Bách Lượng',
      },
      {
        continentId: 'chau_bac_huyen',
        locationId: 'loc_bh_tuyet_ngan_thanh',
        branchName: 'Băng Ngân Thương Hành (Băng Ngân Thành)',
        stewardNpcName: 'Tô Bạch Kim',
      },
      {
        continentId: 'chau_nam_viem',
        locationId: 'loc_nv_xich_viem_do_thanh',
        branchName: 'Xích Viêm Bảo Lâu (Xích Viêm Đô Thành)',
        stewardNpcName: 'Hỏa Đỉnh Thương',
      },
      {
        continentId: 'chau_tay_kim',
        locationId: 'loc_tk_kiem_tong',
        branchName: 'Kim Khư Đúc Bảo Phường (Thiên Kiếm Thành)',
        stewardNpcName: 'Vạn Thiết Kim',
      },
      {
        continentId: 'chau_thuong_hai',
        locationId: 'loc_th_thuong_hai_de_cang',
        branchName: 'Tổng Minh Vạn Bảo (Thương Hải Đế Cảng)',
        stewardNpcName: 'Thương Hải Đại Phú',
        isHeadquarters: true,
      },
    ],
  },
];

export const SPECIAL_ORG_MAP: Record<SpecialOrgId, SpecialOrgExtendedDef> = Object.fromEntries(
  SPECIAL_ORGANIZATIONS.map((o) => [o.id, o])
) as Record<SpecialOrgId, SpecialOrgExtendedDef>;

export const SPECIAL_ORG_IDS: SpecialOrgId[] = SPECIAL_ORGANIZATIONS.map((o) => o.id);

export function getSpecialOrgBranchesAtLocation(locationId: string): Array<{
  org: SpecialOrgExtendedDef;
  branch: SpecialOrgDef['branches'][number];
}> {
  const result: Array<{ org: SpecialOrgExtendedDef; branch: SpecialOrgDef['branches'][number] }> = [];
  for (const org of SPECIAL_ORGANIZATIONS) {
    const branch = org.branches.find((b) => b.locationId === locationId);
    if (branch) {
      result.push({ org, branch });
    }
  }
  return result;
}

export function getSpecialOrgBranchByContinent(
  orgId: SpecialOrgId,
  continentId: ContinentId
): SpecialOrgDef['branches'][number] | undefined {
  return SPECIAL_ORG_MAP[orgId]?.branches.find((b) => b.continentId === continentId);
}

/** Curated dynamic merchant pool for Vạn Bảo Thương Minh (non-sect-exclusive only) */
export const VAN_BAO_COMMON_GOOD_IDS: Array<{
  itemId: string;
  baseQty: number;
  minOrgRank: number;
  continentOriginId: ContinentId;
  isSecretStock?: boolean;
}> = [
  { itemId: 'truc_co_dan', baseQty: 4, minOrgRank: 0, continentOriginId: 'chau_dong_lam' },
  { itemId: 'hoi_xuan_dan', baseQty: 6, minOrgRank: 0, continentOriginId: 'chau_dong_lam' },
  { itemId: 'ket_dan_dan', baseQty: 3, minOrgRank: 1, continentOriginId: 'chau_bac_huyen' },
  { itemId: 'dien_tho_dan', baseQty: 2, minOrgRank: 1, continentOriginId: 'chau_nam_viem' },
  { itemId: 'sach_tx_huyen_thuy_2', baseQty: 1, minOrgRank: 1, continentOriginId: 'chau_bac_huyen' },
  { itemId: 'sach_tx_huyen_hoa_2', baseQty: 1, minOrgRank: 1, continentOriginId: 'chau_nam_viem' },
  { itemId: 'sach_chu_tuoc', baseQty: 1, minOrgRank: 2, continentOriginId: 'chau_nam_viem', isSecretStock: true },
  { itemId: 'sach_tx_dia_kim_1', baseQty: 1, minOrgRank: 2, continentOriginId: 'chau_tay_kim', isSecretStock: true },
  { itemId: 'sach_cuu_tieu', baseQty: 1, minOrgRank: 3, continentOriginId: 'chau_thuong_hai', isSecretStock: true },
  { itemId: 'sach_hon_don_quyet', baseQty: 1, minOrgRank: 4, continentOriginId: 'chau_thuong_hai', isSecretStock: true },
  { itemId: 'cuu_chuyen_dan', baseQty: 1, minOrgRank: 3, continentOriginId: 'chau_thuong_hai', isSecretStock: true },
  { itemId: 'yeu_dan_2', baseQty: 3, minOrgRank: 0, continentOriginId: 'chau_nam_viem' },
  { itemId: 'yeu_dan_3', baseQty: 2, minOrgRank: 2, continentOriginId: 'chau_tay_kim' },
];
