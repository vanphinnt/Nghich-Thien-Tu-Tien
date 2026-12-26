// ============================================================================
// THIÊN ĐẠO V1.0 – GOVERNANCE TRANSACTION WRAPPER
// Evaluates proposed state transitions before commit without mutating source.
// ============================================================================

import type { GovernanceContext, GovernanceResult, GovernanceTransition } from '../types';
import type { GovernanceService } from './GovernanceService';

export interface GovernanceTransactionOutcome<TState> {
  result: GovernanceResult;
  committed: boolean;
  state: TState;
}

export function executeGovernedTransition<TState>(
  service: GovernanceService,
  currentState: TState,
  transition: GovernanceTransition<unknown>,
  buildNextState: () => TState,
  context: GovernanceContext
): GovernanceTransactionOutcome<TState> {
  const result = service.authorizeTransition(transition, {
    ...context,
    operation: context.operation ?? transition.transitionType,
    entityType: context.entityType ?? transition.entityType,
    entityId: context.entityId ?? transition.entityId,
    targetType: 'transition',
  });

  if (!result.accepted) {
    return {
      result,
      committed: false,
      state: currentState,
    };
  }

  return {
    result,
    committed: true,
    state: buildNextState(),
  };
}
