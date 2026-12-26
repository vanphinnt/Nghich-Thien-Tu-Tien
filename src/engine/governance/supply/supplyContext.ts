// ============================================================================
// THIÊN ĐẠO V1.1 – CANONICAL SUPPLY CONTEXT
// Normalizes supply context for every generation/commit source without guessing
// missing critical data. Missing required context yields structured findings.
// ============================================================================

import { LOCATION_MAP, SECT_MAP } from '../../../data/gameData';
import type { HeritageVolumeKey } from '../../../data/stage13/sectHeritageData';
import type { GovernanceContext } from '../types';

export type CanonicalSupplySourceType =
  | 'ordinary_shop'
  | 'city_shop'
  | 'sect_treasury'
  | 'sect_shop'
  | 'merchant_guild'
  | 'van_bao_thuong_minh'
  | 'inn_shop'
  | 'npc_inventory'
  | 'npc_trade'
  | 'quest_reward'
  | 'boss_drop'
  | 'roaming_boss'
  | 'random_drop'
  | 'rare_event'
  | 'story_quest'
  | 'secret_realm'
  | 'ancient_ruin'
  | 'independent_inheritance'
  | 'auction'
  | 'crafting'
  | 'synthesis'
  | 'cave_garden'
  | 'disciple_task'
  | 'equipment_unsocket'
  | 'starter_origin'
  | 'starter_grant'
  | 'narrative_dialogue'
  | 'legacy_save_v5';

export interface SupplyContext extends GovernanceContext {
  sourceType: string;
  sourceId?: string;
  continentId?: string;
  regionId?: string;
  locationId?: string;
  shopTier?: string;
  factionId?: string;
  sectId?: string;
  sectTier?: string;
  realmCeiling?: number;
  playerId?: string;
  playerRealmIndex?: number;
  worldDay?: number;
  generationReason?: string;
  heritageVolume?: HeritageVolumeKey;
  isSecretStock?: boolean;
  minOrgRank?: number;
}

const SPECIAL_INHERITANCE_SOURCES: ReadonlySet<string> = new Set([
  'secret_realm',
  'ancient_ruin',
  'boss_drop',
  'roaming_boss',
  'story_quest',
  'rare_event',
  'independent_inheritance',
]);

const MERCHANT_GUILD_SOURCES: ReadonlySet<string> = new Set([
  'merchant_guild',
  'van_bao_thuong_minh',
]);

const ORDINARY_SHOP_SOURCES: ReadonlySet<string> = new Set([
  'ordinary_shop',
  'city_shop',
]);

const SECT_SUPPLY_SOURCES: ReadonlySet<string> = new Set([
  'sect_treasury',
  'sect_shop',
]);

export function isSpecialInheritanceSource(sourceType?: string): boolean {
  return Boolean(sourceType && SPECIAL_INHERITANCE_SOURCES.has(sourceType));
}

export function isMerchantGuildSource(sourceType?: string): boolean {
  return Boolean(sourceType && MERCHANT_GUILD_SOURCES.has(sourceType));
}

export function isOrdinaryShopSource(sourceType?: string): boolean {
  return Boolean(sourceType && ORDINARY_SHOP_SOURCES.has(sourceType));
}

export function isSectSupplySource(sourceType?: string): boolean {
  return Boolean(sourceType && SECT_SUPPLY_SOURCES.has(sourceType));
}

/**
 * Enriches ONLY directly verifiable structural keys from canonical registries
 * (e.g. location.continentId when locationId is explicitly provided, or
 * sect.tier ONLY when explicitly defined on SectDef).
 * NEVER guesses missing sectTier from sect name/reputation.
 */
export function normalizeSupplyContext(raw: Partial<SupplyContext>): SupplyContext {
  const loc = raw.locationId ? LOCATION_MAP[raw.locationId] : undefined;
  const sect = raw.sectId ? SECT_MAP[raw.sectId] : undefined;

  const continentId =
    raw.continentId ??
    loc?.continentId ??
    sect?.continentId;

  const regionId =
    raw.regionId ??
    loc?.regionId ??
    sect?.regionId;

  const shopTier =
    raw.shopTier ??
    loc?.urbanTier ??
    (loc?.isMajorCity ? 'dai_thanh' : undefined);

  // Strictly read explicit sect.tier — NEVER infer from name/reputation
  const sectTier = raw.sectTier ?? sect?.tier;

  const baseMetadata: Record<string, unknown> = {
    ...(raw.metadata ?? {}),
  };
  if (raw.generationReason !== undefined) baseMetadata.generationReason = raw.generationReason;
  if (raw.heritageVolume !== undefined) baseMetadata.heritageVolume = raw.heritageVolume;
  if (raw.realmCeiling !== undefined) baseMetadata.realmCeiling = raw.realmCeiling;
  if (raw.isSecretStock !== undefined) baseMetadata.isSecretStock = raw.isSecretStock;
  if (raw.minOrgRank !== undefined) baseMetadata.minOrgRank = raw.minOrgRank;

  return {
    ...raw,
    sourceType: raw.sourceType ?? 'unknown_source',
    sourceId: raw.sourceId,
    continentId,
    regionId,
    locationId: raw.locationId,
    shopTier,
    factionId: raw.factionId ?? sect?.id,
    sectId: raw.sectId ?? sect?.id,
    sectTier,
    realmCeiling: raw.realmCeiling,
    worldDay: raw.worldDay,
    generationReason: raw.generationReason,
    heritageVolume: raw.heritageVolume,
    isSecretStock: raw.isSecretStock,
    minOrgRank: raw.minOrgRank,
    metadata: Object.keys(baseMetadata).length > 0 ? baseMetadata : undefined,
  };
}

/**
 * Returns missing required context field names for a given supply sourceType.
 * Never returns [] when critical source metadata is absent.
 */
export function getMissingSupplyContextFields(context: GovernanceContext): string[] {
  const missing: string[] = [];
  const src = context.sourceType;
  if (!src || src === 'unknown_source') {
    missing.push('sourceType');
    return missing;
  }
  if (!context.sourceId) {
    missing.push('sourceId');
  }

  if (isOrdinaryShopSource(src)) {
    if (!context.locationId) missing.push('locationId');
    if (!context.continentId) missing.push('continentId');
  } else if (isSectSupplySource(src)) {
    if (!context.sectId) missing.push('sectId');
    if (!context.sectTier) missing.push('sectTier');
    if (!context.continentId) missing.push('continentId');
  } else if (isMerchantGuildSource(src)) {
    if (!context.continentId) missing.push('continentId');
  } else if (src === 'inn_shop') {
    if (!context.locationId) missing.push('locationId');
    if (!context.continentId) missing.push('continentId');
  } else if (isSpecialInheritanceSource(src)) {
    const reason = context.metadata?.generationReason;
    if (typeof reason !== 'string' || reason.trim().length === 0) {
      missing.push('generationReason');
    }
  }

  return missing;
}
