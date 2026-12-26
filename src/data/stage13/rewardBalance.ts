// ============================================================================
// STAGE 13 – EVENT REWARD SCALING, REALM GATING & ANTI-EXPLOIT (PURE DATA)
// Zero engine/component imports (strict SR01b layer boundary compliance).
// ============================================================================

import type { ItemDef, PlayerState, RandomEventDef } from '../../types/game';
import type { GradeTier } from '../tierSystem';

const GRADE_ORDER: Record<GradeTier, number> = {
  pham: 0,
  hoang: 1,
  huyen: 2,
  dia: 3,
  thien: 4,
  thanh: 5,
  than: 6,
  tien: 7,
};

/**
 * Maximum normal item grade allowed in ordinary events/auctions by player major realm.
 * Guarantees Luyện Khí (0) CANNOT receive Địa/Thiên/Thánh/Thần/Tiên gear or manuals.
 */
export const MAX_NORMAL_REWARD_GRADE_BY_REALM: readonly GradeTier[] = [
  'hoang', // 0: Luyện Khí -> max Hoàng
  'huyen', // 1: Trúc Cơ   -> max Huyền
  'huyen', // 2: Kim Đan   -> max Huyền
  'dia',   // 3: Nguyên Anh -> max Địa
  'dia',   // 4: Hóa Thần  -> max Địa
  'thien', // 5: Luyện Hư  -> max Thiên
  'thanh', // 6: Hợp Thể   -> max Thánh
  'than',  // 7: Đại Thừa  -> max Thần
  'tien',  // 8: Độ Kiếp   -> max Tiên
  'tien',  // 9: Đăng Tiên -> max Tiên
];

export const MAX_NORMAL_REWARD_MINREALM_DELTA = 1;

export interface EventRewardScaleParams {
  majorRealm: number;
  subStage: number;
  regionDanger: number;
  eventDifficulty?: 'low' | 'normal' | 'high' | 'extreme';
  rarityMult?: number;
}

/**
 * Deterministic bounded reward scaler across major realm, sub-realm, region danger,
 * event difficulty, and rarity.
 */
export function computeScaledEventReward(
  baseValue: number,
  params: EventRewardScaleParams
): number {
  const r = Math.max(0, Math.min(9, params.majorRealm));
  const st = Math.max(1, Math.min(9, params.subStage));
  const danger = Math.max(1, Math.min(10, params.regionDanger));
  const diffMult =
    params.eventDifficulty === 'extreme'
      ? 1.55
      : params.eventDifficulty === 'high'
        ? 1.28
        : params.eventDifficulty === 'low'
          ? 0.8
          : 1.0;
  const rareMult = Math.max(0.7, Math.min(2.0, params.rarityMult ?? 1.0));
  const realmScale = 1 + r * 0.58 + (st - 1) * 0.045;
  const dangerScale = 0.88 + danger * 0.08;
  return Math.max(1, Math.round(baseValue * realmScale * dangerScale * diffMult * rareMult));
}

/**
 * Strict realm/grade gate blocking out-of-tier rewards in ordinary events & auctions.
 * Allows rare lore-justified inheritance relics ONLY when explicitly requested AND
 * non-immediately-equippable (fragment / remnant / special relic).
 */
export function isItemRewardAllowedForRealm(
  item: ItemDef | undefined,
  playerRealm: number,
  opts?: { allowLockedRelic?: boolean; excludeSectExclusive?: boolean }
): boolean {
  if (!item) return false;
  if (opts?.excludeSectExclusive !== false && item.isSectExclusive) return false;
  if (item.isQuestItem) return false;
  const r = Math.max(0, Math.min(9, playerRealm));
  const maxGrade = MAX_NORMAL_REWARD_GRADE_BY_REALM[r] ?? 'hoang';
  const itemGrade: GradeTier = (item.gradeTier ?? item.grade ?? 'pham') as GradeTier;
  const itemOrder = GRADE_ORDER[itemGrade] ?? 0;
  const maxOrder = GRADE_ORDER[maxGrade] ?? 1;
  const itemMinRealm = item.minRealm ?? 0;

  if (opts?.allowLockedRelic) {
    const isLockedRelic =
      Boolean(item.isSpecialRelic) ||
      (item.completeness !== undefined && item.completeness !== 'complete');
    if (isLockedRelic) {
      return itemMinRealm <= r + 3;
    }
  }

  if (itemOrder > maxOrder) return false;
  if (itemMinRealm > r + MAX_NORMAL_REWARD_MINREALM_DELTA) return false;
  return true;
}

/**
 * Anti-exploit per-day cap for random events at the same location / event ID.
 */
export const EVENT_DAILY_LIMIT_BY_CATEGORY: Record<string, number> = {
  dau_gia: 1,
  di_tich: 1,
  thien_tai: 1,
  bi_canh: 1,
  dai_chien: 1,
  tu_si: 2,
  linh_duoc: 2,
  yeu_thu: 3,
  dong_phu: 1,
};

export function canClaimEventRewardToday(
  player: Pick<PlayerState, 'eventRewardHistory'>,
  eventId: string,
  category: string,
  worldDay: number
): { ok: boolean; reason?: string; claimsToday: number; limit: number } {
  const limit = EVENT_DAILY_LIMIT_BY_CATEGORY[category] ?? 2;
  const rec = player.eventRewardHistory?.[eventId];
  if (!rec || rec.lastDay !== worldDay) {
    return { ok: true, claimsToday: 0, limit };
  }
  if (rec.claimsToday >= limit) {
    return {
      ok: false,
      reason: `Sự kiện này đã đạt giới hạn nhận thưởng hôm nay (${rec.claimsToday}/${limit}).`,
      claimsToday: rec.claimsToday,
      limit,
    };
  }
  return { ok: true, claimsToday: rec.claimsToday, limit };
}

export function stampEventRewardClaim(
  history: PlayerState['eventRewardHistory'],
  eventId: string,
  worldDay: number
): NonNullable<PlayerState['eventRewardHistory']> {
  const prev = history?.[eventId];
  const sameDay = prev?.lastDay === worldDay;
  return {
    ...(history ?? {}),
    [eventId]: {
      lastDay: worldDay,
      claimsToday: sameDay ? (prev?.claimsToday ?? 0) + 1 : 1,
      totalClaims: (prev?.totalClaims ?? 0) + 1,
    },
  };
}

/**
 * Deterministic PRNG selector keyed by world day + location + event count so
 * players cannot exploit save/load/day-reset loops with Math.random().
 */
export function deterministicEventIndex(seedKey: string, length: number): number {
  if (length <= 0) return 0;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedKey.length; i += 1) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0) % length;
}

export function pickDeterministicEvent(
  pool: RandomEventDef[],
  worldDay: number,
  locationId: string,
  completedCount: number
): RandomEventDef | undefined {
  if (pool.length === 0) return undefined;
  const idx = deterministicEventIndex(`${worldDay}|${locationId}|${completedCount}`, pool.length);
  return pool[idx];
}
