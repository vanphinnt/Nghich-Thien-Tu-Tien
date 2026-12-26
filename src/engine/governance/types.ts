// ============================================================================
// THIÊN ĐẠO V1.0 – CORE GOVERNANCE TYPES
// Pure TypeScript contracts. Zero runtime/UI/DOM dependencies.
// ============================================================================

export type GovernanceStatus =
  | 'pass'
  | 'warn'
  | 'block'
  | 'quarantine'
  | 'override_required';

export type GovernanceSeverity =
  | 'info'
  | 'warning'
  | 'major'
  | 'critical';

export type GovernanceMode =
  | 'development'
  | 'audit'
  | 'strict';

export type GovernanceRuleKind =
  | 'validity'
  | 'balance';

export type GovernancePrecedenceTier =
  | 'hard_invariant'
  | 'world_location'
  | 'progression'
  | 'source_specific'
  | 'balance_warning'
  | 'presentation_warning';

export type GovernanceDomain =
  | 'common'
  | 'items'
  | 'techniques'
  | 'equipment'
  | 'shops'
  | 'economy'
  | 'rewards'
  | 'cultivation'
  | 'factions'
  | 'world'
  | 'events'
  | 'quests'
  | 'bosses'
  | 'npcs'
  | 'crafting'
  | 'exploration'
  | 'pets'
  | 'legacy'
  | 'save_migration'
  | 'dece';

export type GovernanceTargetType =
  | 'definition'
  | 'candidate'
  | 'transition'
  | 'instance'
  | 'shop_stock'
  | 'legacy_asset';

export interface GovernanceContext {
  realmIndex?: number;
  subRealmIndex?: number;

  continentId?: string;
  regionId?: string;
  locationId?: string;

  sourceType?: string;
  sourceId?: string;

  factionId?: string;
  sectId?: string;
  sectTier?: string;
  shopTier?: string;

  playerId?: string;
  playerRealmIndex?: number;

  worldDay?: number;
  worldSeed?: number;

  operation?: string;
  difficultyProfile?: string;
  targetType?: GovernanceTargetType;
  domains?: GovernanceDomain[];
  entityType?: string;
  entityId?: string;
  isLegacyAsset?: boolean;
  /** Optional explicit flag for quarantine vs block routing on critical violations. */
  allowQuarantine?: boolean;

  metadata?: Record<string, unknown>;
}

export interface GovernanceViolation {
  ruleId: string;
  severity: GovernanceSeverity;

  entityType?: string;
  entityId?: string;

  fieldPath?: string;

  actual?: unknown;
  expected?: unknown;

  message: string;
  remediation?: string;

  /** Internal/audit classification metadata attached by pipeline. */
  kind?: GovernanceRuleKind;
  precedence?: GovernancePrecedenceTier;
  isHardInvariant?: boolean;
  violationAction?: 'block' | 'quarantine' | 'override_required' | 'warn';
  context?: Record<string, unknown>;
}

export interface GovernanceResult {
  status: GovernanceStatus;
  accepted: boolean;

  violations: GovernanceViolation[];
  warnings: GovernanceViolation[];

  appliedExceptions: string[];

  rulesetVersion: string;
  auditId?: string;
  mode?: GovernanceMode;
  evaluatedRuleCount?: number;
  cached?: boolean;
}

export interface GovernanceRuleTestCase {
  name: string;
  entity: unknown;
  context?: GovernanceContext;
  expectViolations: boolean;
}

export interface GovernanceRule<T = unknown> {
  id: string;
  version: string;

  domain: GovernanceDomain;
  severity: GovernanceSeverity;
  kind?: GovernanceRuleKind;

  description: string;

  enabled: boolean;

  priority?: number;
  precedence?: GovernancePrecedenceTier;
  isHardInvariant?: boolean;
  appliesTo?: string[];
  requiresContext?: Array<keyof GovernanceContext>;
  tags?: string[];
  remediation?: string;
  violationAction?: 'block' | 'quarantine' | 'override_required' | 'warn';
  testCases?: GovernanceRuleTestCase[];

  evaluate(
    entity: T,
    context: GovernanceContext
  ): GovernanceViolation[];
}

export interface GovernanceProvenance {
  sourceType: string;
  sourceId?: string;

  generatorId?: string;
  entityId: string;

  worldDay?: number;
  locationId?: string;

  generationSeed?: number;

  rulesetVersion: string;
  policyIds: string[];

  exceptionIds?: string[];

  createdAt?: number;
  ownershipKind?: 'new_generation' | 'new_supply' | 'legacy_ownership';
  metadata?: Record<string, unknown>;
}

export interface GovernanceException {
  id: string;

  ruleId: string;

  reason: string;

  sourceType: string;
  sourceId: string;

  entityId?: string;

  locationId?: string;

  expiresAtWorldDay?: number;

  issuedBy: string;
}

export interface GovernanceTransition<TPayload = unknown> {
  transitionType: string;
  entityType: string;
  entityId: string;
  before?: TPayload;
  after?: TPayload;
  metadata?: Record<string, unknown>;
}

export interface GovernanceAuditEntry {
  auditId: string;
  seq: number;
  operation: string;
  entityType?: string;
  entityId?: string;
  domainHints: GovernanceDomain[];
  status: GovernanceStatus;
  accepted: boolean;
  mode: GovernanceMode;
  violationCount: number;
  warningCount: number;
  appliedExceptions: string[];
  worldDay?: number;
  locationId?: string;
  rulesetVersion: string;
  violations: GovernanceViolation[];
  warnings: GovernanceViolation[];
}

export interface GovernanceReconciliationProposal {
  id: string;
  ruleId: string;
  severity: GovernanceSeverity;
  entityType?: string;
  entityId?: string;
  issueSummary: string;
  proposedAction: 'keep_legacy_readonly' | 'fix_definition' | 'remove_from_supply' | 'attach_provenance' | 'review_balance' | 'manual_review';
  suggestion: string;
  autoApplySafe: false;
}

export interface RegistryValidationIssue {
  ruleId?: string;
  code: 'duplicate_id' | 'missing_metadata' | 'invalid_domain' | 'invalid_severity' | 'invalid_evaluator' | 'invalid_config';
  message: string;
}

export interface RegistryValidationResult {
  valid: boolean;
  totalRules: number;
  enabledRules: number;
  issues: RegistryValidationIssue[];
}

export interface DomainPackageStatus {
  domain: GovernanceDomain;
  label: string;
  status: 'implemented' | 'partial' | 'scaffold';
  description: string;
  ruleIds: string[];
}

export interface GovernanceAuditSummary {
  totalChecked: number;
  passed: number;
  warned: number;
  blocked: number;
  quarantined: number;
  overrideRequired: number;
  violationCount: number;
  warningCount: number;
  legacyExempt?: number;
  missingContext?: number;
}

export interface WorldAuditReport {
  rulesetVersion: string;
  engineVersion: string;
  mode: GovernanceMode;
  worldDay?: number;
  registryValidation: RegistryValidationResult;
  domainStatuses: DomainPackageStatus[];
  sections: {
    items: GovernanceAuditSummary;
    itemInstances?: GovernanceAuditSummary;
    techniques: GovernanceAuditSummary;
    manuals: GovernanceAuditSummary;
    ordinaryShops: GovernanceAuditSummary;
    sectTreasuries: GovernanceAuditSummary;
    merchantGuild?: GovernanceAuditSummary;
    innShops?: GovernanceAuditSummary;
    npcInventories?: GovernanceAuditSummary;
    questRewards?: GovernanceAuditSummary;
    bossRewards?: GovernanceAuditSummary;
    eventRewards?: GovernanceAuditSummary;
    craftingRecipes?: GovernanceAuditSummary;
    playerAssets?: GovernanceAuditSummary;
  };
  totals: GovernanceAuditSummary;
  violations: GovernanceViolation[];
  warnings: GovernanceViolation[];
  reconciliationProposals: GovernanceReconciliationProposal[];
  elapsedMs: number;
  /** V1.1 separate accounting (never merged into plain passed). */
  legacyExemptCount?: number;
  missingContextCount?: number;
  rejectedRuntimeCount?: number;
  sourceInventorySummary?: {
    totalPaths: number;
    governed: number;
    auditOnly: number;
    legacy: number;
    bypass: number;
    unknown: number;
    strictEligible: number;
    coveragePct: number;
    uncontrolledPathIds: string[];
  };
  persistenceNote?: string;
  /** V1.2 Economy, Transactions, Rewards, Progression & Exploit Detection sections */
  economy?: {
    itemsPriceChecked: number;
    priceAnomalies: number;
    arbitrageWarnings: number;
    craftingRecipesChecked: number;
    synthesisRecipesChecked: number;
    salvageChecked: number;
    salvageAnomalies: number;
    vanBaoGoodsChecked: number;
    passed: number;
    warned: number;
    blocked: number;
    issueCount: number;
  };
  transactions?: {
    ledgerSize: number;
    committedCount: number;
    persistenceMode: 'memory_with_local_storage_sidecar';
  };
  rewardsV12?: {
    questsChecked: number;
    bossesChecked: number;
    roamingBossesChecked: number;
    passed: number;
    warned: number;
    blocked: number;
    issueCount: number;
  };
  progression?: {
    realmsChecked: number;
    subRealmsChecked: number;
    expThresholdsChecked: number;
    breakthroughBundlesChecked: number;
    heritageProfilesChecked: number;
    passed: number;
    warned: number;
    blocked: number;
    issueCount: number;
  };
  exploitDetection?: {
    detectorCount: number;
    infoCount: number;
    warnCount: number;
    blockCount: number;
    quarantineCount: number;
    findingCount: number;
    heuristicOnlyNote: string;
  };
  v12CoverageSummary?: {
    totalPaths: number;
    governed: number;
    auditOnly: number;
    legacy: number;
    bypass: number;
    unknown: number;
    coveragePct: number;
  };
  /** V1.3 DECE & World/Entity Governance additive sections */
  dece?: {
    deceEngineVersion: string;
    deceRulesetVersion: string;
    registeredProfiles: number;
    migrationStepsRegistered: number;
    journalTotal: number;
    quarantineActiveCount: number;
    quarantineRecoveredCount: number;
    cacheHits: number;
    cacheMisses: number;
  };
  entitiesV13?: {
    npcs: GovernanceAuditSummary;
    bossDefs: GovernanceAuditSummary;
    bossSpawns: GovernanceAuditSummary;
    factionsAndSects: GovernanceAuditSummary;
    nonSectOrgs: GovernanceAuditSummary;
    locations: GovernanceAuditSummary;
    events: GovernanceAuditSummary;
    quests: GovernanceAuditSummary;
    totalEntitiesChecked: number;
    passed: number;
    warned: number;
    blocked: number;
    quarantined: number;
    issueCount: number;
  };
  runtimeCoverageV13?: {
    totalPaths: number;
    governed: number;
    strictGated: number;
    auditOnly: number;
    legacy: number;
    bypass: number;
    unknown: number;
    governedPct: number;
    strictGatedPct: number;
    auditOnlyPct: number;
    legacyPct: number;
    inventoryAccountedPct: number;
    coveragePct: number;
  };
  compatibilityIntegrity?: {
    saveSchemaVersion: number;
    profileRegistryValid: boolean;
    dryRunVerified: boolean;
    unknownFieldPreservationVerified: boolean;
    playerOverrideProtectionVerified: boolean;
    huyetNguyetNonSectPreserved: boolean;
    staleCallbackGuardsActive: boolean;
  };
}

export interface GovernanceServiceContract {
  validateDefinition(
    entity: unknown,
    context?: GovernanceContext
  ): GovernanceResult;

  evaluateCandidate(
    entity: unknown,
    context: GovernanceContext
  ): GovernanceResult;

  authorizeTransition(
    transition: unknown,
    context: GovernanceContext
  ): GovernanceResult;

  auditEntity(
    entity: unknown,
    context?: GovernanceContext
  ): GovernanceResult;

  auditWorld(): WorldAuditReport;
}
