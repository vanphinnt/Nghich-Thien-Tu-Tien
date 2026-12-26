// ============================================================================
// THIÊN ĐẠO V1.3 – DATA EVOLUTION & COMPATIBILITY ENGINE (DECE) TYPES
// Pure TypeScript contracts. Independent from save schema version (CURRENT_SCHEMA_VERSION = 5).
// Zero runtime/DOM dependencies.
// ============================================================================

export const DECE_ENGINE_NAME = 'Thiên Đạo Data Evolution & Compatibility Engine (DECE)';
export const DECE_ENGINE_VERSION = '1.0.0';
export const DECE_RULESET_VERSION = '1.0.0';

export type DeceComponentType =
  | 'save_data'
  | 'player'
  | 'inventory_item'
  | 'equipment_instance'
  | 'technique_state'
  | 'npc'
  | 'boss_def'
  | 'boss_spawn'
  | 'boss_battle'
  | 'boss_defeat_record'
  | 'faction'
  | 'sect'
  | 'world_state'
  | 'continent_region'
  | 'location'
  | 'event'
  | 'quest'
  | 'economy_ledger'
  | 'crafting'
  | 'pet_beast'
  | 'exploration'
  | 'world_time';

export const DECE_ALL_COMPONENT_TYPES: readonly DeceComponentType[] = [
  'save_data',
  'player',
  'inventory_item',
  'equipment_instance',
  'technique_state',
  'npc',
  'boss_def',
  'boss_spawn',
  'boss_battle',
  'boss_defeat_record',
  'faction',
  'sect',
  'world_state',
  'continent_region',
  'location',
  'event',
  'quest',
  'economy_ledger',
  'crafting',
  'pet_beast',
  'exploration',
  'world_time',
] as const;

export type DeceRunMode = 'dry-run' | 'apply';

export type DeceAuthoritySource =
  | 'player_override'
  | 'instance_state'
  | 'definition'
  | 'runtime'
  | 'legacy_save'
  | 'derived'
  | 'default';

export const DECE_AUTHORITY_PRIORITY: Record<DeceAuthoritySource, number> = {
  player_override: 100,
  instance_state: 85,
  definition: 70,
  runtime: 60,
  legacy_save: 50,
  derived: 30,
  default: 10,
};

export type DeceEnrichmentStrategy =
  | 'DERIVE'
  | 'RESTORE'
  | 'DEFAULT'
  | 'RECONCILE'
  | 'QUARANTINE';

export type DeceJournalStatus =
  | 'Planned'
  | 'Applied'
  | 'Verified'
  | 'Skipped'
  | 'Quarantined'
  | 'Rolled back'
  | 'Failed';

export type DeceFieldKind =
  | 'string'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'any';

export interface DeceFieldSpec {
  path: string;
  kind: DeceFieldKind;
  required?: boolean;
  deprecated?: boolean;
  replacedBy?: string;
  authority: DeceAuthoritySource;
  immutable?: boolean;
  preserveLegacy?: boolean;
  defaultValue?: unknown;
  min?: number;
  max?: number;
  integer?: boolean;
  allowedValues?: readonly unknown[];
  enrichmentStrategy?: DeceEnrichmentStrategy;
  /** When true, missing value MUST NEVER be fabricated (e.g. NPC faction, Boss origin, synthetic item). */
  doNotFabricate?: boolean;
}

export interface DeceMigrationStep {
  id: string;
  componentType: DeceComponentType;
  fromVersion: string;
  toVersion: string;
  description: string;
  dependsOn?: DeceComponentType[];
  migrate: (
    data: Record<string, unknown>,
    ctx: DeceExecutionContext
  ) => {
    data: Record<string, unknown>;
    changedFields: string[];
    notes: string[];
  };
  verify?: (data: Record<string, unknown>, ctx: DeceExecutionContext) => { ok: boolean; reason?: string };
}

export interface DeceComponentProfile {
  componentType: DeceComponentType;
  latestVersion: string;
  supportedVersions: readonly string[];
  description: string;
  dependencies: readonly DeceComponentType[];
  versionField?: string;
  fields: readonly DeceFieldSpec[];
  preserveUnknownFields: boolean;
  detectVersion?: (record: Record<string, unknown>) => string;
  customValidate?: (
    record: Record<string, unknown>,
    ctx: DeceExecutionContext
  ) => DeceValidationIssue[];
}

export interface DeceExecutionContext {
  worldDay?: number;
  definitions?: {
    items?: ReadonlyMap<string, Record<string, unknown>>;
    techniques?: ReadonlyMap<string, Record<string, unknown>>;
    locations?: ReadonlyMap<string, Record<string, unknown>>;
    sects?: ReadonlyMap<string, Record<string, unknown>>;
    factions?: ReadonlyMap<string, Record<string, unknown>>;
    bosses?: ReadonlyMap<string, Record<string, unknown>>;
    npcs?: ReadonlyMap<string, Record<string, unknown>>;
    quests?: ReadonlyMap<string, Record<string, unknown>>;
    events?: ReadonlyMap<string, Record<string, unknown>>;
  };
  playerContext?: Record<string, unknown>;
  worldContext?: Record<string, unknown>;
  forceReevaluate?: boolean;
  dryRun?: boolean;
  mode?: DeceRunMode;
  executionId?: string;
  rollbackOnFailure?: boolean;
  rollbackOnQuarantine?: boolean;
}

export interface DeceValidationIssue {
  code: string;
  severity: 'info' | 'warning' | 'major' | 'critical';
  fieldPath: string;
  message: string;
  quarantineRecommended?: boolean;
  actual?: unknown;
  expected?: unknown;
}

export interface DeceEvolutionActionPlan {
  kind: 'migrate' | 'enrich' | 'reconcile' | 'quarantine' | 'preserve_unknown';
  stepId?: string;
  strategy?: DeceEnrichmentStrategy;
  fieldPath?: string;
  reason: string;
}

export interface DeceEvolutionPlan {
  componentType: DeceComponentType;
  entityId: string;
  detectedVersion: string;
  targetVersion: string;
  migrationPath: readonly DeceMigrationStep[];
  actions: readonly DeceEvolutionActionPlan[];
  unknownFieldsPreserved: readonly string[];
  dryRunIssues: readonly DeceValidationIssue[];
}

export interface DeceJournalEntry {
  journalId: string;
  seq: number;
  dedupKey: string;
  executionId?: string;
  componentType: DeceComponentType;
  entityId: string;
  fromVersion: string;
  toVersion: string;
  status: DeceJournalStatus;
  strategy?: DeceEnrichmentStrategy;
  changedFields: string[];
  unknownFieldsPreserved: string[];
  authorityOverrides: string[];
  warnings: string[];
  error?: string;
  worldDay?: number;
  deceVersion: string;
  recordedAtIso: string;
}

export interface DeceQuarantineRecord {
  quarantineId: string;
  componentType: DeceComponentType;
  entityId: string;
  detectedVersion: string;
  reason: string;
  issues: DeceValidationIssue[];
  snapshot: unknown;
  createdAtIso: string;
  worldDay?: number;
  recovered?: boolean;
  recoveredAtIso?: string;
  retryCount: number;
}

export interface DecePipelineResult<T = Record<string, unknown>> {
  ok: boolean;
  mode: DeceRunMode;
  executionId?: string;
  status: DeceJournalStatus;
  componentType: DeceComponentType;
  entityId: string;
  fromVersion: string;
  toVersion: string;
  data: T;
  plan: DeceEvolutionPlan;
  changedFields: string[];
  unknownFieldsPreserved: string[];
  warnings: string[];
  issues: DeceValidationIssue[];
  rolledBack: boolean;
  quarantined: boolean;
  cacheHit: boolean;
  journalEntry: DeceJournalEntry;
}

export interface DeceBatchItem {
  key: string;
  componentType: DeceComponentType;
  record: Record<string, unknown>;
  ctx?: DeceExecutionContext;
}

export interface DeceBatchResult {
  ok: boolean;
  mode: DeceRunMode;
  executionId: string;
  rolledBack: boolean;
  mutatedCount: number;
  quarantinedCount: number;
  failedKeys: string[];
  results: Record<string, DecePipelineResult>;
  orderedKeys: string[];
  warnings: string[];
  errors: string[];
}

export interface DeceCacheStats {
  size: number;
  hits: number;
  misses: number;
  invalidations: number;
}

export interface DeceAuditSummary {
  deceEngineVersion: string;
  deceRulesetVersion: string;
  registeredProfiles: number;
  supportedComponentTypes: number;
  migrationStepsRegistered: number;
  journalTotal: number;
  journalByStatus: Record<DeceJournalStatus, number>;
  quarantineActiveCount: number;
  quarantineRecoveredCount: number;
  cacheStats: DeceCacheStats;
}
