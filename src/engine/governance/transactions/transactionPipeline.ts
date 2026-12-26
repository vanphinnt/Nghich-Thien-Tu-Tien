// ============================================================================
// THIÊN ĐẠO V1.2 – 6-STEP ATOMIC TRANSACTION PIPELINE
//   1. Prepare
//   2. Validate preconditions
//   3. Evaluate governance
//   4. Commit (pure builder)
//   5. Verify postconditions
//   6. Record audit ledger (ONLY after commit/rejection outcome is finalized!)
// On any rejection, postcondition failure, or thrown error, returns the
// exact original state reference untouched with zero partial mutation.
// ============================================================================

import type { GovernanceService } from '../core/GovernanceService';
import type { GovernanceMode, GovernanceResult } from '../types';
import type { EconomicLedger } from './transactionLedger';
import type {
  TransactionCommitOutcome,
  TransactionContext,
} from './transactionTypes';

export interface AtomicTransactionOptions<TState> {
  service: GovernanceService;
  ledger: EconomicLedger;
  currentState: TState;
  tx: TransactionContext;
  /** Optional precondition check before governance evaluation. */
  validatePreconditions?: () => { ok: boolean; reason?: string };
  /** Pure immutable commit builder returning the next state. */
  commit: () => TState;
  /** Optional postcondition check verifying the committed state invariants. */
  verifyPostconditions?: (nextState: TState) => { ok: boolean; reason?: string };
  /** Explicit enforcement mode override (defaults to service.getMode()). */
  forceMode?: GovernanceMode;
}

export function executeAtomicTransaction<TState>(
  opts: AtomicTransactionOptions<TState>
): TransactionCommitOutcome<TState> {
  const { service, ledger, currentState, tx } = opts;
  const effectiveMode = opts.forceMode ?? service.getMode();
  const dedupKey = tx.idempotencyKey ?? tx.transactionId;

  // Step 1: Prepare & fast duplicate check against committed ledger
  if (ledger.hasCommitted(dedupKey) || ledger.hasCommitted(tx.transactionId)) {
    const decision: GovernanceResult = {
      status: 'block',
      accepted: false,
      violations: [
        {
          ruleId: 'transaction.no_duplicate_commit',
          severity: 'critical',
          entityType: 'transaction_context',
          entityId: dedupKey,
          message: `Bỏ qua giao dịch trùng lặp "${dedupKey}" (đã commit trước đó).`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ],
      warnings: [],
      appliedExceptions: [],
      rulesetVersion: service.rulesetVersion,
      mode: effectiveMode,
    };
    return {
      status: 'duplicate_skipped',
      accepted: false,
      committed: false,
      duplicate: true,
      state: currentState,
      decision,
    };
  }

  // Step 2: Preconditions (exception-safe rollback)
  if (opts.validatePreconditions) {
    let pre: { ok: boolean; reason?: string };
    try {
      pre = opts.validatePreconditions();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const decision: GovernanceResult = {
        status: 'block',
        accepted: false,
        violations: [
          {
            ruleId: 'transaction.balance_balanced',
            severity: 'major',
            entityType: 'transaction_context',
            entityId: tx.transactionId,
            message: errMsg,
            violationAction: 'block',
          },
        ],
        warnings: [],
        appliedExceptions: [],
        rulesetVersion: service.rulesetVersion,
        mode: effectiveMode,
      };
      const entry = ledger.record({
        transactionId: tx.transactionId,
        idempotencyKey: tx.idempotencyKey,
        eventType: tx.transactionType,
        status: 'rolled_back',
        source: tx.source,
        target: tx.target,
        currencyDeltas: tx.currencyDeltas,
        inputResources: tx.inputResources,
        outputResources: tx.outputResources,
        expDelta: tx.expDelta,
        generationReason: tx.generationReason,
        worldDay: tx.worldDay,
        locationId: tx.locationId,
        policyVersion: tx.policyVersion,
        decisionStatus: 'block',
        error: errMsg,
      });
      return {
        status: 'rolled_back',
        accepted: false,
        committed: false,
        duplicate: false,
        state: currentState,
        decision,
        ledgerEntry: entry ?? undefined,
        error: errMsg,
      };
    }
    if (!pre.ok) {
      const decision: GovernanceResult = {
        status: 'block',
        accepted: false,
        violations: [
          {
            ruleId: 'transaction.balance_balanced',
            severity: 'major',
            entityType: 'transaction_context',
            entityId: tx.transactionId,
            message: pre.reason ?? 'Precondition không đạt.',
            violationAction: 'block',
          },
        ],
        warnings: [],
        appliedExceptions: [],
        rulesetVersion: service.rulesetVersion,
        mode: effectiveMode,
      };
      const entry = ledger.record({
        transactionId: tx.transactionId,
        idempotencyKey: tx.idempotencyKey,
        eventType: tx.transactionType,
        status: 'rejected',
        source: tx.source,
        target: tx.target,
        currencyDeltas: tx.currencyDeltas,
        inputResources: tx.inputResources,
        outputResources: tx.outputResources,
        expDelta: tx.expDelta,
        generationReason: tx.generationReason,
        worldDay: tx.worldDay,
        locationId: tx.locationId,
        policyVersion: tx.policyVersion,
        decisionStatus: decision.status,
        error: pre.reason,
      });
      return {
        status: 'rejected',
        accepted: false,
        committed: false,
        duplicate: false,
        state: currentState,
        decision,
        ledgerEntry: entry ?? undefined,
        error: pre.reason,
      };
    }
  }

  // Step 3: Evaluate governance (reusing GovernanceService + RuleRegistry)
  const seenKeys = new Set<string>([
    ...ledger.getCommittedKeySet(),
    ...ledger.getCommittedTxIdSet(),
    ...(tx.seenTransactionIds ?? []),
  ]);
  const enrichedTx: TransactionContext = { ...tx, seenTransactionIds: seenKeys };
  const rawDecision = service.authorizeTransition(enrichedTx, {
    entityType: 'transaction_context',
    entityId: tx.transactionId,
    sourceType: tx.transactionType,
    sourceId: tx.source,
    locationId: tx.locationId,
    worldDay: tx.worldDay,
    playerId: tx.playerId,
    domains: ['economy', 'rewards', 'cultivation'],
    operation: tx.transactionType,
  });

  const accepted =
    rawDecision.status === 'pass' ||
    rawDecision.status === 'warn' ||
    effectiveMode === 'audit';
  const decision: GovernanceResult = {
    ...rawDecision,
    mode: effectiveMode,
    accepted,
  };

  if (!decision.accepted) {
    const entry = ledger.record({
      transactionId: tx.transactionId,
      idempotencyKey: tx.idempotencyKey,
      eventType: tx.transactionType,
      status: 'rejected',
      source: tx.source,
      target: tx.target,
      currencyDeltas: tx.currencyDeltas,
      inputResources: tx.inputResources,
      outputResources: tx.outputResources,
      expDelta: tx.expDelta,
      generationReason: tx.generationReason,
      worldDay: tx.worldDay,
      locationId: tx.locationId,
      policyVersion: tx.policyVersion,
      decisionStatus: decision.status,
      exceptionRefs: decision.appliedExceptions.length > 0 ? decision.appliedExceptions : undefined,
      error: decision.violations[0]?.message,
    });
    return {
      status: 'rejected',
      accepted: false,
      committed: false,
      duplicate: false,
      state: currentState,
      decision,
      ledgerEntry: entry ?? undefined,
      error: decision.violations[0]?.message,
    };
  }

  // Step 4 & 5: Pure commit + postcondition check with full rollback safety
  let nextState: TState;
  try {
    nextState = opts.commit();
    if (opts.verifyPostconditions) {
      const post = opts.verifyPostconditions(nextState);
      if (!post.ok) {
        const entry = ledger.record({
          transactionId: tx.transactionId,
          idempotencyKey: tx.idempotencyKey,
          eventType: tx.transactionType,
          status: 'rolled_back',
          source: tx.source,
          target: tx.target,
          currencyDeltas: tx.currencyDeltas,
          inputResources: tx.inputResources,
          outputResources: tx.outputResources,
          expDelta: tx.expDelta,
          generationReason: tx.generationReason,
          worldDay: tx.worldDay,
          locationId: tx.locationId,
          policyVersion: tx.policyVersion,
          decisionStatus: 'block',
          error: post.reason ?? 'Postcondition verification failed',
        });
        return {
          status: 'rolled_back',
          accepted: true,
          committed: false,
          duplicate: false,
          state: currentState,
          decision: { ...decision, accepted: false, status: 'block' },
          ledgerEntry: entry ?? undefined,
          error: post.reason ?? 'Postcondition verification failed',
        };
      }
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const entry = ledger.record({
      transactionId: tx.transactionId,
      idempotencyKey: tx.idempotencyKey,
      eventType: tx.transactionType,
      status: 'rolled_back',
      source: tx.source,
      target: tx.target,
      currencyDeltas: tx.currencyDeltas,
      inputResources: tx.inputResources,
      outputResources: tx.outputResources,
      expDelta: tx.expDelta,
      generationReason: tx.generationReason,
      worldDay: tx.worldDay,
      locationId: tx.locationId,
      policyVersion: tx.policyVersion,
      decisionStatus: 'block',
      error: errMsg,
    });
    return {
      status: 'rolled_back',
      accepted: true,
      committed: false,
      duplicate: false,
      state: currentState,
      decision: { ...decision, accepted: false, status: 'block' },
      ledgerEntry: entry ?? undefined,
      error: errMsg,
    };
  }

  // Step 6: Record finalized committed entry ONLY after commit + postconditions succeed
  const entry = ledger.record({
    transactionId: tx.transactionId,
    idempotencyKey: tx.idempotencyKey,
    eventType: tx.transactionType,
    status: 'committed',
    source: tx.source,
    target: tx.target,
    currencyDeltas: tx.currencyDeltas,
    inputResources: tx.inputResources,
    outputResources: tx.outputResources,
    expDelta: tx.expDelta,
    generationReason: tx.generationReason,
    worldDay: tx.worldDay,
    locationId: tx.locationId,
    policyVersion: tx.policyVersion,
    decisionStatus: decision.status,
    exceptionRefs: decision.appliedExceptions.length > 0 ? decision.appliedExceptions : undefined,
  });

  return {
    status: 'committed',
    accepted: true,
    committed: true,
    duplicate: false,
    state: nextState,
    decision,
    ledgerEntry: entry ?? undefined,
  };
}
