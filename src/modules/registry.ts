// ============================================================================
// THIÊN ĐẠO MODULAR MONOLITH – MODULE REGISTRY
// Explicit, side-effect-free registry with duplicate protection and
// allowed-dependency DAG checks. Never auto-registers globally on import.
// ============================================================================

import type {
  DomainModuleId,
  DomainModuleManifest,
  ModuleHealthStatus,
  ModuleRegistrySnapshot,
} from './contracts';

interface RegisteredEntry {
  manifest: DomainModuleManifest<unknown>;
  status: ModuleHealthStatus;
}

export class ModuleRegistry {
  private readonly entries = new Map<DomainModuleId, RegisteredEntry>();

  register<TApi>(
    manifest: DomainModuleManifest<TApi>,
    status: ModuleHealthStatus = 'healthy'
  ): this {
    if (this.entries.has(manifest.id)) {
      throw new Error(`Module '${manifest.id}' đã được đăng ký (chống đăng ký trùng).`);
    }
    this.entries.set(manifest.id, {
      manifest: manifest as DomainModuleManifest<unknown>,
      status,
    });
    return this;
  }

  has(id: DomainModuleId): boolean {
    return this.entries.has(id);
  }

  get<TApi = unknown>(id: DomainModuleId): DomainModuleManifest<TApi> | undefined {
    return this.entries.get(id)?.manifest as DomainModuleManifest<TApi> | undefined;
  }

  getApi<TApi = unknown>(id: DomainModuleId): TApi {
    const entry = this.entries.get(id);
    if (!entry) {
      throw new Error(`Module '${id}' chưa được đăng ký trong ModuleRegistry.`);
    }
    return entry.manifest.api as TApi;
  }

  setStatus(id: DomainModuleId, status: ModuleHealthStatus): void {
    const entry = this.entries.get(id);
    if (!entry) {
      throw new Error(`Module '${id}' chưa được đăng ký.`);
    }
    entry.status = status;
  }

  listIds(): DomainModuleId[] {
    return [...this.entries.keys()].sort();
  }

  /**
   * Validates that declared allowedDependencies contain no cycles and only
   * reference known registered module IDs.
   */
  validateDependencyGraph(): { ok: boolean; errors: string[] } {
    const errors: string[] = [];
    const visiting = new Set<DomainModuleId>();
    const visited = new Set<DomainModuleId>();

    const visit = (id: DomainModuleId, stack: DomainModuleId[]) => {
      if (visited.has(id)) return;
      if (visiting.has(id)) {
        errors.push(`Chu trình phụ thuộc module: ${[...stack, id].join(' -> ')}`);
        return;
      }
      const entry = this.entries.get(id);
      if (!entry) {
        errors.push(`Module '${id}' được khai báo làm dependency nhưng chưa đăng ký.`);
        return;
      }
      visiting.add(id);
      for (const dep of entry.manifest.allowedDependencies) {
        if (dep === id) {
          errors.push(`Module '${id}' tự phụ thuộc chính nó.`);
          continue;
        }
        visit(dep, [...stack, id]);
      }
      visiting.delete(id);
      visited.add(id);
    };

    for (const id of this.listIds()) {
      visit(id, []);
    }
    return { ok: errors.length === 0, errors };
  }

  snapshot(): ModuleRegistrySnapshot {
    return {
      moduleCount: this.entries.size,
      modules: this.listIds().map((id) => {
        const entry = this.entries.get(id)!;
        return {
          id: entry.manifest.id,
          version: entry.manifest.version,
          displayName: entry.manifest.displayName,
          allowedDependencies: [...entry.manifest.allowedDependencies],
          governanceGateCount: entry.manifest.governanceGates.length,
          status: entry.status,
        };
      }),
    };
  }
}
