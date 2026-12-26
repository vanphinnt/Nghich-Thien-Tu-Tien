// ============================================================================
// THIÊN ĐẠO V1.3 – DECE SCHEMA EVOLUTION MANAGER
// Computes multi-hop upgrade graphs (v1 -> v2 -> v3 -> v5), executes migrations
// deterministically and idempotently, and preserves all unknown fields intact.
// ============================================================================

import type { CompatibilityRegistry } from './CompatibilityRegistry';
import type {
  DeceComponentType,
  DeceExecutionContext,
  DeceMigrationStep,
} from './deceTypes';

export class SchemaEvolutionManager {
  constructor(private readonly registry: CompatibilityRegistry) {}

  findMigrationPath(
    componentType: DeceComponentType,
    fromVersion: string,
    toVersion: string
  ): DeceMigrationStep[] {
    if (fromVersion === toVersion) return [];
    const steps = this.registry.getMigrations(componentType);
    if (steps.length === 0) return [];

    // Deterministic BFS shortest upgrade path
    const queue: Array<{ ver: string; path: DeceMigrationStep[] }> = [{ ver: fromVersion, path: [] }];
    const visited = new Set<string>([fromVersion]);

    while (queue.length > 0) {
      const cur = queue.shift()!;
      const outgoing = steps.filter((s) => s.fromVersion === cur.ver);
      for (const edge of outgoing) {
        const nextPath = [...cur.path, edge];
        if (edge.toVersion === toVersion) {
          return nextPath;
        }
        if (!visited.has(edge.toVersion)) {
          visited.add(edge.toVersion);
          queue.push({ ver: edge.toVersion, path: nextPath });
        }
      }
    }
    return [];
  }

  executeMigrationPath(
    componentType: DeceComponentType,
    record: Record<string, unknown>,
    path: readonly DeceMigrationStep[],
    ctx: DeceExecutionContext
  ): {
    data: Record<string, unknown>;
    changedFields: string[];
    notes: string[];
    verificationErrors: string[];
  } {
    let working: Record<string, unknown> = { ...record };
    const changedFields = new Set<string>();
    const notes: string[] = [];
    const verificationErrors: string[] = [];

    for (const step of path) {
      // Snapshot unknown keys before step
      const beforeKeys = new Set(Object.keys(working));
      const res = step.migrate(working, ctx);
      const next = { ...res.data };

      // Guarantee unknown keys present prior to step are never lost unless explicitly replaced
      for (const key of beforeKeys) {
        if (!(key in next) && working[key] !== undefined) {
          next[key] = working[key];
        }
      }

      if (step.verify) {
        const v = step.verify(next, ctx);
        if (!v.ok) {
          verificationErrors.push(v.reason ?? `Migration step ${step.id} post-check failed.`);
          break;
        }
      }

      working = next;
      for (const f of res.changedFields) changedFields.add(f);
      notes.push(...res.notes);
    }

    return {
      data: working,
      changedFields: Array.from(changedFields),
      notes,
      verificationErrors,
    };
  }
}
