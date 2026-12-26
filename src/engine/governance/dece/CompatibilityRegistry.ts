// ============================================================================
// THIÊN ĐẠO V1.3 – DECE COMPATIBILITY REGISTRY
// Stores component profiles, version metadata, dependencies, and field rules.
// Extensible without editing DECE Core.
// ============================================================================

import type {
  DeceComponentProfile,
  DeceComponentType,
  DeceMigrationStep,
} from './deceTypes';

export interface RegistryIntegrityIssue {
  componentType?: DeceComponentType;
  code:
    | 'missing_profile'
    | 'duplicate_migration'
    | 'broken_dependency'
    | 'cyclic_dependency'
    | 'invalid_version';
  message: string;
}

export class CompatibilityRegistry {
  private readonly profiles = new Map<DeceComponentType, DeceComponentProfile>();
  private readonly migrations = new Map<DeceComponentType, DeceMigrationStep[]>();

  registerProfile(profile: DeceComponentProfile): void {
    this.profiles.set(profile.componentType, profile);
  }

  registerMigration(step: DeceMigrationStep): void {
    const list = this.migrations.get(step.componentType) ?? [];
    if (list.some((s) => s.id === step.id)) {
      return;
    }
    list.push(step);
    this.migrations.set(step.componentType, list);
  }

  getProfile(componentType: DeceComponentType): DeceComponentProfile | undefined {
    return this.profiles.get(componentType);
  }

  listProfiles(): DeceComponentProfile[] {
    return Array.from(this.profiles.values());
  }

  getMigrations(componentType: DeceComponentType): DeceMigrationStep[] {
    return [...(this.migrations.get(componentType) ?? [])];
  }

  getTotalMigrationStepCount(): number {
    let total = 0;
    for (const list of this.migrations.values()) {
      total += list.length;
    }
    return total;
  }

  detectVersion(componentType: DeceComponentType, record: Record<string, unknown>): string {
    const profile = this.profiles.get(componentType);
    if (!profile) return '1.0.0';
    if (profile.detectVersion) {
      return profile.detectVersion(record);
    }
    const vf = profile.versionField;
    if (vf && record[vf] !== undefined && record[vf] !== null) {
      return String(record[vf]);
    }
    if (typeof record.__deceVersion === 'string' && record.__deceVersion.length > 0) {
      return record.__deceVersion;
    }
    return profile.supportedVersions[0] ?? '1.0.0';
  }

  /**
   * Topologically sorts component types respecting declared dependencies.
   */
  resolveDependencyOrder(types?: DeceComponentType[]): {
    order: DeceComponentType[];
    cycles: DeceComponentType[];
  } {
    const targets = types ?? Array.from(this.profiles.keys());
    const targetSet = new Set<DeceComponentType>(targets);
    const state = new Map<DeceComponentType, 'visiting' | 'visited'>();
    const order: DeceComponentType[] = [];
    const cycles: DeceComponentType[] = [];

    const visit = (ct: DeceComponentType) => {
      const st = state.get(ct);
      if (st === 'visited') return;
      if (st === 'visiting') {
        cycles.push(ct);
        return;
      }
      state.set(ct, 'visiting');
      const prof = this.profiles.get(ct);
      for (const dep of prof?.dependencies ?? []) {
        if (targetSet.has(dep) || this.profiles.has(dep)) {
          visit(dep);
        }
      }
      state.set(ct, 'visited');
      if (!order.includes(ct)) order.push(ct);
    };

    for (const ct of targets) {
      visit(ct);
    }
    return { order, cycles };
  }

  validateIntegrity(): { valid: boolean; issues: RegistryIntegrityIssue[] } {
    const issues: RegistryIntegrityIssue[] = [];
    for (const prof of this.profiles.values()) {
      if (!prof.latestVersion || !prof.supportedVersions.includes(prof.latestVersion)) {
        issues.push({
          componentType: prof.componentType,
          code: 'invalid_version',
          message: `Profile ${prof.componentType} latestVersion (${prof.latestVersion}) must be listed in supportedVersions.`,
        });
      }
      for (const dep of prof.dependencies) {
        if (!this.profiles.has(dep)) {
          issues.push({
            componentType: prof.componentType,
            code: 'broken_dependency',
            message: `Profile ${prof.componentType} declares unknown dependency ${dep}.`,
          });
        }
      }
    }
    const { cycles } = this.resolveDependencyOrder();
    for (const cyc of cycles) {
      issues.push({
        componentType: cyc,
        code: 'cyclic_dependency',
        message: `Cyclic dependency detected involving ${cyc}.`,
      });
    }
    return {
      valid: issues.length === 0,
      issues,
    };
  }
}
