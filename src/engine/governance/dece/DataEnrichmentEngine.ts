// ============================================================================
// THIÊN ĐẠO V1.3 – DECE DATA ENRICHMENT ENGINE
// Implements 5 explicit strategies:
//   DERIVE / RESTORE / DEFAULT / RECONCILE / QUARANTINE
// Strictly refuses to fabricate unsafe/synthetic domain state (NPC faction,
// NPC realm, Boss origin, synthetic relationships, synthetic item grades).
// ============================================================================

import { getValueAtPath, setValueAtPath } from './SourceAuthorityManager';
import type {
  DeceComponentProfile,
  DeceEnrichmentStrategy,
  DeceExecutionContext,
  DeceFieldSpec,
} from './deceTypes';

export interface EnrichmentActionOutcome {
  fieldPath: string;
  strategy: DeceEnrichmentStrategy;
  applied: boolean;
  refusedFabrication?: boolean;
  quarantineTriggered?: boolean;
  note: string;
}

export class DataEnrichmentEngine {
  enrichRecord(
    profile: DeceComponentProfile,
    record: Record<string, unknown>,
    ctx: DeceExecutionContext
  ): {
    data: Record<string, unknown>;
    changedFields: string[];
    actions: EnrichmentActionOutcome[];
    quarantineReasons: string[];
  } {
    let working = { ...record };
    const changedFields: string[] = [];
    const actions: EnrichmentActionOutcome[] = [];
    const quarantineReasons: string[] = [];

    for (const spec of profile.fields) {
      const cur = getValueAtPath(working, spec.path);
      if (cur !== undefined && cur !== null) {
        continue;
      }

      const strategy = spec.enrichmentStrategy ?? (spec.defaultValue !== undefined ? 'DEFAULT' : undefined);
      if (!strategy) {
        continue;
      }

      // Hard safety gate: NEVER fabricate fields marked doNotFabricate
      if (spec.doNotFabricate) {
        const msg = `Refused to fabricate protected field "${spec.path}" on ${profile.componentType}.`;
        actions.push({
          fieldPath: spec.path,
          strategy: spec.required ? 'QUARANTINE' : strategy,
          applied: false,
          refusedFabrication: true,
          quarantineTriggered: Boolean(spec.required),
          note: msg,
        });
        if (spec.required) {
          quarantineReasons.push(msg);
        }
        continue;
      }

      const attempt = this.applyStrategy(profile, spec, strategy, working, ctx);
      actions.push(attempt.outcome);
      if (attempt.outcome.quarantineTriggered) {
        quarantineReasons.push(attempt.outcome.note);
      }
      if (attempt.outcome.applied && attempt.nextValue !== undefined) {
        working = setValueAtPath(working, spec.path, attempt.nextValue);
        changedFields.push(spec.path);
      }
    }

    return {
      data: working,
      changedFields,
      actions,
      quarantineReasons,
    };
  }

  private applyStrategy(
    profile: DeceComponentProfile,
    spec: DeceFieldSpec,
    strategy: DeceEnrichmentStrategy,
    record: Record<string, unknown>,
    ctx: DeceExecutionContext
  ): { nextValue?: unknown; outcome: EnrichmentActionOutcome } {
    if (strategy === 'DEFAULT') {
      if (spec.defaultValue === undefined) {
        return {
          outcome: {
            fieldPath: spec.path,
            strategy,
            applied: false,
            note: `No defaultValue configured for ${spec.path}.`,
          },
        };
      }
      const cloned =
        typeof spec.defaultValue === 'object' && spec.defaultValue !== null
          ? JSON.parse(JSON.stringify(spec.defaultValue))
          : spec.defaultValue;
      return {
        nextValue: cloned,
        outcome: {
          fieldPath: spec.path,
          strategy,
          applied: true,
          note: `Applied safe default on ${profile.componentType}.${spec.path}.`,
        },
      };
    }

    if (strategy === 'DERIVE') {
      const derived = this.deriveField(profile.componentType, spec.path, record, ctx);
      if (derived !== undefined) {
        return {
          nextValue: derived,
          outcome: {
            fieldPath: spec.path,
            strategy,
            applied: true,
            note: `Derived ${profile.componentType}.${spec.path} from deterministic context.`,
          },
        };
      }
      return {
        outcome: {
          fieldPath: spec.path,
          strategy,
          applied: false,
          note: `Could not derive ${profile.componentType}.${spec.path}; kept omitted safely.`,
        },
      };
    }

    if (strategy === 'RESTORE') {
      const restored = this.restoreFromDefinition(profile.componentType, spec.path, record, ctx);
      if (restored !== undefined) {
        return {
          nextValue: restored,
          outcome: {
            fieldPath: spec.path,
            strategy,
            applied: true,
            note: `Restored ${profile.componentType}.${spec.path} from immutable definition.`,
          },
        };
      }
      return {
        outcome: {
          fieldPath: spec.path,
          strategy,
          applied: false,
          quarantineTriggered: Boolean(spec.required),
          note: `Unable to restore ${profile.componentType}.${spec.path} from definitions.`,
        },
      };
    }

    if (strategy === 'QUARANTINE') {
      return {
        outcome: {
          fieldPath: spec.path,
          strategy,
          applied: false,
          quarantineTriggered: Boolean(spec.required),
          note: `Field ${profile.componentType}.${spec.path} requires manual quarantine review.`,
        },
      };
    }

    // RECONCILE fallback handled by DataReconciliationEngine
    return {
      outcome: {
        fieldPath: spec.path,
        strategy: 'RECONCILE',
        applied: false,
        note: `Deferred ${profile.componentType}.${spec.path} to DataReconciliationEngine.`,
      },
    };
  }

  private deriveField(
    componentType: string,
    path: string,
    record: Record<string, unknown>,
    ctx: DeceExecutionContext
  ): unknown {
    if (componentType === 'npc') {
      if (path === 'lifeStage') {
        if (record.alive === false) return 'deceased';
        const age = typeof record.age === 'number' ? record.age : 20;
        const life = typeof record.lifespan === 'number' && record.lifespan > 0 ? record.lifespan : 120;
        const ratio = age / life;
        if (ratio >= 0.85) return 'venerable';
        if (ratio >= 0.62) return 'elder';
        if (ratio >= 0.25) return 'prime';
        return 'youth';
      }
      if (path === 'continentId' && typeof record.locationId === 'string') {
        const loc = ctx.definitions?.locations?.get(record.locationId);
        return loc?.continentId;
      }
      if (path === 'seclusionDaysLeft') return 0;
    }

    if (componentType === 'location' && path === 'minAccessRealm') {
      return typeof record.unlockMinRealm === 'number' ? record.unlockMinRealm : 0;
    }

    if (componentType === 'sect' && path === 'isNonSectFaction') {
      return record.id === 'huyet_nguyet';
    }

    if (componentType === 'boss_spawn' && path === 'cycleIndex') {
      return 0;
    }

    if (componentType === 'boss_battle' && path === 'spawnKey' && typeof record.enemyId === 'string') {
      return `battle:${record.enemyId}:d${ctx.worldDay ?? 1}`;
    }

    if (componentType === 'boss_defeat_record') {
      const hasDefeatEvidence =
        record.defeated === true ||
        (typeof record.defeatedCount === 'number' && record.defeatedCount > 0) ||
        typeof record.lastDefeatedDay === 'number' ||
        record.firstKillClaimed === true ||
        (Array.isArray(record.claimedKeys) && record.claimedKeys.length > 0);
      if (path === 'defeated') {
        if (hasDefeatEvidence) return true;
        if (record.defeatedCount === 0) return false;
        return undefined; // Never invent defeats for ambiguous records
      }
      if (path === 'defeatedCount') {
        if (record.defeated === true || typeof record.lastDefeatedDay === 'number') return 1;
        if (record.defeated === false) return 0;
        return undefined;
      }
      if (path === 'firstKillClaimed') {
        if (hasDefeatEvidence) return true;
        if (record.defeated === false || record.defeatedCount === 0) return false;
        return undefined;
      }
      if (path === 'rewardsSettled') {
        if (hasDefeatEvidence) return true;
        if (record.defeated === false || record.defeatedCount === 0) return false;
        return undefined;
      }
    }

    if (componentType === 'event' && path === 'processed') {
      return record.status === 'resolved';
    }

    if (componentType === 'quest' && path === 'progress') {
      return 0;
    }

    if (componentType === 'world_time' && path === 'speed') {
      return 1;
    }

    return undefined;
  }

  private restoreFromDefinition(
    componentType: string,
    path: string,
    record: Record<string, unknown>,
    ctx: DeceExecutionContext
  ): unknown {
    const defs = ctx.definitions;
    if (!defs) return undefined;

    if (componentType === 'equipment_instance' && typeof record.itemId === 'string') {
      const def = defs.items?.get(record.itemId);
      if (def && path === 'slot') return def.equipSlot ?? def.slot;
      if (def && path === 'baseGrade') return def.grade;
    }

    if (componentType === 'inventory_item' && typeof record.itemId === 'string') {
      const def = defs.items?.get(record.itemId);
      if (def && path === 'name') return def.name;
    }

    if (componentType === 'boss_spawn' && typeof record.bossId === 'string') {
      const def = defs.bosses?.get(record.bossId);
      if (def && path === 'currentLocationId' && Array.isArray(def.validLocationIds) && def.validLocationIds.length > 0) {
        return def.validLocationIds[0];
      }
    }

    if (componentType === 'boss_defeat_record' && typeof record.bossId === 'string') {
      const def = defs.bosses?.get(record.bossId);
      if (def && path === 'kind' && typeof def.kind === 'string') {
        return def.kind;
      }
    }

    return undefined;
  }
}
