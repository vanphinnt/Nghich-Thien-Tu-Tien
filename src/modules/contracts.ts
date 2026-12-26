// ============================================================================
// THIÊN ĐẠO MODULAR MONOLITH – DOMAIN MODULE CONTRACTS
// Pure type-only contracts describing module ownership, allowed dependencies,
// governance gates, and lifecycle health. Zero runtime side effects.
// ============================================================================

export type DomainModuleId =
  | 'boss'
  | 'items'
  | 'inventory'
  | 'equipment'
  | 'cultivation'
  | 'crafting'
  | 'economy'
  | 'combat'
  | 'quests'
  | 'pets'
  | 'sects'
  | 'exploration'
  | 'world'
  | 'npcs'
  | 'story';

export type ModuleHealthStatus = 'healthy' | 'degraded' | 'disabled';

export interface ModuleGovernanceGate {
  readonly gateId: string;
  readonly description: string;
  readonly enforcedBy: 'tiendao_governance';
  readonly domains: readonly string[];
}

export interface DomainModuleManifest<TApi = unknown> {
  readonly id: DomainModuleId;
  readonly version: string;
  readonly displayName: string;
  readonly ownership: readonly string[];
  readonly allowedDependencies: readonly DomainModuleId[];
  readonly governanceGates: readonly ModuleGovernanceGate[];
  readonly api: TApi;
}

export interface ModuleRegistrySnapshot {
  readonly moduleCount: number;
  readonly modules: ReadonlyArray<{
    readonly id: DomainModuleId;
    readonly version: string;
    readonly displayName: string;
    readonly allowedDependencies: readonly DomainModuleId[];
    readonly governanceGateCount: number;
    readonly status: ModuleHealthStatus;
  }>;
}
