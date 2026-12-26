// ============================================================================
// THIÊN ĐẠO V1.2 – TRANSACTION ADAPTERS
// Lightweight builders used by runtime gameplay commit points & tests.
// ============================================================================

import type { EconomyCurrencyType, ResourceDeltaEntry } from '../economy/economyTypes';
import { GOVERNANCE_RULESET_VERSION } from '../version';
import type { TransactionContext, TransactionType } from './transactionTypes';

let txSequence = 0;

export function nextTransactionId(prefix: string, worldDay?: number): string {
  txSequence += 1;
  return `tx_${prefix}_d${worldDay ?? 0}_${txSequence}`;
}

export function resetTransactionSequence(): void {
  txSequence = 0;
}

export function resetTransactionSequenceForTests(): void {
  resetTransactionSequence();
}

export function buildTransactionContext(params: {
  transactionId?: string;
  idempotencyKey?: string;
  transactionType: TransactionType;
  source: string;
  target: string;
  playerId?: string;
  currencyDeltas?: Array<{
    currency: EconomyCurrencyType;
    before: number;
    delta: number;
    expectedTotalPrice?: number;
  }>;
  inputResources?: ResourceDeltaEntry[];
  outputResources?: ResourceDeltaEntry[];
  expDelta?: { before: number; delta: number; after?: number };
  worldDay?: number;
  locationId?: string;
  generationReason: string;
}): TransactionContext {
  const txId = params.transactionId ?? nextTransactionId(params.transactionType, params.worldDay);
  return {
    transactionId: txId,
    idempotencyKey: params.idempotencyKey,
    transactionType: params.transactionType,
    source: params.source,
    target: params.target,
    playerId: params.playerId,
    inputResources: params.inputResources ?? [],
    outputResources: params.outputResources ?? [],
    currencyDeltas: (params.currencyDeltas ?? []).map((c) => ({
      currency: c.currency,
      before: c.before,
      delta: c.delta,
      after: c.before + c.delta,
      expectedTotalPrice: c.expectedTotalPrice,
    })),
    expDelta: params.expDelta
      ? {
          before: params.expDelta.before,
          delta: params.expDelta.delta,
          after: params.expDelta.after ?? params.expDelta.before + params.expDelta.delta,
        }
      : undefined,
    worldDay: params.worldDay,
    locationId: params.locationId,
    generationReason: params.generationReason,
    policyVersion: GOVERNANCE_RULESET_VERSION,
  };
}
