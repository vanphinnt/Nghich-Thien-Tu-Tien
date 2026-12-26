// ============================================================================
// THIÊN ĐẠO V1.1 – SUPPLY CEILING & SPECIAL SOURCE POLICIES
// Pure policy helpers reusing canonical worldProgressionConfig, tierSystem,
// TECHNIQUE_MAP, and SECT_HERITAGE_BY_TECH_ID. Zero duplicated formulas.
// ============================================================================

import { LOCATION_MAP, SECT_HERITAGE_BY_TECH_ID, SECT_MAP, TECHNIQUE_MAP } from '../../../data/gameData';
import { inferMaxCultivationRealmIndex } from '../../../data/items/techniqueMetaConfig';
import { getRequiredRealmForItem } from '../../../data/tierSystem';
import { isItemSectExclusive } from '../../../data/wcbr/worldCultivationBalanceData';
import {
  getContinentProgression,
  getMaxShopRealmForLocation,
} from '../../../data/worldProgressionConfig';
import { detectHeritageVolumeFromManual } from '../../../modules/items/predicates';
import type { ItemDef, LocationDef, SectDef } from '../../../types/game';
import type { GovernanceContext } from '../types';
import { isMerchantGuildSource, isSpecialInheritanceSource } from './supplyContext';

export const VAN_BAO_SECRET_STOCK_MIN_RANK = 2;
export const VAN_BAO_SECRET_STOCK_CEILING_BONUS = 1;

/**
 * Returns the canonical realm ceiling delta for an explicit SectDef.tier.
 * - dai_tong: +1 above continent ceiling
 * - trung_tong: 0 (equal to continent ceiling)
 * - tieu_tong: -1 below continent ceiling
 * - missing/unknown: null (never inferred from sect name/reputation)
 */
export function getSectTierRealmDelta(sectTier?: string): number | null {
  if (sectTier === 'dai_tong') return 1;
  if (sectTier === 'trung_tong') return 0;
  if (sectTier === 'tieu_tong') return -1;
  return null;
}

export function resolveSectTierRealmCeiling(
  sect?: SectDef,
  explicitContinentId?: string,
  explicitSectTier?: string
): { continentCeiling: number; tierDelta: number | null; effectiveCeiling: number | null } {
  const contId = explicitContinentId ?? sect?.continentId;
  const continentCeiling = getContinentProgression(contId).maxShopItemRealm;
  const tier = explicitSectTier ?? sect?.tier;
  const tierDelta = getSectTierRealmDelta(tier);
  if (tierDelta === null) {
    return { continentCeiling, tierDelta: null, effectiveCeiling: null };
  }
  return {
    continentCeiling,
    tierDelta,
    effectiveCeiling: Math.max(0, Math.min(9, continentCeiling + tierDelta)),
  };
}

/**
 * Computes canonical effectiveMaxRealm for a technique manual from the single
 * source of truth (TECHNIQUE_MAP + SECT_HERITAGE_BY_TECH_ID).
 * Never creates a second formula.
 */
export function resolveCanonicalManualMaxRealm(item: ItemDef): {
  maxRealm: number | null;
  volumeKey: string | null;
  techId: string | null;
} {
  if (item.category !== 'cong_phap') {
    return { maxRealm: null, volumeKey: null, techId: null };
  }
  const techId = item.consumable?.teachTechniqueId ?? null;
  if (!techId) {
    return {
      maxRealm: typeof item.effectiveMaxRealm === 'number' ? item.effectiveMaxRealm : null,
      volumeKey: null,
      techId: null,
    };
  }
  const tech = TECHNIQUE_MAP[techId];
  if (!tech) {
    return {
      maxRealm: typeof item.effectiveMaxRealm === 'number' ? item.effectiveMaxRealm : null,
      volumeKey: null,
      techId,
    };
  }
  const heritage = SECT_HERITAGE_BY_TECH_ID[techId];
  if (heritage) {
    const volKey = detectHeritageVolumeFromManual(item, techId);
    const volSpec = volKey ? heritage.volumes.find((v) => v.volumeKey === volKey) : undefined;
    if (volSpec) {
      return { maxRealm: volSpec.realmTo, volumeKey: volKey, techId };
    }
  }
  const techMax = tech.maxCultivationRealmIndex ?? inferMaxCultivationRealmIndex(tech);
  return {
    maxRealm: typeof item.effectiveMaxRealm === 'number' ? Math.max(item.effectiveMaxRealm, techMax) : techMax,
    volumeKey: null,
    techId,
  };
}

/**
 * Evaluates whether a manual's maxCultivationRealmIndex / effectiveMaxRealm
 * respects the given regional/supply ceiling (NEVER relies only on minRealm!).
 */
export function checkManualMaxRealmAgainstCeiling(
  item: ItemDef,
  ceilingRealm: number
): {
  ok: boolean;
  effectiveMaxRealm: number | null;
  requiredRealm: number;
  volumeKey: string | null;
} {
  const requiredRealm = getRequiredRealmForItem(item);
  const { maxRealm, volumeKey } = resolveCanonicalManualMaxRealm(item);
  if (maxRealm === null) {
    return { ok: requiredRealm <= ceilingRealm, effectiveMaxRealm: null, requiredRealm, volumeKey };
  }
  return {
    ok: maxRealm <= ceilingRealm,
    effectiveMaxRealm: maxRealm,
    requiredRealm,
    volumeKey,
  };
}

/**
 * Resolves the supply ceiling strictly from world/location/sect/guild data.
 * NEVER uses playerRealmIndex as the stock ceiling.
 */
export function resolveEffectiveSupplyRealmCeiling(
  context: GovernanceContext,
  opts?: { location?: LocationDef; sect?: SectDef }
): number | null {
  if (typeof context.metadata?.realmCeiling === 'number' && Number.isFinite(context.metadata.realmCeiling)) {
    return Math.max(0, Math.min(9, Math.trunc(context.metadata.realmCeiling)));
  }

  const loc = opts?.location ?? (context.locationId ? LOCATION_MAP[context.locationId] : undefined);
  const sect = opts?.sect ?? (context.sectId ? SECT_MAP[context.sectId] : undefined);

  if (context.sourceType === 'ordinary_shop' || context.sourceType === 'city_shop') {
    if (loc) return getMaxShopRealmForLocation(loc);
    if (context.continentId) return getContinentProgression(context.continentId).maxShopItemRealm;
    return null;
  }

  if (context.sourceType === 'sect_treasury' || context.sourceType === 'sect_shop') {
    const resolved = resolveSectTierRealmCeiling(sect, context.continentId, context.sectTier);
    return resolved.effectiveCeiling;
  }

  if (isMerchantGuildSource(context.sourceType)) {
    if (!context.continentId) return null;
    const baseCap = getContinentProgression(context.continentId).maxShopItemRealm;
    const isSecretStock = Boolean(context.metadata?.isSecretStock);
    return isSecretStock ? Math.min(9, baseCap + VAN_BAO_SECRET_STOCK_CEILING_BONUS) : baseCap;
  }

  if (context.sourceType === 'inn_shop') {
    if (loc) return getMaxShopRealmForLocation(loc);
    if (context.continentId) return getContinentProgression(context.continentId).maxShopItemRealm;
    return null;
  }

  return null;
}

export interface MerchantGuildPolicyEvaluation {
  ok: boolean;
  reason?: string;
  ceilingRealm: number;
  requiredRealm: number;
  effectiveMaxRealm: number | null;
  isSecretStock: boolean;
  policyId: string;
}

/**
 * Bounded policy for Merchant Guilds (Vạn Bảo Thương Minh).
 * - Never sells sect-exclusive items.
 * - Normal stock respects origin continent maxShopItemRealm.
 * - Secret vault stock (isSecretStock: true) requires minOrgRank >= 2 and may
 *   exceed origin continent ceiling by at most +1 (capped at 9), with explicit provenance.
 */
export function evaluateMerchantGuildItemPolicy(
  item: ItemDef,
  context: GovernanceContext
): MerchantGuildPolicyEvaluation {
  const isSecretStock = Boolean(context.metadata?.isSecretStock);
  const minOrgRank = typeof context.metadata?.minOrgRank === 'number' ? context.metadata.minOrgRank : 0;
  const contProg = getContinentProgression(context.continentId);
  const baseCap = contProg.maxShopItemRealm;
  const ceilingRealm = isSecretStock ? Math.min(9, baseCap + VAN_BAO_SECRET_STOCK_CEILING_BONUS) : baseCap;
  const requiredRealm = getRequiredRealmForItem(item);
  const manualCheck =
    item.category === 'cong_phap'
      ? checkManualMaxRealmAgainstCeiling(item, ceilingRealm)
      : { ok: true, effectiveMaxRealm: null, requiredRealm, volumeKey: null };

  if (isItemSectExclusive(item)) {
    return {
      ok: false,
      reason: `Thương hội không được phép kinh doanh vật phẩm độc quyền tông môn "${item.id}".`,
      ceilingRealm,
      requiredRealm,
      effectiveMaxRealm: manualCheck.effectiveMaxRealm,
      isSecretStock,
      policyId: 'merchant_guild.no_sect_exclusive',
    };
  }

  if (isSecretStock && minOrgRank < VAN_BAO_SECRET_STOCK_MIN_RANK) {
    return {
      ok: false,
      reason: `Hàng mật khố thương hội "${item.id}" yêu cầu minOrgRank >= ${VAN_BAO_SECRET_STOCK_MIN_RANK} (hiện tại ${minOrgRank}).`,
      ceilingRealm,
      requiredRealm,
      effectiveMaxRealm: manualCheck.effectiveMaxRealm,
      isSecretStock,
      policyId: 'merchant_guild.secret_vault_rank_required',
    };
  }

  if (requiredRealm > ceilingRealm) {
    return {
      ok: false,
      reason: `Vật phẩm thương hội "${item.id}" (CG ${requiredRealm}) vượt trần chính sách ${isSecretStock ? 'mật khố' : 'phổ thông'} (CG ${ceilingRealm}).`,
      ceilingRealm,
      requiredRealm,
      effectiveMaxRealm: manualCheck.effectiveMaxRealm,
      isSecretStock,
      policyId: isSecretStock ? 'merchant_guild.secret_vault_ceiling' : 'merchant_guild.standard_ceiling',
    };
  }

  if (!manualCheck.ok && manualCheck.effectiveMaxRealm !== null) {
    return {
      ok: false,
      reason: `Bí tịch thương hội "${item.id}" có effectiveMaxRealm=${manualCheck.effectiveMaxRealm} vượt trần ${ceilingRealm} (${contProg.id}${isSecretStock ? ' +1 mật khố' : ''}).`,
      ceilingRealm,
      requiredRealm,
      effectiveMaxRealm: manualCheck.effectiveMaxRealm,
      isSecretStock,
      policyId: isSecretStock ? 'merchant_guild.secret_vault_manual_max_realm' : 'merchant_guild.standard_manual_max_realm',
    };
  }

  return {
    ok: true,
    ceilingRealm,
    requiredRealm,
    effectiveMaxRealm: manualCheck.effectiveMaxRealm,
    isSecretStock,
    policyId: isSecretStock ? 'merchant_guild.secret_vault_allowed' : 'merchant_guild.standard_allowed',
  };
}

export function canSpecialSourceExceedOrdinaryCeiling(context: GovernanceContext): {
  allowed: boolean;
  reason?: string;
} {
  if (!isSpecialInheritanceSource(context.sourceType)) {
    return { allowed: false, reason: `Nguồn "${context.sourceType ?? 'unknown'}" không phải truyền thừa đặc biệt.` };
  }
  if (!context.sourceId) {
    return { allowed: false, reason: 'Thiếu sourceId cho nguồn truyền thừa đặc biệt.' };
  }
  const genReason = context.metadata?.generationReason;
  if (typeof genReason !== 'string' || genReason.trim().length === 0) {
    return { allowed: false, reason: 'Thiếu generationReason cho vật phẩm vượt trần từ nguồn đặc biệt.' };
  }
  return { allowed: true, reason: genReason };
}
