// ============================================================================
// THIÊN ĐẠO V1.0 – EXCEPTION TYPES
// Scoped, auditable, expiring exceptions (never unbounded globals or invariants).
// ============================================================================

import type { GovernanceException } from '../types';

export type { GovernanceException };

export interface ExceptionAuditRecord {
  seq: number;
  exceptionId: string;
  ruleId: string;
  entityId?: string;
  sourceType?: string;
  sourceId?: string;
  locationId?: string;
  worldDay?: number;
  outcome: 'applied' | 'rejected_expired' | 'rejected_scope' | 'rejected_hard_invariant';
  reason: string;
}
