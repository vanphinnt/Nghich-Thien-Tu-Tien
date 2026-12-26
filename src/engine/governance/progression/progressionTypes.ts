// ============================================================================
// THIÊN ĐẠO V1.2 – PROGRESSION GOVERNANCE TYPES
// Covers 10 realms (0..9) x 9 sub-realms (1..9), EXP, Breakthroughs, and
// Technique Mastery (including Hạ/Trung/Thượng heritage volume continuity).
// ============================================================================

export interface ExpTransitionCandidate {
  entityType: 'exp_transition';
  before: number;
  delta: number;
  after: number;
  realmIndex: number;
  stage: number;
  sourceType?: string;
  sourceId?: string;
  transactionId?: string;
  idempotencyKey?: string;
  seenTransactionIds?: ReadonlySet<string>;
}

export interface RealmTransitionCandidate {
  entityType: 'realm_transition';
  beforeRealm: number;
  beforeStage: number;
  afterRealm: number;
  afterStage: number;
  isMajor: boolean;
  /** True only for explicit supported regression mechanics (e.g., soul damage / secret cost). */
  allowRegression?: boolean;
  reason?: string;
}

export interface BreakthroughCandidate {
  entityType: 'breakthrough_transition';
  beforeRealm: number;
  beforeStage: number;
  targetRealm: number;
  isMajor: boolean;
  expBefore: number;
  expRequired: number;
  spiritStonesBefore: number;
  spiritStonesRequired: number;
  foundationPath?: string | null;
  techniqueCapOk: boolean;
  techniqueCapReason?: string;
  requiredMaterials: Array<{ itemId: string; qty: number; owned: number }>;
  /** Optional post-commit verification snapshot. */
  afterRealm?: number;
  afterStage?: number;
  afterHpFinite?: boolean;
  materialsConsumed?: boolean;
}

export interface TechniqueMasteryCandidate {
  entityType: 'technique_mastery_transition';
  techniqueId: string;
  beforeXp: number;
  deltaXp: number;
  afterXp: number;
  beforeVolumes?: string[];
  afterVolumes?: string[];
  playerRealmIndex?: number;
  requiredRealmIndex?: number;
  grantKey?: string;
  seenGrantKeys?: ReadonlySet<string>;
}

export interface ProgressionAuditSummary {
  realmsChecked: number;
  subRealmsChecked: number;
  expThresholdsChecked: number;
  breakthroughBundlesChecked: number;
  heritageProfilesChecked: number;
  passed: number;
  warned: number;
  blocked: number;
  issues: Array<{
    ruleId: string;
    severity: 'warning' | 'major' | 'critical';
    entityId: string;
    message: string;
  }>;
}
