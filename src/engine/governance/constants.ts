// ============================================================================
// THIÊN ĐẠO V1.0 – CANONICAL GOVERNANCE CONSTANTS
// ============================================================================

import type {
  GovernanceDomain,
  GovernanceMode,
  GovernancePrecedenceTier,
  GovernanceSeverity,
  GovernanceStatus,
} from './types';

export const DEFAULT_GOVERNANCE_MODE: GovernanceMode = 'audit';

export const GOVERNANCE_DOMAINS: readonly GovernanceDomain[] = [
  'common',
  'items',
  'techniques',
  'equipment',
  'shops',
  'economy',
  'rewards',
  'cultivation',
  'factions',
  'world',
  'events',
  'quests',
  'bosses',
  'npcs',
  'crafting',
  'exploration',
  'pets',
  'legacy',
  'save_migration',
  'dece',
] as const;

export const GOVERNANCE_DOMAIN_SET: ReadonlySet<string> = new Set(GOVERNANCE_DOMAINS);

export const GOVERNANCE_SEVERITIES: readonly GovernanceSeverity[] = [
  'info',
  'warning',
  'major',
  'critical',
] as const;

export const GOVERNANCE_SEVERITY_SET: ReadonlySet<string> = new Set(GOVERNANCE_SEVERITIES);

export const GOVERNANCE_SEVERITY_RANK: Record<GovernanceSeverity, number> = {
  info: 0,
  warning: 1,
  major: 2,
  critical: 3,
};

export const GOVERNANCE_STATUSES: readonly GovernanceStatus[] = [
  'pass',
  'warn',
  'block',
  'quarantine',
  'override_required',
] as const;

/**
 * Deterministic decision precedence (lower number = higher priority):
 * 1. Hard invariant (cannot be overridden in normal gameplay).
 * 2. World / location constraints.
 * 3. Progression constraints.
 * 4. Source-specific constraints.
 * 5. Balance warnings.
 * 6. Presentation warnings.
 */
export const GOVERNANCE_PRECEDENCE_RANK: Record<GovernancePrecedenceTier, number> = {
  hard_invariant: 1,
  world_location: 2,
  progression: 3,
  source_specific: 4,
  balance_warning: 5,
  presentation_warning: 6,
};

export const MAX_GOVERNANCE_AUDIT_LOG_ENTRIES = 1000;
export const MAX_GOVERNANCE_CACHE_ENTRIES = 2000;
