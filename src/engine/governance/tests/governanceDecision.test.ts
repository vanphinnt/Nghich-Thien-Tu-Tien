// ============================================================================
// THIÊN ĐẠO V1.0 – TEST: DECISION ENGINE, STATUSES & PRECEDENCE ORDER
// ============================================================================

import assert from 'node:assert/strict';
import { decideGovernanceOutcome } from '../index';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('=== governanceDecision.test.ts ===');

test('no findings yields pass and accepted=true', () => {
  const res = decideGovernanceOutcome({
    findings: [],
    appliedExceptions: [],
    rulesetVersion: '1.0.0',
    mode: 'strict',
    context: {},
    evaluatedRuleCount: 3,
  });
  assert.equal(res.status, 'pass');
  assert.equal(res.accepted, true);
  assert.equal(res.violations.length, 0);
  assert.equal(res.warnings.length, 0);
});

test('balance rules default to warn-only and keep accepted=true even in strict mode', () => {
  const res = decideGovernanceOutcome({
    findings: [
      {
        ruleId: 'economy.buy_sell_arbitrage',
        severity: 'warning',
        kind: 'balance',
        precedence: 'balance_warning',
        violationAction: 'warn',
        message: 'sell >= buy',
      },
    ],
    appliedExceptions: [],
    rulesetVersion: '1.0.0',
    mode: 'strict',
    context: {},
    evaluatedRuleCount: 1,
  });
  assert.equal(res.status, 'warn');
  assert.equal(res.accepted, true);
  assert.equal(res.violations.length, 0);
  assert.equal(res.warnings.length, 1);
});

test('supports block, quarantine, and override_required statuses', () => {
  const blocked = decideGovernanceOutcome({
    findings: [
      {
        ruleId: 'shop.continent_grade_ceiling',
        severity: 'major',
        kind: 'validity',
        precedence: 'world_location',
        violationAction: 'block',
        message: 'over ceiling',
      },
    ],
    appliedExceptions: [],
    rulesetVersion: '1.0.0',
    mode: 'strict',
    context: {},
    evaluatedRuleCount: 1,
  });
  assert.equal(blocked.status, 'block');
  assert.equal(blocked.accepted, false);

  const quarantined = decideGovernanceOutcome({
    findings: [
      {
        ruleId: 'reward.provenance_and_source',
        severity: 'major',
        kind: 'validity',
        precedence: 'source_specific',
        violationAction: 'quarantine',
        message: 'missing source',
      },
    ],
    appliedExceptions: [],
    rulesetVersion: '1.0.0',
    mode: 'strict',
    context: { allowQuarantine: true },
    evaluatedRuleCount: 1,
  });
  assert.equal(quarantined.status, 'quarantine');
  assert.equal(quarantined.accepted, false);

  const overrideReq = decideGovernanceOutcome({
    findings: [
      {
        ruleId: 'custom.rare_drop',
        severity: 'major',
        kind: 'validity',
        precedence: 'source_specific',
        violationAction: 'override_required',
        message: 'requires scoped exception',
      },
    ],
    appliedExceptions: [],
    rulesetVersion: '1.0.0',
    mode: 'strict',
    context: {},
    evaluatedRuleCount: 1,
  });
  assert.equal(overrideReq.status, 'override_required');
  assert.equal(overrideReq.accepted, false);
});

test('precedence sorting places hard_invariant > world_location > progression > source_specific > balance > presentation', () => {
  const res = decideGovernanceOutcome({
    findings: [
      { ruleId: 'r6', severity: 'warning', precedence: 'presentation_warning', violationAction: 'warn', message: 'p6' },
      { ruleId: 'r4', severity: 'major', precedence: 'source_specific', violationAction: 'override_required', message: 'p4' },
      { ruleId: 'r1', severity: 'critical', precedence: 'hard_invariant', isHardInvariant: true, violationAction: 'block', message: 'p1' },
      { ruleId: 'r5', severity: 'warning', precedence: 'balance_warning', violationAction: 'warn', message: 'p5' },
      { ruleId: 'r3', severity: 'major', precedence: 'progression', violationAction: 'block', message: 'p3' },
      { ruleId: 'r2', severity: 'major', precedence: 'world_location', violationAction: 'block', message: 'p2' },
    ],
    appliedExceptions: [],
    rulesetVersion: '1.0.0',
    mode: 'strict',
    context: {},
    evaluatedRuleCount: 6,
  });

  assert.equal(res.status, 'block');
  assert.deepEqual(
    res.violations.map((v) => v.ruleId),
    ['r1', 'r2', 'r3', 'r4']
  );
  assert.deepEqual(
    res.warnings.map((w) => w.ruleId),
    ['r5', 'r6']
  );
});

console.log(`ALL ${passed} governanceDecision tests passed.`);
