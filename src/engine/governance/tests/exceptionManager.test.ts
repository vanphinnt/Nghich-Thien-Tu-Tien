// ============================================================================
// THIÊN ĐẠO V1.0 – TEST: SCOPED EXCEPTION MANAGER
// ============================================================================

import assert from 'node:assert/strict';
import {
  ExceptionManager,
  ExceptionManagerError,
  RuleRegistry,
  GovernanceService,
} from '../index';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('=== exceptionManager.test.ts ===');

test('rejects wildcard "*", missing reason, missing issuedBy, and duplicate IDs', () => {
  const mgr = new ExceptionManager();
  assert.throws(
    () =>
      mgr.register({
        id: 'ex_bad_rule',
        ruleId: '*',
        reason: 'global bypass',
        sourceType: 'ruin',
        sourceId: 'r1',
        issuedBy: 'system',
      }),
    ExceptionManagerError
  );
  assert.throws(
    () =>
      mgr.register({
        id: 'ex_bad_src',
        ruleId: 'shop.continent_grade_ceiling',
        reason: 'wildcard source',
        sourceType: '*',
        sourceId: 'r1',
        issuedBy: 'system',
      }),
    ExceptionManagerError
  );
  assert.throws(
    () =>
      mgr.register({
        id: 'ex_bad_reason',
        ruleId: 'shop.continent_grade_ceiling',
        reason: '',
        sourceType: 'ruin',
        sourceId: 'r1',
        issuedBy: 'system',
      }),
    ExceptionManagerError
  );
  assert.throws(
    () =>
      mgr.register({
        id: 'ex_bad_issuer',
        ruleId: 'shop.continent_grade_ceiling',
        reason: 'ok',
        sourceType: 'ruin',
        sourceId: 'r1',
        issuedBy: '',
      }),
    ExceptionManagerError
  );

  mgr.register({
    id: 'ex_valid_1',
    ruleId: 'shop.continent_grade_ceiling',
    reason: 'Ancient caravan event',
    sourceType: 'special_event',
    sourceId: 'evt_caravan',
    issuedBy: 'event_designer',
  });
  assert.throws(
    () =>
      mgr.register({
        id: 'ex_valid_1',
        ruleId: 'shop.continent_grade_ceiling',
        reason: 'Duplicate',
        sourceType: 'special_event',
        sourceId: 'evt_caravan',
        issuedBy: 'event_designer',
      }),
    ExceptionManagerError
  );
});

test('scoped exception applies only for matching source/entity/location and unexpired worldDay', () => {
  const reg = new RuleRegistry();
  reg.register({
    id: 'test.ceiling',
    version: '1.0.0',
    domain: 'shops',
    severity: 'major',
    kind: 'validity',
    precedence: 'world_location',
    description: 'Non-hard-invariant ceiling rule.',
    enabled: true,
    evaluate(entity: { over?: boolean }) {
      return entity?.over
        ? [{ ruleId: 'test.ceiling', severity: 'major', message: 'over ceiling' }]
        : [];
    },
  });

  const svc = new GovernanceService({ registry: reg, mode: 'strict' });
  svc.exceptions.register({
    id: 'ex_caravan_only',
    ruleId: 'test.ceiling',
    reason: 'Rare merchant relic',
    sourceType: 'special_merchant',
    sourceId: 'merch_1',
    entityId: 'relic_x',
    locationId: 'loc_city_1',
    expiresAtWorldDay: 50,
    issuedBy: 'event_sys',
  });

  // Exact match within expiry -> applied
  const matched = svc.evaluateCandidate(
    { over: true },
    {
      domains: ['shops'],
      sourceType: 'special_merchant',
      sourceId: 'merch_1',
      entityId: 'relic_x',
      locationId: 'loc_city_1',
      worldDay: 40,
    }
  );
  assert.equal(matched.accepted, true);
  assert.deepEqual(matched.appliedExceptions, ['ex_caravan_only']);

  // Wrong location -> blocked
  const wrongLoc = svc.evaluateCandidate(
    { over: true },
    {
      domains: ['shops'],
      sourceType: 'special_merchant',
      sourceId: 'merch_1',
      entityId: 'relic_x',
      locationId: 'loc_city_2',
      worldDay: 40,
    }
  );
  assert.equal(wrongLoc.accepted, false);
  assert.equal(wrongLoc.status, 'block');

  // Expired worldDay -> blocked and logged
  const expired = svc.evaluateCandidate(
    { over: true },
    {
      domains: ['shops'],
      sourceType: 'special_merchant',
      sourceId: 'merch_1',
      entityId: 'relic_x',
      locationId: 'loc_city_1',
      worldDay: 51,
    }
  );
  assert.equal(expired.accepted, false);
  assert.ok(svc.exceptions.getAuditLog().some((e) => e.outcome === 'rejected_expired'));
});

test('hard invariants can NEVER be overridden by any exception', () => {
  const reg = new RuleRegistry();
  reg.register({
    id: 'test.hard',
    version: '1.0.0',
    domain: 'common',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    description: 'Hard invariant.',
    enabled: true,
    evaluate() {
      return [{ ruleId: 'test.hard', severity: 'critical', isHardInvariant: true, message: 'violated' }];
    },
  });

  const svc = new GovernanceService({ registry: reg, mode: 'strict' });
  svc.exceptions.register({
    id: 'ex_illegal_override',
    ruleId: 'test.hard',
    reason: 'Attempted bypass',
    sourceType: 'ruin',
    sourceId: 'r1',
    issuedBy: 'tester',
  });

  const res = svc.evaluateCandidate(
    {},
    { domains: ['common'], sourceType: 'ruin', sourceId: 'r1', entityId: 'e1' }
  );
  assert.equal(res.accepted, false);
  assert.equal(res.status, 'block');
  assert.equal(res.appliedExceptions.length, 0);
  assert.ok(svc.exceptions.getAuditLog().some((e) => e.outcome === 'rejected_hard_invariant'));
});

console.log(`ALL ${passed} exceptionManager tests passed.`);
