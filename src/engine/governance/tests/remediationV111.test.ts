// ============================================================================
// THIÊN ĐẠO V1.1.1 – DATA INTEGRITY REMEDIATION REGRESSION TESTS
// Covers all 4 audit findings (A, B, C, D) plus invariants:
//   A. All 75 true sects obey explicit sect.tier delta in getExpandedSectShopEntries
//      and static shopItems (0 BLOCK for shop.sect_tier_realm_ceiling).
//   B. huyet_nguyet keeps isNonSectFaction=true and tier=undefined (no fabricated tier);
//      shop.supply_context_complete still reports its 12 WARN honestly.
//   C. sach_tx_dia_bang_2 removed from VAN_BAO_COMMON_GOOD_IDS, preserved in ITEM_MAP
//      & legacy saves; merchant guild policy still blocks over-cap candidates.
//   D. All ROAMING_BOSS_DEFS (including rb_thanh_ho) have 0 dangling item IDs and
//      resolveRoamingBossDefeat works cleanly without changing core drops/respawn.
// ============================================================================

import assert from 'node:assert/strict';
import test from 'node:test';

import { ALL_ITEMS, ITEM_MAP, SECTS, SECT_MAP } from '../../../data/gameData';
import { ROAMING_BOSS_DEFS } from '../../../data/roamingBossesAndInnsData';
import { getExpandedSectShopEntries } from '../../../data/shopCatalogData';
import { VAN_BAO_COMMON_GOOD_IDS } from '../../../data/specialOrganizationsData';
import { getRequiredRealmForItem } from '../../../data/tierSystem';
import { isItemSectExclusive } from '../../../data/wcbr/worldCultivationBalanceData';
import { getContinentProgression, KNOWN_FACTION_CONTINENT_MAP } from '../../../data/worldProgressionConfig';
import { resolveRoamingBossDefeat } from '../../roamingBossEngine';
import { createInitialGame } from '../../simulation';
import { CURRENT_SCHEMA_VERSION, exportSaveJson, parseImportedSave } from '../../storage';
import {
  GovernanceService,
  createDefaultRuleRegistry,
  getRuntimeGovernanceService,
  resolveSectTierRealmCeiling,
  runWorldAudit,
} from '../index';

function makeAuditService(): GovernanceService {
  return new GovernanceService({
    registry: createDefaultRuleRegistry(),
    mode: 'audit',
    enableCache: false,
    recordAudit: false,
  });
}

test('V1.1.1 A: all 75 true sects obey explicit sect.tier ceiling in expanded & static treasury entries', () => {
  const trueSects = SECTS.filter((s) => !s.isNonSectFaction);
  assert.equal(trueSects.length, 75);

  for (const sect of trueSects) {
    assert.ok(sect.tier === 'dai_tong' || sect.tier === 'trung_tong' || sect.tier === 'tieu_tong');
    const contId = sect.continentId ?? KNOWN_FACTION_CONTINENT_MAP[sect.id];
    assert.ok(contId, `Sect ${sect.id} must resolve continentId`);
    const { effectiveCeiling } = resolveSectTierRealmCeiling(sect, contId, sect.tier);
    assert.ok(effectiveCeiling !== null);

    const entries = getExpandedSectShopEntries(sect, ALL_ITEMS);
    for (const entry of entries) {
      const item = ITEM_MAP[entry.itemId];
      assert.ok(item, `Missing item ${entry.itemId} in sect ${sect.id}`);
      if (isItemSectExclusive(item)) continue;
      const req = getRequiredRealmForItem(item);
      assert.ok(
        req <= effectiveCeiling,
        `Sect ${sect.id} (${sect.tier}, ${contId}, cap=${effectiveCeiling}) exposes non-exclusive ${item.id} (CG ${req})`
      );
    }

    // Own static exclusive entries must still be present
    for (const st of sect.shopItems) {
      assert.ok(
        entries.some((e) => e.itemId === st.itemId),
        `Sect ${sect.id} lost static item ${st.itemId}`
      );
    }
  }

  // Verify Trảm Tiên Tiền Trạm static item is now tier-appropriate (dien_tho_dan, CG 4 <= cap 5)
  const tramTien = SECT_MAP['sect_tk_m7_tram_tien_tram'];
  assert.ok(tramTien);
  assert.equal(tramTien.tier, 'tieu_tong');
  assert.ok(tramTien.shopItems.some((e) => e.itemId === 'dien_tho_dan'));
  assert.equal(tramTien.shopItems.some((e) => e.itemId === 'cuu_chuyen_dan'), false);

  // Verify strict tier ordering on Đông Lâm (contCap=2 -> tieu=1, trung=2, dai=3)
  const dongLamBase = getContinentProgression('chau_dong_lam').maxShopItemRealm;
  assert.equal(dongLamBase, 2);
  const dlTieu = trueSects.find((s) => s.continentId === 'chau_dong_lam' && s.tier === 'tieu_tong')!;
  const dlTrung = trueSects.find((s) => s.continentId === 'chau_dong_lam' && s.tier === 'trung_tong')!;
  const dlDai = trueSects.find((s) => s.continentId === 'chau_dong_lam' && s.tier === 'dai_tong')!;
  assert.equal(resolveSectTierRealmCeiling(dlTieu, 'chau_dong_lam').effectiveCeiling, 1);
  assert.equal(resolveSectTierRealmCeiling(dlTrung, 'chau_dong_lam').effectiveCeiling, 2);
  assert.equal(resolveSectTierRealmCeiling(dlDai, 'chau_dong_lam').effectiveCeiling, 3);
});

test('V1.1.1 B: huyet_nguyet stays non-sect with no fabricated tier and keeps honest WARN count', () => {
  const hn = SECT_MAP['huyet_nguyet'];
  assert.ok(hn);
  assert.equal(hn.isNonSectFaction, true);
  assert.equal(hn.tier, undefined);

  const report = runWorldAudit(makeAuditService());
  const hnWarnings = report.warnings.filter(
    (w) => w.ruleId === 'shop.supply_context_complete' && w.message.includes('huyet_nguyet')
  );
  assert.equal(hnWarnings.length, 12);
  assert.equal(report.missingContextCount, 12);
  assert.equal(report.totals.blocked, 0);
});

test('V1.1.1 C: sach_tx_dia_bang_2 removed from VAN_BAO_COMMON_GOOD_IDS but preserved in ITEM_MAP & legacy saves', () => {
  assert.equal(
    VAN_BAO_COMMON_GOOD_IDS.some((g) => g.itemId === 'sach_tx_dia_bang_2'),
    false
  );
  assert.equal(VAN_BAO_COMMON_GOOD_IDS.length, 13);

  // Item definition remains completely intact
  const item = ITEM_MAP['sach_tx_dia_bang_2'];
  assert.ok(item);
  assert.equal(item.effectiveMaxRealm, 6);

  // Legacy save holding sach_tx_dia_bang_2 survives round-trip unchanged on schema v5
  const g = createInitialGame({
    name: 'LegacyV111',
    gender: 'Nam',
    age: 20,
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    originId: 'tan_tu',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
  const withLegacyItem = {
    version: CURRENT_SCHEMA_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    saveId: 'test_v111',
    label: 'Legacy V1.1.1',
    savedAt: new Date().toISOString(),
    player: {
      ...g.player,
      inventory: [...g.player.inventory, { itemId: 'sach_tx_dia_bang_2', qty: 1 }],
    },
    world: g.world,
    npcs: g.npcs,
    quests: g.quests,
    logs: g.logs,
    gameOverReason: null,
    endingType: null,
  };
  const serialized = exportSaveJson(withLegacyItem);
  const restored = parseImportedSave(serialized);
  assert.ok(restored);
  assert.equal(CURRENT_SCHEMA_VERSION, 5);
  assert.equal(restored.player.inventory.find((i) => i.itemId === 'sach_tx_dia_bang_2')?.qty, 1);

  // Rule still blocks sach_tx_dia_bang_2 if injected into Vạn Bảo at chau_bac_huyen
  const svc = makeAuditService();
  const evalRes = svc.evaluateCandidate(
    { item },
    {
      entityType: 'shop_stock',
      entityId: item.id,
      domains: ['shops'],
      sourceType: 'merchant_guild',
      sourceId: 'van_bao_thuong_minh',
      continentId: 'chau_bac_huyen',
      metadata: { isSecretStock: true, minOrgRank: 2 },
    }
  );
  assert.ok(evalRes.violations.some((v) => v.ruleId === 'shop.merchant_guild_policy'));
});

test('V1.1.1 D: all roaming bosses have zero dangling item refs and rb_thanh_ho defeat drops are valid', () => {
  for (const rb of ROAMING_BOSS_DEFS) {
    assert.ok(ITEM_MAP[rb.guaranteedBreakthroughMatId], `${rb.id}: missing guaranteedBreakthroughMatId`);
    for (const bid of rb.bonusBreakthroughMatIds) {
      assert.ok(ITEM_MAP[bid], `${rb.id}: missing bonus mat ${bid}`);
    }
    if (rb.exclusiveFoundationTreasureId) {
      assert.ok(ITEM_MAP[rb.exclusiveFoundationTreasureId], `${rb.id}: missing exclusiveFoundationTreasureId`);
    }
    if (rb.fragmentItemId) {
      assert.ok(ITEM_MAP[rb.fragmentItemId], `${rb.id}: missing fragmentItemId ${rb.fragmentItemId}`);
    }
  }

  const rbThanhHo = ROAMING_BOSS_DEFS.find((r) => r.id === 'rb_thanh_ho');
  assert.ok(rbThanhHo);
  assert.equal(rbThanhHo.fragmentItemId, undefined);
  assert.equal(rbThanhHo.exclusiveFoundationTreasureId, 'bt_dc_huyet_van_ho_dan');

  const g = createInitialGame({
    name: 'BossTester',
    gender: 'Nam',
    age: 20,
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    originId: 'tan_tu',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
  const defeat = resolveRoamingBossDefeat(g.world, 'rb_thanh_ho');
  assert.ok(defeat.rewards.some((r) => r.itemId === 'bt_yeu_tinh_so_giai'));
  assert.ok(defeat.rewards.some((r) => r.itemId === 'bt_dc_huyet_van_ho_dan'));
  for (const rew of defeat.rewards) {
    assert.ok(ITEM_MAP[rew.itemId], `Defeat reward must exist in ITEM_MAP: ${rew.itemId}`);
  }
  assert.ok(defeat.respawnDay > g.world.day);
});

test('V1.1.1 invariants: default mode stays audit, 82/82 rules enabled (incl. V1.0-V1.3), schema v5, zero duplicate item IDs', () => {
  assert.equal(getRuntimeGovernanceService().getMode(), 'audit');
  assert.equal(CURRENT_SCHEMA_VERSION, 5);

  const seen = new Set<string>();
  const dupes: string[] = [];
  for (const it of ALL_ITEMS) {
    if (seen.has(it.id)) dupes.push(it.id);
    seen.add(it.id);
  }
  assert.deepEqual(dupes, []);

  const report = runWorldAudit(makeAuditService());
  assert.equal(report.registryValidation.valid, true);
  assert.equal(report.registryValidation.enabledRules, 82);
  assert.equal(report.totals.violationCount, 0);
  assert.equal(report.totals.blocked, 0);
  assert.equal(report.totals.warningCount, 12);
});
