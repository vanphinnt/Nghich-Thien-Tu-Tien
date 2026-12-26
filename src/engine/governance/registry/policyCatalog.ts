// ============================================================================
// THIÊN ĐẠO V1.5.1 – CANONICAL POLICY CATALOG & DIAGNOSTICS
// Indexes the 82 live registered rules into 12 stable policy contracts without
// duplicating rule logic, and provides bounded runtime diagnostics snapshots.
// ============================================================================

import { getSharedGovernanceService } from '../serviceProvider';
import { getRejectedCandidates } from '../supply/generationPipeline';
import { getRuntimeEconomicLedger } from '../transactions/transactionLedger';
import type { GovernanceDomain, GovernanceMode, GovernanceRule } from '../types';
import { GOVERNANCE_ENGINE_VERSION, GOVERNANCE_RULESET_VERSION } from '../version';
import { createDefaultRuleRegistry } from './registerDefaultRules';

export type GovernancePolicyId =
  | 'policy.item_eligibility'
  | 'policy.realm_grade_restriction'
  | 'policy.location_world_cap'
  | 'policy.reward_integrity'
  | 'policy.inventory_integrity'
  | 'policy.equipment_integrity'
  | 'policy.economy_integrity'
  | 'policy.crafting_integrity'
  | 'policy.quest_claim_idempotency'
  | 'policy.boss_spawn_defeat_integrity'
  | 'policy.entity_lifecycle'
  | 'policy.save_load_integrity';

export interface GovernancePolicyDescriptor {
  policyId: GovernancePolicyId;
  displayName: string;
  domains: readonly GovernanceDomain[];
  acceptCriteria: string;
  rejectCriteria: string;
  rulePrefixesOrIds: readonly string[];
}

export interface GovernancePolicyView extends GovernancePolicyDescriptor {
  ruleIds: string[];
  criticalRuleCount: number;
  majorRuleCount: number;
  warningRuleCount: number;
}

export const GOVERNANCE_POLICY_CATALOG: readonly GovernancePolicyDescriptor[] = [
  {
    policyId: 'policy.item_eligibility',
    displayName: 'Item Eligibility & Provenance',
    domains: ['items', 'common'],
    acceptCriteria: 'Item has unique stable ID, valid metadata, valid grade, and traceable provenance.',
    rejectCriteria: 'Missing/duplicate ID, invalid metadata, or untrusted missing source in strict mode.',
    rulePrefixesOrIds: ['common.valid_entity_envelope', 'item.'],
  },
  {
    policyId: 'policy.realm_grade_restriction',
    displayName: 'Realm, Grade & Technique Bounds',
    domains: ['cultivation', 'techniques', 'shops'],
    acceptCriteria: 'Realm transitions, technique bounds, heritage volumes, and manual grades respect ceilings.',
    rejectCriteria: 'Invalid realm skip, out-of-order heritage volume, or manual exceeding ceiling.',
    rulePrefixesOrIds: ['progression.', 'technique.', 'trueshop.manual_max_realm_ceiling', 'shop.manual_max_realm_ceiling'],
  },
  {
    policyId: 'policy.location_world_cap',
    displayName: 'Location, Continent & World Power Cap',
    domains: ['world', 'shops'],
    acceptCriteria: 'Location hierarchy, graph connectivity, and continent/sect ceilings remain valid.',
    rejectCriteria: 'Orphan location, broken graph edge, or shop stock above continent/sect ceiling.',
    rulePrefixesOrIds: ['location.', 'shop.continent_', 'shop.sect_tier_', 'shop.ordinary_no_sect_exclusive'],
  },
  {
    policyId: 'policy.reward_integrity',
    displayName: 'Reward Settlement & Context Integrity',
    domains: ['rewards'],
    acceptCriteria: 'Reward claim has valid source, realm alignment, bounded value, and unique claim key.',
    rejectCriteria: 'Duplicate claim, missing provenance/source, or abnormal value exceeding bounds.',
    rulePrefixesOrIds: ['reward.'],
  },
  {
    policyId: 'policy.inventory_integrity',
    displayName: 'Inventory Quantity & Supply Integrity',
    domains: ['economy', 'items', 'shops'],
    acceptCriteria: 'Resource deltas are finite, non-negative after commit, and conserve supply quantities.',
    rejectCriteria: 'Negative stock, NaN/Inf quantity, or unbacked resource creation.',
    rulePrefixesOrIds: ['economy.resource_', 'shop.supply_context_complete', 'shop.sect_treasury_policy', 'shop.merchant_guild_policy', 'shop.inn_shop_policy', 'shop.heritage_volume_separation'],
  },
  {
    policyId: 'policy.equipment_integrity',
    displayName: 'Equipment Slots, Dual Rings & Upgrades',
    domains: ['equipment'],
    acceptCriteria: 'Slot matches item type, ring1/ring2 stay isolated, and upgradedGrade is preserved.',
    rejectCriteria: 'Cross-slot equip, shared ring mutation, or erased/downgraded upgradedGrade.',
    rulePrefixesOrIds: ['equipment.'],
  },
  {
    policyId: 'policy.economy_integrity',
    displayName: 'Economy Currency & Arbitrage Integrity',
    domains: ['economy'],
    acceptCriteria: 'Currencies stay non-negative, integer-bounded, balanced, and backed by valid source/sink.',
    rejectCriteria: 'Negative currency, duplicate credit, NaN/fractional leak, or unbalanced delta.',
    rulePrefixesOrIds: ['economy.currency_', 'economy.duplicate_credit', 'economy.balance_integrity', 'economy.buy_sell_arbitrage'],
  },
  {
    policyId: 'policy.crafting_integrity',
    displayName: 'Atomic Transaction & Crafting Integrity',
    domains: ['economy'],
    acceptCriteria: 'Transaction has unique ID, balanced deltas, and commits atomically with rollback on failure.',
    rejectCriteria: 'Duplicate transactionId/idempotencyKey, missing tx ID, or failed post-condition check.',
    rulePrefixesOrIds: ['transaction.'],
  },
  {
    policyId: 'policy.quest_claim_idempotency',
    displayName: 'Quest Lifecycle & Claim Idempotency',
    domains: ['quests'],
    acceptCriteria: 'Quest has valid identity, owner, target refs, and single reward claim per completion.',
    rejectCriteria: 'Duplicate reward claim, invalid status transition, or claim on expired/unowned quest.',
    rulePrefixesOrIds: ['quest.'],
  },
  {
    policyId: 'policy.boss_spawn_defeat_integrity',
    displayName: 'Boss 4-Layer Spawn & Defeat Integrity',
    domains: ['bosses'],
    acceptCriteria: 'Boss definition, spawn instance, battle instance, and defeat claim match current cycle.',
    rejectCriteria: 'Stale callback from previous cycle, already-finalized battle, or duplicate defeat reward.',
    rulePrefixesOrIds: ['boss.'],
  },
  {
    policyId: 'policy.entity_lifecycle',
    displayName: 'NPC, Faction & World Event Lifecycle',
    domains: ['npcs', 'factions', 'events'],
    acceptCriteria: 'Living entities operate within valid bounds; dead NPCs & destroyed factions stay immutable.',
    rejectCriteria: 'Living action on dead NPC, recovery of destroyed faction, or stale/duplicate event choice.',
    rulePrefixesOrIds: ['npc.', 'faction.', 'event.'],
  },
  {
    policyId: 'policy.save_load_integrity',
    displayName: 'DECE Save Compatibility & No Fabrication',
    domains: ['dece'],
    acceptCriteria: 'Save migration preserves Schema v5, unknown fields, and rolls back on critical failure.',
    rejectCriteria: 'Synthetic value fabrication, lost protected domain field, or invalid DECE profile.',
    rulePrefixesOrIds: ['dece.'],
  },
];

function ruleMatchesPattern(ruleId: string, patterns: readonly string[]): boolean {
  return patterns.some((p) => (p.endsWith('.') || p.endsWith('_') ? ruleId.startsWith(p) : ruleId === p));
}

export function getGovernancePolicyCatalog(rules?: readonly GovernanceRule[]): GovernancePolicyView[] {
  const activeRules = rules ?? createDefaultRuleRegistry().getAll({ includeDisabled: true });
  return GOVERNANCE_POLICY_CATALOG.map((policy) => {
    const matched = activeRules.filter((r) => ruleMatchesPattern(r.id, policy.rulePrefixesOrIds));
    return {
      ...policy,
      ruleIds: matched.map((r) => r.id),
      criticalRuleCount: matched.filter((r) => r.severity === 'critical').length,
      majorRuleCount: matched.filter((r) => r.severity === 'major').length,
      warningRuleCount: matched.filter((r) => r.severity === 'warning').length,
    };
  });
}

export function validatePolicyCatalogCoverage(): {
  ok: boolean;
  totalRules: number;
  coveredRuleCount: number;
  uncoveredRuleIds: string[];
  emptyPolicyIds: GovernancePolicyId[];
} {
  const activeRules = createDefaultRuleRegistry().getAll({ includeDisabled: true });
  const views = getGovernancePolicyCatalog(activeRules);
  const covered = new Set<string>();
  const emptyPolicyIds: GovernancePolicyId[] = [];
  for (const v of views) {
    if (v.ruleIds.length === 0) emptyPolicyIds.push(v.policyId);
    for (const rid of v.ruleIds) covered.add(rid);
  }
  const uncoveredRuleIds = activeRules.map((r) => r.id).filter((id) => !covered.has(id));
  return {
    ok: uncoveredRuleIds.length === 0 && emptyPolicyIds.length === 0,
    totalRules: activeRules.length,
    coveredRuleCount: covered.size,
    uncoveredRuleIds,
    emptyPolicyIds,
  };
}

export interface GovernanceDiagnosticsSnapshot {
  engineVersion: string;
  rulesetVersion: string;
  mode: GovernanceMode;
  totalRules: number;
  enabledRules: number;
  policyCount: number;
  auditEntriesCount: number;
  rejectedAuditCount: number;
  warningAuditCount: number;
  recentAuditEntries: Array<{
    auditId: string;
    entityId?: string;
    operation?: string;
    status: string;
    mode: string;
    domainHints: GovernanceDomain[];
    violationRuleIds: string[];
  }>;
  rejectedCandidatesCount: number;
  ledgerSize: number;
  ledgerCommittedCount: number;
  ledgerEvictedCount: number;
  provenanceTotalRecords: number;
  activeExceptionsCount: number;
}

export function getGovernanceDiagnosticsSnapshot(recentLimit = 20): GovernanceDiagnosticsSnapshot {
  const service = getSharedGovernanceService();
  const ledger = getRuntimeEconomicLedger();
  const allAudit = service.auditLog.getAll();
  const regValidation = service.registry.validateRegistry();
  const recentAudit = allAudit.slice(-Math.max(1, recentLimit)).map((e) => ({
    auditId: e.auditId,
    entityId: e.entityId,
    operation: e.operation,
    status: e.status,
    mode: e.mode,
    domainHints: [...e.domainHints],
    violationRuleIds: e.violations.map((v) => v.ruleId),
  }));

  return {
    engineVersion: GOVERNANCE_ENGINE_VERSION,
    rulesetVersion: GOVERNANCE_RULESET_VERSION,
    mode: service.getMode(),
    totalRules: regValidation.totalRules,
    enabledRules: regValidation.enabledRules,
    policyCount: GOVERNANCE_POLICY_CATALOG.length,
    auditEntriesCount: allAudit.length,
    rejectedAuditCount: allAudit.filter(
      (e) => e.status === 'block' || e.status === 'quarantine' || e.status === 'override_required'
    ).length,
    warningAuditCount: allAudit.filter((e) => e.status === 'warn').length,
    recentAuditEntries: recentAudit,
    rejectedCandidatesCount: getRejectedCandidates().length,
    ledgerSize: ledger.getSize(),
    ledgerCommittedCount: ledger.getCommittedCount(),
    ledgerEvictedCount: ledger.getEvictedCount(),
    provenanceTotalRecords: service.provenance.getSummary().totalRecords,
    activeExceptionsCount: service.exceptions.getAll().length,
  };
}
