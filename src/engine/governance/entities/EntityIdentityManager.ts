// ============================================================================
// THIÊN ĐẠO V1.3 – ENTITY IDENTITY MANAGER
// Enforces unique identity per entity kind + distinguishes Definition vs Spawn
// Instance vs Battle Instance vs Defeat Record.
// ============================================================================

import type { EntityIdentityRecord, GovernedEntityKind } from './entityTypes';

export class EntityIdentityManager {
  validateUniqueIds(
    kind: GovernedEntityKind,
    ids: readonly string[]
  ): {
    valid: boolean;
    duplicates: string[];
    emptyIds: number;
    uniqueCount: number;
  } {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    let emptyIds = 0;

    for (const raw of ids) {
      if (typeof raw !== 'string' || raw.trim().length === 0) {
        emptyIds += 1;
        continue;
      }
      if (seen.has(raw)) {
        duplicates.add(raw);
      } else {
        seen.add(raw);
      }
    }

    return {
      valid: emptyIds === 0 && duplicates.size === 0,
      duplicates: Array.from(duplicates),
      emptyIds,
      uniqueCount: seen.size,
    };
  }

  buildScopedKey(rec: EntityIdentityRecord): string {
    return [
      rec.kind,
      rec.scope ?? 'global',
      rec.definitionId ?? rec.entityId,
      rec.instanceId ?? '',
    ]
      .filter((p) => p.length > 0)
      .join(':');
  }
}
