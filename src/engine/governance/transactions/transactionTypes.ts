// ============================================================================
// THIÊN ĐẠO V1.2 – TRANSACTION GOVERNANCE TYPES
// ============================================================================

import type { CurrencyTransitionCandidate, EconomyCurrencyType, ResourceDeltaEntry } from '../economy/economyTypes';
import type { GovernanceResult } from '../types';

export type TransactionType =
  | 'shop_purchase'
  | 'shop_sell'
  | 'sect_treasury_purchase'
  | 'sect_contribution'
  | 'merchant_guild_purchase'
  | 'inn_shop_purchase'
  | 'npc_trade'
  | 'auction_listing'
  | 'auction_bid'
  | 'auction_settlement'
  | 'crafting'
  | 'synthesis'
  | 'alchemy'
  | 'salvage'
  | 'item_conversion'
  | 'quest_reward'
  | 'boss_reward'
  | 'roaming_boss_reward'
  | 'event_reward'
  | 'breakthrough'
  | 'exp_grant'
  | 'technique_mastery'
  | 'inn_rest'
  | 'inn_rumor'
  | 'cave_sink'
  | 'cave_upkeep'
  | 'cave_reward'
  | 'equipment_sink'
  | 'formation_action'
  | 'cultivation_tick';

export type TransactionStatus =
  | 'attempted'
  | 'committed'
  | 'rejected'
  | 'rolled_back'
  | 'duplicate_skipped';

export interface TransactionCurrencyDelta {
  currency: EconomyCurrencyType;
  before: number;
  delta: number;
  after: number;
  expectedTotalPrice?: number;
}

export interface TransactionContext {
  transactionId: string;
  idempotencyKey?: string;
  transactionType: TransactionType;
  source: string;
  target: string;
  playerId?: string;
  inputResources: ResourceDeltaEntry[];
  outputResources: ResourceDeltaEntry[];
  currencyDeltas: TransactionCurrencyDelta[];
  expDelta?: { before: number; delta: number; after: number };
  itemDelta?: Array<{ itemId: string; qty: number }>;
  worldDay?: number;
  locationId?: string;
  generationReason: string;
  policyVersion: string;
  exceptionRef?: string[];
  seenTransactionIds?: ReadonlySet<string>;
}

export interface EconomicLedgerEntry {
  eventId: string;
  transactionId: string;
  idempotencyKey?: string;
  eventType: TransactionType;
  status: TransactionStatus;
  source: string;
  target: string;
  currencyDeltas: TransactionCurrencyDelta[];
  inputResources: ResourceDeltaEntry[];
  outputResources: ResourceDeltaEntry[];
  expDelta?: { before: number; delta: number; after: number };
  generationReason: string;
  worldDay?: number;
  locationId?: string;
  policyVersion: string;
  decisionStatus: GovernanceResult['status'];
  exceptionRefs?: string[];
  error?: string;
  recordedSeq: number;
}

export type ReconciliationScope = 'full' | 'checkpoint' | 'window_truncated';
export type ReconciliationConfidence = 'high' | 'partial' | 'low';
export type ReconciliationStatus = 'PASS' | 'WARN' | 'BLOCK';

export interface TransactionBalanceReconciliation {
  currency: EconomyCurrencyType;
  initialBalance: number;
  cumulativeCommittedDelta: number;
  expectedBalance: number;
  actualBalance: number;
  /** Signed difference: actualBalance - expectedBalance (alias of discrepancy). */
  delta: number;
  discrepancy: number;
  balanced: boolean;
  signedCurrency: boolean;
  scope: ReconciliationScope;
  confidence: ReconciliationConfidence;
  evictedCount: number;
  status: ReconciliationStatus;
  reason: string;
}

export interface TransactionCommitOutcome<TState> {
  status: TransactionStatus;
  accepted: boolean;
  committed: boolean;
  duplicate: boolean;
  state: TState;
  decision: GovernanceResult;
  ledgerEntry?: EconomicLedgerEntry;
  error?: string;
  currencyCandidates?: CurrencyTransitionCandidate[];
}
