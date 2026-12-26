// ============================================================================
// THIÊN ĐẠO V1.2 – PROGRESSION ADAPTERS
// Pure helpers evaluating EXP, Realm, Breakthrough, and Technique Mastery
// transitions through GovernanceService without altering game formulas.
// ============================================================================

import type { GovernanceService } from '../core/GovernanceService';
import type { GovernanceResult } from '../types';
import type {
  BreakthroughCandidate,
  ExpTransitionCandidate,
  RealmTransitionCandidate,
  TechniqueMasteryCandidate,
} from './progressionTypes';

export function evaluateExpTransition(
  service: GovernanceService,
  params: Omit<ExpTransitionCandidate, 'entityType'>
): GovernanceResult {
  const candidate: ExpTransitionCandidate = {
    ...params,
    entityType: 'exp_transition',
  };
  return service.authorizeTransition(candidate, {
    entityType: 'exp_transition',
    entityId: params.transactionId ?? 'exp',
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    playerRealmIndex: params.realmIndex,
    domains: ['cultivation'],
    operation: 'exp_grant',
  });
}

export function evaluateRealmTransition(
  service: GovernanceService,
  params: Omit<RealmTransitionCandidate, 'entityType'>
): GovernanceResult {
  const candidate: RealmTransitionCandidate = {
    ...params,
    entityType: 'realm_transition',
  };
  return service.authorizeTransition(candidate, {
    entityType: 'realm_transition',
    entityId: `r${params.beforeRealm}s${params.beforeStage}_to_r${params.afterRealm}s${params.afterStage}`,
    sourceType: 'realm_transition',
    sourceId: params.reason ?? 'breakthrough',
    playerRealmIndex: params.beforeRealm,
    domains: ['cultivation'],
    operation: 'realm_transition',
  });
}

export function evaluateBreakthroughTransition(
  service: GovernanceService,
  params: Omit<BreakthroughCandidate, 'entityType'>
): GovernanceResult {
  const candidate: BreakthroughCandidate = {
    ...params,
    entityType: 'breakthrough_transition',
  };
  return service.authorizeTransition(candidate, {
    entityType: 'breakthrough_transition',
    entityId: `bt_r${params.beforeRealm}s${params.beforeStage}_to_r${params.targetRealm}`,
    sourceType: 'breakthrough',
    sourceId: `realm_${params.targetRealm}`,
    playerRealmIndex: params.beforeRealm,
    domains: ['cultivation'],
    operation: 'breakthrough',
  });
}

export function evaluateTechniqueMasteryTransition(
  service: GovernanceService,
  params: Omit<TechniqueMasteryCandidate, 'entityType'>
): GovernanceResult {
  const candidate: TechniqueMasteryCandidate = {
    ...params,
    entityType: 'technique_mastery_transition',
  };
  return service.authorizeTransition(candidate, {
    entityType: 'technique_mastery_transition',
    entityId: params.techniqueId,
    sourceType: 'technique_mastery',
    sourceId: params.techniqueId,
    playerRealmIndex: params.playerRealmIndex,
    domains: ['techniques'],
    operation: 'technique_mastery',
  });
}
