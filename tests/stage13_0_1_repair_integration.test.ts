import assert from 'node:assert/strict';
import {
  ALL_ITEMS,
  ALL_TECHNIQUES,
  BEASTS,
  ITEM_MAP,
  LOCATIONS,
  SECTS,
  SECT_HERITAGE_BY_TECH_ID,
  TECHNIQUE_MAP,
  WORLD_CONTINENTS,
} from '../src/data/gameData';
import { EQUIPMENT_SET_ITEMS } from '../src/data/equipmentSetsData';
import { getRequiredRealmForItem } from '../src/data/tierSystem';
import { ANCIENT_RUINS } from '../src/data/phase4Data';
import {
  STAGE12_INHERITANCES,
  STAGE12_LOCATION_SECRET_NODES,
} from '../src/data/stage12/explorationData';
import { getCharacteristicVolumeManualId } from '../src/data/stage13/sectHeritageData';
import {
  classifyStage13Archetype,
  computeRoleAdjustedTechniqueScore,
  type Stage13TechniqueArchetype,
} from '../src/data/stage13/techniqueStandard';
import {
  getExpandedSectShopEntries,
  getLocationShopItems,
} from '../src/data/shopCatalogData';
import { compareTechniques } from '../src/engine/cultivationRebalance';
import { computeEffectiveStatsCore } from '../src/engine/effectiveStats';
import { buildItemInspectionData } from '../src/engine/itemMetadata';
import { canLearnTechnique, getItemEligibilityReason } from '../src/engine/items/itemEligibility';
import { releaseBeast } from '../src/engine/livingWorld';
import {
  advanceTime,
  createInitialGame,
  deployFormationWrapperAction,
  equipItemToSlotAction,
  getCultivationRatePerDay,
  getEffectiveStats,
  getExpRequired,
  inspectLocationSecretsAction,
  resolveEventChoice,
  resolveLocationSecretNodeAction,
  resolveStage12InheritanceAction,
  claimRuinInheritanceAction,
  rollRandomEvent,
  startSeclusionAction,
  useInventoryItem,
  type SimContext,
} from '../src/engine/simulation';
import {
  createEmptyBuildings,
  createEmptyGardenPlots,
  tickSeclusion,
} from '../src/engine/caveAbode';
import { CURRENT_SCHEMA_VERSION, migrateSaveData } from '../src/engine/storage';
import { upgradeEquippedItemGradeAction } from '../src/engine/synthesisEngine';
import { getTechniqueCultivationMultiplier } from '../src/engine/techniqueAffinity';
import { EQUIP_SLOT_ORDER } from '../src/data/equipmentData';
import type { GradeTier } from '../src/data/tierSystem';
import type { GameSaveData, PlayerState } from '../src/types/game';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

function makeBaseCtx(overrides?: Partial<PlayerState>): SimContext {
  const ctx = createInitialGame({
    name: 'Kiểm Thử Tu Sĩ',
    gender: 'Nam',
    age: 18,
    originId: 'han_mon',
    spiritRootId: 'moc_linh_can',
    talentId: 'thien_menh',
    physiqueId: 'pham_the',
    personalityId: 'chinh_truc',
  });
  return {
    ...ctx,
    player: {
      ...ctx.player,
      ...overrides,
      stats: {
        ...ctx.player.stats,
        ...(overrides?.stats ?? {}),
      },
    },
  };
}

function grantItem(player: PlayerState, itemId: string, qty = 1): PlayerState {
  const existing = player.inventory.find((s) => s.itemId === itemId);
  const nextInv = existing
    ? player.inventory.map((s) => (s.itemId === itemId ? { ...s, qty: s.qty + qty } : s))
    : [...player.inventory, { itemId, qty }];
  return { ...player, inventory: nextInv };
}

test('1. Sequential 3-volume learning (ha -> trung -> thuong) across all 75 sects + save/load round-trip', () => {
  const profiles = Object.values(SECT_HERITAGE_BY_TECH_ID);
  assert.equal(profiles.length, 75, 'Expected exactly 75 sect heritage profiles');

  for (const prof of profiles) {
    const baseTech = TECHNIQUE_MAP[prof.characteristicBaseTechId];
    assert.ok(baseTech, `Missing base technique ${prof.characteristicBaseTechId}`);
    const [volHa, volTrung, volThuong] = prof.volumes;
    const idHa = getCharacteristicVolumeManualId(baseTech.id, 'ha');
    const idTrung = getCharacteristicVolumeManualId(baseTech.id, 'trung');
    const idThuong = getCharacteristicVolumeManualId(baseTech.id, 'thuong');
    const itemHa = ITEM_MAP[idHa];
    const itemTrung = ITEM_MAP[idTrung];
    const itemThuong = ITEM_MAP[idThuong];
    assert.ok(itemHa && itemTrung && itemThuong, `Missing 3 volume manuals for ${baseTech.id}`);

    // Qualified sect disciple meeting max volume realm & rank/spirit-root requirements
    const ctx0 = makeBaseCtx({
      realmIndex: 9,
      stage: 9,
      sectId: prof.sectId,
      sectRank: Math.max(volHa.requiredSectRank, volTrung.requiredSectRank, volThuong.requiredSectRank, 4),
      spiritRootId: 'hon_nguyen_can',
      stats: {
        maxHp: 50000,
        hp: 50000,
        maxMp: 50000,
        mp: 50000,
        spiritSense: 9999,
        atk: 5000,
        def: 5000,
        spd: 500,
        comprehension: 100,
        rootBone: 200,
        luck: 50,
      },
    });
    let ctx: SimContext = {
      ...ctx0,
      player: grantItem(grantItem(grantItem(ctx0.player, idHa, 2), idTrung, 1), idThuong, 1),
    };

    // Must block skipping to trung/thuong before ha is learned
    const skipTrung = canLearnTechnique(ctx.player, baseTech, itemTrung);
    assert.equal(skipTrung.ok, false, `Should block skipping to trung for ${prof.sectId}`);
    const skipTrungUi = getItemEligibilityReason(ctx.player, itemTrung, 'learn');
    assert.equal(skipTrungUi.ok, false, `UI learn check should block skipping to trung for ${prof.sectId}`);

    const skipThuong = canLearnTechnique(ctx.player, baseTech, itemThuong);
    assert.equal(skipThuong.ok, false, `Should block skipping to thuong for ${prof.sectId}`);

    // Learn Hạ quyển
    assert.equal(canLearnTechnique(ctx.player, baseTech, itemHa).ok, true, `Should allow ha for ${prof.sectId}`);
    const learnHa = useInventoryItem(ctx, idHa);
    ctx = learnHa.ctx;
    assert.equal(
      ctx.player.knownTechniqueIds.filter((id) => id === baseTech.id).length,
      1,
      `knownTechniqueIds must contain ${baseTech.id} exactly once after ha`
    );
    assert.deepEqual(ctx.player.unlockedTechniqueVolumes?.[baseTech.id], ['ha']);

    // Duplicate Hạ quyển must be blocked
    const dupHa = canLearnTechnique(ctx.player, baseTech, itemHa);
    assert.equal(dupHa.ok, false, `Duplicate ha must be blocked for ${prof.sectId}`);

    // Seed comprehension progress before learning Trung & Thượng to verify preservation
    ctx = {
      ...ctx,
      player: {
        ...ctx.player,
        techniqueComprehension: {
          ...(ctx.player.techniqueComprehension ?? {}),
          [baseTech.id]: {
            level: 'nhap_mon',
            xp: 45,
            practiceDays: 3,
            claimedOptionalRewardIds: ['cond_test'],
          },
        },
      },
    };

    // Trung becomes eligible, Thượng still blocked until Trung is learned
    assert.equal(getItemEligibilityReason(ctx.player, itemTrung, 'learn').ok, true);
    assert.equal(getItemEligibilityReason(ctx.player, itemThuong, 'learn').ok, false);

    ctx = useInventoryItem(ctx, idTrung).ctx;
    assert.deepEqual(ctx.player.unlockedTechniqueVolumes?.[baseTech.id], ['ha', 'trung']);
    assert.equal(ctx.player.techniqueComprehension?.[baseTech.id]?.xp, 45);
    assert.equal(ctx.player.techniqueComprehension?.[baseTech.id]?.practiceDays, 3);

    // Thượng becomes eligible now
    assert.equal(getItemEligibilityReason(ctx.player, itemThuong, 'learn').ok, true);
    ctx = useInventoryItem(ctx, idThuong).ctx;
    assert.deepEqual(ctx.player.unlockedTechniqueVolumes?.[baseTech.id], ['ha', 'trung', 'thuong']);
    assert.equal(ctx.player.knownTechniqueIds.filter((id) => id === baseTech.id).length, 1);
    assert.equal(ctx.player.techniqueComprehension?.[baseTech.id]?.xp, 45);
    assert.equal(ctx.player.techniqueComprehension?.[baseTech.id]?.practiceDays, 3);

    // Verify full save/load round-trip on representative sects
    if (prof.sectId === 'thanh_van' || prof.sectId === 'sect_dl_d1_van_moc') {
      const serialized = JSON.stringify({
        schemaVersion: CURRENT_SCHEMA_VERSION,
        slotId: 'test_slot',
        savedAt: Date.now(),
        player: ctx.player,
        world: ctx.world,
        npcs: ctx.npcs,
        logs: ctx.logs,
      });
      const loaded = migrateSaveData(JSON.parse(serialized));
      assert.deepEqual(loaded.player.unlockedTechniqueVolumes?.[baseTech.id], ['ha', 'trung', 'thuong']);
      assert.equal(loaded.player.techniqueComprehension?.[baseTech.id]?.xp, 45);
      assert.equal(loaded.player.knownTechniqueIds.filter((id) => id === baseTech.id).length, 1);
    }
  }
});

test('2. 100% cong_phap manual audit: non-heritage & 225 heritage effectiveMaxRealm parity', () => {
  const manuals = ALL_ITEMS.filter((it) => it.category === 'cong_phap' && it.consumable?.teachTechniqueId);
  assert.ok(manuals.length >= 350, `Expected >=350 technique manuals, got ${manuals.length}`);

  let nonHeritageChecked = 0;
  let heritageChecked = 0;
  let mismatches = 0;

  for (const item of manuals) {
    const tid = item.consumable!.teachTechniqueId!;
    const tech = TECHNIQUE_MAP[tid];
    assert.ok(tech, `Manual ${item.id} references missing technique ${tid}`);
    const heritage = SECT_HERITAGE_BY_TECH_ID[tid];
    if (heritage) {
      const vol = heritage.volumes.find((v) => item.id === getCharacteristicVolumeManualId(tid, v.volumeKey));
      assert.ok(vol, `Heritage manual ${item.id} failed volume matching for ${tid}`);
      if (
        item.effectiveMaxRealm !== vol.realmTo ||
        typeof tech.maxCultivationRealmIndex !== 'number' ||
        vol.realmTo > tech.maxCultivationRealmIndex
      ) {
        mismatches += 1;
      }
      heritageChecked += 1;
    } else {
      if (item.effectiveMaxRealm !== tech.maxCultivationRealmIndex) {
        mismatches += 1;
      }
      nonHeritageChecked += 1;
    }
  }

  for (const prof of Object.values(SECT_HERITAGE_BY_TECH_ID)) {
    const [ha, trung, thuong] = prof.volumes;
    const slot = (r: number, st: number) => r * 9 + st;
    assert.ok(slot(ha.realmTo, ha.stageTo) < slot(trung.realmTo, trung.stageTo), `${prof.sectId}: ha >= trung`);
    assert.ok(slot(trung.realmTo, trung.stageTo) < slot(thuong.realmTo, thuong.stageTo), `${prof.sectId}: trung >= thuong`);
  }

  assert.equal(heritageChecked, 225, `Expected 225 heritage volume manuals, got ${heritageChecked}`);
  assert.ok(nonHeritageChecked > 150);
  assert.equal(mismatches, 0, `Expected 0 effectiveMaxRealm mismatches across all manuals`);
});

test('3. Single-source computeEffectiveStatsCore vs getEffectiveStats parity + releaseBeast clamp', () => {
  const setPieces = EQUIPMENT_SET_ITEMS.filter((it) => it.setId === 'set_r4_ha_ht');
  assert.equal(setPieces.length, 12, 'Expected 12-slot equipment set for Realm 4');

  const highCtx = makeBaseCtx({
    realmIndex: 5,
    stage: 5,
    spiritStones: 500000,
    cave: {
      status: 'owned',
      templateId: 'dong_phu_linh_mach',
      locationId: 'thanh_van_tong',
      grade: 2,
      name: 'Thanh Vân Động Phủ',
      qiDensityBonus: 0.2,
      safety: 60,
      spiritVeinLevel: 2,
      capacity: 4,
      maintenanceCostPerMonth: 0,
      rentCostPerMonth: 0,
      lastUpkeepDay: 1,
      arrearsDays: 0,
      buildings: {
        ...createEmptyBuildings(),
        tu_linh_tran: { id: 'tu_linh_tran', level: 1, targetLevel: 1, upgradingDaysLeft: 0 },
        duoc_vien: { id: 'duoc_vien', level: 1, targetLevel: 1, upgradingDaysLeft: 0 },
        tinh_that: { id: 'tinh_that', level: 1, targetLevel: 1, upgradingDaysLeft: 0 },
        tang_kinh_cac: { id: 'tang_kinh_cac', level: 2, targetLevel: 2, upgradingDaysLeft: 0 },
      },
      gardenPlots: createEmptyGardenPlots(),
      underAttack: null,
    },
    beasts: [
      {
        uid: 'beast_test_1',
        beastId: BEASTS[0].id,
        nickname: 'Thú Hộ Pháp',
        level: 4,
        exp: 0,
        loyalty: 90,
        injury: 0,
        active: true,
      },
    ],
  });

  let ctx = highCtx;
  for (const piece of setPieces) {
    ctx = { ...ctx, player: grantItem(ctx.player, piece.id, 1) };
    const slot = piece.equipSlot ?? EQUIP_SLOT_ORDER.find((s) => piece.id.includes(s));
    const eqRes = equipItemToSlotAction(ctx, piece.id, slot);
    assert.equal(eqRes.ok, true, `Failed equipping ${piece.id}: ${eqRes.message}`);
    ctx = eqRes.ctx;
  }

  // Add active timed pill buff + deployed formation
  const buffPill = ALL_ITEMS.find((it) => it.category === 'dan_duoc' && (it.pillMeta?.durationDays ?? 0) > 0);
  if (buffPill) {
    ctx = { ...ctx, player: grantItem(ctx.player, buffPill.id, 1) };
    ctx = useInventoryItem(ctx, buffPill.id).ctx;
  }
  ctx = { ...ctx, player: grantItem(grantItem(ctx.player, 'tu_linh_tran', 1), 'tran_ky_co_ban', 1) };
  const formRes = deployFormationWrapperAction(ctx, 'tu_linh', 'dong_phu');
  assert.equal(formRes.ok, true, `Formation deploy failed: ${formRes.message}`);
  ctx = formRes.ctx;

  const effA = computeEffectiveStatsCore(ctx.player, ctx.world);
  const effB = getEffectiveStats(ctx.player, ctx.world);
  assert.deepEqual(effA, effB, 'computeEffectiveStatsCore and getEffectiveStats must be identical');

  // Test releaseBeast when injured vs exceeding new maxHp
  const makeTestSave = (player: PlayerState, saveId: string): GameSaveData => ({
    version: 1,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    saveId,
    label: saveId,
    savedAt: new Date().toISOString(),
    player,
    world: ctx.world,
    npcs: ctx.npcs,
    quests: ctx.quests,
    logs: ctx.logs,
    gameOverReason: null,
    endingType: null,
  });

  const injuredSave = makeTestSave(
    {
      ...ctx.player,
      stats: { ...ctx.player.stats, hp: 250, mp: 120 },
    },
    't3'
  );
  const releasedInjured = releaseBeast(injuredSave, 'beast_test_1');
  assert.equal(releasedInjured.ok, true);
  assert.equal(releasedInjured.save.player.stats.hp, 250, 'releaseBeast must never auto-heal injured player');
  assert.equal(releasedInjured.save.player.stats.mp, 120, 'releaseBeast must preserve mp when <= new maxMp');

  // When current hp was artificially above post-release maxHp, releaseBeast must clamp downward to <= newEff.maxHp
  const maxBeforeRelease = effB.maxHp;
  const fullHpSave = makeTestSave(
    {
      ...ctx.player,
      stats: { ...ctx.player.stats, hp: maxBeforeRelease, mp: effB.maxMp },
    },
    't3b'
  );
  const releasedFull = releaseBeast(fullHpSave, 'beast_test_1');
  const effAfterRelease = getEffectiveStats(releasedFull.save.player, releasedFull.save.world);
  assert.ok(effAfterRelease.maxHp < maxBeforeRelease, 'Releasing active beast must reduce eff.maxHp');
  assert.equal(
    releasedFull.save.player.stats.hp,
    effAfterRelease.maxHp,
    'releaseBeast must clamp hp down to new effective maxHp without truncating to base stats.maxHp'
  );
});

test('4. Secret node / Stage12 inheritance / Ruin inheritance: zero auto-heal + clamp + explicit rest heals', () => {
  const secretNode = STAGE12_LOCATION_SECRET_NODES.find((n) => n.id === 'node_dl_moc_hang_cam_che')!;
  const inh = STAGE12_INHERITANCES[0];
  const ruin = ANCIENT_RUINS[0];

  let ctx = makeBaseCtx({
    realmIndex: 5,
    stage: 5,
    spiritStones: 50000,
    karma: 50,
    stats: {
      maxHp: 800,
      hp: 300,
      maxMp: 400,
      mp: 120,
      spiritSense: 120,
      atk: 200,
      def: 150,
      spd: 60,
      comprehension: 80,
      rootBone: 50,
      luck: 30,
    },
  });
  ctx = { ...ctx, world: { ...ctx.world, locationId: secretNode.locationId } };

  // Reveal location secret node (minInspectCount: 2, trap node stays pending for resolveLocationSecretNodeAction)
  const inspectRes = inspectLocationSecretsAction(ctx, 'sense');
  assert.equal(inspectRes.ok, true);
  ctx = {
    ...inspectRes.ctx,
    player: {
      ...inspectRes.ctx.player,
      stats: { ...inspectRes.ctx.player.stats, hp: 300, mp: 120 },
    },
  };

  // 4a. resolveLocationSecretNodeAction does NOT auto-heal
  const nodeRes = resolveLocationSecretNodeAction(ctx, secretNode.id, 'deduce');
  assert.equal(nodeRes.ok, true, nodeRes.message);
  assert.ok(nodeRes.ctx.player.stats.hp <= 300, `Secret node must not auto-heal HP (got ${nodeRes.ctx.player.stats.hp})`);
  assert.ok(nodeRes.ctx.player.stats.mp <= 120, `Secret node must not auto-heal MP (got ${nodeRes.ctx.player.stats.mp})`);

  // 4b. resolveStage12InheritanceAction does NOT auto-heal
  ctx = {
    ...nodeRes.ctx,
    player: {
      ...nodeRes.ctx.player,
      stats: { ...nodeRes.ctx.player.stats, hp: 280, mp: 110 },
    },
  };
  const inhRes = resolveStage12InheritanceAction(ctx, inh.id, 'decline');
  assert.equal(inhRes.ok, true, inhRes.message);
  assert.ok(inhRes.ctx.player.stats.hp <= 280, `Inheritance must not auto-heal HP (got ${inhRes.ctx.player.stats.hp})`);
  assert.ok(inhRes.ctx.player.stats.mp <= 110, `Inheritance must not auto-heal MP (got ${inhRes.ctx.player.stats.mp})`);

  // 4c. claimRuinInheritanceAction does NOT auto-heal when injured
  ctx = {
    ...inhRes.ctx,
    player: {
      ...inhRes.ctx.player,
      stats: { ...inhRes.ctx.player.stats, hp: 260, mp: 100 },
      ruinProgress: {
        solvedRuinIds: [ruin.id],
        defeatedGuardianRuinIds: [ruin.id],
        claimedInheritanceIds: [],
        discoveredClues: [],
        explorationCounts: {},
      },
    },
  };
  const ruinRes = claimRuinInheritanceAction(ctx, ruin.id);
  assert.equal(ruinRes.ok, true, ruinRes.message);
  assert.ok(ruinRes.ctx.player.stats.hp <= 260, `Ruin inheritance must not auto-heal HP (got ${ruinRes.ctx.player.stats.hp})`);
  assert.ok(ruinRes.ctx.player.stats.mp <= 100, `Ruin inheritance must not auto-heal MP (got ${ruinRes.ctx.player.stats.mp})`);

  // 4d. Downward clamp check when an equipped item is unequipped after maxHp drop
  const hpArmor = ALL_ITEMS.find((it) => it.category === 'phap_bao' && it.equipSlot === 'armor' && (it.statBonus?.maxHp ?? 0) > 20)!;
  let clampCtx = { ...ruinRes.ctx, player: grantItem(ruinRes.ctx.player, hpArmor.id, 1) };
  clampCtx = equipItemToSlotAction(clampCtx, hpArmor.id, 'armor').ctx;
  const boostedMax = getEffectiveStats(clampCtx.player, clampCtx.world).maxHp;
  clampCtx = {
    ...clampCtx,
    player: { ...clampCtx.player, stats: { ...clampCtx.player.stats, hp: boostedMax } },
  };
  const afterUnequip = equipItemToSlotAction(clampCtx, hpArmor.id, 'armor');
  const droppedPlayer = { ...afterUnequip.ctx.player, equipped: { ...afterUnequip.ctx.player.equipped } };
  delete droppedPlayer.equipped.armor;
  const clampSave: GameSaveData = {
    version: 1,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    saveId: 'clamp',
    label: 'clamp',
    savedAt: new Date().toISOString(),
    player: {
      ...droppedPlayer,
      beasts: [
        {
          uid: 'b_c',
          beastId: BEASTS[0].id,
          nickname: 'C',
          level: 1,
          exp: 0,
          loyalty: 50,
          injury: 0,
          active: false,
        },
      ],
    },
    world: clampCtx.world,
    npcs: clampCtx.npcs,
    quests: clampCtx.quests,
    logs: [],
    gameOverReason: null,
    endingType: null,
  };
  const afterSaveClamp = releaseBeast(clampSave, 'b_c').save.player;
  const reducedEffMax = getEffectiveStats(afterSaveClamp, clampCtx.world).maxHp;
  assert.ok(afterSaveClamp.stats.hp <= reducedEffMax, `HP must clamp to <= ${reducedEffMax}`);

  // 4e. Explicit rest ('rest') heals HP/MP cleanly
  const injuredForRest = {
    ...ruinRes.ctx,
    player: {
      ...ruinRes.ctx.player,
      stats: { ...ruinRes.ctx.player.stats, hp: 100, mp: 50 },
    },
  };
  const rested = advanceTime(injuredForRest, 1, { suppressEvents: true, practiceActivity: 'rest' }).ctx;
  assert.ok(rested.player.stats.hp > 100, `Explicit rest must heal HP (${rested.player.stats.hp} > 100)`);
  assert.ok(rested.player.stats.mp > 50, `Explicit rest must heal MP (${rested.player.stats.mp} > 50)`);
});

test('5. resolveEventChoice across realms 0..9 x 5 continents: deterministic & realm-gated (Luyen Khi gets 0 Dia..Tien)', () => {
  const contLocs = WORLD_CONTINENTS.map((c) => LOCATIONS.find((l) => l.continentId === c.id)!);
  const forbiddenTiersForLk = new Set<GradeTier>(['dia', 'thien', 'thanh', 'than', 'tien']);

  for (const loc of contLocs) {
    for (let realmIndex = 0; realmIndex <= 9; realmIndex += 1) {
      const basePlayerOpts: Partial<PlayerState> = {
        realmIndex,
        stage: 3,
        spiritStones: 50000,
        stats: {
          maxHp: 5000,
          hp: 5000,
          maxMp: 2000,
          mp: 2000,
          spiritSense: 100 + realmIndex * 50,
          atk: 100 + realmIndex * 40,
          def: 80 + realmIndex * 30,
          spd: 40 + realmIndex * 10,
          comprehension: 30,
          rootBone: 30,
          luck: 25,
        },
      };

      const ctxA = makeBaseCtx(basePlayerOpts);
      ctxA.world = { ...ctxA.world, locationId: loc.id, day: 120 + realmIndex * 7 };
      const ctxB = makeBaseCtx(basePlayerOpts);
      ctxB.world = { ...ctxB.world, locationId: loc.id, day: 120 + realmIndex * 7 };

      const evA = rollRandomEvent(ctxA);
      const evB = rollRandomEvent(ctxB);
      assert.equal(evA.eventId, evB.eventId, `rollRandomEvent must be deterministic at ${loc.id} realm ${realmIndex}`);

      const choiceId = evA.choices[0]?.id ?? 'leave';
      const resA = resolveEventChoice(ctxA, evA, choiceId);
      const resB = resolveEventChoice(ctxB, evB, choiceId);
      assert.equal(resA.message, resB.message, `resolveEventChoice message must match deterministically`);
      assert.deepEqual(resA.ctx.player.inventory, resB.ctx.player.inventory, `resolveEventChoice inventory must be deterministic`);

      if (realmIndex === 0) {
        const gainedIds = resA.ctx.player.inventory
          .filter((slot) => !ctxA.player.inventory.some((b) => b.itemId === slot.itemId))
          .map((slot) => slot.itemId);
        for (const id of gainedIds) {
          const it = ITEM_MAP[id];
          assert.ok(
            !it?.gradeTier || !forbiddenTiersForLk.has(it.gradeTier),
            `Luyen Khi received forbidden high-tier item ${id} (${it?.gradeTier}) in event ${evA.eventId}`
          );
        }
      }
    }
  }
});

test('6. compareTechniques affinity parity, thanh_van_kiem_quyet vs sect_ex_thanh_van_tam_phap, and UI sequential unlock', () => {
  const kimCtx = makeBaseCtx({
    realmIndex: 4,
    stage: 5,
    spiritRootId: 'kim_linh_can',
    sectId: 'thanh_van',
    sectRank: 4,
    activeTechniqueId: 'sect_ex_thanh_van_tam_phap',
    knownTechniqueIds: ['dan_khi_quyet', 'sect_ex_thanh_van_tam_phap'],
  });

  const tvKiem = TECHNIQUE_MAP.thanh_van_kiem_quyet;
  const tvTam = TECHNIQUE_MAP.sect_ex_thanh_van_tam_phap;
  assert.ok(tvKiem && tvTam);

  const cmp = compareTechniques(tvKiem, tvTam, kimCtx.player);
  const kiemAff = getTechniqueCultivationMultiplier(kimCtx.player, tvKiem).elementalAffinityMultiplier;
  const tamAff = getTechniqueCultivationMultiplier(kimCtx.player, tvTam).elementalAffinityMultiplier;

  assert.deepEqual(
    cmp.nextRoleScore,
    computeRoleAdjustedTechniqueScore(tvKiem, { affinityMult: kiemAff }),
    'compareTechniques must use getTechniqueCultivationMultiplier for nextRoleScore'
  );
  assert.deepEqual(
    cmp.currentRoleScore,
    computeRoleAdjustedTechniqueScore(tvTam, { affinityMult: tamAff }),
    'compareTechniques must use getTechniqueCultivationMultiplier for currentRoleScore'
  );
  assert.ok(
    cmp.nextRoleScore!.totalRoleScore > cmp.currentRoleScore!.totalRoleScore,
    `thanh_van_kiem_quyet (${cmp.nextRoleScore!.totalRoleScore}) should outscore sect_ex_thanh_van_tam_phap (${cmp.currentRoleScore!.totalRoleScore}) in role-adjusted score`
  );

  // Verify ItemAcquiredPopup / ItemDetailModal learn eligibility unlocks sequentially via getItemEligibilityReason
  const baseSig = TECHNIQUE_MAP.sect_sig_thanh_van;
  const idHa = getCharacteristicVolumeManualId(baseSig.id, 'ha');
  const idTrung = getCharacteristicVolumeManualId(baseSig.id, 'trung');
  let p = { ...kimCtx.player, realmIndex: 9, stage: 9 };
  p = grantItem(grantItem(p, idHa, 1), idTrung, 1);

  assert.equal(getItemEligibilityReason(p, ITEM_MAP[idHa], 'inspect').ok, true);
  assert.equal(getItemEligibilityReason(p, ITEM_MAP[idTrung], 'inspect').ok, false);
  const learnedHaCtx = useInventoryItem({ ...kimCtx, player: p }, idHa).ctx;
  assert.equal(getItemEligibilityReason(learnedHaCtx.player, ITEM_MAP[idTrung], 'inspect').ok, true);
});

test('7. All 487 techniques role-adjusted scoring monotonic (tien >= than, 0 inversions across 7 archetypes)', () => {
  assert.equal(ALL_TECHNIQUES.length, 487, `Expected 487 techniques, got ${ALL_TECHNIQUES.length}`);
  const archetypes: Stage13TechniqueArchetype[] = [
    'tu_luyen',
    'chien_dau',
    'phong_thu',
    'ho_tro',
    'than_phap',
    'luyen_the',
    'bi_thuat',
  ];
  const gradeOrder: GradeTier[] = ['pham', 'hoang', 'huyen', 'dia', 'thien', 'thanh', 'than', 'tien'];

  let inversions = 0;
  for (const arch of archetypes) {
    const byGrade = new Map<GradeTier, number[]>();
    for (const tech of ALL_TECHNIQUES) {
      if ((tech.stage13Archetype ?? classifyStage13Archetype(tech)) !== arch) continue;
      const g = tech.gradeTier ?? 'pham';
      const arr = byGrade.get(g) ?? [];
      arr.push(computeRoleAdjustedTechniqueScore(tech).totalRoleScore);
      byGrade.set(g, arr);
    }

    // Strict non-inversion between Thần and Tiên, and ascending grade ceilings/averages
    const thanScores = byGrade.get('than') ?? [];
    const tienScores = byGrade.get('tien') ?? [];
    if (thanScores.length > 0 && tienScores.length > 0) {
      const maxThan = Math.max(...thanScores);
      const minTien = Math.min(...tienScores);
      if (minTien < maxThan) {
        inversions += 1;
      }
    }

    // Ensure grade-band averages never decrease across adjacent populated tiers
    let prevAvg = -Infinity;
    for (const g of gradeOrder) {
      const scores = byGrade.get(g);
      if (!scores || scores.length === 0) continue;
      const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
      if (avg < prevAvg) inversions += 1;
      prevAvg = avg;
    }
  }

  assert.equal(inversions, 0, `Expected 0 tier inversions across all 7 archetypes, found ${inversions}`);
});

test('8. dan_khi_quyet enlightenment 0 -> 60 raises cultivation rate & 10-day tickSeclusion EXP gain', () => {
  const baseCtx = makeBaseCtx({
    activeTechniqueId: 'dan_khi_quyet',
    knownTechniqueIds: ['dan_khi_quyet'],
    spiritStones: 5000,
  });

  const ctx0: SimContext = {
    ...baseCtx,
    player: { ...baseCtx.player, enlightenment: 0, exp: 0 },
  };
  const ctx60: SimContext = {
    ...baseCtx,
    player: { ...baseCtx.player, enlightenment: 60, exp: 0 },
  };

  const rate0 = getCultivationRatePerDay(ctx0.player, ctx0.world);
  const rate60 = getCultivationRatePerDay(ctx60.player, ctx60.world);
  assert.ok(rate60 > rate0, `Expected rate(enlightenment=60)=${rate60} > rate(enlightenment=0)=${rate0}`);

  const secl0 = startSeclusionAction(ctx0, 'ngan_han', 10, 0);
  const secl60 = startSeclusionAction(ctx60, 'ngan_han', 10, 0);
  assert.equal(secl0.ok, true);
  assert.equal(secl60.ok, true);

  const expReq = getExpRequired(ctx0.player.realmIndex, ctx0.player.stage);
  const tick0 = tickSeclusion(secl0.ctx.player, secl0.ctx.world, secl0.ctx.logs, 10, rate0, expReq);
  const tick60 = tickSeclusion(secl60.ctx.player, secl60.ctx.world, secl60.ctx.logs, 10, rate60, expReq);

  const gained0 = tick0.player.seclusion?.totalExpGained ?? 0;
  const gained60 = tick60.player.seclusion?.totalExpGained ?? 0;
  assert.ok(gained60 > gained0, `Expected 10-day seclusion EXP at enlightenment 60 (${gained60}) > enlightenment 0 (${gained0})`);
});

test('9. Dual identical rings: ring_left & ring_right inspect and upgrade grade independently', () => {
  const ringItem = ALL_ITEMS.find(
    (it) =>
      it.category === 'phap_bao' &&
      (it.equipSlot === 'ring_left' || it.equipSlot === 'ring_right') &&
      it.grade === 'pham'
  )!;
  assert.ok(ringItem, 'Expected a grade pham ring item');

  let ctx = makeBaseCtx({
    realmIndex: 5,
    stage: 5,
    spiritStones: 500000,
  });
  // Give 2 identical copies + upgrade materials for pham -> hoang
  ctx = { ...ctx, player: grantItem(ctx.player, ringItem.id, 2) };
  ctx = equipItemToSlotAction(ctx, ringItem.id, 'ring_left').ctx;
  ctx = equipItemToSlotAction(ctx, ringItem.id, 'ring_right').ctx;

  assert.equal(ctx.player.equipped.ring_left, ringItem.id);
  assert.equal(ctx.player.equipped.ring_right, ringItem.id);

  // Give generous stock of all khoang_thach / common upgrade mats so recipe succeeds
  for (const it of ALL_ITEMS) {
    if (it.category === 'khoang_thach' || it.category === 'yeu_dan' || it.category === 'di_vat') {
      ctx = { ...ctx, player: grantItem(ctx.player, it.id, 20) };
    }
  }

  const upRight = upgradeEquippedItemGradeAction(ctx.player, ctx.world, ctx.logs, 'ring_right');
  assert.equal(upRight.ok, true, `ring_right upgrade failed: ${upRight.message}`);

  const pAfter = upRight.player;
  assert.equal(pAfter.equipmentStates?.ring_right?.upgradedGrade, 'hoang');
  assert.notEqual(pAfter.equipmentStates?.ring_left?.upgradedGrade, 'hoang', 'ring_left must remain un-upgraded');

  const inspectLeft = buildItemInspectionData({ itemId: ringItem.id, equippedSlot: 'ring_left', player: pAfter });
  const inspectRight = buildItemInspectionData({ itemId: ringItem.id, equippedSlot: 'ring_right', player: pAfter });
  assert.ok(inspectLeft && inspectRight);
  assert.equal(inspectLeft.taxonomy.gradeTier, 'pham');
  assert.equal(inspectRight.taxonomy.gradeTier, 'hoang');
});

test('10. All 76 sect treasuries & ordinary shops obey ceilings + fast simulation determinism', () => {
  assert.equal(SECTS.length, 76, `Expected 76 sects (75 heritage + huyet_nguyet), got ${SECTS.length}`);

  for (const sect of SECTS) {
    const entries = getExpandedSectShopEntries(sect, ALL_ITEMS);
    assert.ok(entries.length > 0, `Sect ${sect.id} treasury should not be empty`);
    for (const e of entries) {
      const it = ITEM_MAP[e.itemId];
      assert.ok(it, `Sect ${sect.id} references missing item ${e.itemId}`);
      if (it.isSectExclusive) {
        assert.equal(it.exclusiveSectId, sect.id, `Foreign exclusive item ${it.id} leaked into ${sect.id}`);
      }
      if (it.category === 'cong_phap' && (it.gradeTier === 'tien' || it.grade === 'tien' || it.rarity === 'Tiên')) {
        assert.equal(it.isSectExclusive, true, `Non-exclusive Tien manual ${it.id} in sect treasury ${sect.id}`);
        assert.ok(
          getRequiredRealmForItem(it) <= (sect.leaderRealm ?? 9),
          `Sect ${sect.id} manual ${it.id} exceeds leaderRealm ${sect.leaderRealm}`
        );
      }
    }
  }

  for (const loc of LOCATIONS.filter((l) => l.hasShop)) {
    const stock = getLocationShopItems(loc, ALL_ITEMS);
    for (const it of stock) {
      assert.ok(!it.isSectExclusive, `Sect-exclusive item ${it.id} leaked into ordinary shop ${loc.id}`);
      assert.ok(
        !(it.category === 'cong_phap' && (it.gradeTier === 'tien' || it.grade === 'tien' || it.rarity === 'Tiên')),
        `Tien manual ${it.id} leaked into ordinary shop ${loc.id}`
      );
    }
  }

  // Fast 120-day deterministic simulation parity check
  const simA = advanceTime(makeBaseCtx({ spiritStones: 500 }), 120, { suppressEvents: true }).ctx;
  const simB = advanceTime(makeBaseCtx({ spiritStones: 500 }), 120, { suppressEvents: true }).ctx;
  assert.equal(simA.world.day, simB.world.day);
  assert.equal(simA.player.exp, simB.player.exp);
  assert.equal(simA.player.spiritStones, simB.player.spiritStones);
  assert.equal(simA.world.auction?.lots.length ?? 0, simB.world.auction?.lots.length ?? 0);
});

console.log(`\nStage 13.0.1 Integration Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
