// ============================================================================
// THIÊN ĐẠO V1.0 – PROVENANCE SERVICE
// Answers where an entity came from, what generated it, where/when in world time,
// which ruleset/policies governed it, and whether any exception applied.
// Pure in-memory ledger keyed deterministically (no Math.random, no save mutation).
// ============================================================================

import { GOVERNANCE_RULESET_VERSION } from '../version';
import type { GovernanceProvenance } from '../types';
import type { ProvenanceRecordInput, ProvenanceSummary } from './ProvenanceTypes';

export class ProvenanceService {
  private readonly records = new Map<string, GovernanceProvenance>();
  private readonly rulesetVersion: string;

  constructor(rulesetVersion: string = GOVERNANCE_RULESET_VERSION) {
    this.rulesetVersion = rulesetVersion;
  }

  private buildKey(entityId: string, instanceKey?: string): string {
    return instanceKey ? `${entityId}::${instanceKey}` : entityId;
  }

  record(input: ProvenanceRecordInput, instanceKey?: string): GovernanceProvenance {
    const entry: GovernanceProvenance = {
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      generatorId: input.generatorId,
      entityId: input.entityId,
      worldDay: input.worldDay,
      locationId: input.locationId,
      generationSeed: input.generationSeed,
      rulesetVersion: this.rulesetVersion,
      policyIds: input.policyIds ? [...input.policyIds] : [],
      exceptionIds: input.exceptionIds && input.exceptionIds.length > 0 ? [...input.exceptionIds] : undefined,
      createdAt: input.worldDay,
      ownershipKind: input.ownershipKind ?? 'new_generation',
      metadata: input.metadata ? { ...input.metadata } : undefined,
    };
    this.records.set(this.buildKey(input.entityId, instanceKey), entry);
    return { ...entry, policyIds: [...entry.policyIds], exceptionIds: entry.exceptionIds ? [...entry.exceptionIds] : undefined };
  }

  markLegacyOwnership(
    entityId: string,
    opts?: { sourceId?: string; instanceKey?: string; worldDay?: number; note?: string }
  ): GovernanceProvenance {
    return this.record(
      {
        entityId,
        sourceType: 'legacy_save_v5',
        sourceId: opts?.sourceId ?? 'save_v5_pre_governance',
        generatorId: 'legacy_migration',
        worldDay: opts?.worldDay,
        policyIds: ['legacy.ownership_preserved'],
        ownershipKind: 'legacy_ownership',
        metadata: opts?.note ? { note: opts.note } : undefined,
      },
      opts?.instanceKey
    );
  }

  get(entityId: string, instanceKey?: string): GovernanceProvenance | undefined {
    const hit = this.records.get(this.buildKey(entityId, instanceKey));
    if (!hit) return undefined;
    return {
      ...hit,
      policyIds: [...hit.policyIds],
      exceptionIds: hit.exceptionIds ? [...hit.exceptionIds] : undefined,
      metadata: hit.metadata ? { ...hit.metadata } : undefined,
    };
  }

  has(entityId: string, instanceKey?: string): boolean {
    return this.records.has(this.buildKey(entityId, instanceKey));
  }

  listByEntity(entityId: string): GovernanceProvenance[] {
    const prefix = `${entityId}::`;
    const out: GovernanceProvenance[] = [];
    for (const [k, v] of this.records.entries()) {
      if (k === entityId || k.startsWith(prefix)) {
        out.push({
          ...v,
          policyIds: [...v.policyIds],
          exceptionIds: v.exceptionIds ? [...v.exceptionIds] : undefined,
        });
      }
    }
    return out;
  }

  getSummary(): ProvenanceSummary {
    let newGenerationCount = 0;
    let newSupplyCount = 0;
    let legacyOwnershipCount = 0;
    let withExceptionCount = 0;

    for (const rec of this.records.values()) {
      if (rec.ownershipKind === 'legacy_ownership') legacyOwnershipCount += 1;
      else if (rec.ownershipKind === 'new_supply') newSupplyCount += 1;
      else newGenerationCount += 1;
      if (rec.exceptionIds && rec.exceptionIds.length > 0) withExceptionCount += 1;
    }

    return {
      totalRecords: this.records.size,
      newGenerationCount,
      newSupplyCount,
      legacyOwnershipCount,
      withExceptionCount,
    };
  }

  clear(): void {
    this.records.clear();
  }
}
