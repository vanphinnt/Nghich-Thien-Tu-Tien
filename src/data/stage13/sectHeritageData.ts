// ============================================================================
// STAGE 13 – SECT 3-PILLAR & 3-VOLUME CHARACTERISTIC TECHNIQUE SYSTEM (PURE DATA)
// Zero engine/component imports (strict SR01b layer boundary compliance).
//
// Every true sect (75 sects) possesses EXACTLY 3 pillars:
//   1. Trấn phái tu luyện: `sect_ex_${id}_tam_phap`
//   2. Trấn phái chiến đấu: `sect_ex_${id}_tuyet_ky`
//   3. Công pháp đặc trưng chia 3 quyển (Hạ / Trung / Thượng):
//      - Single canonical base technique ID: `sect_sig_${id}`
//      - All 3 volumes share the SAME base ID, element, nature, and comprehension progress!
//      - Flexible realm-splitting algorithm guarantees 3 non-empty, strictly ascending ranges.
//      - Distinct access gates per volume; NEVER sold all together in ordinary markets.
// ============================================================================

import type {
  ElementType,
  ItemDef,
  Rarity,
  SectDef,
  TechniqueDef,
} from '../../types/game';
import type { GradeTier, SubGrade } from '../tierSystem';
import { GRADE_TIER_META } from '../tierSystem';

export type HeritageVolumeKey = 'ha' | 'trung' | 'thuong';
export const HERITAGE_VOLUME_ORDER: readonly HeritageVolumeKey[] = ['ha', 'trung', 'thuong'];

export interface HeritageVolumeSpec {
  volumeKey: HeritageVolumeKey;
  label: string;
  realmFrom: number;
  stageFrom: number;
  realmTo: number;
  stageTo: number;
  rangeLabel: string;
  requiredSectRank: number;
  requiredContrib: number;
  sources: string[];
  requirementText: string;
}

export interface SectHeritageProfile {
  sectId: string;
  sectName: string;
  pillar1CultivationId: string;
  pillar2CombatId: string;
  characteristicBaseTechId: string;
  characteristicName: string;
  element: ElementType;
  minRealm: number;
  maxRealm: number;
  volumes: [HeritageVolumeSpec, HeritageVolumeSpec, HeritageVolumeSpec];
}

const REALM_SHORT_NAMES = [
  'Luyện Khí',
  'Trúc Cơ',
  'Kim Đan',
  'Nguyên Anh',
  'Hóa Thần',
  'Luyện Hư',
  'Hợp Thể',
  'Đại Thừa',
  'Độ Kiếp',
  'Đăng Tiên',
];

function formatRealmStage(r: number, st: number): string {
  return `${REALM_SHORT_NAMES[r] ?? `CG ${r}`} T${st}`;
}

/**
 * Flexible realm-splitting algorithm mapping ANY `[minRealm..maxRealm]` interval
 * into 3 contiguous, non-empty, strictly ascending volume ranges.
 * Works cleanly for spans of 1 realm (e.g. Kim Đan only), 2 realms, 3+ realms, up to 0..9!
 */
export function splitRealmRangeIntoThreeVolumes(
  minRealm: number,
  maxRealm: number
): [
  { realmFrom: number; stageFrom: number; realmTo: number; stageTo: number; rangeLabel: string },
  { realmFrom: number; stageFrom: number; realmTo: number; stageTo: number; rangeLabel: string },
  { realmFrom: number; stageFrom: number; realmTo: number; stageTo: number; rangeLabel: string },
] {
  const lo = Math.max(0, Math.min(9, Math.round(minRealm)));
  const hi = Math.max(lo, Math.min(9, Math.round(maxRealm)));
  const totalSlots = (hi - lo + 1) * 9;
  const startSlot = lo * 9; // 0-indexed slot within 0..89

  const lenA = Math.max(1, Math.floor(totalSlots / 3));
  const lenB = Math.max(1, Math.floor((totalSlots - lenA) / 2));

  const aStart = startSlot;
  const aEnd = aStart + lenA - 1;
  const bStart = aEnd + 1;
  const bEnd = bStart + lenB - 1;
  const cStart = bEnd + 1;
  const cEnd = startSlot + totalSlots - 1;

  const toRS = (slot: number) => ({
    r: Math.floor(slot / 9),
    st: (slot % 9) + 1,
  });

  const make = (s: number, e: number) => {
    const a = toRS(s);
    const b = toRS(e);
    return {
      realmFrom: a.r,
      stageFrom: a.st,
      realmTo: b.r,
      stageTo: b.st,
      rangeLabel: `${formatRealmStage(a.r, a.st)} – ${formatRealmStage(b.r, b.st)}`,
    };
  };

  return [make(aStart, aEnd), make(bStart, bEnd), make(cStart, cEnd)];
}

export function getSectCharacteristicTechId(sectId: string): string {
  return `sect_sig_${sectId}`;
}

export function getCharacteristicVolumeManualId(baseTechId: string, vol: HeritageVolumeKey): string {
  return `sach_${baseTechId}_${vol}`;
}

function resolveHeritageElement(sect: SectDef): ElementType {
  const nameLower = sect.name.toLowerCase();
  if (nameLower.includes('băng') || nameLower.includes('tuyết') || nameLower.includes('hàn')) return 'Băng';
  if (nameLower.includes('lôi') || nameLower.includes('điện')) return 'Lôi';
  if (nameLower.includes('hỏa') || nameLower.includes('viêm') || nameLower.includes('đan')) return 'Hỏa';
  if (nameLower.includes('thủy') || nameLower.includes('hải') || nameLower.includes('bích')) return 'Thủy';
  if (nameLower.includes('mộc') || nameLower.includes('trúc') || nameLower.includes('thảo')) return 'Mộc';
  if (nameLower.includes('ma') || nameLower.includes('u ảnh') || nameLower.includes('độc') || nameLower.includes('huyết') || nameLower.includes('cốt')) return 'Ám';
  if (nameLower.includes('phong')) return 'Phong';
  if (nameLower.includes('quang') || nameLower.includes('tinh')) return 'Quang';
  if (nameLower.includes('kiếm') || nameLower.includes('thiết') || nameLower.includes('kim')) return 'Kim';
  return 'Thổ';
}

function gradeForSectMaxRealm(maxR: number): { gradeTier: GradeTier; grade: TechniqueDef['grade']; rarity: Rarity; subGrade: SubGrade } {
  if (maxR <= 1) return { gradeTier: 'hoang', grade: 'hoang', rarity: 'Hoàng', subGrade: 'trung' };
  if (maxR <= 2) return { gradeTier: 'hoang', grade: 'hoang', rarity: 'Hoàng', subGrade: 'thuong' };
  if (maxR <= 4) return { gradeTier: 'huyen', grade: 'huyen', rarity: 'Huyền', subGrade: 'thuong' };
  if (maxR <= 6) return { gradeTier: 'dia', grade: 'dia', rarity: 'Địa', subGrade: 'thuong' };
  if (maxR <= 8) return { gradeTier: 'thien', grade: 'thien', rarity: 'Thiên', subGrade: 'thuong' };
  return { gradeTier: 'tien', grade: 'tien', rarity: 'Tiên', subGrade: 'ha' };
}

export function buildSectHeritageRegistry(sects: SectDef[]): {
  profiles: SectHeritageProfile[];
  profileBySectId: Record<string, SectHeritageProfile>;
  profileByBaseTechId: Record<string, SectHeritageProfile>;
  baseTechniques: TechniqueDef[];
  volumeManualItems: ItemDef[];
} {
  const profiles: SectHeritageProfile[] = [];
  const profileBySectId: Record<string, SectHeritageProfile> = {};
  const profileByBaseTechId: Record<string, SectHeritageProfile> = {};
  const baseTechniques: TechniqueDef[] = [];
  const volumeManualItems: ItemDef[] = [];

  for (const s of sects) {
    if (s.isNonSectFaction) continue;
    const minRealm = Math.max(0, Math.min(8, s.joinMinRealm ?? 0));
    const maxRealm = Math.max(minRealm, Math.min(9, s.leaderRealm ?? 2));
    const el = resolveHeritageElement(s);
    const g = gradeForSectMaxRealm(maxRealm);
    const baseTechId = getSectCharacteristicTechId(s.id);
    const archLabel = s.archetype ?? 'Truyền thừa';
    const charName = `${s.name} · ${archLabel} Chân Truyền`;

    const splits = splitRealmRangeIntoThreeVolumes(minRealm, maxRealm);
    const contribBase = s.tier === 'dai_tong' ? 240 : s.tier === 'trung_tong' ? 180 : 120;
    const ranks = s.ranks ?? ['Tạp dịch', 'Ngoại môn', 'Nội môn', 'Chân truyền', 'Trưởng lão'];

    const volumes: [HeritageVolumeSpec, HeritageVolumeSpec, HeritageVolumeSpec] = [
      {
        volumeKey: 'ha',
        label: 'Hạ quyển',
        ...splits[0],
        requiredSectRank: 0,
        requiredContrib: contribBase,
        sources: [`Tàng Kinh Các · ${s.name} (Nhập môn / Ngoại môn)`],
        requirementText: `Gia nhập ${s.name} (${ranks[0] ?? 'Tạp dịch'}+) · ${contribBase} cống hiến.`,
      },
      {
        volumeKey: 'trung',
        label: 'Trung quyển',
        ...splits[1],
        requiredSectRank: Math.min(ranks.length - 1, 2),
        requiredContrib: contribBase * 2,
        sources: [`Nội khố truyền thừa · ${s.name}`, `Khảo hạch Nội môn / Chân truyền · ${s.name}`],
        requirementText: `Đạt ${ranks[Math.min(ranks.length - 1, 2)] ?? 'Nội môn'} tại ${s.name} · ${contribBase * 2} cống hiến (cần có Hạ quyển).`,
      },
      {
        volumeKey: 'thuong',
        label: 'Thượng quyển',
        ...splits[2],
        requiredSectRank: Math.min(ranks.length - 1, s.tier === 'dai_tong' ? 4 : 3),
        requiredContrib: contribBase * 4,
        sources: [`Mật tàng Tổ sư · ${s.name}`, `Truyền thừa Trưởng lão / Bí cảnh tông môn`],
        requirementText: `Đạt ${ranks[Math.min(ranks.length - 1, s.tier === 'dai_tong' ? 4 : 3)] ?? 'Chân truyền'} tại ${s.name} · ${contribBase * 4} cống hiến (cần có Trung quyển).`,
      },
    ];

    const profile: SectHeritageProfile = {
      sectId: s.id,
      sectName: s.name,
      pillar1CultivationId: `sect_ex_${s.id}_tam_phap`,
      pillar2CombatId: `sect_ex_${s.id}_tuyet_ky`,
      characteristicBaseTechId: baseTechId,
      characteristicName: charName,
      element: el,
      minRealm,
      maxRealm,
      volumes,
    };

    profiles.push(profile);
    profileBySectId[s.id] = profile;
    profileByBaseTechId[baseTechId] = profile;

    const categoryTag: TechniqueDef['categoryTag'] =
      archLabel.includes('Kiếm')
        ? 'kiem_quyet'
        : archLabel.includes('Thể')
          ? 'luyen_the'
          : archLabel.includes('Đan')
            ? 'dan_dao'
            : archLabel.includes('Trận')
              ? 'tran_dao'
              : archLabel.includes('Ngự thú')
                ? 'ngu_thu'
                : archLabel.includes('Phù')
                  ? 'than_phap'
                  : 'chien_dau';

    const baseTech: TechniqueDef = {
      id: baseTechId,
      name: charName,
      element: el,
      rarity: g.rarity,
      grade: g.grade,
      quality: g.subGrade === 'thuong' ? 'high' : 'mid',
      gradeTier: g.gradeTier,
      subGrade: g.subGrade,
      description: `Công pháp đặc trưng 3 quyển (Hạ – Trung – Thượng) của ${s.name}. Ba quyển chung một ID nền, chung thuộc tính hệ ${el} và giữ nguyên 100% tiến độ lĩnh ngộ khi nối tiếp lên quyển cao hơn.`,
      cultivationMult: 1.5,
      atkBonus: 20,
      defBonus: 16,
      mpBonus: 36,
      minRealm,
      maxCultivationRealmIndex: maxRealm,
      maxCultivationSublevel: 9,
      role: 'phu_tu',
      categoryTag,
      techniqueKind: 'combat',
      inheritanceTier: s.tier === 'dai_tong' ? 'co_truyen_thua' : s.tier === 'trung_tong' ? 'cao_cap' : 'tinh_anh',
      isSectExclusive: true,
      exclusiveSectId: s.id,
      exclusiveSectName: s.name,
      requiredSectRank: 0,
      isCharacteristicHeritage: true,
      heritageVolumeCount: 3,
      originContinentId: s.continentId,
      originDescription: `Công pháp đặc trưng 3 quyển độc quyền của ${s.name}.`,
      worldSources: volumes.flatMap((v) => v.sources),
      skills: [
        {
          id: `${baseTechId}_sk1`,
          name: `${s.name} Đặc Trưng Ấn`,
          type: 'elemental',
          element: el,
          mpCost: 24 + minRealm * 8,
          powerMult: 1.9 + minRealm * 0.2,
          cooldown: 2,
          description: `Chiêu thức nền tảng của ${charName}, tăng tiến xuyên suốt Hạ – Trung – Thượng quyển.`,
        },
        {
          id: `${baseTechId}_sk2`,
          name: `${s.name} Chân Truyền Quyết`,
          type: 'execute',
          element: el,
          mpCost: 38 + minRealm * 10,
          powerMult: 2.5 + minRealm * 0.24,
          cooldown: 3,
          description: `Chiêu thức đỉnh cao khai phóng trọn vẹn khi dung hợp đủ 3 quyển Hạ – Trung – Thượng.`,
        },
      ],
    };

    baseTechniques.push(baseTech);

    // Build 3 manual items pointing to the SAME baseTechId (distinct volume gates, NOT sold in public markets)
    for (const vol of volumes) {
      const mPrice = Math.max(120, Math.round(vol.requiredContrib * 1.4));
      volumeManualItems.push({
        id: getCharacteristicVolumeManualId(baseTechId, vol.volumeKey),
        name: `${charName} (${vol.label})`,
        category: 'cong_phap',
        rarity: g.rarity,
        grade: g.grade,
        quality: g.subGrade === 'thuong' ? 'high' : 'mid',
        gradeTier: g.gradeTier,
        subGrade: g.subGrade,
        price: mPrice,
        basePrice: mPrice,
        element: el,
        minRealm: vol.realmFrom,
        effectiveMaxRealm: vol.realmTo,
        tradable: false,
        craftable: false,
        upgradable: false,
        isQuestItem: false,
        isSectExclusive: true,
        exclusiveSectId: s.id,
        exclusiveSectName: s.name,
        requiredSectRank: vol.requiredSectRank,
        description: `[${vol.label} · ${vol.rangeLabel}] Bản ${vol.label} của ${charName} (${GRADE_TIER_META[g.gradeTier].label}). Dùng chung ID nền & bảo toàn 100% tiến độ lĩnh ngộ khi học nối tiếp! Không bày bán tại phường thị thường.`,
        acquisitionSources: vol.sources,
        consumable: { teachTechniqueId: baseTechId },
      });
    }
  }

  return { profiles, profileBySectId, profileByBaseTechId, baseTechniques, volumeManualItems };
}

export function getVolumeForRealmStage(
  profile: SectHeritageProfile,
  realmIndex: number,
  stage: number
): HeritageVolumeSpec {
  const curSlot = realmIndex * 9 + Math.max(0, Math.min(8, stage - 1));
  for (const v of profile.volumes) {
    const endSlot = v.realmTo * 9 + (v.stageTo - 1);
    if (curSlot <= endSlot) return v;
  }
  return profile.volumes[2];
}
