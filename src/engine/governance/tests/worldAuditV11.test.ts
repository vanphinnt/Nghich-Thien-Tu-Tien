// ============================================================================
// THIÊN ĐẠO V1.1 – EXTENDED WORLD AUDIT & PERSISTENCE TESTS
// Verifies WorldAudit V1.1 reports exact truthful findings (zero masking),
// separates legacyExempt from passed, tracks missingContext, verifies source
// inventory honesty, deterministic parity, performance, and v5 provenance
// persistence fallback.
// ============================================================================

import assert from 'node:assert/strict';
import test from 'node:test';

import { CURRENT_SCHEMA_VERSION } from '../../storage';
import { createInitialGame } from '../../simulation';
import {
  GOVERNANCE_ENGINE_VERSION,
  GOVERNANCE_RULESET_VERSION,
  GOVERNANCE_SUPPORTED_SAVE_SCHEMA,
  GovernanceService,
  attachV5ItemProvenance,
  createDefaultRuleRegistry,
  formatWorldAuditReport,
  getPersistenceCapabilities,
  loadGovernanceAuditSnapshot,
  runWorldAudit,
  saveGovernanceAuditSnapshot,
  summarizeSourceInventory,
  toV5ItemAcquisitionSource,
} from '../index';

function makeAuditService(): GovernanceService {
  return new GovernanceService({
    registry: createDefaultRuleRegistry(),
    mode: 'audit',
    enableCache: false,
    recordAudit: false,
  });
}

test('V1.1 audit: version alignment and schema v5 invariant', () => {
  assert.equal(GOVERNANCE_ENGINE_VERSION, '1.3.0');
  assert.equal(GOVERNANCE_RULESET_VERSION, '1.3.0');
  assert.equal(GOVERNANCE_SUPPORTED_SAVE_SCHEMA, 5);
  assert.equal(CURRENT_SCHEMA_VERSION, 5);
});

test('V1.1 audit: extended WorldAudit covers all domains and surfaces truthful discrepancies', () => {
  const svc = makeAuditService();
  const report = runWorldAudit(svc);

  assert.equal(report.registryValidation.valid, true);
  assert.equal(report.registryValidation.enabledRules, 82);
  assert.equal(report.sections.items.totalChecked, 1884);
  assert.equal(report.sections.techniques.totalChecked, 487);
  assert.equal(report.sections.manuals.totalChecked, 612);
  assert.equal(report.sections.ordinaryShops.totalChecked, 2438);
  assert.equal(report.sections.sectTreasuries.totalChecked, 1347);
  assert.equal(report.sections.innShops?.totalChecked, 310);
  assert.equal(report.sections.merchantGuild?.totalChecked, 13);
  assert.equal(report.sections.npcInventories?.totalChecked, 47);
  assert.equal(report.sections.questRewards?.totalChecked, 123);
  assert.equal(report.sections.bossRewards?.totalChecked, 215);
  assert.equal(report.sections.bossRewards?.blocked, 0);
  assert.equal(report.sections.craftingRecipes?.totalChecked, 56);

  // Post-V1.1.1: data violations resolved (0 BLOCK); huyet_nguyet non-sect missing sectTier WARN remains truthful
  assert.equal(report.sections.sectTreasuries.blocked, 0);
  assert.equal(report.sections.sectTreasuries.warned, 12);
  assert.equal(report.sections.merchantGuild?.blocked, 0);
  assert.equal(report.missingContextCount, 12);
  assert.equal(report.totals.blocked, 0);

  // Performance budget
  assert.ok(report.elapsedMs < 3000, `WorldAudit took too long: ${report.elapsedMs}ms`);

  // Formatting includes V1.1 sections cleanly
  const text = formatWorldAuditReport(report);
  assert.ok(text.includes('THIÊN ĐẠO'));
  assert.ok(text.length > 100);
});

test('V1.1 audit: legacyExempt is tracked separately and never merged into passed', () => {
  const g = createInitialGame({
    name: 'LegacyOwner',
    gender: 'Nam',
    age: 18,
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    originId: 'tan_tu',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
  const svc = makeAuditService();
  const report = runWorldAudit(svc, { player: g.player });
  const invLen = g.player.inventory.length;
  assert.ok(invLen > 0);
  assert.ok((report.legacyExemptCount ?? 0) >= invLen);
  assert.equal(
    report.totals.totalChecked,
    report.totals.passed +
      report.totals.warned +
      report.totals.blocked +
      report.totals.quarantined +
      (report.totals.legacyExempt ?? 0)
  );
});

test('V1.1 audit: source inventory is honest (0 bypass, 0 unknown, non-100% due to audit_only)', () => {
  const summary = summarizeSourceInventory();
  assert.equal(summary.totalPaths, 29);
  assert.equal(summary.governed, 25);
  assert.equal(summary.auditOnly, 3);
  assert.equal(summary.legacy, 1);
  assert.equal(summary.bypass, 0);
  assert.equal(summary.unknown, 0);
  assert.ok(summary.coveragePct < 100 && summary.coveragePct > 80);
});

test('V1.1 audit: deterministic parity across consecutive WorldAudit runs', () => {
  const svc1 = makeAuditService();
  const svc2 = makeAuditService();
  const r1 = runWorldAudit(svc1);
  const r2 = runWorldAudit(svc2);

  assert.equal(r1.totals.totalChecked, r2.totals.totalChecked);
  assert.equal(r1.totals.passed, r2.totals.passed);
  assert.equal(r1.totals.warned, r2.totals.warned);
  assert.equal(r1.totals.blocked, r2.totals.blocked);
  assert.equal(r1.totals.violationCount, r2.totals.violationCount);
  assert.equal(r1.missingContextCount, r2.missingContextCount);
});

test('V1.1 persistence: schema-v5 provenance bridge & Node.js sidecar fallback', () => {
  const caps = getPersistenceCapabilities();
  assert.equal(caps.saveSchemaVersion, 5);
  assert.equal(caps.playerItemProvenancePersistedInV5, true);

  const g = createInitialGame({
    name: 'ProvTest',
    gender: 'Nam',
    age: 18,
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    originId: 'tan_tu',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });

  const v5Src = toV5ItemAcquisitionSource(
    {
      sourceType: 'ordinary_shop',
      sourceId: 'pham_nhan_thanh',
      worldDay: 10,
      policyIds: [],
    },
    'Phường thị'
  );
  assert.equal(v5Src.sourceType, 'shop');

  const updated = attachV5ItemProvenance(
    g.player,
    'hoi_xuan_dan',
    1,
    {
      entityId: 'hoi_xuan_dan',
      sourceType: 'ordinary_shop',
      sourceId: 'pham_nhan_thanh',
      worldDay: 10,
      policyIds: [],
      rulesetVersion: '1.1.0',
    },
    { sourceType: 'shop', sourceLabel: 'Phường thị', day: 10 }
  );
  assert.ok((updated.itemProvenance?.['hoi_xuan_dan'] ?? []).length >= 1);

  // Sidecar gracefully handles absent localStorage in Node.js without throwing
  const saved = saveGovernanceAuditSnapshot({
    version: '1.1.0',
    savedAtIso: new Date().toISOString(),
    rulesetVersion: '1.1.0',
    recentAuditEntries: [],
    rejectedCandidates: [],
    provenanceSummary: {
      totalRecords: 0,
      newGenerationCount: 0,
      newSupplyCount: 0,
      legacyOwnershipCount: 0,
      withExceptionCount: 0,
    },
  });
  assert.equal(typeof saved, 'boolean');
  const loaded = loadGovernanceAuditSnapshot();
  assert.ok(loaded === null || typeof loaded === 'object');
});
