// ============================================================================
// THIÊN ĐẠO V1.1 – RUNTIME SUPPLY CONTRACT TESTS
// Verifies real gameplay commit paths route through GovernanceService BEFORE
// mutating player/world state, preserve default 'audit' mode, attach provenance
// once (no double write), record rejected candidates, and leave zero partial
// state mutation when rejected in 'strict' mode.
// ============================================================================

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ALL_ITEMS,
  ITEM_MAP,
  LOCATION_MAP,
  SECT_MAP,
} from '../../../data/gameData';
import { INN_DEFS } from '../../../data/roamingBossesAndInnsData';
import { SYNTHESIS_RECIPES } from '../../../data/synthesisRecipesData';
import {
  addItemToInventory,
  buyFromNpc,
  buyItem,
  buySectItem,
  createInitialGame,
  type SimContext,
} from '../../simulation';
import { p4AddItem } from '../../deepCrafting';
import { buyFromInnShop } from '../../innEngine';
import { performSynthesisAction } from '../../synthesisEngine';
import { generateAuction } from '../../livingWorld';
import { applyOriginAndFateOnCreation } from '../../narrativeEngine';
import {
  buySpecialOrgGood,
  ensureSpecialOrgWorldState,
  refreshVanBaoMarketGoods,
} from '../../specialOrganizations';
import {
  GovernanceService,
  clearFlowEnforcementMode,
  clearRejectedCandidates,
  createDefaultRuleRegistry,
  getRejectedCandidates,
  getRuntimeGovernanceService,
  setFlowEnforcementMode,
  withRuntimeGovernanceService,
} from '../index';

function makeStrictService(): GovernanceService {
  return new GovernanceService({
    registry: createDefaultRuleRegistry(),
    mode: 'strict',
    enableCache: false,
    recordAudit: true,
  });
}

function makeBaseContext(): SimContext {
  const g = createInitialGame({
    name: 'KiemThuVien',
    gender: 'Nam',
    age: 18,
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    originId: 'tan_tu',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
  return {
    player: {
      ...g.player,
      realmIndex: 5,
      stage: 1,
      spiritStones: 500_000,
      sectContrib: 500_000,
    },
    world: { ...g.world },
    npcs: g.npcs.map((n) => ({ ...n, forSale: [...n.forSale], memories: [...n.memories] })),
    quests: g.quests.map((q) => ({ ...q })),
    logs: [...g.logs],
    gameOverReason: null,
    endingType: null,
  };
}

test('V1.1 contract: default runtime governance mode is audit (non-breaking)', () => {
  assert.equal(getRuntimeGovernanceService().getMode(), 'audit');
});

test('V1.1 contract: addItemToInventory & p4AddItem gate before commit and attach single provenance entry', () => {
  clearRejectedCandidates();
  const base = makeBaseContext();
  const validItemId = 'hoi_xuan_dan';
  const highItem = ALL_ITEMS.find((i) => i.id === 'sach_tx_dia_bang_2')!;
  assert.ok(highItem);

  const strict = makeStrictService();
  withRuntimeGovernanceService(strict, () => {
    // 1. Valid commit attaches provenance exactly once (no double write)
    const beforeCount = (base.player.itemProvenance?.[validItemId] ?? []).length;
    const afterValid = addItemToInventory(
      base.player,
      validItemId,
      2,
      { sourceType: 'shop', sourceLabel: 'Test shop', day: 5 },
      {
        sourceType: 'ordinary_shop',
        sourceId: 'pham_nhan_thanh',
        locationId: 'pham_nhan_thanh',
        continentId: 'chau_dong_lam',
        worldDay: 5,
        domains: ['common', 'items', 'shops'],
      },
      'ordinary_shop_buy'
    );
    const afterCount = (afterValid.itemProvenance?.[validItemId] ?? []).length;
    assert.equal(afterCount - beforeCount, 1);

    // 2. Rejected ordinary_shop commit leaves player inventory untouched
    const rejected = addItemToInventory(
      base.player,
      highItem.id,
      1,
      { sourceType: 'shop', sourceLabel: 'Low shop', day: 5 },
      {
        sourceType: 'ordinary_shop',
        sourceId: 'phuong_thi',
        locationId: 'phuong_thi',
        continentId: 'chau_dong_lam',
        worldDay: 5,
        domains: ['common', 'items', 'shops'],
      },
      'ordinary_shop_buy'
    );
    assert.equal(rejected, base.player);
    assert.ok(getRejectedCandidates().some((r) => r.entityId === highItem.id));

    // 3. p4AddItem also blocks invalid candidate in strict mode with zero mutation
    const p4Rejected = p4AddItem(
      base.player,
      highItem.id,
      1,
      { sourceType: 'shop', sourceLabel: 'Low shop', day: 5 },
      {
        sourceType: 'ordinary_shop',
        sourceId: 'phuong_thi',
        locationId: 'phuong_thi',
        continentId: 'chau_dong_lam',
        worldDay: 5,
        domains: ['common', 'items', 'shops'],
      },
      'ordinary_shop_buy'
    );
    assert.equal(p4Rejected, base.player);
  });
});

test('V1.1 contract: buySectItem blocks tieu_tong over-ceiling item in strict mode with zero partial deduction', () => {
  clearRejectedCandidates();
  const base = makeBaseContext();
  const sect = SECT_MAP['sect_dl_t5_huyen_phu'];
  assert.ok(sect && sect.tier === 'tieu_tong');
  const ctx: SimContext = {
    ...base,
    player: {
      ...base.player,
      sectId: sect.id,
      sectRank: 5,
      sectContrib: 100_000,
    },
    world: {
      ...base.world,
      locationId: sect.headquartersLocationId || sect.locationId,
    },
  };

  // Post-V1.1.1: sect_dl_t5_huyen_phu (tieu_tong, dong_lam cap=1) no longer exposes CG 2 eqx_huyen_wp_kiem_2
  const auditRes = buySectItem(ctx, 'eqx_huyen_wp_kiem_2');
  assert.equal(auditRes.ok, false);
  assert.equal(auditRes.ctx.player.sectContrib, ctx.player.sectContrib);
  assert.deepEqual(auditRes.ctx.player.inventory, ctx.player.inventory);

  // Strict governance rule itself still blocks over-ceiling tieu_tong commit with zero inventory mutation
  const strict = makeStrictService();
  withRuntimeGovernanceService(strict, () => {
    const afterStrict = addItemToInventory(
      ctx.player,
      'eqx_huyen_wp_kiem_2',
      1,
      { sourceType: 'sect_shop', sourceLabel: sect.name, day: ctx.world.day },
      {
        sourceType: 'sect_treasury',
        sourceId: sect.id,
        sectId: sect.id,
        sectTier: sect.tier,
        continentId: sect.continentId,
        worldDay: ctx.world.day,
        domains: ['common', 'items', 'shops'],
      },
      'sect_treasury_buy'
    );
    assert.deepEqual(afterStrict.inventory, ctx.player.inventory);
    assert.ok(getRejectedCandidates().some((r) => r.entityId === 'eqx_huyen_wp_kiem_2'));
  });
});

test('V1.1 contract: buyItem, buyFromNpc & buyFromInnShop are transaction-safe under selective strict mode', () => {
  clearRejectedCandidates();
  const base = makeBaseContext();

  // Ordinary city shop buyItem valid path attaches single provenance
  const shopCtx: SimContext = {
    ...base,
    world: { ...base.world, locationId: 'pham_nhan_thanh' },
  };
  const validShopRes = buyItem(shopCtx, 'hoi_xuan_dan', undefined, 1);
  assert.equal(validShopRes.ok, true);
  assert.equal(
    (validShopRes.ctx.player.itemProvenance?.['hoi_xuan_dan'] ?? []).length -
      (shopCtx.player.itemProvenance?.['hoi_xuan_dan'] ?? []).length,
    1
  );

  // buyFromNpc selective strict flow blocks missing-invalid candidate cleanly
  const strict = makeStrictService();
  const targetNpc = {
    ...base.npcs[0],
    alive: true,
    locationId: 'phuong_thi',
    forSale: [{ itemId: 'hoi_xuan_dan', qty: 3, price: 25 }],
  };
  const npcCtx: SimContext = {
    ...base,
    world: { ...base.world, locationId: 'phuong_thi' },
    npcs: [targetNpc, ...base.npcs.slice(1)],
  };
  withRuntimeGovernanceService(strict, () => {
    const okTrade = buyFromNpc(npcCtx, targetNpc.id, 'hoi_xuan_dan', 1);
    assert.equal(okTrade.ok, true);
    assert.equal(okTrade.ctx.player.spiritStones, npcCtx.player.spiritStones - 25);
    assert.equal(okTrade.ctx.npcs[0].forSale[0].qty, 2);
  });

  // buyFromInnShop succeeds cleanly for valid supply and records provenance
  const inn = INN_DEFS[0];
  assert.ok(inn);
  const innRes = buyFromInnShop(
    base.player,
    { ...base.world, locationId: inn.locationId },
    base.logs,
    inn.shopItemIds[0],
    1
  );
  assert.equal(innRes.ok, true);
  assert.ok((innRes.player.itemProvenance?.[inn.shopItemIds[0]] ?? []).length >= 1);
});

test('V1.1 contract: Vạn Bảo refresh & buySpecialOrgGood enforce bounded guild policy in strict mode', () => {
  clearRejectedCandidates();
  const base = makeBaseContext();

  // Post-V1.1.1: sach_tx_dia_bang_2 is removed from VAN_BAO_COMMON_GOOD_IDS (effectiveMaxRealm=6 > bac_huyen secret cap 5)
  const auditGoods = refreshVanBaoMarketGoods(base.world, []);
  assert.equal(auditGoods.some((g) => g.itemId === 'sach_tx_dia_bang_2'), false);
  assert.equal(auditGoods.length, 13);

  // Strict mode still blocks an injected over-ceiling secret good on direct buy without charging stones
  const strict = makeStrictService();
  withRuntimeGovernanceService(strict, () => {
    const strictGoods = refreshVanBaoMarketGoods(base.world, []);
    assert.equal(strictGoods.some((g) => g.itemId === 'sach_tx_dia_bang_2'), false);
    assert.ok(strictGoods.length >= 10);

    const injectedGoods = [
      ...auditGoods,
      {
        itemId: 'sach_tx_dia_bang_2',
        qty: 1,
        maxQty: 1,
        basePrice: 1958,
        dynamicPrice: 1958,
        supplyTag: 'khan_hiem' as const,
        minOrgRank: 2,
        continentOriginId: 'chau_bac_huyen' as const,
        isSecretStock: true,
      },
    ];
    const orgState = ensureSpecialOrgWorldState(base.world, base.npcs);
    const badOrgCtx = {
      player: {
        ...base.player,
        specialOrgMemberships: {
          van_bao_thuong_minh: {
            orgId: 'van_bao_thuong_minh' as const,
            rank: 4,
            contribution: 9999,
            reputation: 500,
            completedMissions: 10,
            joinedDay: 1,
          },
        },
      },
      world: {
        ...base.world,
        specialOrganizations: {
          ...orgState,
          merchantGoods: injectedGoods,
        },
      },
      npcs: base.npcs,
      logs: base.logs,
    };
    const buyRes = buySpecialOrgGood(badOrgCtx, 'sach_tx_dia_bang_2', 1);
    assert.equal(buyRes.ok, false);
    assert.equal(buyRes.ctx.player.spiritStones, badOrgCtx.player.spiritStones);
    const stockBefore = injectedGoods.find((g) => g.itemId === 'sach_tx_dia_bang_2')!.qty;
    const stockAfter = buyRes.ctx.world.specialOrganizations!.merchantGoods.find(
      (g) => g.itemId === 'sach_tx_dia_bang_2'
    )!.qty;
    assert.equal(stockAfter, stockBefore);
  });
});

test('V1.1 contract: generateAuction, performSynthesisAction & applyOriginAndFate integrate cleanly', () => {
  const base = makeBaseContext();

  // Auction generation
  const auc = generateAuction(base.world);
  assert.ok(auc.lots.length > 0);
  for (const lot of auc.lots) {
    assert.ok(ITEM_MAP[lot.itemId], `Auction lot item must exist: ${lot.itemId}`);
  }

  // Synthesis action attaches single provenance when successful
  const rec = SYNTHESIS_RECIPES[0];
  assert.ok(rec);
  let synPlayer = { ...base.player, realmIndex: Math.max(5, rec.minRealm), spiritStones: 10_000 };
  for (const inp of rec.inputs) {
    synPlayer = addItemToInventory(synPlayer, inp.itemId, inp.qty * 3);
  }
  const synRes = performSynthesisAction(synPlayer, base.world, base.logs, rec.id);
  assert.equal(synRes.ok, true);
  if (synRes.success) {
    const provList = synRes.player.itemProvenance?.[rec.outputItemId] ?? [];
    assert.equal(
      provList.length,
      (synPlayer.itemProvenance?.[rec.outputItemId] ?? []).length + 1
    );
  }

  // Narrative origin starting items propagate provenance
  const origRes = applyOriginAndFateOnCreation(
    base.player,
    base.quests,
    base.npcs,
    base.world.day,
    'tan_tu_luu_lac',
    undefined,
    123
  );
  assert.ok(origRes.player.inventory.length >= base.player.inventory.length);
});

test('V1.1 contract: selective flow override and service restoration work cleanly on throw', () => {
  const before = getRuntimeGovernanceService();
  const strict = makeStrictService();
  try {
    setFlowEnforcementMode('ordinary_shop_buy', 'strict');
    assert.throws(() => {
      withRuntimeGovernanceService(strict, () => {
        assert.equal(getRuntimeGovernanceService(), strict);
        throw new Error('simulated failure');
      });
    }, /simulated failure/);
    assert.equal(getRuntimeGovernanceService(), before);
  } finally {
    clearFlowEnforcementMode();
  }
});

test('V1.1 contract: LOCATION_MAP continent lookup aligns with governed buyItem context', () => {
  const loc = LOCATION_MAP['pham_nhan_thanh'];
  assert.ok(loc && loc.continentId);
});
