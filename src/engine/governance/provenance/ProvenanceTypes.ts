// ============================================================================
// THIÊN ĐẠO V1.0 – PROVENANCE TYPES
// Out-of-save metadata tracking; requires zero schema v5 changes.
// ============================================================================

import type { GovernanceProvenance } from '../types';

export type { GovernanceProvenance };

export interface ProvenanceRecordInput {
  entityId: string;
  sourceType: string;
  sourceId?: string;
  generatorId?: string;
  worldDay?: number;
  locationId?: string;
  generationSeed?: number;
  policyIds?: string[];
  exceptionIds?: string[];
  ownershipKind?: 'new_generation' | 'new_supply' | 'legacy_ownership';
  metadata?: Record<string, unknown>;
}

export interface ProvenanceSummary {
  totalRecords: number;
  newGenerationCount: number;
  newSupplyCount: number;
  legacyOwnershipCount: number;
  withExceptionCount: number;
}
