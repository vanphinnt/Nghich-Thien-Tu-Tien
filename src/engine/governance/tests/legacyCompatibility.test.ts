// ============================================================================
// THIÊN ĐẠO V1.0 – TEST: LEGACY V5 COMPATIBILITY, SHOPS, TECHNIQUES & WORLD AUDIT
// ============================================================================

import assert from 'node:assert/strict';
import {
  ALL_ITEMS,
  ALL_TECHNIQUES,
  ITEM_MAP,
  LOCATIONS,
  SECTS,
  SECT_HERITAGE_BY_TECH_ID,
} from '../../../data/gameData';
import { getLocationShopItems } from '../../../data/shopCatalogData';
import { createInitialGame } from '../../simulation';
import { CURRENT_SCHEMA_VERSION } from '../../storage';
import {
  GOVERNANCE_SUPPORTED_SAVE_SCHEMA,
  auditLegacyPlayerAssets,
  authorizeHeritageVolumeLearning,
  canEnterNewSupply,
  classifyOwnership,
  createDefaultGovernanceService,
  evaluateOrdinaryShopItem,
  evaluateSectTreasuryItem,
  formatWorldAuditReport,
} from '../index';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('=== legacyCompatibility.test.ts ===');

test('CURRENT_SCHEMA_VERSION remains 5 and matches Governance declaration', () => {
  assert.equal(CURRENT_SCHEMA_VERSION, 5);
  assert.equal(GOVERNANCE_SUPPORTED_SAVE_SCHEMA, 5);
});

test('3-volume heritage technique transition enforces ha -> trung -> thuong and forbids duplicates', () => {
  const svc = createDefaultGovernanceService({ mode: 'strict' });
  const firstHeritageTechId = Object.keys(SECT_HERITAGE_BY_TECH_ID)[0];
  assert.ok(firstHeritageTechId, 'expected at least one heritage technique');

  const haOk = authorizeHeritageVolumeLearning(
    svc,
    { techId: firstHeritageTechId, unlockedVolumes: [], volumeKey: 'ha' },
    { sourceType: 'sect_study', sourceId: 'sect_1' }
  );
  assert.equal(haOk.accepted, true);

  const skipToTrung = authorizeHeritageVolumeLearning(
    svc,
    { techId: firstHeritageTechId, unlockedVolumes: [], volumeKey: 'trung' },
    { sourceType: 'sect_study', sourceId: 'sect_1' }
  );
  assert.equal(skipToTrung.accepted, false);
  assert.ok(skipToTrung.violations.some((v) => v.ruleId === 'technique.heritage_volume_order'));

  const skipToThuong = authorizeHeritageVolumeLearning(
    svc,
    { techId: firstHeritageTechId, unlockedVolumes: ['ha'], volumeKey: 'thuong' },
    { sourceType: 'sect_study', sourceId: 'sect_1' }
  );
  assert.equal(skipToThuong.accepted, false);

  const dupHa = authorizeHeritageVolumeLearning(
    svc,
    { techId: firstHeritageTechId, unlockedVolumes: ['ha'], volumeKey: 'ha' },
    { sourceType: 'sect_study', sourceId: 'sect_1' }
  );
  assert.equal(dupHa.accepted, false);
});

test('shop rules block sect-exclusive leaks in ordinary shop and foreign exclusives in sect treasury', () => {
  const svc = createDefaultGovernanceService({ mode: 'strict' });
  const shopLoc = LOCATIONS.find((l) => l.hasShop);
  assert.ok(shopLoc, 'expected a shop location');

  const exclItem = ALL_ITEMS.find((i) => i.isSectExclusive && i.exclusiveSectId);
  assert.ok(exclItem, 'expected a sect-exclusive item');

  const leaked = evaluateOrdinaryShopItem(svc, shopLoc, exclItem);
  assert.equal(leaked.accepted, false);
  assert.ok(leaked.violations.some((v) => v.ruleId === 'shop.ordinary_no_sect_exclusive'));

  const ownSect = SECTS.find((s) => s.id === exclItem.exclusiveSectId);
  const otherSect = SECTS.find((s) => s.id !== exclItem.exclusiveSectId);
  assert.ok(ownSect && otherSect);

  const foreignLeak = evaluateSectTreasuryItem(svc, otherSect, exclItem);
  assert.equal(foreignLeak.accepted, false);
  assert.ok(foreignLeak.violations.some((v) => v.ruleId === 'shop.sect_treasury_policy'));
});

test('LegacyDataAdapter preserves unknown and existing save v5 assets without mutating PlayerState', () => {
  const svc = createDefaultGovernanceService({ mode: 'strict' });
  const game = createInitialGame({
    name: 'Legacy Daoist',
    gender: 'Nam',
    age: 18,
    originId: 'han_mon',
    spiritRootId: 'moc_linh_can',
    talentId: 'thien_menh',
    physiqueId: 'pham_the',
    personalityId: 'chinh_truc',
  });

  // Add a fake legacy unknown item ID to simulate pre-governance save v5 data
  const player = {
    ...game.player,
    inventory: [...game.player.inventory, { itemId: 'legacy_deleted_relic_999', qty: 1 }],
  };
  const snapshotBefore = JSON.stringify(player);

  const report = auditLegacyPlayerAssets(svc, player, 1);
  assert.equal(report.classification, 'legacy_ownership');
  assert.equal(JSON.stringify(player), snapshotBefore, 'PlayerState must never be mutated');
  assert.ok(report.warnings.some((w) => w.entityId === 'legacy_deleted_relic_999'));
  assert.ok(
    player.knownTechniqueIds.every((tid) => svc.provenance.has(tid, 'known_technique')),
    'all knownTechniqueIds should be tagged legacy_ownership'
  );
  assert.equal(canEnterNewSupply(classifyOwnership({ isLegacyAsset: true })), false);
  assert.equal(canEnterNewSupply(classifyOwnership({ isShopSupply: true })), true);
});

test('audit mode never changes existing getLocationShopItems output', () => {
  const svc = createDefaultGovernanceService({ mode: 'audit' });
  const shopLoc = LOCATIONS.find((l) => l.hasShop)!;
  const before = getLocationShopItems(shopLoc, ALL_ITEMS).map((i) => i.id);
  const report = svc.auditWorld();
  const after = getLocationShopItems(shopLoc, ALL_ITEMS).map((i) => i.id);
  assert.deepEqual(after, before);
  assert.equal(report.mode, 'audit');
  assert.equal(report.registryValidation.valid, true);
  assert.equal(report.sections.items.totalChecked, ALL_ITEMS.length);
  assert.equal(report.sections.techniques.totalChecked, ALL_TECHNIQUES.length);

  // Print real world audit report for transparent inspection
  console.log('\n' + formatWorldAuditReport(report));
  if (report.violations.length > 0) {
    console.log('Sample violations (up to 10):');
    for (const v of report.violations.slice(0, 10)) {
      console.log(`  [${v.ruleId}] (${v.entityType}:${v.entityId}) ${v.message}`);
    }
  }
  if (report.warnings.length > 0) {
    const byRule = new Map<string, number>();
    for (const w of report.warnings) {
      byRule.set(w.ruleId, (byRule.get(w.ruleId) ?? 0) + 1);
    }
    console.log('Warnings by rule:', Object.fromEntries(byRule.entries()));
  }
  assert.ok(report.reconciliationProposals.every((p) => p.autoApplySafe === false));
});

test('benchmark: 1000 cached/uncached item evaluations execute cleanly', () => {
  const svc = createDefaultGovernanceService({ mode: 'audit', enableCache: true, recordAudit: false });
  const item = ITEM_MAP['hoi_xuan_dan'] ?? ALL_ITEMS[0];
  const t0 = performance.now();
  for (let i = 0; i < 1000; i += 1) {
    svc.validateDefinition(item, { entityType: 'item', entityId: item.id, domains: ['items'] });
  }
  const elapsed = performance.now() - t0;
  console.log(`  Benchmark 1000 cached validateDefinition: ${elapsed.toFixed(2)}ms`);
  assert.ok(elapsed < 5000);
});

console.log(`ALL ${passed} legacyCompatibility tests passed.`);
