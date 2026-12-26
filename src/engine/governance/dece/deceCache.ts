// ============================================================================
// THIÊN ĐẠO V1.3 – DECE FINGERPRINT & COMPATIBILITY CACHE
// Avoids repeated schema scans during hot ticks when records are already valid
// and compatible. Supports explicit invalidation on profile/version changes.
// ============================================================================

import {
  DECE_ENGINE_VERSION,
  DECE_RULESET_VERSION,
  type DeceCacheStats,
  type DeceComponentType,
} from './deceTypes';

export const MAX_DECE_CACHE_SIZE = 3000;

export function buildDeceFingerprint(params: {
  componentType: DeceComponentType;
  entityId: string;
  detectedVersion: string;
  targetVersion: string;
  record: Record<string, unknown>;
}): string {
  const r = params.record;
  // Compact structural fingerprint covering key version/identity/mutable markers
  const keysSig = Object.keys(r).sort().join(',');
  const stateSig = [
    r.id ?? '',
    r.uid ?? '',
    r.itemId ?? '',
    r.questId ?? '',
    r.bossId ?? '',
    r.enemyId ?? '',
    r.alive ?? '',
    r.status ?? '',
    r.realmIndex ?? '',
    r.stage ?? '',
    r.locationId ?? '',
    r.currentLocationId ?? '',
    r.factionId ?? '',
    r.upgradedGrade ?? '',
    r.finalized ?? '',
    r.cycleIndex ?? '',
    r.schemaVersion ?? '',
    r.__deceVersion ?? '',
  ].join('|');

  return [
    DECE_ENGINE_VERSION,
    DECE_RULESET_VERSION,
    params.componentType,
    params.entityId,
    params.detectedVersion,
    params.targetVersion,
    keysSig,
    stateSig,
  ].join('::');
}

export class DeceCompatibilityCache {
  private readonly cache = new Map<string, { valid: boolean; targetVersion: string }>();
  private hits = 0;
  private misses = 0;
  private invalidations = 0;

  get(fingerprint: string): { valid: boolean; targetVersion: string } | undefined {
    const found = this.cache.get(fingerprint);
    if (found) {
      this.hits += 1;
      return found;
    }
    this.misses += 1;
    return undefined;
  }

  set(fingerprint: string, value: { valid: boolean; targetVersion: string }): void {
    if (this.cache.size >= MAX_DECE_CACHE_SIZE && !this.cache.has(fingerprint)) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(fingerprint, value);
  }

  invalidateComponent(componentType: DeceComponentType): number {
    let removed = 0;
    const token = `::${componentType}::`;
    for (const key of this.cache.keys()) {
      if (key.includes(token)) {
        this.cache.delete(key);
        removed += 1;
      }
    }
    if (removed > 0) this.invalidations += removed;
    return removed;
  }

  invalidateAll(): void {
    this.invalidations += this.cache.size;
    this.cache.clear();
  }

  getStats(): DeceCacheStats {
    return {
      size: this.cache.size,
      hits: this.hits,
      misses: this.misses,
      invalidations: this.invalidations,
    };
  }
}
