// ============================================================================
// THIÊN ĐẠO V1.0 – TEST: PROVENANCE TRACKING & LEGACY OWNERSHIP
// ============================================================================

import assert from 'node:assert/strict';
import {
  GOVERNANCE_RULESET_VERSION,
  ProvenanceService,
  createDefaultGovernanceService,
} from '../index';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('=== provenance.test.ts ===');

test('full provenance record answers origin, generator, location, worldDay, policies, and exceptions', () => {
  const svc = new ProvenanceService(GOVERNANCE_RULESET_VERSION);
  const rec = svc.record({
    entityId: 'truc_co_dan',
    sourceType: 'ruin_chest',
    sourceId: 'ruin_dong_lam_1',
    generatorId: 'ruin_loot_table',
    locationId: 'loc_ruin_1',
    worldDay: 42,
    generationSeed: 9001,
    policyIds: ['item.metadata_valid', 'reward.provenance_and_source'],
    exceptionIds: ['ex_ruin_bonus_1'],
    ownershipKind: 'new_generation',
  });

  assert.equal(rec.sourceType, 'ruin_chest');
  assert.equal(rec.sourceId, 'ruin_dong_lam_1');
  assert.equal(rec.generatorId, 'ruin_loot_table');
  assert.equal(rec.locationId, 'loc_ruin_1');
  assert.equal(rec.worldDay, 42);
  assert.equal(rec.generationSeed, 9001);
  assert.equal(rec.rulesetVersion, GOVERNANCE_RULESET_VERSION);
  assert.deepEqual(rec.policyIds, ['item.metadata_valid', 'reward.provenance_and_source']);
  assert.deepEqual(rec.exceptionIds, ['ex_ruin_bonus_1']);

  const retrieved = svc.get('truc_co_dan');
  assert.ok(retrieved);
  assert.equal(svc.has('truc_co_dan'), true);
  assert.equal(svc.listByEntity('truc_co_dan').length, 1);
});

test('markLegacyOwnership tracks pre-governance save v5 assets separately', () => {
  const svc = new ProvenanceService();
  svc.markLegacyOwnership('old_sword_1', {
    instanceKey: 'equipped_weapon',
    worldDay: 100,
    note: 'Loaded from save v5',
  });
  const rec = svc.get('old_sword_1', 'equipped_weapon');
  assert.ok(rec);
  assert.equal(rec.ownershipKind, 'legacy_ownership');
  assert.equal(rec.sourceType, 'legacy_save_v5');
  assert.equal(svc.getSummary().legacyOwnershipCount, 1);
});

test('pipeline records provenance when sourceType/entityId provided and warns when missing', () => {
  const gov = createDefaultGovernanceService({ mode: 'strict' });
  const item = {
    id: 'test_herb_prov',
    name: 'Linh Thảo Test',
    category: 'linh_thao',
    price: 20,
    rarity: 'Phàm',
    grade: 'pham',
    gradeTier: 'pham',
  };

  const missingRes = gov.auditEntity(item, {
    entityType: 'item',
    entityId: item.id,
    targetType: 'candidate',
    domains: ['items'],
  });
  assert.equal(missingRes.status, 'warn');
  assert.ok(missingRes.warnings.some((w) => w.ruleId === 'item.provenance_present'));

  const trackedRes = gov.evaluateCandidate(item, {
    entityType: 'item',
    entityId: item.id,
    targetType: 'candidate',
    domains: ['items'],
    sourceType: 'herb_gather',
    sourceId: 'loc_forest',
    locationId: 'loc_forest',
    worldDay: 12,
  });
  assert.equal(trackedRes.status, 'pass');
  const prov = gov.provenance.get(item.id);
  assert.ok(prov);
  assert.equal(prov.sourceType, 'herb_gather');
  assert.equal(prov.worldDay, 12);
});

console.log(`ALL ${passed} provenance tests passed.`);
