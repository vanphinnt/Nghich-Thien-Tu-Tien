// ============================================================================
// THIÊN ĐẠO V1.5.1 – FINAL AUTHORITY, DATA GOVERNANCE & NEW GAME READINESS TESTS
// Verifies:
//   1. Policy Catalog covers 82/82 live registered rules across 12 stable policies
//   2. Diagnostics snapshot reports live audit, ledger, provenance & mode accurately
//   3. Canonical Dataset Validation Gate passes with 0 INVALID/SUSPICIOUS issues
//   4. Clean New Game creates fresh isolated state & resets Governance replay history
//   5. A -> B -> A session switching isolates player/world state and replay keys
//   6. Zero direct src/engine/* imports across src/App.tsx & all src/components/**
//   7. Zero direct src/engine/governance/* imports in UI layer
//   8. Zero duplicate state ownership keys across all 12 DomainModuleManifests
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  prepareLoadedGameSession,
  startCleanNewGameSession,
} from '../src/app/application/sessionService';
import { validateCanonicalDataset } from '../src/core/data/datasetValidator';
import {
  getActiveGovernanceSession,
  getGovernanceDiagnosticsSnapshot,
  getGovernancePolicyCatalog,
  getGovernanceService,
  getRuntimeEconomicLedger,
  governEconomyTransaction,
  resetGovernanceRuntimeSession,
  validatePolicyCatalogCoverage,
} from '../src/engine/governance';
import { createAppModuleRegistry } from '../src/modules/bootstrap';

function walkUiFiles(dir: string, out: string[] = []): string[] {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walkUiFiles(p, out);
    else if (/\.(ts|tsx)$/.test(ent.name)) out.push(p.replace(/\\/g, '/'));
  }
  return out;
}

const CHAR_A = {
  name: 'SessionA',
  gender: 'Nam' as const,
  age: 18,
  originId: 'tan_tu',
  spiritRootId: 'ngu_hanh_can',
  talentId: 'binh_pham',
  physiqueId: 'pham_the',
  personalityId: 'kien_dinh',
};

const CHAR_B = {
  name: 'SessionB',
  gender: 'Nữ' as const,
  age: 19,
  originId: 'tan_tu',
  spiritRootId: 'ngu_hanh_can',
  talentId: 'binh_pham',
  physiqueId: 'pham_the',
  personalityId: 'kien_dinh',
};

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

test('V151-01: Policy Catalog covers 100% of live registered Governance rules', () => {
  const coverage = validatePolicyCatalogCoverage();
  assert.equal(coverage.ok, true, `Uncovered: ${coverage.uncoveredRuleIds.join(',')}`);
  assert.equal(coverage.totalRules, 82);
  assert.equal(coverage.coveredRuleCount, 82);
  assert.deepEqual(coverage.uncoveredRuleIds, []);
  assert.deepEqual(coverage.emptyPolicyIds, []);
  const catalog = getGovernancePolicyCatalog();
  assert.equal(catalog.length, 12);
});

test('V151-02: Diagnostics snapshot accurately tracks live commits & audit trail', () => {
  resetGovernanceRuntimeSession('diag_test');
  const before = getGovernanceDiagnosticsSnapshot(10);
  assert.equal(before.ledgerCommittedCount, 0);
  assert.equal(before.auditEntriesCount, 0);

  const tx = governEconomyTransaction({
    currentState: { stones: 100 },
    idempotencyKey: 'diag_key_1',
    transactionType: 'shop_purchase',
    source: 'diag_shop',
    target: 'diag_player',
    currencyDeltas: [{ currency: 'spiritStones', before: 100, delta: -10 }],
    generationReason: 'diag_smoke',
    commit: () => ({ stones: 90 }),
  });
  assert.equal(tx.committed, true);

  const after = getGovernanceDiagnosticsSnapshot(10);
  assert.equal(after.ledgerCommittedCount, 1);
  assert.ok(after.auditEntriesCount >= 1);
  assert.equal(after.engineVersion, '1.3.0');
  assert.equal(after.rulesetVersion, '1.3.0');
  assert.equal(after.policyCount, 12);
});

test('V151-03: Canonical Dataset Validation Gate passes across all live datasets', () => {
  const report = validateCanonicalDataset();
  assert.equal(report.canStartNewGame, true, `Dataset errors: ${JSON.stringify(report.issues)}`);
  assert.equal(report.counts.invalidCount, 0);
  assert.equal(report.counts.suspiciousCount, 0);
  assert.equal(report.runtimeReadiness.modulesRegistered, 12);
  assert.equal(report.runtimeReadiness.moduleGraphValid, true);
  assert.equal(report.runtimeReadiness.governanceRegistryValid, true);
  assert.ok(report.inventory.length >= 25);
});

test('V151-04: Clean New Game resets Governance replay state and creates fresh session identity', () => {
  // Pollute runtime ledger & audit first
  governEconomyTransaction({
    currentState: { stones: 50 },
    idempotencyKey: 'stale_key_prev_session',
    transactionType: 'shop_purchase',
    source: 'old_session',
    target: 'old_player',
    currencyDeltas: [{ currency: 'spiritStones', before: 50, delta: 20 }],
    generationReason: 'old_session_pollute',
    commit: () => ({ stones: 70 }),
  });
  assert.equal(getRuntimeEconomicLedger().hasCommitted('stale_key_prev_session'), true);

  const res = startCleanNewGameSession(CHAR_A, { saveId: 'slot_1', label: 'A' });
  assert.equal(res.save.saveId, 'slot_1');
  assert.equal(res.save.version, 5);
  assert.equal(res.save.player.name, 'SessionA');
  assert.equal(res.governanceSession.kind, 'new_game');
  assert.equal(getRuntimeEconomicLedger().hasCommitted('stale_key_prev_session'), false);
  assert.equal(getRuntimeEconomicLedger().getCommittedCount(), 0);
  const afterAudit = getGovernanceService().auditLog.getAll();
  assert.equal(
    afterAudit.some((e) => e.entityId === 'old_player' || e.entityId === 'stale_key_prev_session'),
    false,
    'Expected zero stale audit entries from previous session'
  );
});

test('V151-05: A -> B -> A session switching isolates both gameplay state and replay ledger', () => {
  const sessionA = startCleanNewGameSession(CHAR_A, { saveId: 'slot_1', label: 'Save A' });
  const idA = getActiveGovernanceSession().sessionId;

  // Replay guard works INSIDE session A
  const a1 = governEconomyTransaction({
    currentState: { stones: 100 },
    idempotencyKey: 'shared_tx_key',
    transactionType: 'shop_purchase',
    source: 'quest_test',
    target: 'SessionA',
    currencyDeltas: [{ currency: 'spiritStones', before: 100, delta: 15 }],
    generationReason: 'first_claim',
    commit: () => ({ stones: 115 }),
  });
  assert.equal(a1.committed, true);
  assert.equal(getRuntimeEconomicLedger().hasCommitted('shared_tx_key'), true);

  // Switch to fresh New Game B
  const sessionB = startCleanNewGameSession(CHAR_B, { saveId: 'slot_2', label: 'Save B' });
  const idB = getActiveGovernanceSession().sessionId;
  assert.notEqual(idA, idB);
  assert.equal(sessionB.save.player.name, 'SessionB');
  assert.notEqual(sessionB.save.player, sessionA.save.player);
  assert.notEqual(sessionB.save.world, sessionA.save.world);
  assert.equal(getRuntimeEconomicLedger().hasCommitted('shared_tx_key'), false);

  // Same key is clean inside session B
  const b1 = governEconomyTransaction({
    currentState: { stones: 100 },
    idempotencyKey: 'shared_tx_key',
    transactionType: 'shop_purchase',
    source: 'quest_test',
    target: 'SessionB',
    currencyDeltas: [{ currency: 'spiritStones', before: 100, delta: 15 }],
    generationReason: 'session_b_claim',
    commit: () => ({ stones: 115 }),
  });
  assert.equal(b1.committed, true);

  // Load back A
  const reloadedA = prepareLoadedGameSession(sessionA.save);
  assert.equal(reloadedA.governanceSession.kind, 'loaded_game');
  assert.equal(reloadedA.governanceSession.saveId, 'slot_1');
  assert.notEqual(reloadedA.governanceSession.sessionId, idB);
  assert.equal(reloadedA.save.player.name, 'SessionA');
  assert.equal(getRuntimeEconomicLedger().getCommittedCount(), 0);
});

test('V151-06: Zero direct src/engine/* imports across src/App.tsx and all src/components/**', () => {
  const uiFiles = ['src/App.tsx', ...walkUiFiles('src/components')];
  const violations: string[] = [];
  for (const f of uiFiles) {
    const src = fs.readFileSync(f, 'utf8');
    const hits = src.match(/from\s+['"](?:\.\.\/|\.\/)+engine\/[^'"]+['"]/g) ?? [];
    for (const h of hits) violations.push(`${f}: ${h}`);
  }
  assert.deepEqual(violations, [], `UI->Engine violations found:\n${violations.join('\n')}`);
});

test('V151-07: Zero direct Governance internal imports across UI and app/application selectors', () => {
  const uiFiles = ['src/App.tsx', ...walkUiFiles('src/components'), ...walkUiFiles('src/app/application/selectors')];
  const violations: string[] = [];
  for (const f of uiFiles) {
    const src = fs.readFileSync(f, 'utf8');
    if (/engine\/governance/.test(src)) {
      violations.push(f);
    }
  }
  assert.deepEqual(violations, [], `UI/Selector->Governance violations: ${violations.join(', ')}`);
});

test('V151-08: Zero duplicate canonical state ownership keys across all 12 domain modules', () => {
  const reg = createAppModuleRegistry();
  const seen = new Map<string, string>();
  const duplicates: string[] = [];
  for (const id of reg.listIds()) {
    const manifest = reg.get(id);
    assert.ok(manifest);
    for (const key of manifest.ownership) {
      if (seen.has(key)) {
        duplicates.push(`${key}: owned by both "${seen.get(key)}" and "${id}"`);
      } else {
        seen.set(key, id);
      }
    }
  }
  assert.deepEqual(duplicates, [], `Duplicate ownership keys: ${duplicates.join('; ')}`);
});

console.log(`\nALL ${passed} THIÊN ĐẠO V1.5.1 READINESS TESTS PASSED.`);
