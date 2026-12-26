// ============================================================================
// THIÊN ĐẠO V1.0 – CONTEXT NORMALIZER & CACHE KEY BUILDER
// Pure functions; never mutates incoming context or entity.
// ============================================================================

import { GOVERNANCE_DOMAIN_SET } from '../constants';
import type { GovernanceContext, GovernanceDomain } from '../types';

function cleanStr(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function cleanInt(v: unknown): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  return Math.trunc(v);
}

export function normalizeGovernanceContext(raw?: GovernanceContext): GovernanceContext {
  if (!raw) return {};

  const domains = Array.isArray(raw.domains)
    ? Array.from(new Set(raw.domains.filter((d): d is GovernanceDomain => GOVERNANCE_DOMAIN_SET.has(d))))
    : undefined;

  return {
    realmIndex: cleanInt(raw.realmIndex),
    subRealmIndex: cleanInt(raw.subRealmIndex),
    continentId: cleanStr(raw.continentId),
    regionId: cleanStr(raw.regionId),
    locationId: cleanStr(raw.locationId),
    sourceType: cleanStr(raw.sourceType),
    sourceId: cleanStr(raw.sourceId),
    factionId: cleanStr(raw.factionId),
    sectId: cleanStr(raw.sectId),
    sectTier: cleanStr(raw.sectTier),
    shopTier: cleanStr(raw.shopTier),
    playerId: cleanStr(raw.playerId),
    playerRealmIndex: cleanInt(raw.playerRealmIndex),
    worldDay: cleanInt(raw.worldDay),
    worldSeed: cleanInt(raw.worldSeed),
    operation: cleanStr(raw.operation),
    difficultyProfile: cleanStr(raw.difficultyProfile),
    targetType: raw.targetType,
    domains,
    entityType: cleanStr(raw.entityType),
    entityId: cleanStr(raw.entityId),
    isLegacyAsset: typeof raw.isLegacyAsset === 'boolean' ? raw.isLegacyAsset : undefined,
    allowQuarantine: typeof raw.allowQuarantine === 'boolean' ? raw.allowQuarantine : undefined,
    metadata: raw.metadata ? { ...raw.metadata } : undefined,
  };
}

export function getMissingRequiredContextFields(
  context: GovernanceContext,
  required?: Array<keyof GovernanceContext>
): Array<keyof GovernanceContext> {
  if (!required || required.length === 0) return [];
  const missing: Array<keyof GovernanceContext> = [];
  for (const key of required) {
    if (context[key] === undefined) {
      missing.push(key);
    }
  }
  return missing;
}

function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const keys = Object.keys(rec)
      .filter((k) => rec[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(rec[k])}`).join(',')}}`;
  }
  return JSON.stringify(String(value));
}

export function buildGovernanceCacheKey(
  entity: unknown,
  context: GovernanceContext,
  rulesetVersion: string,
  mode: string
): string {
  const ctxKey = stableStringify({
    realmIndex: context.realmIndex,
    subRealmIndex: context.subRealmIndex,
    continentId: context.continentId,
    regionId: context.regionId,
    locationId: context.locationId,
    sourceType: context.sourceType,
    sourceId: context.sourceId,
    factionId: context.factionId,
    sectId: context.sectId,
    sectTier: context.sectTier,
    shopTier: context.shopTier,
    playerId: context.playerId,
    playerRealmIndex: context.playerRealmIndex,
    worldDay: context.worldDay,
    worldSeed: context.worldSeed,
    operation: context.operation,
    difficultyProfile: context.difficultyProfile,
    targetType: context.targetType,
    domains: context.domains ? [...context.domains].sort() : undefined,
    entityType: context.entityType,
    entityId: context.entityId,
    isLegacyAsset: context.isLegacyAsset,
    allowQuarantine: context.allowQuarantine,
    metadata: context.metadata,
  });
  return `${rulesetVersion}|${mode}|${ctxKey}|${stableStringify(entity)}`;
}
