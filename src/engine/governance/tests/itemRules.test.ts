// ============================================================================
// THIÊN ĐẠO V1.0 – TEST: ITEM, EQUIPMENT, ECONOMY & REWARD RULES
// ============================================================================

import assert from 'node:assert/strict';
import { ALL_ITEMS, ITEM_MAP } from '../../../data/gameData';
import type { EquipmentInstanceState, ItemDef } from '../../../types/game';
import {
  authorizeEquipmentGradeUpgrade,
  createDefaultGovernanceService,
  validateDualRingIsolation,
  validateEquipmentSlotAndInstance,
  validateItemDefinition,
} from '../index';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('=== itemRules.test.ts ===');

test('valid canonical ItemDef passes and duplicate ID in seenItemIds is blocked', () => {
  const svc = createDefaultGovernanceService({ mode: 'strict' });
  const sample = ITEM_MAP['hoi_xuan_dan'] ?? ALL_ITEMS[0];
  const ok = validateItemDefinition(svc, sample);
  assert.equal(ok.status, 'pass');
  assert.equal(ok.accepted, true);

  const seen = new Set<string>([sample.id]);
  const dup = validateItemDefinition(svc, sample, { seenItemIds: seen });
  assert.equal(dup.status, 'block');
  assert.equal(dup.accepted, false);
  assert.ok(dup.violations.some((v) => v.ruleId === 'item.unique_id'));
});

test('invalid category and negative price are blocked as hard invariants', () => {
  const svc = createDefaultGovernanceService({ mode: 'strict' });
  const badItem = {
    id: 'bad_item_1',
    name: '',
    category: 'khong_ton_tai',
    price: -50,
    rarity: 'Phàm',
    desc: 'broken',
    icon: '?',
  } as unknown as ItemDef;
  const res = validateItemDefinition(svc, badItem);
  assert.equal(res.status, 'block');
  assert.equal(res.accepted, false);
  assert.ok(res.violations.some((v) => v.ruleId === 'item.metadata_valid'));
});

test('dual-ring isolation blocks shared object reference and passes distinct cloned instances', () => {
  const svc = createDefaultGovernanceService({ mode: 'strict' });
  const shared: EquipmentInstanceState = {
    enhanceLevel: 2,
    refineLevel: 1,
    durability: 100,
    maxDurability: 100,
    appraised: true,
    hiddenAffixIds: [],
  };
  const sharedRes = validateDualRingIsolation(svc, {
    ringLeftItemId: 'ring_abc',
    ringRightItemId: 'ring_abc',
    ringLeftState: shared,
    ringRightState: shared,
  });
  assert.equal(sharedRes.status, 'block');
  assert.equal(sharedRes.accepted, false);
  assert.ok(sharedRes.violations.some((v) => v.ruleId === 'equipment.dual_ring_isolation'));

  const clonedRes = validateDualRingIsolation(svc, {
    ringLeftItemId: 'ring_abc',
    ringRightItemId: 'ring_abc',
    ringLeftState: { ...shared },
    ringRightState: { ...shared },
  });
  assert.equal(clonedRes.status, 'pass');
  assert.equal(clonedRes.accepted, true);
});

test('equipment slot compatibility and instance integrity enforce bounds', () => {
  const svc = createDefaultGovernanceService({ mode: 'strict' });
  const weapon = ALL_ITEMS.find((i) => i.category === 'phap_bao' && i.equipSlot === 'weapon');
  assert.ok(weapon, 'expected at least one weapon in ALL_ITEMS');

  const wrongSlot = validateEquipmentSlotAndInstance(svc, weapon, 'armor', undefined, {
    sourceType: 'test',
  });
  assert.equal(wrongSlot.accepted, false);
  assert.ok(wrongSlot.violations.some((v) => v.ruleId === 'equipment.slot_compatibility'));

  const badInst = validateEquipmentSlotAndInstance(
    svc,
    weapon,
    'weapon',
    { enhanceLevel: 999, refineLevel: 0, durability: 50, maxDurability: 100, appraised: true, hiddenAffixIds: [] },
    { sourceType: 'test' }
  );
  assert.equal(badInst.accepted, false);
  assert.ok(badInst.violations.some((v) => v.ruleId === 'equipment.instance_integrity'));
});

test('equipment grade upgrade enforces sequential step and preserves enhance/refine/socket/affixes', () => {
  const svc = createDefaultGovernanceService({ mode: 'strict' });
  const before: EquipmentInstanceState = {
    enhanceLevel: 4,
    refineLevel: 2,
    durability: 100,
    maxDurability: 100,
    appraised: true,
    socketedStoneId: 'stone_kim_1',
    hiddenAffixIds: ['affix_a', 'affix_b'],
  };

  // Valid sequential step preserving everything
  const valid = authorizeEquipmentGradeUpgrade(
    svc,
    {
      itemId: 'test_blade',
      fromGrade: 'pham',
      toGrade: 'hoang',
      before,
      after: { ...before, hiddenAffixIds: ['affix_b', 'affix_a'] },
    },
    { sourceType: 'forge', sourceId: 'sect_forge' }
  );
  assert.equal(valid.status, 'pass');
  assert.equal(valid.accepted, true);

  // Skipping grade step (pham -> huyen) -> blocked
  const skipped = authorizeEquipmentGradeUpgrade(
    svc,
    {
      itemId: 'test_blade',
      fromGrade: 'pham',
      toGrade: 'huyen',
      before,
      after: { ...before },
    },
    { sourceType: 'forge', sourceId: 'sect_forge' }
  );
  assert.equal(skipped.accepted, false);
  assert.ok(skipped.violations.some((v) => v.ruleId === 'equipment.upgrade_preservation'));

  // Dropping socketed stone & enhanceLevel -> blocked
  const dropped = authorizeEquipmentGradeUpgrade(
    svc,
    {
      itemId: 'test_blade',
      fromGrade: 'pham',
      toGrade: 'hoang',
      before,
      after: { ...before, enhanceLevel: 0, socketedStoneId: undefined },
    },
    { sourceType: 'forge', sourceId: 'sect_forge' }
  );
  assert.equal(dropped.accepted, false);
  assert.ok(dropped.violations.length >= 2);
});

test('economy arbitrage and reward tier alignment are warn-only balance rules; missing reward source blocks', () => {
  const svc = createDefaultGovernanceService({ mode: 'strict' });
  const arb = svc.evaluateCandidate(
    { buyPrice: 100, sellPrice: 120 },
    { entityType: 'economy_trade', entityId: 'trade_1', domains: ['economy'] }
  );
  assert.equal(arb.status, 'warn');
  assert.equal(arb.accepted, true);
  assert.ok(arb.warnings.some((w) => w.ruleId === 'economy.buy_sell_arbitrage'));

  const highItem = ALL_ITEMS.find((i) => i.gradeTier === 'tien' || i.rarity === 'Tiên') ?? ALL_ITEMS[0];
  const noSourceReward = svc.evaluateCandidate(
    { item: highItem, qty: 1 },
    { entityType: 'reward', entityId: highItem.id, domains: ['rewards'], playerRealmIndex: 0 }
  );
  assert.equal(noSourceReward.accepted, false);
  assert.ok(noSourceReward.violations.some((v) => v.ruleId === 'reward.provenance_and_source'));

  const sourcedHighReward = svc.evaluateCandidate(
    { item: highItem, qty: 1 },
    {
      entityType: 'reward',
      entityId: highItem.id,
      domains: ['rewards'],
      sourceType: 'boss_drop',
      sourceId: 'world_boss_1',
      playerRealmIndex: 0,
      metadata: { generationReason: 'boss_drop:world_boss_1' },
    }
  );
  assert.equal(sourcedHighReward.accepted, true);
  assert.equal(sourcedHighReward.status, 'warn');
  assert.ok(sourcedHighReward.warnings.some((w) => w.ruleId === 'reward.realm_tier_alignment'));
});

console.log(`ALL ${passed} itemRules tests passed.`);
