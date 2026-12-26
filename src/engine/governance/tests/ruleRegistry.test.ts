// ============================================================================
// THIÊN ĐẠO V1.0 – TEST: RULE REGISTRY & METADATA VALIDATION
// ============================================================================

import assert from 'node:assert/strict';
import {
  DEFAULT_GOVERNANCE_RULES,
  RuleRegistry,
  RuleRegistryError,
  createDefaultRuleRegistry,
  registerDefaultRules,
  type GovernanceRule,
} from '../index';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('=== ruleRegistry.test.ts ===');

test('default registry registers all V1.0 rules idempotently and passes validateRegistry', () => {
  const reg = createDefaultRuleRegistry();
  const initialSize = reg.size();
  assert.equal(initialSize, DEFAULT_GOVERNANCE_RULES.length);
  assert.ok(initialSize >= 20, `expected >= 20 default rules, got ${initialSize}`);

  // Idempotent re-registration must not throw or duplicate
  registerDefaultRules(reg);
  assert.equal(reg.size(), initialSize);

  const check = reg.validateRegistry();
  assert.equal(check.valid, true);
  assert.equal(check.totalRules, initialSize);
  assert.equal(check.enabledRules, initialSize);
  assert.equal(check.issues.length, 0);
});

test('duplicate rule ID is rejected', () => {
  const reg = new RuleRegistry();
  const rule: GovernanceRule = {
    id: 'dup.rule',
    version: '1.0.0',
    domain: 'common',
    severity: 'warning',
    description: 'First',
    enabled: true,
    evaluate: () => [],
  };
  reg.register(rule);
  assert.throws(() => reg.register({ ...rule, description: 'Second' }), RuleRegistryError);
});

test('invalid metadata is rejected cleanly', () => {
  const reg = new RuleRegistry();
  assert.throws(
    () =>
      reg.register({
        id: '',
        version: '1.0.0',
        domain: 'common',
        severity: 'warning',
        description: 'bad id',
        enabled: true,
        evaluate: () => [],
      }),
    RuleRegistryError
  );
  assert.throws(
    () =>
      reg.register({
        id: 'bad.domain',
        version: '1.0.0',
        domain: 'not_a_domain' as GovernanceRule['domain'],
        severity: 'warning',
        description: 'bad domain',
        enabled: true,
        evaluate: () => [],
      }),
    RuleRegistryError
  );
  assert.throws(
    () =>
      reg.register({
        id: 'bad.evaluator',
        version: '1.0.0',
        domain: 'common',
        severity: 'warning',
        description: 'bad evaluator',
        enabled: true,
        evaluate: null as unknown as GovernanceRule['evaluate'],
      }),
    RuleRegistryError
  );
});

test('enable/disable, getByDomain, unregister, and clone work cleanly', () => {
  const reg = createDefaultRuleRegistry();
  const itemRulesBefore = reg.getByDomain('items');
  assert.ok(itemRulesBefore.length >= 4);

  const toggled = reg.setEnabled('item.price_sanity', false);
  assert.equal(toggled, true);
  assert.equal(reg.getByDomain('items').some((r) => r.id === 'item.price_sanity'), false);
  assert.equal(
    reg.getByDomain('items', { includeDisabled: true }).some((r) => r.id === 'item.price_sanity'),
    true
  );

  const cloned = reg.clone();
  assert.equal(cloned.size(), reg.size());
  assert.equal(cloned.unregister('item.price_sanity'), true);
  assert.equal(cloned.get('item.price_sanity'), undefined);
  assert.ok(reg.get('item.price_sanity'));
});

console.log(`ALL ${passed} ruleRegistry tests passed.`);
