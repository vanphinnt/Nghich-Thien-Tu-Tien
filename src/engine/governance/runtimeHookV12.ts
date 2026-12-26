// ============================================================================
// THIÊN ĐẠO V1.2 – RUNTIME GOVERNANCE HOOK
// Thin, cycle-safe bridge connecting real gameplay commit points to:
//   - executeAtomicTransaction() (6-step atomic pipeline + EconomicLedger)
//   - reward.no_duplicate_claim / value_integrity / context_complete
//   - progression.breakthrough_* / material_requirements / technique_mastery
// Zero imports from src/data/* or gameplay engines (no circular TDZ risk!).
// Default mode stays 'audit' globally so legacy save v5 & existing UI/tests
// are never broken.
// ============================================================================

import type { EconomyCurrencyType, ResourceDeltaEntry } from './economy/economyTypes';
import type {
  BreakthroughCandidate,
  TechniqueMasteryCandidate,
} from './progression/progressionTypes';
import { evaluateBreakthroughTransition, evaluateTechniqueMasteryTransition } from './progression/progressionAdapters';
import type { RewardSettlementCandidate } from './rewards/rewardTypes';
import { getRuntimeGovernanceService } from './runtimeHook';
import { buildTransactionContext } from './transactions/transactionAdapters';
import { getRuntimeEconomicLedger } from './transactions/transactionLedger';
import { executeAtomicTransaction } from './transactions/transactionPipeline';
import type {
  TransactionCommitOutcome,
  TransactionType,
} from './transactions/transactionTypes';
import type { GovernanceMode, GovernanceResult } from './types';
import { GOVERNANCE_RULESET_VERSION } from './version';

export interface EconomyTxHookParams<TState> {
  currentState: TState;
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
  validatePreconditions?: () => { ok: boolean; reason?: string };
  commit: () => TState;
  verifyPostconditions?: (nextState: TState) => { ok: boolean; reason?: string };
  forceMode?: GovernanceMode;
}

/**
 * Runs a gameplay economy/reward/crafting mutation through the V1.2 6-step
 * atomic transaction pipeline and records its finalized outcome in the
 * bounded in-memory EconomicLedger (outside PlayerState).
 */
export function governEconomyTransaction<TState>(
  params: EconomyTxHookParams<TState>
): TransactionCommitOutcome<TState> {
  const tx = buildTransactionContext({
    transactionId: params.transactionId,
    idempotencyKey: params.idempotencyKey,
    transactionType: params.transactionType,
    source: params.source,
    target: params.target,
    playerId: params.playerId,
    currencyDeltas: params.currencyDeltas,
    inputResources: params.inputResources,
    outputResources: params.outputResources,
    expDelta: params.expDelta,
    worldDay: params.worldDay,
    locationId: params.locationId,
    generationReason: params.generationReason,
  });

  return executeAtomicTransaction<TState>({
    service: getRuntimeGovernanceService(),
    ledger: getRuntimeEconomicLedger(),
    currentState: params.currentState,
    tx,
    validatePreconditions: params.validatePreconditions,
    commit: params.commit,
    verifyPostconditions: params.verifyPostconditions,
    forceMode: params.forceMode,
  });
}

/**
 * Evaluates a reward settlement BEFORE mutating player currencies/EXP/items.
 * In default 'audit' mode, violations are recorded cleanly without blocking
 * legacy gameplay. In 'strict' mode, hard-invariant violations reject cleanly.
 */
export function governRewardSettlement(
  candidate: Omit<RewardSettlementCandidate, 'entityType'>,
  opts?: { forceMode?: GovernanceMode }
): GovernanceResult {
  const service = getRuntimeGovernanceService();
  const effectiveMode = opts?.forceMode ?? service.getMode();
  const ledger = getRuntimeEconomicLedger();
  const claimedKeys = new Set<string>([
    ...ledger.getCommittedKeySet(),
    ...(candidate.claimedKeys ?? []),
  ]);
  const full: RewardSettlementCandidate = {
    ...candidate,
    entityType: 'reward_settlement',
    claimedKeys,
    policyVersion: candidate.policyVersion ?? GOVERNANCE_RULESET_VERSION,
  };
  const raw = service.authorizeTransition(full, {
    entityType: 'reward_settlement',
    entityId: full.claimKey ?? `${full.sourceType}:${full.sourceId}`,
    sourceType: full.sourceType,
    sourceId: full.sourceId,
    playerRealmIndex: full.playerRealmIndex,
    locationId: full.locationId,
    domains: ['rewards'],
    operation: 'reward_settlement',
    metadata: full.generationReason ? { generationReason: full.generationReason } : undefined,
  });
  const accepted =
    raw.status === 'pass' || raw.status === 'warn' || effectiveMode === 'audit';
  return { ...raw, mode: effectiveMode, accepted };
}

export interface ExpTickHookParams<TState> {
  currentState: TState;
  idempotencyKey?: string;
  source: string;
  target: string;
  playerId?: string;
  expBefore: number;
  expDelta: number;
  currencyDeltas?: Array<{
    currency: EconomyCurrencyType;
    before: number;
    delta: number;
  }>;
  worldDay?: number;
  locationId?: string;
  generationReason: string;
  validatePreconditions?: () => { ok: boolean; reason?: string };
  commit: () => TState;
  verifyPostconditions?: (nextState: TState) => { ok: boolean; reason?: string };
  forceMode?: GovernanceMode;
}

/**
 * Lightweight V1.2.1 cultivation/seclusion EXP tick hook.
 * When caller supplies a retry idempotencyKey (derived deterministically from
 * transaction/attempt identity, never Date.now()/Math.random()), repeated calls
 * are deduplicated cleanly; when omitted, independent pure simulation steps
 * record cleanly without colliding across save reloads or cloned states.
 */
export function governExpTick<TState>(
  params: ExpTickHookParams<TState>
): TransactionCommitOutcome<TState> {
  const safeDelta = Number.isFinite(params.expDelta) ? Math.round(params.expDelta) : 0;
  const safeBefore = Number.isFinite(params.expBefore) ? Math.max(0, Math.round(params.expBefore)) : 0;
  return governEconomyTransaction<TState>({
    currentState: params.currentState,
    transactionId: params.idempotencyKey,
    idempotencyKey: params.idempotencyKey,
    transactionType: 'cultivation_tick',
    source: params.source,
    target: params.target,
    playerId: params.playerId,
    currencyDeltas: params.currencyDeltas,
    expDelta: { before: safeBefore, delta: safeDelta, after: safeBefore + safeDelta },
    worldDay: params.worldDay,
    locationId: params.locationId,
    generationReason: params.generationReason,
    validatePreconditions:
      params.validatePreconditions ??
      (() => {
        if (!Number.isFinite(params.expDelta) || params.expDelta < 0) {
          return { ok: false, reason: `EXP tick không hợp lệ (${params.expDelta}).` };
        }
        return { ok: true };
      }),
    commit: params.commit,
    verifyPostconditions: params.verifyPostconditions,
    forceMode: params.forceMode,
  });
}

/**
 * Evaluates a breakthrough attempt BEFORE mutating player realm/stage/materials.
 */
export function governBreakthrough(
  params: Omit<BreakthroughCandidate, 'entityType'>,
  opts?: { forceMode?: GovernanceMode }
): GovernanceResult {
  const service = getRuntimeGovernanceService();
  const effectiveMode = opts?.forceMode ?? service.getMode();
  const raw = evaluateBreakthroughTransition(service, params);
  const accepted =
    raw.status === 'pass' || raw.status === 'warn' || effectiveMode === 'audit';
  return { ...raw, mode: effectiveMode, accepted };
}

/**
 * Evaluates a technique manual learning / volume continuity transition BEFORE
 * mutating player.knownTechniques / techniqueComprehension.
 */
export function recordTechniqueMasteryEvent(
  params: Omit<TechniqueMasteryCandidate, 'entityType'>,
  opts?: { forceMode?: GovernanceMode }
): GovernanceResult {
  const service = getRuntimeGovernanceService();
  const effectiveMode = opts?.forceMode ?? service.getMode();
  const raw = evaluateTechniqueMasteryTransition(service, params);
  const accepted =
    raw.status === 'pass' || raw.status === 'warn' || effectiveMode === 'audit';
  return { ...raw, mode: effectiveMode, accepted };
}
