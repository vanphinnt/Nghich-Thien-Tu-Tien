// ============================================================================
// THIÊN ĐẠO V1.1 – GOVERNED GENERATION & COMMIT PIPELINE
// Enforces:
//   Generate Candidate -> Normalize Context -> Evaluate -> Decision
//   -> Record Rejected Candidate OR Commit with Provenance
// Guarantees zero partial commit on rejection or commit exception.
// Supports selective per-flow enforcement (default: 'audit' globally).
// ============================================================================

import type { ItemDef } from '../../../types/game';
import type { GovernanceService } from '../core/GovernanceService';
import type { GovernanceContext, GovernanceMode, GovernanceProvenance, GovernanceResult } from '../types';
import { normalizeSupplyContext, type SupplyContext } from './supplyContext';

export interface RejectedCandidateRecord {
  seq: number;
  entityId: string;
  entityType: string;
  sourceType: string;
  sourceId?: string;
  locationId?: string;
  worldDay?: number;
  status: GovernanceResult['status'];
  mode: GovernanceMode;
  reason: string;
  ruleIds: string[];
  auditId?: string;
}

export interface GovernedCommitOutcome<TState> {
  accepted: boolean;
  committed: boolean;
  state: TState;
  decision: GovernanceResult;
  provenance?: GovernanceProvenance;
  rejectedRecord?: RejectedCandidateRecord;
  error?: string;
}

export type GovernedFlowId =
  | 'ordinary_shop_buy'
  | 'sect_treasury_buy'
  | 'merchant_guild_refresh'
  | 'merchant_guild_buy'
  | 'inn_shop_buy'
  | 'npc_inventory_refresh'
  | 'npc_trade_buy'
  | 'quest_reward'
  | 'boss_drop'
  | 'roaming_boss_drop'
  | 'combat_drop'
  | 'event_reward'
  | 'secret_realm_reward'
  | 'ancient_ruin_reward'
  | 'auction_generation'
  | 'auction_settlement'
  | 'crafting'
  | 'synthesis'
  | 'cave_garden'
  | 'disciple_task'
  | 'narrative_origin'
  | 'narrative_dialogue'
  | 'starter_grant'
  | 'equipment_unsocket'
  | 'inventory_commit';

/**
 * Selective enforcement registry.
 * ALL flows default to inheriting the GovernanceService mode ('audit' by default)
 * so V1.1 never silently switches the entire game to strict mode.
 * Verified flows can be opted into 'strict' selectively during runtime/tests.
 */
const selectiveFlowModes = new Map<GovernedFlowId, GovernanceMode>();

export function setFlowEnforcementMode(flowId: GovernedFlowId, mode: GovernanceMode): void {
  selectiveFlowModes.set(flowId, mode);
}

export function clearFlowEnforcementMode(flowId?: GovernedFlowId): void {
  if (flowId) selectiveFlowModes.delete(flowId);
  else selectiveFlowModes.clear();
}

export function getFlowEnforcementMode(
  service: GovernanceService,
  flowId?: GovernedFlowId
): GovernanceMode {
  if (flowId && selectiveFlowModes.has(flowId)) {
    return selectiveFlowModes.get(flowId)!;
  }
  return service.getMode();
}

export function listFlowEnforcementOverrides(): Record<string, GovernanceMode> {
  return Object.fromEntries(selectiveFlowModes.entries());
}

const MAX_REJECTED_CANDIDATE_ENTRIES = 500;
const rejectedLedger: RejectedCandidateRecord[] = [];
let rejectedSeq = 0;

export function recordRejectedCandidate(
  entityId: string,
  entityType: string,
  context: GovernanceContext,
  decision: GovernanceResult
): RejectedCandidateRecord {
  rejectedSeq += 1;
  const firstViolation = decision.violations[0];
  const record: RejectedCandidateRecord = {
    seq: rejectedSeq,
    entityId,
    entityType,
    sourceType: context.sourceType ?? 'unknown_source',
    sourceId: context.sourceId,
    locationId: context.locationId,
    worldDay: context.worldDay,
    status: decision.status,
    mode: decision.mode ?? 'audit',
    reason: firstViolation?.message ?? `Candidate rejected with status "${decision.status}".`,
    ruleIds: Array.from(new Set(decision.violations.map((v) => v.ruleId))),
    auditId: decision.auditId,
  };
  rejectedLedger.push(record);
  if (rejectedLedger.length > MAX_REJECTED_CANDIDATE_ENTRIES) {
    rejectedLedger.shift();
  }
  return { ...record, ruleIds: [...record.ruleIds] };
}

export function getRejectedCandidates(): RejectedCandidateRecord[] {
  return rejectedLedger.map((r) => ({ ...r, ruleIds: [...r.ruleIds] }));
}

export function clearRejectedCandidates(): void {
  rejectedLedger.length = 0;
  rejectedSeq = 0;
}

/**
 * Contract guard: asserts a GovernanceResult explicitly accepted the candidate.
 * Used by contract tests and strict commit boundaries.
 */
export function assertAcceptedGovernanceDecision(
  decision: GovernanceResult | null | undefined,
  label = 'item commit'
): asserts decision is GovernanceResult {
  if (!decision) {
    throw new Error(`[Thiên Đạo Contract Violation] Attempted ${label} without GovernanceResult.`);
  }
  if (!decision.accepted) {
    throw new Error(
      `[Thiên Đạo Contract Violation] Attempted ${label} with rejected status "${decision.status}".`
    );
  }
}

/**
 * Standard V1.1 commit pipeline:
 *   1. Normalize SupplyContext (without guessing missing critical fields)
 *   2. Evaluate candidate through GovernanceService
 *   3. If rejected (!effectiveAccepted), record rejected candidate & return currentState UNTOUCHED
 *   4. Commit via commitFn(provenance, decision) atomically
 *   5. If commitFn throws, do not leave partial provenance recorded
 */
export function evaluateAndCommitItem<TState>(
  service: GovernanceService,
  currentState: TState,
  candidate: {
    item: ItemDef;
    qty: number;
    entityType?: string;
    instanceKey?: string;
  },
  rawContext: Partial<SupplyContext>,
  commitFn: (decision: GovernanceResult, provenance: GovernanceProvenance) => TState,
  opts?: {
    flowId?: GovernedFlowId;
    forceMode?: GovernanceMode;
  }
): GovernedCommitOutcome<TState> {
  const normalized = normalizeSupplyContext({
    ...rawContext,
    entityType: candidate.entityType ?? rawContext.entityType ?? 'item',
    entityId: rawContext.entityId ?? candidate.item.id,
    targetType: rawContext.targetType ?? 'candidate',
    domains: rawContext.domains ?? ['common', 'items', 'shops', 'rewards'],
  });

  const effectiveMode = opts?.forceMode ?? getFlowEnforcementMode(service, opts?.flowId);
  const serviceMode = service.getMode();

  let decision: GovernanceResult;
  if (effectiveMode !== serviceMode) {
    // Evaluate with explicit flow mode cleanly without mutating global singleton mode
    const rawResult = service.evaluateCandidate(candidate.item, {
      ...normalized,
      metadata: {
        ...(normalized.metadata ?? {}),
        flowId: opts?.flowId,
      },
    });
    const accepted =
      rawResult.status === 'pass' ||
      rawResult.status === 'warn' ||
      effectiveMode === 'audit';
    decision = {
      ...rawResult,
      mode: effectiveMode,
      accepted,
    };
  } else {
    decision = service.evaluateCandidate(candidate.item, {
      ...normalized,
      metadata: {
        ...(normalized.metadata ?? {}),
        flowId: opts?.flowId,
      },
    });
  }

  // Record rejected candidates even in audit mode when status is block/quarantine/override_required
  let rejectedRecord: RejectedCandidateRecord | undefined;
  if (decision.status === 'block' || decision.status === 'quarantine' || decision.status === 'override_required') {
    rejectedRecord = recordRejectedCandidate(
      candidate.item.id,
      normalized.entityType ?? 'item',
      normalized,
      decision
    );
  }

  if (!decision.accepted) {
    return {
      accepted: false,
      committed: false,
      state: currentState,
      decision,
      rejectedRecord,
    };
  }

  const provenance: GovernanceProvenance = {
    entityId: candidate.item.id,
    sourceType: normalized.sourceType,
    sourceId: normalized.sourceId,
    generatorId: opts?.flowId ?? normalized.operation ?? 'evaluateAndCommitItem',
    worldDay: normalized.worldDay,
    locationId: normalized.locationId,
    generationSeed: normalized.worldSeed,
    rulesetVersion: service.rulesetVersion,
    policyIds: [],
    exceptionIds: decision.appliedExceptions.length > 0 ? [...decision.appliedExceptions] : undefined,
    createdAt: normalized.worldDay,
    ownershipKind: normalized.isLegacyAsset
      ? 'legacy_ownership'
      : normalized.targetType === 'shop_stock'
        ? 'new_supply'
        : 'new_generation',
    metadata: normalized.generationReason
      ? { generationReason: normalized.generationReason, qty: candidate.qty }
      : { qty: candidate.qty },
  };

  try {
    const nextState = commitFn(decision, provenance);
    return {
      accepted: true,
      committed: true,
      state: nextState,
      decision,
      provenance,
      rejectedRecord,
    };
  } catch (err) {
    return {
      accepted: true,
      committed: false,
      state: currentState,
      decision,
      rejectedRecord,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Pure candidate evaluation helper for supply pools (shop refresh, merchant guild,
 * auction lot generation, NPC stock refresh). Never mutates caller state.
 */
export function evaluateSupplyCandidate(
  service: GovernanceService,
  item: ItemDef,
  rawContext: Partial<SupplyContext>,
  opts?: { flowId?: GovernedFlowId; forceMode?: GovernanceMode }
): GovernedCommitOutcome<null> {
  return evaluateAndCommitItem(
    service,
    null,
    { item, qty: 1, entityType: rawContext.entityType ?? 'shop_stock' },
    {
      ...rawContext,
      targetType: rawContext.targetType ?? 'shop_stock',
      domains: rawContext.domains ?? ['common', 'items', 'shops'],
    },
    () => null,
    opts
  );
}
