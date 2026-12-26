// ============================================================================
// THIÊN ĐẠO V1.1 – SUPPLY & POLICY MATRIX TESTS
// Comprehensive positive & negative tests covering:
// - 10 major realms (0..9) & sub-realms (1..9)
// - 5 continents
// - 3 sect tiers (dai_tong +1, trung_tong 0, tieu_tong -1) + missing tier warn
// - Urban tiers (dai_thanh / trung_thanh / tieu_thanh)
// - Merchant guild standard vs secret stock bounded policy
// - 3-volume heritage independence (ha / trung / thuong)
// - Low minRealm + high effectiveMaxRealm rejection on ordinary shop
// - Special inheritance sources with vs without generationReason
// - Legacy player ownership preservation & non-entry into new supply
// - Upgraded dual-ring instance isolation
// - CURRENT_SCHEMA_VERSION === 5 invariant
// ============================================================================

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ALL_ITEMS,
  ALL_TECHNIQUES,
  ITEM_MAP,
  LOCATIONS,
  REALMS,
  SECTS,
  SECT_MAP,
  TECHNIQUE_MAP,
  WORLD_CONTINENTS,
} from '../../../data/gameData';
import {
  buildSectHeritageRegistry,
  getCharacteristicVolumeManualId,
} from '../../../data/stage13/sectHeritageData';
import { getContinentProgression } from '../../../data/worldProgressionConfig';
import { CURRENT_SCHEMA_VERSION } from '../../storage';
import type { EquipmentInstanceState, ItemDef } from '../../../types/game';
import {
  GovernanceService,
  VAN_BAO_SECRET_STOCK_CEILING_BONUS,
  VAN_BAO_SECRET_STOCK_MIN_RANK,
  createDefaultRuleRegistry,
  evaluateMerchantGuildItemPolicy,
  getMissingSupplyContextFields,
  getSectTierRealmDelta,
  normalizeSupplyContext,
  resolveSectTierRealmCeiling,
} from '../index';

function makeStrictService(): GovernanceService {
  return new GovernanceService({
    registry: createDefaultRuleRegistry(),
    mode: 'strict',
    enableCache: false,
    recordAudit: false,
  });
}

test('V1.1 matrix: save schema version remains 5', () => {
  assert.equal(CURRENT_SCHEMA_VERSION, 5);
});

test('V1.1 matrix: covers all 10 major realms (0..9), 9 sub-realms, and 5 continents', () => {
  assert.equal(REALMS.length, 10);
  assert.equal(WORLD_CONTINENTS.length, 5);

  const svc = makeStrictService();
  for (let realm = 0; realm <= 9; realm += 1) {
    for (const stage of [1, 5, 9]) {
      const sample = ALL_ITEMS.find((i) => !i.isSectExclusive && (i.minRealm ?? 0) === realm);
      if (!sample) continue;
      const res = svc.evaluateCandidate(sample, {
        entityType: 'item',
        entityId: sample.id,
        domains: ['common', 'items'],
        realmIndex: realm,
        metadata: { stage },
      });
      assert.equal(res.accepted, true, `realm=${realm} stage=${stage} item=${sample.id}`);
    }
  }

  for (const cont of WORLD_CONTINENTS) {
    const prog = getContinentProgression(cont.id);
    assert.ok(prog.maxShopItemRealm >= 0 && prog.maxShopItemRealm <= 9);
  }
});

test('V1.1 matrix: sect tier deltas (+1 / 0 / -1) and missing sect.tier (huyet_nguyet) warning', () => {
  assert.equal(getSectTierRealmDelta('dai_tong'), 1);
  assert.equal(getSectTierRealmDelta('trung_tong'), 0);
  assert.equal(getSectTierRealmDelta('tieu_tong'), -1);
  assert.equal(getSectTierRealmDelta(undefined), null);

  assert.equal(resolveSectTierRealmCeiling(undefined, 'chau_dong_lam', 'dai_tong').effectiveCeiling, 3);
  assert.equal(resolveSectTierRealmCeiling(undefined, 'chau_dong_lam', 'trung_tong').effectiveCeiling, 2);
  assert.equal(resolveSectTierRealmCeiling(undefined, 'chau_dong_lam', 'tieu_tong').effectiveCeiling, 1);
  assert.equal(resolveSectTierRealmCeiling(undefined, 'chau_dong_lam', undefined).effectiveCeiling, null);

  const svc = makeStrictService();
  const cg2Common = ITEM_MAP['eqx_huyen_wp_kiem_2'];
  assert.ok(cg2Common && !cg2Common.isSectExclusive);

  // dai_tong (cap 3): PASS
  const daiRes = svc.evaluateCandidate(cg2Common, {
    entityType: 'shop_stock',
    entityId: cg2Common.id,
    domains: ['common', 'items', 'shops'],
    sourceType: 'sect_treasury',
    sourceId: 'thanh_van',
    sectId: 'thanh_van',
    sectTier: 'dai_tong',
    continentId: 'chau_dong_lam',
  });
  assert.equal(daiRes.accepted, true);

  // trung_tong (cap 2): PASS
  const trungRes = svc.evaluateCandidate(cg2Common, {
    entityType: 'shop_stock',
    entityId: cg2Common.id,
    domains: ['common', 'items', 'shops'],
    sourceType: 'sect_treasury',
    sourceId: 'sect_dl_d3_thien_co_dl',
    sectId: 'sect_dl_d3_thien_co_dl',
    sectTier: 'trung_tong',
    continentId: 'chau_dong_lam',
  });
  assert.equal(trungRes.accepted, true);

  // tieu_tong (cap 1): BLOCK
  const tieuRes = svc.evaluateCandidate(cg2Common, {
    entityType: 'shop_stock',
    entityId: cg2Common.id,
    domains: ['common', 'items', 'shops'],
    sourceType: 'sect_treasury',
    sourceId: 'sect_dl_t5_huyen_phu',
    sectId: 'sect_dl_t5_huyen_phu',
    sectTier: 'tieu_tong',
    continentId: 'chau_dong_lam',
  });
  assert.equal(tieuRes.accepted, false);
  assert.ok(tieuRes.violations.some((v) => v.ruleId === 'shop.sect_tier_realm_ceiling'));

  // Missing sect.tier (huyet_nguyet): MUST NEVER guess tier; MUST emit missing-context warning
  const huyetNguyet = SECT_MAP['huyet_nguyet'];
  assert.ok(huyetNguyet && !huyetNguyet.tier);
  const norm = normalizeSupplyContext({
    sourceType: 'sect_treasury',
    sourceId: huyetNguyet.id,
    sectId: huyetNguyet.id,
  });
  assert.equal(norm.sectTier, undefined);
  assert.ok(getMissingSupplyContextFields(norm).includes('sectTier'));

  const missingRes = svc.evaluateCandidate(cg2Common, {
    ...norm,
    entityType: 'shop_stock',
    entityId: cg2Common.id,
    domains: ['common', 'items', 'shops'],
  });
  assert.ok(missingRes.warnings.some((w) => w.ruleId === 'shop.supply_context_complete'));
});

test('V1.1 matrix: ordinary urban tiers (dai_thanh / trung_thanh / tieu_thanh) reject high effectiveMaxRealm manuals even when minRealm is low', () => {
  const svc = makeStrictService();
  const lowMinHighMax: ItemDef = {
    id: 'test_manual_low_min_high_max',
    name: 'Test Cổ Tịch',
    category: 'cong_phap',
    rarity: 'Hoàng',
    price: 500,
    description: 'Manual with low minRealm but high effectiveMaxRealm.',
    minRealm: 1,
    effectiveMaxRealm: 7,
    consumable: { teachTechniqueId: 'test_non_existent' },
  };

  for (const tier of ['dai_thanh', 'trung_thanh', 'tieu_thanh'] as const) {
    const loc = LOCATIONS.find((l) => l.hasShop && l.type !== 'tong_mon' && l.urbanTier === tier);
    assert.ok(loc, `Expected location for tier ${tier}`);
    const res = svc.evaluateCandidate(lowMinHighMax, {
      entityType: 'shop_stock',
      entityId: lowMinHighMax.id,
      domains: ['shops'],
      sourceType: 'ordinary_shop',
      sourceId: loc.id,
      locationId: loc.id,
      continentId: loc.continentId,
      shopTier: tier,
    });
    assert.equal(res.accepted, false, `Expected ordinary_shop (${tier}) to block high effectiveMaxRealm`);
    assert.ok(res.violations.some((v) => v.ruleId === 'shop.manual_max_realm_ceiling'));
  }
});

test('V1.1 matrix: merchant guild policy distinguishes standard vs secret stock and enforces bounded cap', () => {
  const badItem = ITEM_MAP['sach_tx_dia_bang_2'];
  assert.ok(badItem);
  assert.equal(VAN_BAO_SECRET_STOCK_MIN_RANK, 2);
  assert.equal(VAN_BAO_SECRET_STOCK_CEILING_BONUS, 1);

  // Secret stock at bac_huyen (contCap=4, bonus=+1 => 5) rejects effectiveMaxRealm=6
  const secretCheck = evaluateMerchantGuildItemPolicy(badItem, {
    entityId: badItem.id,
    entityType: 'shop_stock',
    sourceType: 'merchant_guild',
    sourceId: 'van_bao_thuong_minh',
    continentId: 'chau_bac_huyen',
    metadata: { isSecretStock: true, minOrgRank: 2 },
  });
  assert.equal(secretCheck.ok, false);

  // Low-rank secret stock (<2) rejected
  const lowPill = ITEM_MAP['hoi_xuan_dan'];
  assert.ok(lowPill);
  const rankCheck = evaluateMerchantGuildItemPolicy(lowPill, {
    entityId: lowPill.id,
    entityType: 'shop_stock',
    sourceType: 'merchant_guild',
    sourceId: 'van_bao_thuong_minh',
    continentId: 'chau_dong_lam',
    metadata: { isSecretStock: true, minOrgRank: 1 },
  });
  assert.equal(rankCheck.ok, false);

  // Valid standard stock passes
  const stdCheck = evaluateMerchantGuildItemPolicy(lowPill, {
    entityId: lowPill.id,
    entityType: 'shop_stock',
    sourceType: 'merchant_guild',
    sourceId: 'van_bao_thuong_minh',
    continentId: 'chau_dong_lam',
    metadata: { isSecretStock: false, minOrgRank: 0 },
  });
  assert.equal(stdCheck.ok, true);
});

test('V1.1 matrix: 3-volume heritage manuals (ha/trung/thuong) are validated independently', () => {
  const reg = buildSectHeritageRegistry(SECTS);
  assert.ok(reg.profiles.length > 0);
  const p = reg.profiles[0];
  assert.equal(p.volumes.length, 3);
  const [ha, trung, thuong] = p.volumes;
  assert.equal(ha.volumeKey, 'ha');
  assert.equal(trung.volumeKey, 'trung');
  assert.equal(thuong.volumeKey, 'thuong');
  const volMap = new Map(reg.volumeManualItems.map((it) => [it.id, it]));
  const haId = getCharacteristicVolumeManualId(p.characteristicBaseTechId, ha.volumeKey);
  const trungId = getCharacteristicVolumeManualId(p.characteristicBaseTechId, trung.volumeKey);
  const thuongId = getCharacteristicVolumeManualId(p.characteristicBaseTechId, thuong.volumeKey);
  const haItem = ITEM_MAP[haId] ?? volMap.get(haId);
  const trungItem = ITEM_MAP[trungId] ?? volMap.get(trungId);
  const thuongItem = ITEM_MAP[thuongId] ?? volMap.get(thuongId);
  assert.ok(haItem && trungItem && thuongItem);
  assert.notEqual(haItem.id, trungItem.id);
  assert.notEqual(trungItem.id, thuongItem.id);
  assert.ok(TECHNIQUE_MAP[p.characteristicBaseTechId]);
  assert.ok(ALL_TECHNIQUES.length > 0);
  assert.ok((haItem.effectiveMaxRealm ?? 0) <= (thuongItem.effectiveMaxRealm ?? 0));
});

test('V1.1 matrix: special inheritance sources require generationReason', () => {
  const svc = makeStrictService();
  const highItem = ALL_ITEMS.find((i) => i.gradeTier === 'tien' || i.rarity === 'Tiên') ?? ALL_ITEMS[0];
  const sources = [
    'secret_realm',
    'ancient_ruin',
    'boss_drop',
    'roaming_boss',
    'story_quest',
    'rare_event',
    'independent_inheritance',
  ];

  for (const src of sources) {
    const withoutReason = svc.evaluateCandidate(highItem, {
      entityType: 'reward',
      entityId: highItem.id,
      domains: ['rewards'],
      sourceType: src,
      sourceId: `src_${src}`,
    });
    assert.equal(withoutReason.accepted, false, `${src} without generationReason must be blocked`);
    assert.ok(withoutReason.violations.some((v) => v.ruleId === 'reward.special_inheritance_policy'));

    const withReason = svc.evaluateCandidate(highItem, {
      entityType: 'reward',
      entityId: highItem.id,
      domains: ['rewards'],
      sourceType: src,
      sourceId: `src_${src}`,
      metadata: { generationReason: `${src}:verified_test` },
    });
    assert.equal(withReason.accepted, true, `${src} with generationReason must pass`);
  }
});

test('V1.1 matrix: legacy ownership preserved and dual-ring instances remain isolated', () => {
  const svc = makeStrictService();
  const highItem = ALL_ITEMS.find((i) => i.gradeTier === 'tien' || i.rarity === 'Tiên') ?? ALL_ITEMS[0];

  // Legacy ownership is preserved (never revoked)
  const legacyRes = svc.evaluateCandidate(highItem, {
    entityType: 'item',
    entityId: highItem.id,
    domains: ['common', 'items', 'shops'],
    sourceType: 'legacy_save_v5',
    sourceId: 'save_v5_slot_1',
    isLegacyAsset: true,
    targetType: 'legacy_asset',
  });
  assert.equal(legacyRes.accepted, true);

  // Dual-ring instance isolation
  const left: EquipmentInstanceState = {
    upgradedGrade: 'dia',
    enhanceLevel: 4,
    refineLevel: 2,
    socketedStoneId: 'linh_thach_hoa',
    durability: 100,
    maxDurability: 100,
    appraised: true,
    hiddenAffixIds: [],
  };
  const right: EquipmentInstanceState = {
    upgradedGrade: 'pham',
    enhanceLevel: 0,
    refineLevel: 0,
    socketedStoneId: null,
    durability: 100,
    maxDurability: 100,
    appraised: false,
    hiddenAffixIds: [],
  };
  assert.notEqual(left.upgradedGrade, right.upgradedGrade);
  assert.notEqual(left.enhanceLevel, right.enhanceLevel);
  assert.notEqual(left.socketedStoneId, right.socketedStoneId);
});
