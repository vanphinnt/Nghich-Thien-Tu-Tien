// ============================================================================
// THIÊN ĐẠO – SINGLE CANONICAL GOVERNANCE SINGLETON PROVIDER
// Unifies the single GovernanceService instance shared across index.ts,
// runtimeHook.ts, runtimeHookV12.ts, and runtimeHookV13.ts.
// Prevents accidental duplicate singletons while keeping audit mode default.
// ============================================================================

import { GovernanceService, type GovernanceServiceOptions } from './core/GovernanceService';
import { createDefaultRuleRegistry } from './registry/registerDefaultRules';

let sharedGovernanceSingleton: GovernanceService | null = null;

export function createGovernanceServiceWithDefaultRules(
  opts?: Omit<GovernanceServiceOptions, 'registry'>
): GovernanceService {
  return new GovernanceService({
    ...opts,
    registry: createDefaultRuleRegistry(),
  });
}

export function getSharedGovernanceService(): GovernanceService {
  if (!sharedGovernanceSingleton) {
    sharedGovernanceSingleton = createGovernanceServiceWithDefaultRules({
      mode: 'audit',
      enableCache: false,
      recordAudit: true,
    });
  }
  return sharedGovernanceSingleton;
}

export function setSharedGovernanceService(service: GovernanceService | null): void {
  sharedGovernanceSingleton = service;
}

export function withSharedGovernanceService<T>(
  service: GovernanceService,
  fn: () => T
): T {
  const prev = sharedGovernanceSingleton;
  sharedGovernanceSingleton = service;
  try {
    return fn();
  } finally {
    sharedGovernanceSingleton = prev;
  }
}
