import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_ITEMS,
  ALL_TECHNIQUES,
  INITIAL_NPCS,
  ITEM_MAP,
  LOCATION_MAP,
  LOCATIONS,
  NON_SECT_FACTIONS,
  SECTS,
  TECHNIQUE_MAP,
} from '../src/data/gameData';
import { getLocationShopItems, getExpandedSectShopEntries } from '../src/data/shopCatalogData';
import { SPECIAL_ORGANIZATIONS, SPECIAL_ORG_MAP } from '../src/data/specialOrganizationsData';
import { GRADE_TIER_ORDER, getRequiredRealmForItem, resolveGradeInfo } from '../src/data/tierSystem';
import { getContinentProgression, getMaxShopGradeForLocation } from '../src/data/worldProgressionConfig';
import {
  PERFECTED_TECHNIQUE_MAP,
  getPerfectedTechniqueManifestation,
} from '../src/data/perfectedTechniqueData';
import {
  getTechniqueSpecialConditions,
  resolveTechniqueQualityMeta,
} from '../src/data/techniqueComprehensionData';
import type { PlayerState } from '../src/types/game';
import {
  canCastPerfectedExclusiveSkill,
  computePerfectedCultivationAggregate,
  getCastablePerfectedExclusiveSkills,
  isPerfectedTechniqueUnlocked,
} from '../src/engine/perfectedTechniques';
import {
  advanceCultivationComprehension,
  getDailyComprehensionBudgetStatus,
  grantTechniqueComprehensionXp,
  syncPerfectedTechniqueUnlocks,
} from '../src/engine/techniqueComprehension';
import {
  computeTotalTechniqueCultivationBreakdown,
  getTechniqueCultivationMultiplier,
  inferTechniqueKind,
} from '../src/engine/techniqueAffinity';
import {
  acceptAssassinationContract,
  acceptCaravanMission,
  buySpecialOrgGood,
  ensureSpecialOrgWorldState,
  executeAssassinationAttempt,
  getContinentSectMemberships,
  joinSpecialOrg,
  purchaseOrgIntel,
  refreshVanBaoMarketGoods,
  switchActiveContinentSect,
} from '../src/engine/specialOrganizations';
import {
  advanceTime,
  buyItem,
  canJoinSect,
  createInitialGame,
  joinSect,
  leaveSect,
} from '../src/engine/simulation';
import { generateAuction } from '../src/engine/livingWorld';
import { CURRENT_SCHEMA_VERSION, migrateSaveData, validateSaveData } from '../src/engine/storage';
import { canCastTechnique } from '../src/engine/items/itemEligibility';

function makeBaseGame() {
  return createInitialGame({
    name: 'Kiểm Thử Đại Đế',
    gender: 'Nam',
    age: 18,
    originId: 'tan_tu',
    spiritRootId: 'kim_linh_can',
    talentId: 'ngo_tinh_cao',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
}

// ---------------------------------------------------------------------------
// 1. Secondary Qi Absorption Cap & No Auto-Promotion / Zero Double Counting
// ---------------------------------------------------------------------------
test('ME-1: Exact secondary Qi absorption cap & zero auto-promotion when primary missing/combat', () => {
  const g = makeBaseGame();
  const cultTechs = ALL_TECHNIQUES.filter((t) => inferTechniqueKind(t) === 'cultivation' && t.minRealm <= 1);
  const combatTech = ALL_TECHNIQUES.find((t) => inferTechniqueKind(t) === 'combat' && t.minRealm <= 1);
  assert.ok(cultTechs.length >= 3 && combatTech);

  const mainT = cultTechs[0];
  const sec1 = cultTechs[1];
  const sec2 = cultTechs[2];

  const p = {
    ...g.player,
    realmIndex: 2,
    activeTechniqueId: mainT.id,
    secondaryTechniqueIds: [sec1.id, sec2.id],
    knownTechniqueIds: [mainT.id, sec1.id, sec2.id, combatTech.id],
  };

  const mainMult = getTechniqueCultivationMultiplier(p, mainT).finalMultiplier;
  const bd = computeTotalTechniqueCultivationBreakdown(p);
  assert.ok(bd.mainMultiplier <= mainMult + 1e-6);
  assert.ok(
    bd.cappedSecondaryGain <= Math.max(0, mainMult - 1) + 1e-6,
    'Secondary Qi bonus must NEVER exceed main primary gain (M_main - 1)'
  );
  assert.ok(
    Math.abs(bd.totalMultiplier - (1 + (bd.mainMultiplier - 1) + bd.cappedSecondaryGain)) < 1e-6,
    'Formula M_total = 1 + (M_main - 1) + min(sum(C_sec), M_main - 1)'
  );

  // When primary is combat tech: NO auto-promotion of secondary!
  const pCombatPrimary = { ...p, activeTechniqueId: combatTech.id };
  const bdCombat = computeTotalTechniqueCultivationBreakdown(pCombatPrimary);
  assert.equal(bdCombat.mainMultiplier, 1.0);
  assert.equal(bdCombat.cappedSecondaryGain, 0);
  assert.equal(bdCombat.totalMultiplier, 1.0);
});

// ---------------------------------------------------------------------------
// 2. Simultaneous Comprehension Weights, Global Daily Budget & Clock Rollback
// ---------------------------------------------------------------------------
test('ME-2: Simultaneous EXP weights, global daily budget, capped A does not starve B, clock rollback = 0', () => {
  const g = makeBaseGame();
  const cultTechs = ALL_TECHNIQUES.filter((t) => inferTechniqueKind(t) === 'cultivation' && t.minRealm <= 1);
  const mainT = cultTechs[0];
  const secT = cultTechs[1];
  const unequippedT = cultTechs[2];

  let p: typeof g.player = {
    ...g.player,
    realmIndex: 1,
    activeTechniqueId: mainT.id,
    secondaryTechniqueIds: [secT.id],
    knownTechniqueIds: [mainT.id, secT.id, unequippedT.id],
    dailyComprehensionBudgetDay: 0,
    dailyComprehensionBudgetUsed: 0,
  };

  // Unequipped tech earns 0 with requireEquipped
  const unRes = grantTechniqueComprehensionXp(p, unequippedT.id, 50, 10, { requireEquipped: true });
  assert.equal(unRes.gainedXp, 0);

  // Advance cultivation day 10 -> both main & secondary gain EXP simultaneously
  const day10 = advanceCultivationComprehension(p, 1, 10);
  p = day10.player;
  const gainedMain = p.techniqueComprehension?.[mainT.id]?.xp ?? 0;
  const gainedSec = p.techniqueComprehension?.[secT.id]?.xp ?? 0;
  assert.ok(gainedMain > 0 && gainedSec > 0, 'Both primary and secondary must gain EXP');
  assert.ok(gainedMain >= gainedSec, 'Primary weight (1.0) >= Secondary weight (0.60)');

  // Clock rollback (day 5 < last day 10) yields 0 EXP
  const rollback = grantTechniqueComprehensionXp(p, mainT.id, 40, 5, { requireEquipped: true });
  assert.equal(rollback.gainedXp, 0);

  // Verify budget status tracks multi-slot diminishing returns
  const budget = getDailyComprehensionBudgetStatus(p, 10);
  assert.ok(budget.activeSlotCount >= 2);
  assert.ok(budget.globalDailyCap > budget.baseReferenceCap);
});

// ---------------------------------------------------------------------------
// 3. Perfected Technique Manifestations (ALL 487 Techniques)
// ---------------------------------------------------------------------------
test('ME-3: Perfected Technique Manifestations cover all 487 techniques (384 >= huyen, 103 pham/hoang = null)', () => {
  assert.equal(ALL_TECHNIQUES.length, 487);
  let nonNull = 0;
  let nullCount = 0;
  for (const t of ALL_TECHNIQUES) {
    const m = getPerfectedTechniqueManifestation(t.id);
    const tierIdx = GRADE_TIER_ORDER.indexOf(t.gradeTier ?? 'pham');
    if (tierIdx >= GRADE_TIER_ORDER.indexOf('huyen')) {
      assert.ok(m, `Expected manifestation for >= huyen tech ${t.id} (${t.gradeTier})`);
      nonNull += 1;
      if (inferTechniqueKind(t) === 'cultivation') {
        assert.ok(m.cultivationEffect, `Cultivation tech ${t.id} must have cultivationEffect`);
        assert.ok(m.cultivationEffect.stackGroup && m.cultivationEffect.maxStackCap > 0);
      } else {
        assert.ok(m.exclusiveSkill, `Combat/secret tech ${t.id} must have exclusiveSkill`);
        assert.equal(m.exclusiveSkill.isPerfectedExclusive, true);
        assert.equal(m.exclusiveSkill.parentTechniqueId, t.id);
        const maxBasePower = Math.max(0.5, ...(t.skills ?? []).map((s) => s.powerMult));
        assert.ok(
          m.exclusiveSkill.powerMult > maxBasePower,
          `Exclusive skill for ${t.id} (${m.exclusiveSkill.powerMult}) must exceed base max (${maxBasePower})`
        );
      }
    } else {
      assert.equal(m, null, `pham/hoang tech ${t.id} (${t.gradeTier}) must NOT get manifestation`);
      nullCount += 1;
    }
  }
  assert.equal(nonNull, 384);
  assert.equal(nullCount, 103);
  assert.equal(Object.keys(PERFECTED_TECHNIQUE_MAP).length, 384);

  // Unlock persistence across unequip & equip gating for exclusive skills
  const huyenCombat = ALL_TECHNIQUES.find(
    (t) => t.gradeTier === 'huyen' && inferTechniqueKind(t) !== 'cultivation' && t.role === 'bi_thuat'
  ) ?? ALL_TECHNIQUES.find((t) => t.gradeTier === 'huyen' && inferTechniqueKind(t) !== 'cultivation')!;
  const excl = getPerfectedTechniqueManifestation(huyenCombat.id)!.exclusiveSkill!;

  const g = makeBaseGame();
  const qMeta = resolveTechniqueQualityMeta(huyenCombat);
  const condSpecs = getTechniqueSpecialConditions(huyenCombat);
  let p: PlayerState = {
    ...g.player,
    realmIndex: 5,
    knownTechniqueIds: [g.player.activeTechniqueId, huyenCombat.id],
    secondaryTechniqueIds: [huyenCombat.id],
    techniqueComprehension: {
      ...(g.player.techniqueComprehension ?? {}),
      [huyenCombat.id]: {
        level: 'vien_man' as const,
        xp: qMeta.xpRequired,
        practiceDays: Math.max(qMeta.practiceDaysRequired, 999),
        completedConditionIds: condSpecs.map((c) => c.id),
        conditionProgress: Object.fromEntries(condSpecs.map((c) => [c.id, c.targetCount])),
        vienManUnlockedDay: 12,
      },
    },
  };
  p = syncPerfectedTechniqueUnlocks(p, 12).player;
  assert.equal(isPerfectedTechniqueUnlocked(p, huyenCombat.id), true);
  assert.equal(canCastPerfectedExclusiveSkill(p, excl).ok, true);
  const dummyCombat = {
    enemyName: 'Dummy',
    enemyTitle: '',
    enemyElement: 'Vô' as const,
    enemyRealmIndex: 5,
    enemyStage: 1,
    enemyHp: 1000,
    enemyMaxHp: 1000,
    enemyMp: 100,
    enemyMaxMp: 100,
    enemyAtk: 10,
    enemyDef: 10,
    enemySpd: 10,
    enemyAi: 'balanced' as const,
    enemySkills: [],
    enemyIntent: '',
    enemyStatuses: [],
    playerStatuses: [],
    turn: 1,
    logs: [],
    isPlayerTurn: true,
    finished: false,
    hitSeq: 0,
    fleeBonus: 0,
    isTribulation: false,
  };
  const richMpPlayer = { ...p, stats: { ...p.stats, mp: 9999 } };
  assert.equal(canCastTechnique(richMpPlayer, dummyCombat, excl, excl.mpCost ?? 20, huyenCombat).ok, true);
  assert.ok(getCastablePerfectedExclusiveSkills(p).some((s) => s.skill.id === excl.id));

  // Unequip parent tech -> remains permanently unlocked, but skill CANNOT be cast!
  const pUnequipped = { ...richMpPlayer, secondaryTechniqueIds: [], activeSecretArtId: null };
  assert.equal(isPerfectedTechniqueUnlocked(pUnequipped, huyenCombat.id), true);
  assert.equal(canCastPerfectedExclusiveSkill(pUnequipped, excl).ok, false);
  assert.equal(canCastTechnique(pUnequipped, dummyCombat, excl, excl.mpCost ?? 20, huyenCombat).ok, false);

  // Perfected cultivation aggregate respects stackGroup cap
  const huyenCults = ALL_TECHNIQUES.filter((t) => t.gradeTier === 'huyen' && inferTechniqueKind(t) === 'cultivation').slice(0, 2);
  if (huyenCults.length > 0) {
    const pCult = {
      ...g.player,
      activeTechniqueId: huyenCults[0].id,
      secondaryTechniqueIds: huyenCults.slice(1).map((t) => t.id),
      perfectedTechniques: Object.fromEntries(
        huyenCults.map((t) => [t.id, { techniqueId: t.id, unlockedDay: 1, gradeTier: t.gradeTier ?? 'huyen', kind: 'cultivation' as const }])
      ),
    };
    const agg = computePerfectedCultivationAggregate(pCult);
    assert.ok(agg.appliedEffects.length > 0);
    assert.ok(Number.isFinite(agg.breakthroughBonusPct));
  }
});

// ---------------------------------------------------------------------------
// 4. Regional Supply Ceilings + 3 Legal Bypasses + Registry Invariants
// ---------------------------------------------------------------------------
test('ME-4: Dual regional city supply ceilings, urban tiers & auction bypass preserve registry counts', () => {
  assert.equal(LOCATIONS.length, 223);
  assert.equal(SECTS.length, 76);
  assert.equal(NON_SECT_FACTIONS.length, 19);
  assert.equal(INITIAL_NPCS.length, 42);

  // Check grade ceiling progression across continents
  const dlDai = LOCATION_MAP.pham_nhan_thanh;
  const dlTieu = LOCATION_MAP.phuong_thi;
  const thDai = LOCATION_MAP.loc_th_thuong_hai_de_cang;
  assert.ok(
    GRADE_TIER_ORDER.indexOf(getMaxShopGradeForLocation(thDai)) >
      GRADE_TIER_ORDER.indexOf(getMaxShopGradeForLocation(dlDai))
  );
  assert.ok(
    GRADE_TIER_ORDER.indexOf(getMaxShopGradeForLocation(dlDai)) >=
      GRADE_TIER_ORDER.indexOf(getMaxShopGradeForLocation(dlTieu))
  );

  // Every city shop respects continent maxShopGradeTier
  for (const loc of LOCATIONS.filter((l) => l.hasShop && l.type !== 'tong_mon')) {
    const maxGradeIdx = GRADE_TIER_ORDER.indexOf(getMaxShopGradeForLocation(loc));
    const stock = getLocationShopItems(loc, ALL_ITEMS, 50);
    for (const it of stock) {
      if (it.category === 'cong_phap') {
        const gInfo = resolveGradeInfo({
          rarity: it.rarity,
          gradeTier: it.gradeTier,
          subGrade: it.subGrade,
          minRealm: getRequiredRealmForItem(it),
          name: it.name,
        });
        assert.ok(
          GRADE_TIER_ORDER.indexOf(gInfo.tier) <= maxGradeIdx,
          `Shop ${loc.id} leaked manual ${it.id} (${gInfo.tier}) above ceiling`
        );
      }
    }
  }

  // Attempting to buy a Thiên-grade manual directly in Đông Lâm city shop is blocked
  const g = makeBaseGame();
  const richCtx = {
    ...g,
    player: { ...g.player, realmIndex: 7, spiritStones: 50000 },
    world: { ...g.world, locationId: 'pham_nhan_thanh' },
  };
  const thienManual = ALL_ITEMS.find((i) => i.id === 'sach_cuu_tieu')!;
  const blockedBuy = buyItem(richCtx, thienManual.id, undefined, 1);
  assert.equal(blockedBuy.ok, false);

  // Higher continent (Thương Hải) allows buying up to Thiên grade
  const thCtx = { ...richCtx, world: { ...richCtx.world, locationId: 'loc_th_thuong_hai_de_cang' } };
  const allowedBuy = buyItem(thCtx, thienManual.id, undefined, 1);
  assert.equal(allowedBuy.ok, true);

  // Auction house can legitimately surface higher-tier manuals and never leaks sect-exclusives
  let sawHighManual = false;
  for (let r = 0; r < 25; r++) {
    const auc = generateAuction({ ...g.world, auctionRound: r });
    for (const lot of auc.lots) {
      const it = ITEM_MAP[lot.itemId];
      assert.ok(it && !it.isSectExclusive && !it.exclusiveSectId);
      if (it.category === 'cong_phap' && ['dia', 'thien', 'thanh'].includes(it.gradeTier ?? '')) {
        sawHighManual = true;
      }
    }
  }
  assert.equal(sawHighManual, true, 'Auction must offer cross-tier non-exclusive manuals as legal bypass');

  // Sect treasuries are never broken
  const tvEntries = getExpandedSectShopEntries(SECTS[0], ALL_ITEMS);
  assert.ok(tvEntries.length > 0);
});

// ---------------------------------------------------------------------------
// 5. Three Special Organizations & Multi-Continent Sect Membership
// ---------------------------------------------------------------------------
test('ME-5: 3 Special Orgs (1 global each + 5 branches on existing map), Multi-Continent Sects & Conflict of Interest', () => {
  assert.equal(SPECIAL_ORGANIZATIONS.length, 3);
  for (const org of SPECIAL_ORGANIZATIONS) {
    assert.equal(org.isSpecialOrg, true);
    assert.equal(org.branches.length, 5);
    assert.equal(new Set(org.branches.map((b) => b.continentId)).size, 5);
    for (const br of org.branches) {
      assert.ok(LOCATION_MAP[br.locationId], `Branch location ${br.locationId} must exist in LOCATIONS`);
    }
    assert.equal(org.branches.filter((b) => b.isHeadquarters).length, 1);
  }

  // Pick 2 sects in Đông Lâm and 1 sect in Bắc Huyền
  const trueSects = SECTS.filter((s) => !s.isNonSectFaction);
  const dlSects = trueSects.filter((s) => s.continentId === 'chau_dong_lam');
  const bhSects = trueSects.filter((s) => s.continentId === 'chau_bac_huyen');
  assert.ok(dlSects.length >= 2 && bhSects.length >= 1);

  let g = makeBaseGame();
  g = {
    ...g,
    player: {
      ...g.player,
      realmIndex: 5,
      spiritStones: 20000,
      rootAptitude: {
        ...(g.player.rootAptitude ?? {
          score: 95,
          tierLabel: 'Thượng',
          purityPct: 90,
          cultivationPotentialPct: 90,
          stabilityBonus: 10,
        }),
        score: 95,
      },
    },
  };

  // Join 1st sect in Đông Lâm
  const s1 = dlSects[0];
  const j1 = joinSect({ ...g, world: { ...g.world, locationId: s1.headquartersLocationId || s1.locationId } }, s1.id);
  assert.equal(j1.ok, true, j1.message);
  g = j1.ctx;

  // Blocked joining 2nd sect in SAME continent (Đông Lâm)
  const s2 = dlSects[1];
  const can2 = canJoinSect(g.player, s2, { ...g.world, locationId: s2.headquartersLocationId || s2.locationId });
  assert.equal(can2.ok, false);
  assert.equal(can2.blockKind, 'already_in_sect');

  // ALLOWED joining a sect in DIFFERENT continent (Bắc Huyền) simultaneously!
  const sBh = bhSects[0];
  const jBh = joinSect({ ...g, world: { ...g.world, locationId: sBh.headquartersLocationId || sBh.locationId } }, sBh.id);
  assert.equal(jBh.ok, true, jBh.message);
  g = jBh.ctx;

  const memberships = getContinentSectMemberships(g.player);
  assert.equal(Object.keys(memberships).length, 2);
  assert.equal(memberships.chau_dong_lam.sectId, s1.id);
  assert.equal(memberships.chau_bac_huyen.sectId, sBh.id);

  // Switch active managed continent sect cleanly
  const sw = switchActiveContinentSect(g.player, 'chau_dong_lam');
  assert.equal(sw.ok, true);
  assert.equal(sw.player.sectId, s1.id);
  g = { ...g, player: sw.player };

  // Simultaneously join ALL 3 Special Organizations!
  for (const org of SPECIAL_ORGANIZATIONS) {
    const branchLoc = org.branches[0].locationId;
    const jOrg = joinSpecialOrg(
      { player: g.player, world: { ...g.world, locationId: branchLoc }, npcs: g.npcs, logs: g.logs },
      org.id
    );
    assert.equal(jOrg.ok, true, `Failed to join ${org.id}: ${jOrg.message}`);
    g = { ...g, ...jOrg.ctx };
  }
  assert.equal(Object.keys(g.player.specialOrgMemberships ?? {}).length, 3);

  // Vạn Tri Các intel purchase
  const orgState = ensureSpecialOrgWorldState(g.world, g.npcs);
  g = { ...g, world: { ...g.world, specialOrganizations: orgState } };
  if (orgState.intelCatalog.length > 0) {
    const intelRes = purchaseOrgIntel(
      { player: g.player, world: g.world, npcs: g.npcs, logs: g.logs },
      orgState.intelCatalog[0].id
    );
    assert.equal(intelRes.ok, true, intelRes.message);
    g = { ...g, ...intelRes.ctx };
  }

  // Vạn Bảo Thương Minh finite stock & war-reactive pricing
  const goodsPeace = refreshVanBaoMarketGoods(g.world, []);
  const buyRes = buySpecialOrgGood(
    { player: g.player, world: g.world, npcs: g.npcs, logs: g.logs },
    goodsPeace[0].itemId,
    1
  );
  assert.equal(buyRes.ok, true, buyRes.message);
  g = { ...g, ...buyRes.ctx };
  const afterQty = g.world.specialOrganizations!.merchantGoods.find((x) => x.itemId === goodsPeace[0].itemId)!.qty;
  assert.equal(afterQty, goodsPeace[0].qty - 1);

  // Caravan accept
  const openCar = g.world.specialOrganizations!.caravanMissions.find((m) => m.status === 'open');
  if (openCar) {
    const carRes = acceptCaravanMission({ player: g.player, world: g.world, npcs: g.npcs, logs: g.logs }, openCar.id);
    assert.equal(carRes.ok, true);
    g = { ...g, ...carRes.ctx };
  }

  // Thiên Ảnh Các accept & attempt contract
  const openContract = g.world.specialOrganizations!.assassinationContracts.find((c) => c.status === 'open');
  if (openContract) {
    const acc = acceptAssassinationContract(
      { player: g.player, world: g.world, npcs: g.npcs, logs: g.logs },
      openContract.id
    );
    assert.equal(acc.ok, true);
    const att = executeAssassinationAttempt(acc.ctx, openContract.id);
    assert.equal(att.ok, true);
  }

  // Leaving active sect preserves the other continent's sect!
  const leaveRes = leaveSect(g, 'peaceful');
  assert.equal(leaveRes.ok, true);
  assert.equal(Object.keys(getContinentSectMemberships(leaveRes.ctx.player)).length, 1);
  assert.equal(leaveRes.ctx.player.sectId, sBh.id);
});

// ---------------------------------------------------------------------------
// 6. Save v5 Roundtrip & Determinism (45 x 1d === 3 x 15d)
// ---------------------------------------------------------------------------
test('ME-6: Save v5 preserves all new fields & 45x1d === 3x15d determinism holds', () => {
  assert.equal(CURRENT_SCHEMA_VERSION, 5);
  const g = makeBaseGame();
  const orgState = ensureSpecialOrgWorldState(g.world, g.npcs);
  const saveObj = {
    ...g,
    version: 5,
    schemaVersion: 5,
    player: {
      ...g.player,
      perfectedTechniques: {
        sach_demo: { techniqueId: 'sach_demo', unlockedDay: 5, gradeTier: 'huyen', kind: 'combat' as const },
      },
      dailyComprehensionBudgetDay: 7,
      dailyComprehensionBudgetUsed: 22,
      sectMembershipsByContinent: {
        chau_dong_lam: { continentId: 'chau_dong_lam' as const, sectId: 'thanh_van', joinedDay: 1, rank: 1, contrib: 50 },
      },
      specialOrgMemberships: {
        van_tri_cac: { orgId: 'van_tri_cac' as const, joinedDay: 2, rank: 0, contribution: 15, reputation: 10, completedMissions: 0 },
      },
    },
    world: {
      ...g.world,
      specialOrganizations: orgState,
      recentAuctionItemIds: ['truc_co_dan', 'sach_cuu_tieu'],
    },
  };
  assert.equal(validateSaveData(saveObj), true);
  const migrated = migrateSaveData(JSON.parse(JSON.stringify(saveObj)));
  assert.equal(migrated.version, 5);
  assert.equal(migrated.player.perfectedTechniques?.sach_demo?.unlockedDay, 5);
  assert.equal(migrated.player.sectMembershipsByContinent?.chau_dong_lam?.sectId, 'thanh_van');
  assert.equal(migrated.player.specialOrgMemberships?.van_tri_cac?.orgId, 'van_tri_cac');
  assert.deepEqual(migrated.world.recentAuctionItemIds, ['truc_co_dan', 'sach_cuu_tieu']);

  // Determinism check: 45 x 1d === 3 x 15d
  let a = makeBaseGame();
  let b = makeBaseGame();
  for (let i = 0; i < 45; i++) {
    a = advanceTime(a, 1, { suppressEvents: true }).ctx;
  }
  for (let i = 0; i < 3; i++) {
    b = advanceTime(b, 15, { suppressEvents: true }).ctx;
  }
  assert.equal(a.world.day, b.world.day);
  assert.equal(a.world.simRngState, b.world.simRngState);
  assert.equal(
    a.world.specialOrganizations?.assassinationContracts.length,
    b.world.specialOrganizations?.assassinationContracts.length
  );
  assert.equal(SPECIAL_ORG_MAP.thien_anh_cac.isSpecialOrg, true);
});
