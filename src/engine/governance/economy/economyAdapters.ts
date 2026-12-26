// ============================================================================
// THIÊN ĐẠO V1.2 – ECONOMY ADAPTERS
// Pure builders translating real gameplay transitions into typed candidates.
// ============================================================================

import type { GovernanceService } from '../core/GovernanceService';
import type { GovernanceResult } from '../types';
import type {
  CurrencyTransitionCandidate,
  EconomyCurrencyType,
  ResourceOperationKind,
  ResourceTransitionCandidate,
} from './economyTypes';

export function buildCurrencyTransition(params: {
  currency: EconomyCurrencyType;
  before: number;
  delta: number;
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
  allowNegative?: boolean;
}): CurrencyTransitionCandidate {
  const direction = params.delta > 0 ? 'credit' : params.delta < 0 ? 'debit' : 'neutral';
  return {
    entityType: 'currency_transition',
    currency: params.currency,
    direction,
    before: params.before,
    delta: params.delta,
    after: params.before + params.delta,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    sinkType: params.sinkType,
    sinkId: params.sinkId,
    reason: params.reason,
    expectedUnitPrice: params.expectedUnitPrice,
    qty: params.qty,
    expectedTotalPrice: params.expectedTotalPrice,
    transactionId: params.transactionId,
    idempotencyKey: params.idempotencyKey,
    seenTransactionIds: params.seenTransactionIds,
    allowNegative: params.allowNegative,
  };
}

export function evaluateCurrencyTransition(
  service: GovernanceService,
  candidate: CurrencyTransitionCandidate,
  opts?: { worldDay?: number; locationId?: string; playerId?: string }
): GovernanceResult {
  return service.authorizeTransition(candidate, {
    entityType: 'currency_transition',
    entityId: candidate.transactionId ?? candidate.currency,
    sourceType: candidate.sourceType ?? candidate.sinkType,
    sourceId: candidate.sourceId ?? candidate.sinkId,
    locationId: opts?.locationId,
    worldDay: opts?.worldDay,
    playerId: opts?.playerId,
    domains: ['economy'],
    operation: candidate.direction === 'credit' ? 'currency_credit' : 'currency_debit',
  });
}

export function buildResourceTransition(params: {
  operation: ResourceOperationKind;
  inputs: ResourceTransitionCandidate['inputs'];
  outputs: ResourceTransitionCandidate['outputs'];
  sourceType?: string;
  sourceId?: string;
  reason?: string;
  transactionId?: string;
  idempotencyKey?: string;
  seenTransactionIds?: ReadonlySet<string>;
  allowsDesignedLoss?: boolean;
  isDesignedFailure?: boolean;
  transferOutputs?: ResourceTransitionCandidate['transferOutputs'];
}): ResourceTransitionCandidate {
  return {
    entityType: 'resource_transition',
    operation: params.operation,
    inputs: params.inputs,
    outputs: params.outputs,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    reason: params.reason,
    transactionId: params.transactionId,
    idempotencyKey: params.idempotencyKey,
    seenTransactionIds: params.seenTransactionIds,
    allowsDesignedLoss: params.allowsDesignedLoss,
    isDesignedFailure: params.isDesignedFailure,
    transferOutputs: params.transferOutputs,
  };
}

export function evaluateResourceTransition(
  service: GovernanceService,
  candidate: ResourceTransitionCandidate,
  opts?: { worldDay?: number; locationId?: string; playerId?: string }
): GovernanceResult {
  return service.authorizeTransition(candidate, {
    entityType: 'resource_transition',
    entityId: candidate.transactionId ?? candidate.sourceId ?? candidate.operation,
    sourceType: candidate.sourceType,
    sourceId: candidate.sourceId,
    locationId: opts?.locationId,
    worldDay: opts?.worldDay,
    playerId: opts?.playerId,
    domains: ['economy'],
    operation: `resource_${candidate.operation}`,
  });
}
