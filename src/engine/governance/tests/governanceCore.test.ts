// ============================================================================
// THIÊN ĐẠO V1.0 – TEST: GOVERNANCE CORE, PIPELINE, CACHE & TRANSACTION
// ============================================================================

import assert from 'node:assert/strict';
import {
  GovernanceService,
  RuleRegistry,
  createDefaultGovernanceService,
  executeGovernedTransition,
  type GovernanceRule,
} from '../index';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('=== governanceCore.test.ts ===');

test('pipeline determinism and zero mutation of input entity/context', () => {
  const svc = createDefaultGovernanceService({ mode: 'strict', enableCache: false });
  const entity = Object.freeze({
    id: 'test_item_det',
    name: 'Thanh Phong Linh Thảo',
    category: 'linh_thao',
    price: 50,
    rarity: 'Phàm',
    grade: 'pham',
    gradeTier: 'pham',
  });
  const ctx = Object.freeze({
    entityType: 'item',
    entityId: 'test_item_det',
    targetType: 'definition' as const,
    domains: ['common', 'items'] as const,
  });

  const r1 = svc.validateDefinition(entity, { ...ctx, domains: [...ctx.domains] });
  const r2 = svc.validateDefinition(entity, { ...ctx, domains: [...ctx.domains] });
  assert.equal(r1.status, r2.status);
  assert.equal(r1.accepted, r2.accepted);
  assert.deepEqual(r1.violations, r2.violations);
  assert.deepEqual(r1.warnings, r2.warnings);
  assert.equal(r1.status, 'pass');
});

test('faulty rule evaluator is isolated and never crashes Governance Core', () => {
  const reg = new RuleRegistry();
  const crashingRule: GovernanceRule = {
    id: 'test.crashing_rule',
    version: '1.0.0',
    domain: 'common',
    severity: 'critical',
    kind: 'validity',
    description: 'Always throws to test isolation.',
    enabled: true,
    evaluate() {
      throw new Error('simulated evaluator crash');
    },
  };
  reg.register(crashingRule);

  const svc = new GovernanceService({ registry: reg, mode: 'strict' });
  const res = svc.evaluateCandidate({ id: 'x' }, { entityType: 'item', entityId: 'x' });
  assert.equal(res.accepted, true);
  assert.equal(res.status, 'warn');
  assert.equal(res.warnings.length, 1);
  assert.equal(res.warnings[0].ruleId, 'test.crashing_rule');
  assert.equal(res.warnings[0].context?.evaluatorError, true);
});

test('missing requiresContext emits structured warning instead of crashing', () => {
  const reg = new RuleRegistry();
  reg.register({
    id: 'test.needs_location',
    version: '1.0.0',
    domain: 'shops',
    severity: 'major',
    kind: 'validity',
    description: 'Requires locationId and worldDay.',
    requiresContext: ['locationId', 'worldDay'],
    enabled: true,
    evaluate() {
      return [];
    },
  });

  const svc = new GovernanceService({ registry: reg, mode: 'strict' });
  const res = svc.evaluateCandidate({ id: 'a' }, { domains: ['shops'], locationId: 'loc_1' });
  assert.equal(res.status, 'warn');
  assert.equal(res.warnings.length, 1);
  assert.match(res.warnings[0].message, /worldDay/);
});

test('cache stores repeated evaluations and invalidates on clearCache / mode change', () => {
  let calls = 0;
  const reg = new RuleRegistry();
  reg.register({
    id: 'test.count_calls',
    version: '1.0.0',
    domain: 'common',
    severity: 'warning',
    kind: 'balance',
    description: 'Counts rule calls.',
    enabled: true,
    evaluate() {
      calls += 1;
      return [];
    },
  });

  const svc = new GovernanceService({ registry: reg, mode: 'development', enableCache: true });
  const first = svc.validateDefinition({ id: 'cached_obj' }, { entityId: 'cached_obj' });
  const second = svc.validateDefinition({ id: 'cached_obj' }, { entityId: 'cached_obj' });
  assert.equal(calls, 1);
  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.equal(svc.getCacheSize(), 1);

  svc.clearCache();
  assert.equal(svc.getCacheSize(), 0);
  svc.validateDefinition({ id: 'cached_obj' }, { entityId: 'cached_obj' });
  assert.equal(calls, 2);

  svc.setMode('strict');
  assert.equal(svc.getCacheSize(), 0);
  svc.validateDefinition({ id: 'cached_obj' }, { entityId: 'cached_obj' });
  assert.equal(calls, 3);
});

test('modes: strict/development reject violations while audit reports real status with accepted=true', () => {
  const reg = new RuleRegistry();
  reg.register({
    id: 'test.block_rule',
    version: '1.0.0',
    domain: 'items',
    severity: 'major',
    kind: 'validity',
    description: 'Blocks bad flag.',
    enabled: true,
    evaluate(entity: { bad?: boolean }) {
      return entity?.bad
        ? [{ ruleId: 'test.block_rule', severity: 'major', message: 'bad entity' }]
        : [];
    },
  });

  const auditSvc = new GovernanceService({ registry: reg, mode: 'audit' });
  const devSvc = new GovernanceService({ registry: reg, mode: 'development' });
  const strictSvc = new GovernanceService({ registry: reg, mode: 'strict' });

  const auditRes = auditSvc.evaluateCandidate({ bad: true }, { domains: ['items'] });
  assert.equal(auditRes.status, 'block');
  assert.equal(auditRes.accepted, true);
  assert.equal(auditRes.violations.length, 1);

  const devRes = devSvc.evaluateCandidate({ bad: true }, { domains: ['items'] });
  assert.equal(devRes.status, 'block');
  assert.equal(devRes.accepted, false);

  const strictRes = strictSvc.evaluateCandidate({ bad: true }, { domains: ['items'] });
  assert.equal(strictRes.status, 'block');
  assert.equal(strictRes.accepted, false);
});

test('executeGovernedTransition keeps original state on block and commits on pass/audit', () => {
  const reg = new RuleRegistry();
  reg.register({
    id: 'test.tx_guard',
    version: '1.0.0',
    domain: 'equipment',
    severity: 'critical',
    kind: 'validity',
    isHardInvariant: true,
    description: 'Rejects negative gold.',
    enabled: true,
    evaluate(tx: { after?: { gold?: number } }) {
      if ((tx.after?.gold ?? 0) < 0) {
        return [{ ruleId: 'test.tx_guard', severity: 'critical', message: 'negative gold', isHardInvariant: true }];
      }
      return [];
    },
  });

  const initial = { gold: 100 };
  const strictSvc = new GovernanceService({ registry: reg, mode: 'strict' });
  const blocked = executeGovernedTransition(
    strictSvc,
    initial,
    { transitionType: 'spend', entityType: 'wallet', entityId: 'p1', before: initial, after: { gold: -10 } },
    () => ({ gold: -10 }),
    { domains: ['equipment'] }
  );
  assert.equal(blocked.committed, false);
  assert.equal(blocked.state, initial);
  assert.equal(blocked.result.status, 'block');

  const ok = executeGovernedTransition(
    strictSvc,
    initial,
    { transitionType: 'spend', entityType: 'wallet', entityId: 'p1', before: initial, after: { gold: 40 } },
    () => ({ gold: 40 }),
    { domains: ['equipment'] }
  );
  assert.equal(ok.committed, true);
  assert.deepEqual(ok.state, { gold: 40 });
});

console.log(`ALL ${passed} governanceCore tests passed.`);
