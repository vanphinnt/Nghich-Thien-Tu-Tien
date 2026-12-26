// ============================================================================
// THIÊN ĐẠO V1.2 – ECONOMY GOVERNANCE TYPES
// Maps directly to real PlayerState currency & resource fields (zero assumptions).
// ============================================================================

/**
 * Real currency fields verified on PlayerState & SpecialOrgMembershipState:
 * - spiritStones: PlayerState.spiritStones (integer, non-negative)
 * - sectContrib: PlayerState.sectContrib (integer, non-negative)
 * - reputation: PlayerState.reputation (integer, non-negative)
 * - karma: PlayerState.karma (signed integer — allows negative for Ma Đạo!)
 * - specialOrgContribution: PlayerState.specialOrgMemberships[orgId].contribution (integer, non-negative)
 */
export type EconomyCurrencyType =
  | 'spiritStones'
  | 'sectContrib'
  | 'reputation'
  | 'karma'
  | 'specialOrgContribution';

export const NON_NEGATIVE_CURRENCIES: ReadonlySet<EconomyCurrencyType> = new Set([
  'spiritStones',
  'sectContrib',
  'reputation',
  'specialOrgContribution',
]);

export const INTEGER_CURRENCIES: ReadonlySet<EconomyCurrencyType> = new Set([
  'spiritStones',
  'sectContrib',
  'reputation',
  'karma',
  'specialOrgContribution',
]);

export type CurrencyDirection = 'credit' | 'debit' | 'neutral';

export interface CurrencyTransitionCandidate {
  entityType: 'currency_transition';
  currency: EconomyCurrencyType;
  direction: CurrencyDirection;
  before: number;
  delta: number;
  after: number;
  sourceType?: string;
  sourceId?: string;
  sinkType?: string;
  sinkId?: string;
  reason?: string;
  expectedUnitPrice?: number;
  qty?: number;
  expectedTotalPrice?: number;
  transactionId?: string;
  idempotencyKey?: string;
  seenTransactionIds?: ReadonlySet<string>;
  /** Optional explicit flag for currencies allowing negative values (default true for karma). */
  allowNegative?: boolean;
  /** Optional secondary party (e.g. NPC trade) balance verification. */
  counterpartyDelta?: number;
}

export type ResourceOperationKind =
  | 'create'
  | 'consume'
  | 'convert'
  | 'transfer'
  | 'destroy';

export interface ResourceDeltaEntry {
  itemId: string;
  qty: number;
  beforeQty?: number;
  afterQty?: number;
  category?: string;
  sourceType?: string;
}

export interface ResourceTransitionCandidate {
  entityType: 'resource_transition';
  operation: ResourceOperationKind;
  inputs: ResourceDeltaEntry[];
  outputs: ResourceDeltaEntry[];
  sourceType?: string;
  sourceId?: string;
  reason?: string;
  transactionId?: string;
  idempotencyKey?: string;
  seenTransactionIds?: ReadonlySet<string>;
  /** True when loss/consumption is designed by game recipe/salvage/breakthrough mechanics. */
  allowsDesignedLoss?: boolean;
  /** Optional failure flag for probabilistic crafting/synthesis where outputs may be empty. */
  isDesignedFailure?: boolean;
  /** True when transfer specifies exact counterparty matching items/quantities. */
  transferOutputs?: ResourceDeltaEntry[];
}

export interface EconomyAuditSummary {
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
  issues: Array<{
    ruleId: string;
    severity: 'warning' | 'major' | 'critical';
    entityId: string;
    message: string;
  }>;
}
