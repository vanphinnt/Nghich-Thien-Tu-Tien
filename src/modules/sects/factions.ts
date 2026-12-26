// ============================================================================
// SECTS MODULE – FACTIONS & LOCATION RESOURCES (Canonical Owner)
// Extracted verbatim from src/engine/livingWorld.ts with zero behavior change.
// ============================================================================

import { LOCATIONS } from "../../data/gameData";
import type { FactionState } from "../../types/game";

export function createInitialLocationResources(): Record<string, number> {
  const map: Record<string, number> = {};
  for (const loc of LOCATIONS) {
    map[loc.id] = loc.gatherPool.length > 0 ? 100 : 80;
  }
  return map;
}

export function recomputeFactionPower(faction: FactionState): FactionState {
  if (faction.destroyed) {
    return {
      ...faction,
      destroyed: true,
      territories: [],
      manpower: 0,
      power: 0,
    };
  }
  const territoryPower = faction.territories.length * 140;
  const resourcePower = Math.floor(Math.min(Math.max(0, faction.resources), 25000) * 0.08);
  const levelPower = faction.level * 260;
  const manpowerPower = faction.manpower * 18;
  const repPower = Math.floor(Math.max(0, faction.reputation) * 0.45);
  return {
    ...faction,
    power: Math.max(100, levelPower + manpowerPower + territoryPower + resourcePower + repPower),
  };
}

export function createInitialFactions(): Record<string, FactionState> {
  const list: FactionState[] = [
    {
      id: 'thanh_van',
      name: 'Thanh Vân Tông',
      alignment: 'Chính đạo',
      leaderName: 'Vân Hạc Chân Nhân',
      level: 4,
      reputation: 780,
      resources: 4200,
      manpower: 92,
      power: 0,
      territories: ['thanh_van_tong', 'pham_nhan_thanh'],
      diplomacy: {
        huyet_nguyet: 'neutral',
        lam_gia: 'ally',
        u_minh_giao: 'hostile',
      },
      description: 'Đại tông môn kiếm đạo lâu đời, bảo hộ Đông Vực và coi trọng chính tà phân minh.',
    },
    {
      id: 'lam_gia',
      name: 'Lâm Gia Trang',
      alignment: 'Chính đạo',
      leaderName: 'Lâm Thiên Hành',
      level: 3,
      reputation: 520,
      resources: 3100,
      manpower: 58,
      power: 0,
      territories: ['lam_gia_trang'],
      diplomacy: {
        thanh_van: 'ally',
        huyet_nguyet: 'neutral',
        u_minh_giao: 'hostile',
      },
      description: 'Thế gia tu tiên tinh thông đan dược và buôn bán thảo dược quý hiếm.',
    },
    {
      id: 'huyet_nguyet',
      name: 'Huyết Nguyệt Minh',
      alignment: 'Trung lập',
      leaderName: 'Nguyệt Vô Ngân',
      level: 4,
      reputation: 460,
      resources: 5400,
      manpower: 76,
      power: 0,
      territories: ['phuong_thi'],
      diplomacy: {
        thanh_van: 'neutral',
        lam_gia: 'neutral',
        u_minh_giao: 'neutral',
      },
      description: 'Minh hội nắm giữ phường thị và đấu giá hội, không màng chính tà, chỉ trọng lợi ích.',
    },
    {
      id: 'u_minh_giao',
      name: 'U Minh Giáo',
      alignment: 'Ma đạo',
      leaderName: 'Hắc Uyên Ma Tôn',
      level: 4,
      reputation: 380,
      resources: 3900,
      manpower: 84,
      power: 0,
      territories: ['cam_dia', 'u_minh_lam'],
      diplomacy: {
        thanh_van: 'hostile',
        lam_gia: 'hostile',
        huyet_nguyet: 'neutral',
      },
      description: 'Ma giáo ẩn sâu tại cấm địa và rừng sâu, tôn sùng kẻ mạnh và thường xuyên quấy phá linh mạch.',
    },
  ];
  const record: Record<string, FactionState> = {};
  for (const f of list) {
    record[f.id] = recomputeFactionPower(f);
  }
  return record;
}

