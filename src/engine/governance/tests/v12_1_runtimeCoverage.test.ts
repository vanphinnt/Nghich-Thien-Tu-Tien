import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EconomicLedger,
  GOVERNANCE_ENGINE_VERSION,
  GOVERNANCE_RULESET_VERSION,
  GOVERNANCE_SUPPORTED_SAVE_SCHEMA,
  GovernanceService,
  V12_COVERAGE_INVENTORY,
  buildTransactionContext,
  createDefaultRuleRegistry,
  executeAtomicTransaction,
  getRuntimeEconomicLedger,
  governExpTick,
  resetRuntimeEconomicLedger,
  resetTransactionSequenceForTests,
  summarizeV12Coverage,
} from '../index';
import { CURRENT_SCHEMA_VERSION } from '../../storage';
import {
  advanceTime,
  buyFromNpc,
  createInitialGame,
  initEnemyCombat,
  performCultivation,
  resolveEventChoice,
  settleFinishedCombat,
  startSeclusionAction,
} from '../../simulation';
import {
  getEquipmentGradeUpgradePreview,
  salvageInventoryItemAction,
  upgradeEquippedItemGradeAction,
} from '../../synthesisEngine';
import {
  craftAdvancedRecipe,
  deployFormationAction,
  dismantleFormationAction,
  salvageForgedEquipment,
} from '../../deepCrafting';
import {
  acquireOrMoveCave,
  careHerbPlot,
  createDefaultCaveAbode,
  harvestHerbPlot,
  plantHerbSeed,
  tickCaveAndGarden,
  tickSeclusion,
} from '../../caveAbode';
import { enhanceEquippedSlot, refineEquippedSlot } from '../../equipmentFoundation';
import { buyFromInnShop, inquireInnRumor, restAtInn } from '../../innEngine';
import { ITEMS, ITEM_MAP, RANDOM_EVENTS, RECIPES } from '../../../data/gameData';
import { CAVE_TEMPLATES, HERB_SEEDS } from '../../../data/phase4Data';
import { INN_DEFS, ROAMING_BOSS_DEFS } from '../../../data/roamingBossesAndInnsData';

function makeFreshGame() {
  return createInitialGame({
    name: 'Lâm Hạo',
    gender: 'Nam',
    age: 18,
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    originId: 'tan_tu',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
}

test('V1.2.1 Version & Truthful Coverage Inventory', () => {
  assert.equal(GOVERNANCE_ENGINE_VERSION, '1.3.0');
  assert.equal(GOVERNANCE_RULESET_VERSION, '1.3.0');
  assert.equal(CURRENT_SCHEMA_VERSION, 5);
  assert.equal(GOVERNANCE_SUPPORTED_SAVE_SCHEMA, 5);

  const summary = summarizeV12Coverage();
  assert.equal(summary.bypass, 0);
  assert.equal(summary.unknown, 0);
  assert.equal(summary.legacy, 1);

  const priorityIds = [
    'v12_salvage',
    'v12_deep_crafting',
    'v12_npc_trade',
    'v12_inn_purchase',
    'v12_cave_and_equip_sinks',
    'v12_boss_and_roaming_boss_reward',
    'v12_event_reward',
    'v12_exp_cultivation',
  ];
  for (const id of priorityIds) {
    const entry = V12_COVERAGE_INVENTORY.find((e) => e.id === id);
    assert.ok(entry, `Missing coverage entry ${id}`);
    assert.equal(entry!.status, 'governed', `${id} must be governed`);
  }

  const secondaryExp = V12_COVERAGE_INVENTORY.find((e) => e.id === 'v12_other_exp_callers');
  assert.ok(secondaryExp);
  assert.equal(secondaryExp!.status, 'audit_only', 'Secondary grantPlayerExp callers stay honestly audit_only');
});

test('V1.2.1 EconomicLedger signed karma, negative non-karma BLOCK, ring eviction WARN & checkpoint scoping', () => {
  const ledger = new EconomicLedger(60);
  ledger.record({
    transactionId: 'tx_k1',
    eventType: 'event_reward',
    status: 'committed',
    decisionStatus: 'pass',
    source: 'event:test',
    target: 'Hero',
    currencyDeltas: [
      { currency: 'karma', before: 5, delta: -20, after: -15 },
      { currency: 'spiritStones', before: 100, delta: 50, after: 150 },
    ],
    inputResources: [],
    outputResources: [],
    generationReason: 'karma_signed_test',
    policyVersion: GOVERNANCE_RULESET_VERSION,
  });

  // Karma is signed -> negative actual balance reconciles cleanly as PASS
  const karmaRec = ledger.reconcileBalance('karma', 5, -15);
  assert.equal(karmaRec.signedCurrency, true);
  assert.equal(karmaRec.balanced, true);
  assert.equal(karmaRec.status, 'PASS');
  assert.equal(karmaRec.scope, 'full');

  // Unsigned currency (spiritStones) with negative actual balance -> hard invariant BLOCK
  const negStoneRec = ledger.reconcileBalance('spiritStones', 100, -10);
  assert.equal(negStoneRec.signedCurrency, false);
  assert.equal(negStoneRec.status, 'BLOCK');

  // Multi-currency check
  const allRec = ledger.reconcileAllCurrencies(
    { karma: 5, spiritStones: 100 },
    { karma: -15, spiritStones: 150 }
  );
  assert.equal(allRec.length, 2);
  assert.ok(allRec.every((r) => r.status === 'PASS'));

  // Ring-buffer eviction (> 60 entries) produces window_truncated WARN without mutating balances
  for (let i = 0; i < 65; i += 1) {
    ledger.record({
      transactionId: `tx_fill_${i}`,
      eventType: 'cultivation_tick',
      status: 'committed',
      decisionStatus: 'pass',
      source: 'cultivation',
      target: 'Hero',
      currencyDeltas: [{ currency: 'spiritStones', before: 150 + i, delta: 1, after: 151 + i }],
      inputResources: [],
      outputResources: [],
      generationReason: `fill_${i}`,
      policyVersion: GOVERNANCE_RULESET_VERSION,
    });
  }
  assert.ok(ledger.getEvictedCount() > 0);
  const truncRec = ledger.reconcileBalance('spiritStones', 100, 215);
  assert.equal(truncRec.scope, 'window_truncated');
  assert.equal(truncRec.status, 'WARN');

  // Opening checkpoint AFTER eviction restores scoped 'checkpoint' high-confidence PASS
  ledger.setOpeningCheckpoint({ spiritStones: 215 }, 10);
  ledger.record({
    transactionId: 'tx_post_cp',
    eventType: 'shop_purchase',
    status: 'committed',
    decisionStatus: 'pass',
    source: 'shop',
    target: 'Hero',
    currencyDeltas: [{ currency: 'spiritStones', before: 215, delta: -15, after: 200 }],
    inputResources: [],
    outputResources: [],
    generationReason: 'after_checkpoint',
    policyVersion: GOVERNANCE_RULESET_VERSION,
  });
  const cpRec = ledger.reconcileBalance('spiritStones', 0, 200);
  assert.equal(cpRec.scope, 'checkpoint');
  assert.equal(cpRec.confidence, 'high');
  assert.equal(cpRec.status, 'PASS');
  assert.equal(cpRec.delta, 0);
});

test('V1.2.1 executeAtomicTransaction precondition throw rolls back cleanly & keeps state untouched', () => {
  resetTransactionSequenceForTests();
  const ledger = new EconomicLedger(100);
  const svc = new GovernanceService({
    registry: createDefaultRuleRegistry(),
    mode: 'audit',
    enableCache: false,
    recordAudit: false,
  });
  const origState = { stones: 500 };
  const tx = buildTransactionContext({
    transactionId: 'tx_pre_throw',
    transactionType: 'equipment_sink',
    source: 'equip_enhance',
    target: 'Hero',
    currencyDeltas: [{ currency: 'spiritStones', before: 500, delta: -20 }],
    worldDay: 1,
    generationReason: 'precondition_throw_test',
  });
  const res = executeAtomicTransaction({
    service: svc,
    ledger,
    currentState: origState,
    tx,
    validatePreconditions: () => {
      throw new Error('precondition invariant exploded');
    },
    commit: () => ({ stones: 480 }),
  });
  assert.equal(res.status, 'rolled_back');
  assert.equal(res.committed, false);
  assert.strictEqual(res.state, origState);
  assert.equal(res.ledgerEntry?.status, 'rolled_back');
  assert.equal(ledger.getCommittedCount(), 0);
});

test('V1.2.1 Runtime Paths 1-3: Salvage, Upgrade Grade, Deep Crafting, Formations & NPC Trade', () => {
  resetRuntimeEconomicLedger();
  const ledger = getRuntimeEconomicLedger();
  const ctx0 = makeFreshGame();

  // 1) Salvage inventory equipment + salvage forged equipment + upgrade grade
  const equipItem = ITEMS.find((it) => it.equipSlot && !it.isSpecialRelic && !it.isBreakthroughMaterial)!;
  const pForSalvage = {
    ...ctx0.player,
    spiritStones: 5000,
    realmIndex: Math.max(2, equipItem.minRealm ?? 0),
    inventory: [{ itemId: equipItem.id, qty: 2 }],
    forgedEquipments: [
      {
        uid: 'fg_v121_1',
        baseItemId: 'thanh_phong_kiem',
        name: 'Thanh Phong Kiếm',
        slot: 'weapon' as const,
        tier: 'linh_khi' as const,
        quality: 'trung_pham' as const,
        rarity: 'Phàm' as const,
        statBonus: { atk: 12 },
        affixes: [],
        durability: 100,
        maxDurability: 100,
        createdDay: 1,
      },
    ],
  };

  const salvInv = salvageInventoryItemAction(pForSalvage, ctx0.world, ctx0.logs, equipItem.id, 1);
  assert.equal(salvInv.ok, true);
  assert.ok(salvInv.stonesGained > 0);
  assert.ok(ledger.getCommittedEntries().some((e) => e.eventType === 'salvage'));

  const salvForged = salvageForgedEquipment(salvInv.player, ctx0.world.day, salvInv.logs, 'fg_v121_1');
  assert.equal(salvForged.ok, true);
  assert.equal(ledger.getCommittedEntries().filter((e) => e.eventType === 'salvage').length, 2);

  // Upgrade equipped item grade (using getEquipmentGradeUpgradePreview for recipe & materials)
  const phapBaoItem = ITEMS.find((it) => it.category === 'phap_bao' && it.equipSlot);
  if (phapBaoItem) {
    const pPreUp = {
      ...salvForged.player,
      spiritStones: 500000,
      realmIndex: 9,
      equipped: { [phapBaoItem.equipSlot!]: phapBaoItem.id },
    };
    const preview = getEquipmentGradeUpgradePreview(pPreUp, phapBaoItem.equipSlot!);
    if (preview?.recipe && preview.nextGrade) {
      const pUp = {
        ...pPreUp,
        inventory: preview.recipe.materials.map((m) => ({ itemId: m.itemId, qty: m.qty + 2 })),
      };
      const upRes = upgradeEquippedItemGradeAction(pUp, ctx0.world, salvForged.logs, phapBaoItem.equipSlot!);
      assert.equal(upRes.ok, true, upRes.message);
      assert.ok(ledger.getCommittedEntries().some((e) => e.eventType === 'item_conversion'));
    }
  }

  // 2) Deep crafting (pill/forge recipe) & formations (deploy/dismantle)
  const pillRecipe = RECIPES.find((r) => r.profession === 'luyen_dan') ?? RECIPES[0];
  const pCraft = {
    ...ctx0.player,
    spiritStones: 5000,
    realmIndex: Math.max(ctx0.player.realmIndex, pillRecipe.minRealm),
    inventory: pillRecipe.ingredients.map((ing) => ({ itemId: ing.itemId, qty: ing.qty + 2 })),
  };
  const craftRes = craftAdvancedRecipe(pCraft, ctx0.world, ctx0.logs, pillRecipe, { rng: () => 0.01 });
  assert.equal(craftRes.success, true);
  assert.ok(ledger.getCommittedEntries().some((e) => e.eventType === 'alchemy'));

  const fmDeploy = deployFormationAction(
    {
      ...pCraft,
      spiritStones: 5000,
      inventory: [
        ...pCraft.inventory,
        { itemId: 'tu_linh_tran', qty: 1 },
        { itemId: 'tran_ky_co_ban', qty: 1 },
      ],
    },
    ctx0.world,
    ctx0.logs,
    'tu_linh',
    'ho_than'
  );
  assert.equal(fmDeploy.ok, true, fmDeploy.message);
  assert.ok(ledger.getCommittedEntries().some((e) => e.eventType === 'formation_action'));
  const deployedUid = fmDeploy.player.deployedFormations![0].uid;
  const fmDismantle = dismantleFormationAction(fmDeploy.player, ctx0.world, fmDeploy.logs, deployedUid);
  assert.equal(fmDismantle.ok, true, fmDismantle.message);

  // 3) NPC trade
  const npcHere = ctx0.npcs.find((n) => n.alive && n.locationId === ctx0.world.locationId);
  assert.ok(npcHere, 'Need a live NPC at starting location');
  const buyable = ITEM_MAP['hoi_xuan_dan'] ?? ITEMS.find((it) => !it.sellOnly && !it.isFoundationTreasure && !it.exclusiveSectId && it.minRealm === 0)!;
  const npcCtx = {
    ...ctx0,
    player: { ...ctx0.player, spiritStones: 2000 },
    npcs: ctx0.npcs.map((n) =>
      n.id === npcHere!.id
        ? { ...n, spiritStones: 100, forSale: [{ itemId: buyable.id, qty: 3, price: 25 }] }
        : n
    ),
  };
  const npcBuy = buyFromNpc(npcCtx, npcHere!.id, buyable.id, 2);
  assert.equal(npcBuy.ok, true);
  assert.equal(npcBuy.ctx.player.spiritStones, 1950);
  const updatedNpc = npcBuy.ctx.npcs.find((n) => n.id === npcHere!.id)!;
  assert.equal(updatedNpc.spiritStones, 150);
  assert.ok(ledger.getCommittedEntries().some((e) => e.eventType === 'npc_trade'));
});

test('V1.2.1 Runtime Paths 4-5: Inn (rest/shop/rumor), Cave & Equipment Sinks', () => {
  resetRuntimeEconomicLedger();
  const ledger = getRuntimeEconomicLedger();
  const ctx0 = makeFreshGame();
  const innDef = INN_DEFS[0];
  const worldAtInn = { ...ctx0.world, locationId: innDef.locationId };
  const safeShopId = innDef.shopItemIds.find((id) => ITEM_MAP[id] && ITEM_MAP[id].minRealm === 0)!;

  let p = { ...ctx0.player, spiritStones: 10000, stats: { ...ctx0.player.stats, hp: 10, mp: 10 } };
  const restRes = restAtInn(p, worldAtInn, ctx0.logs, 2, p.stats.maxHp, p.stats.maxMp);
  assert.equal(restRes.ok, true);
  p = restRes.player;

  const shopRes = buyFromInnShop(p, worldAtInn, restRes.logs, safeShopId, 1);
  assert.equal(shopRes.ok, true);
  p = shopRes.player;

  const rumorRes = inquireInnRumor(p, worldAtInn, shopRes.logs, 'low');
  assert.equal(rumorRes.ok, true);
  p = rumorRes.player;

  const committedTypes = new Set(ledger.getCommittedEntries().map((e) => e.eventType));
  assert.ok(committedTypes.has('inn_rest'));
  assert.ok(committedTypes.has('inn_shop_purchase'));
  assert.ok(committedTypes.has('inn_rumor'));

  // Cave abode + Herb garden + Monthly upkeep
  const tpl = CAVE_TEMPLATES[0];
  const worldAtCave = { ...ctx0.world, locationId: tpl.locationId, day: 1 };
  const acq = acquireOrMoveCave(p, worldAtCave, rumorRes.logs, tpl.id, 'buy');
  assert.equal(acq.ok, true);

  const seed = HERB_SEEDS[0];
  const pSeed = { ...acq.player, inventory: [{ itemId: seed.seedItemId, qty: 2 }] };
  const planted = plantHerbSeed(pSeed, worldAtCave, acq.logs, 0, seed.seedItemId);
  assert.equal(planted.ok, true, planted.message);
  const cared = careHerbPlot(planted.player, worldAtCave, planted.logs, 0, 'fertilize');
  assert.equal(cared.ok, true);
  const grown = tickCaveAndGarden(cared.player, { ...worldAtCave, day: 121 }, cared.logs, 120);
  const harv = harvestHerbPlot(grown.player, { ...worldAtCave, day: 121 }, grown.logs, 0);
  assert.equal(harv.ok, true, harv.message);

  const afterCaveTypes = new Set(ledger.getCommittedEntries().map((e) => e.eventType));
  assert.ok(afterCaveTypes.has('cave_sink'));
  assert.ok(afterCaveTypes.has('cave_upkeep'));
  assert.ok(afterCaveTypes.has('cave_reward'));

  // Equipment enhance & refine
  const weapon = ITEMS.find((it) => it.equipSlot === 'weapon' && it.minRealm === 0)!;
  const pEquip = {
    ...harv.player,
    spiritStones: 5000,
    equipped: { weapon: weapon.id },
    inventory: [
      { itemId: 'tinh_thiet', qty: 10 },
      { itemId: 'huyen_tinh_thiet', qty: 10 },
    ],
  };
  const enh = enhanceEquippedSlot(pEquip, worldAtCave, harv.logs, 'weapon');
  assert.equal(enh.ok, true);
  const ref = refineEquippedSlot(enh.player, worldAtCave, enh.logs, 'weapon');
  assert.equal(ref.ok, true);
  assert.ok(ledger.getCommittedEntries().some((e) => e.eventType === 'equipment_sink'));
});

test('V1.2.1 Runtime Paths 6-8: Boss/Roaming Boss Rewards, Events, Seclusion governExpTick & Cultivation', () => {
  resetRuntimeEconomicLedger();
  const ledger = getRuntimeEconomicLedger();
  const base = makeFreshGame();

  // 6) Roaming Boss victory -> governed roaming_boss_reward
  const rb = ROAMING_BOSS_DEFS[0];
  const rbCombat = initEnemyCombat(base.player, rb.enemyId);
  const settledRb = settleFinishedCombat(
    { ...base, player: { ...base.player, wins: 0 } },
    { ...rbCombat, finished: true, finalized: false, result: 'win', enemyHp: 0 }
  );
  assert.equal(settledRb.combat.finalized, true);
  assert.ok(ledger.getCommittedEntries().some((e) => e.eventType === 'roaming_boss_reward'));

  // Re-calling settleFinishedCombat on finalized combat must remain idempotent
  const repeatRb = settleFinishedCombat(settledRb.ctx, settledRb.combat);
  assert.equal(repeatRb.ctx.player.wins, settledRb.ctx.player.wins);

  // 7) Event choice reward -> governed event_reward + history stamped cleanly
  const evDef = RANDOM_EVENTS.find((e) => e.id === 'ev_dong_phu')!;
  const evRes = resolveEventChoice(
    { ...base, player: { ...base.player, spiritStones: 500 } },
    {
      eventId: evDef.id,
      title: evDef.title,
      category: evDef.category,
      description: evDef.description,
      choices: evDef.choices.map((c) => ({ id: c.id, label: c.label, hint: c.hint })),
    },
    'study'
  );
  assert.ok(evRes.ctx.player.eventCooldowns?.[evDef.id]);
  assert.ok(ledger.getCommittedEntries().some((e) => e.eventType === 'event_reward'));

  // 8) Cultivation & Seclusion governExpTick (incl. explicit idempotencyKey dedup!)
  const cultRes = performCultivation(base, 5);
  assert.ok(cultRes.gained > 0);
  assert.ok(ledger.getCommittedEntries().some((e) => e.eventType === 'cultivation_tick'));

  const seclStart = startSeclusionAction(
    {
      ...base,
      player: {
        ...base.player,
        cave: {
          ...createDefaultCaveAbode(),
          status: 'owned',
          templateId: CAVE_TEMPLATES[0].id,
          name: CAVE_TEMPLATES[0].name,
          grade: 1,
          locationId: base.world.locationId,
          safety: 90,
          lastUpkeepDay: 1,
        },
      },
    },
    'ngan_han',
    5,
    0
  );
  assert.equal(seclStart.ok, true);

  // Explicit idempotencyKey in tickSeclusion prevents duplicate retry EXP grant
  const firstTick = tickSeclusion(seclStart.ctx.player, seclStart.ctx.world, seclStart.ctx.logs, 1, 20, 99999, {
    idempotencyKey: 'secl_retry_unit_test_1',
  });
  assert.equal(firstTick.player.seclusion?.elapsedDays, 1);
  const expAfterFirst = firstTick.player.exp;
  assert.ok(expAfterFirst > seclStart.ctx.player.exp);

  const dupTick = tickSeclusion(firstTick.player, seclStart.ctx.world, firstTick.logs, 1, 20, 99999, {
    idempotencyKey: 'secl_retry_unit_test_1',
  });
  assert.equal(dupTick.player.exp, expAfterFirst);
  assert.equal(dupTick.player.seclusion?.elapsedDays, 1);

  // Pure advanceTime seclusion step continues linearly without collisions
  const advRes = advanceTime(seclStart.ctx, 2, { suppressEvents: true });
  assert.equal(advRes.ctx.player.seclusion?.elapsedDays, 2);

  // Direct governExpTick rejects negative delta cleanly in strict mode
  const badTick = governExpTick({
    currentState: base.player,
    source: 'test',
    target: 'player',
    expBefore: base.player.exp,
    expDelta: -50,
    generationReason: 'bad_negative_exp',
    commit: () => base.player,
    forceMode: 'strict',
  });
  assert.equal(badTick.status, 'rejected');
  assert.equal(badTick.committed, false);
});
