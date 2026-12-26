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
  SECT_MAP,
  TECHNIQUE_MAP,
} from '../src/data/gameData';
import {
  PERFECTED_TECHNIQUE_MAP,
  getPerfectedTechniqueManifestation,
  isTechniquePerfectedEligible,
} from '../src/data/perfectedTechniqueData';
import { getExpandedSectShopEntries, getLocationShopItems } from '../src/data/shopCatalogData';
import {
  SPECIAL_ORGANIZATIONS,
  SPECIAL_ORG_MAP,
  getSpecialOrgBranchesAtLocation,
} from '../src/data/specialOrganizationsData';
import {
  COMPREHENSION_GLOBAL_SLOT_SCALE,
  TECHNIQUE_COMPREHENSION_EXP_WEIGHTS,
  getTechniqueSpecialConditions,
  resolveTechniqueQualityMeta,
} from '../src/data/techniqueComprehensionData';
import { GRADE_TIER_ORDER, getRequiredRealmForItem, resolveGradeInfo } from '../src/data/tierSystem';
import { getContinentProgression, getMaxShopGradeForLocation, getMaxShopRealmForLocation } from '../src/data/worldProgressionConfig';
import { isItemSectExclusive } from '../src/data/wcbr/worldCultivationBalanceData';
import {
  advanceAuction,
  generateAuction,
  placeAuctionBid,
  settleAuctionNow,
  startAuctionNow,
} from '../src/engine/livingWorld';
import { canCastTechnique } from '../src/engine/items/itemEligibility';
import {
  canCastPerfectedExclusiveSkill,
  computePerfectedCultivationAggregate,
  getCastablePerfectedExclusiveSkills,
  isPerfectedTechniqueUnlocked,
} from '../src/engine/perfectedTechniques';
import { getBreakthroughBreakdown } from '../src/engine/cultivationRebalance';
import { getUnifiedExpRequired } from '../src/engine/cultivationSystem';
import { changeWorldTimeSpeed, pauseWorldTime, startWorldTime } from '../src/engine/worldTime';
import {
  advanceTime,
  buyItem,
  canJoinSect,
  createInitialGame,
  getCultivationRatePerDay,
  getEffectiveStats,
  joinSect,
  leaveSect,
  performCultivation,
} from '../src/engine/simulation';
import {
  acceptAssassinationContract,
  acceptCaravanMission,
  buySpecialOrgGood,
  ensureSpecialOrgWorldState,
  executeAssassinationAttempt,
  getContinentSectMemberships,
  hireOrgEscortOrHit,
  joinSpecialOrg,
  leaveSpecialOrg,
  openSecretGuildAuction,
  promoteSpecialOrgRank,
  purchaseOrgIntel,
  switchActiveContinentSect,
  tickSpecialOrganizationsDay,
} from '../src/engine/specialOrganizations';
import { CURRENT_SCHEMA_VERSION, migrateSaveData, validateSaveData } from '../src/engine/storage';
import {
  computeTotalTechniqueCultivationBreakdown,
  getTechniqueCultivationMultiplier,
  inferTechniqueKind,
} from '../src/engine/techniqueAffinity';
import {
  advanceCombatActionComprehension,
  advanceCultivationComprehension,
  getDailyComprehensionBudgetStatus,
  getTechniqueComprehensionStatus,
  grantTechniqueComprehensionXp,
  syncPerfectedTechniqueUnlocks,
} from '../src/engine/techniqueComprehension';
import type { CombatState, GameSaveData, PlayerState, TechniqueDef } from '../src/types/game';

function makeGame(seedName = 'Kiểm Toán Toàn Diện') {
  return createInitialGame({
    name: seedName,
    gender: 'Nam',
    age: 18,
    originId: 'tan_tu',
    spiritRootId: 'kim_linh_can',
    talentId: 'ngo_tinh_cao',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
}

function makeDummyCombat(realmIndex = 3): CombatState {
  return {
    enemyName: 'Mộc Nhân Thử Chiêu',
    enemyTitle: '',
    enemyElement: 'Vô',
    enemyRealmIndex: realmIndex,
    enemyStage: 1,
    enemyHp: 5000,
    enemyMaxHp: 5000,
    enemyMp: 200,
    enemyMaxMp: 200,
    enemyAtk: 10,
    enemyDef: 10,
    enemySpd: 10,
    enemyAi: 'balanced',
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
}

function fulfillTripleLock(player: PlayerState, tech: TechniqueDef, day = 15): PlayerState {
  const qMeta = resolveTechniqueQualityMeta(tech);
  const condSpecs = getTechniqueSpecialConditions(tech);
  return {
    ...player,
    knownTechniqueIds: Array.from(new Set([...(player.knownTechniqueIds ?? []), tech.id])),
    techniqueComprehension: {
      ...(player.techniqueComprehension ?? {}),
      [tech.id]: {
        level: 'vien_man',
        xp: qMeta.xpRequired,
        practiceDays: Math.max(qMeta.practiceDaysRequired, 999),
        completedConditionIds: condSpecs.map((c) => c.id),
        conditionProgress: Object.fromEntries(condSpecs.map((c) => [c.id, c.targetCount])),
        vienManUnlockedDay: day,
      },
    },
  };
}

// ============================================================================
// SECTION II.A – SIMULTANEOUS TECHNIQUE COMPREHENSION & QI ABSORPTION CAP
// ============================================================================

test('MIR-A1: Simultaneous weights (1.0 / 0.60), global daily budget scale, cap isolation & anti-exploit', () => {
  assert.equal(TECHNIQUE_COMPREHENSION_EXP_WEIGHTS.primary, 1.0);
  assert.equal(TECHNIQUE_COMPREHENSION_EXP_WEIGHTS.secondary, 0.6);
  assert.deepEqual([...COMPREHENSION_GLOBAL_SLOT_SCALE], [1.0, 1.0, 1.55, 1.95, 2.25]);

  const g = makeGame();
  const cultTechs = ALL_TECHNIQUES.filter((t) => inferTechniqueKind(t) === 'cultivation' && t.minRealm <= 1);
  const combatTech = ALL_TECHNIQUES.find((t) => inferTechniqueKind(t) === 'combat' && t.minRealm <= 1)!;
  assert.ok(cultTechs.length >= 4 && combatTech);

  const [mainT, sec1, sec2, unequipped] = cultTechs;

  // 1) Primary only
  const p1: PlayerState = {
    ...g.player,
    realmIndex: 2,
    activeTechniqueId: mainT.id,
    secondaryTechniqueIds: [],
    knownTechniqueIds: [mainT.id, sec1.id, sec2.id, unequipped.id, combatTech.id],
    techniqueComprehension: {},
    dailyComprehensionBudgetDay: 0,
    dailyComprehensionBudgetUsed: 0,
  };
  const r1 = advanceCultivationComprehension(p1, 1, 10);
  const xpMainOnly = r1.player.techniqueComprehension?.[mainT.id]?.xp ?? 0;
  assert.ok(xpMainOnly > 0);
  assert.equal(r1.player.techniqueComprehension?.[unequipped.id]?.xp ?? 0, 0);

  // 2) Primary + 2 Secondaries: exact 1.0 vs 0.60 ratio when under cap
  const p3: PlayerState = { ...p1, secondaryTechniqueIds: [sec1.id, sec2.id] };
  const r3 = advanceCultivationComprehension(p3, 1, 10);
  const mXp = r3.player.techniqueComprehension?.[mainT.id]?.xp ?? 0;
  const s1Xp = r3.player.techniqueComprehension?.[sec1.id]?.xp ?? 0;
  const s2Xp = r3.player.techniqueComprehension?.[sec2.id]?.xp ?? 0;
  assert.ok(mXp > 0 && s1Xp > 0 && s2Xp > 0);
  assert.ok(Math.abs(s1Xp / mXp - 0.6) < 0.03, `Expected ~0.60 ratio, got ${s1Xp / mXp}`);
  assert.ok(Math.abs(s2Xp - s1Xp) < 0.05, 'Two secondaries earn symmetrically');

  // 3) Capped primary does NOT starve secondary
  const mainMeta = resolveTechniqueQualityMeta(mainT);
  const pCappedMain: PlayerState = {
    ...p3,
    techniqueComprehension: {
      [mainT.id]: { level: 'vien_man', xp: mainMeta.xpRequired, practiceDays: 999 },
    },
  };
  const rCapped = advanceCultivationComprehension(pCappedMain, 1, 11);
  assert.ok((rCapped.player.techniqueComprehension?.[sec1.id]?.xp ?? 0) > 0, 'Capped main must not starve sec1');
  assert.ok((rCapped.player.techniqueComprehension?.[sec2.id]?.xp ?? 0) > 0, 'Capped main must not starve sec2');

  // 4) Combat/Secret Art does NOT gain EXP during meditation
  const pWithCombatSec: PlayerState = { ...p1, secondaryTechniqueIds: [combatTech.id] };
  const rCombatMed = advanceCultivationComprehension(pWithCombatSec, 2, 12);
  assert.equal(rCombatMed.player.techniqueComprehension?.[combatTech.id]?.xp ?? 0, 0);

  // 5) Clock rollback (single-day & multi-day ending before lastDay) yields ZERO EXP
  const rb1 = grantTechniqueComprehensionXp(r3.player, mainT.id, 50, 5, { requireEquipped: true });
  assert.equal(rb1.gainedXp, 0, 'Single-day clock rollback must yield 0 EXP');
  const rbMulti = grantTechniqueComprehensionXp(r3.player, mainT.id, 50, 4, { daysSpan: 5, requireEquipped: true });
  assert.equal(rbMulti.gainedXp, 0, 'Multi-day rollback ending on day 8 < 10 must yield 0 EXP');

  // 6) Multi-day span advances dailyComprehensionBudgetDay to effectiveEndDay (prevents re-spending days 11..14)
  const multi = grantTechniqueComprehensionXp(
    { ...p3, dailyComprehensionBudgetDay: 0, dailyComprehensionBudgetUsed: 0 },
    mainT.id,
    12,
    10,
    { daysSpan: 5, requireEquipped: true }
  );
  assert.ok((multi.player.dailyComprehensionBudgetDay ?? 0) >= 14, 'Multi-day grant must advance budget day to effectiveEndDay');

  // 7) Equip/swap loop grants 0 EXP
  const swapCheck = advanceCultivationComprehension(r3.player, 0, 10);
  assert.equal(
    swapCheck.player.techniqueComprehension?.[mainT.id]?.xp,
    r3.player.techniqueComprehension?.[mainT.id]?.xp
  );

  // 8) Combat action comprehension enforces anti-farm cutoff after 6 casts in same battle
  let pc: PlayerState = {
    ...p1,
    activeTechniqueId: combatTech.id,
    secondaryTechniqueIds: [],
    dailyComprehensionBudgetDay: 0,
    dailyComprehensionBudgetUsed: 0,
  };
  let castXpTotal = 0;
  for (let i = 1; i <= 10; i++) {
    const res = advanceCombatActionComprehension(pc, combatTech.id, 20, {
      enemyRealmIndex: pc.realmIndex,
      battleKey: 'battle_anti_farm_1',
      skillId: combatTech.skills[0]?.id,
    });
    pc = res.player;
    castXpTotal += res.gainedXp;
    if (i > 6) {
      assert.equal(res.gainedXp, 0, `Cast #${i} in same battle must yield 0 EXP`);
    }
  }
  assert.ok(castXpTotal > 0);
});

test('MIR-A2: Exact Qi absorption formula M_total = 1 + (M_main - 1) + min(sum(C_sec), M_main - 1)', () => {
  const g = makeGame();
  const cultTechs = ALL_TECHNIQUES.filter((t) => inferTechniqueKind(t) === 'cultivation' && t.minRealm <= 3);
  const combatTech = ALL_TECHNIQUES.find((t) => inferTechniqueKind(t) === 'combat' && t.minRealm <= 1)!;

  // Test 0, 1, 2 secondaries with high & low main multipliers
  for (const mainT of cultTechs.slice(0, 6)) {
    const secPool = cultTechs.filter((t) => t.id !== mainT.id).slice(0, 2);
    for (const secs of [[], [secPool[0].id], secPool.map((t) => t.id)]) {
      const p: PlayerState = {
        ...g.player,
        realmIndex: 4,
        activeTechniqueId: mainT.id,
        secondaryTechniqueIds: secs,
        knownTechniqueIds: [mainT.id, ...secs, combatTech.id],
      };
      const bd = computeTotalTechniqueCultivationBreakdown(p);
      const expectedTotal = Number(
        (1 + Math.max(0, bd.mainMultiplier - 1) + Math.min(bd.rawSecondarySum, Math.max(0, bd.mainMultiplier - 1))).toFixed(3)
      );
      assert.equal(bd.totalMultiplier, expectedTotal);
      assert.ok(bd.cappedSecondaryGain <= bd.mainNetGain + 1e-6);
      assert.ok(Number.isFinite(bd.totalMultiplier) && bd.totalMultiplier >= 1.0);
    }
  }

  // Combat tech in primary slot -> NO auto-promotion of secondary!
  const pNoMain: PlayerState = {
    ...g.player,
    realmIndex: 4,
    activeTechniqueId: combatTech.id,
    secondaryTechniqueIds: [cultTechs[0].id, cultTechs[1].id],
    knownTechniqueIds: [combatTech.id, cultTechs[0].id, cultTechs[1].id],
  };
  const bdNoMain = computeTotalTechniqueCultivationBreakdown(pNoMain);
  assert.equal(bdNoMain.hasValidMainCultivation, false);
  assert.equal(bdNoMain.mainMultiplier, 1.0);
  assert.equal(bdNoMain.cappedSecondaryGain, 0);
  assert.equal(bdNoMain.totalMultiplier, 1.0);
});

// ============================================================================
// SECTION II.B – PERFECTED TECHNIQUE MANIFESTATIONS (VIÊN MÃN DỊ HÓA)
// ============================================================================

test('MIR-B1: All 487 techniques audited — 384 >= huyen, 103 pham/hoang = null, Triple-Lock & tier monotonicity', () => {
  assert.equal(ALL_TECHNIQUES.length, 487);
  const seenSkillIds = new Set<string>();
  const seenEffectIds = new Set<string>();
  const powerByTier: Record<string, number[]> = {
    huyen: [],
    dia: [],
    thien: [],
    thanh: [],
    than: [],
    tien: [],
  };

  let eligibleCount = 0;
  let nullCount = 0;

  for (const tech of ALL_TECHNIQUES) {
    const m = getPerfectedTechniqueManifestation(tech.id);
    const tier = tech.gradeTier ?? 'pham';
    if (!isTechniquePerfectedEligible(tech)) {
      assert.equal(m, null, `pham/hoang tech ${tech.id} must have null manifestation`);
      nullCount += 1;
      continue;
    }
    eligibleCount += 1;
    assert.ok(m, `Missing manifestation for ${tech.id} (${tier})`);
    const kind = inferTechniqueKind(tech);
    if (kind === 'cultivation') {
      assert.ok(m.cultivationEffect);
      assert.ok(!seenEffectIds.has(m.cultivationEffect.id), `Duplicate effect id ${m.cultivationEffect.id}`);
      seenEffectIds.add(m.cultivationEffect.id);
      assert.ok(m.cultivationEffect.maxStackCap > 0 && Number.isFinite(m.cultivationEffect.primaryValue));
    } else {
      assert.ok(m.exclusiveSkill);
      assert.ok(!seenSkillIds.has(m.exclusiveSkill.id), `Duplicate skill id ${m.exclusiveSkill.id}`);
      seenSkillIds.add(m.exclusiveSkill.id);
      assert.equal(m.exclusiveSkill.isPerfectedExclusive, true);
      assert.equal(m.exclusiveSkill.parentTechniqueId, tech.id);
      const maxBase = tech.skills.reduce((mx, s) => Math.max(mx, s.powerMult ?? 0), 0);
      assert.ok(m.exclusiveSkill.powerMult > maxBase, `${tech.id}: exclusive power ${m.exclusiveSkill.powerMult} <= base ${maxBase}`);
      if (!tech.id.startsWith('sect_ex_')) {
        powerByTier[tier].push(m.exclusiveSkill.powerMult);
      }
    }
  }

  assert.equal(eligibleCount, 384);
  assert.equal(nullCount, 103);
  assert.equal(Object.keys(PERFECTED_TECHNIQUE_MAP).length, 384);

  // Check average non-exclusive skill power monotonically increases: huyen < dia < thien < thanh < than < tien
  const order = ['huyen', 'dia', 'thien', 'thanh', 'than', 'tien'];
  const avgs = order.map((tier) => {
    const arr = powerByTier[tier];
    assert.ok(arr.length > 0, `Expected non-exclusive combat/secret techs at tier ${tier}`);
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  });
  for (let i = 1; i < avgs.length; i++) {
    assert.ok(
      avgs[i] > avgs[i - 1],
      `Tier power monotonicity violated: ${order[i - 1]} (${avgs[i - 1].toFixed(2)}) vs ${order[i]} (${avgs[i].toFixed(2)})`
    );
  }
});

test('MIR-B2: Triple-Lock gating, idempotent unlock, stackGroup caps, breakthroughBonusPct finite & unequip update', () => {
  const g = makeGame();
  const huyenCults = ALL_TECHNIQUES.filter((t) => t.gradeTier === 'huyen' && inferTechniqueKind(t) === 'cultivation');
  const t1 = huyenCults[0];
  const t2 = huyenCults.find((t) => t.id !== t1.id && getPerfectedTechniqueManifestation(t)?.cultivationEffect?.stackGroup === getPerfectedTechniqueManifestation(t1)?.cultivationEffect?.stackGroup) ?? huyenCults[1];
  const qMeta = resolveTechniqueQualityMeta(t1);
  const condSpecs = getTechniqueSpecialConditions(t1);

  // Missing XP -> locked
  const missXp: PlayerState = {
    ...g.player,
    knownTechniqueIds: [t1.id],
    techniqueComprehension: {
      [t1.id]: {
        level: 'vien_man',
        xp: Math.max(0, qMeta.xpRequired - 1),
        practiceDays: 999,
        completedConditionIds: condSpecs.map((c) => c.id),
      },
    },
  };
  assert.equal(getTechniqueComprehensionStatus(missXp, t1).isVienMan, false);
  assert.equal(syncPerfectedTechniqueUnlocks(missXp, 10).newlyUnlockedTechIds.length, 0);

  // Missing practiceDays -> locked
  const missDays: PlayerState = {
    ...missXp,
    techniqueComprehension: {
      [t1.id]: {
        level: 'vien_man',
        xp: qMeta.xpRequired,
        practiceDays: 0,
        completedConditionIds: condSpecs.map((c) => c.id),
      },
    },
  };
  assert.equal(getTechniqueComprehensionStatus(missDays, t1).isVienMan, false);

  // Missing mandatory special condition -> locked
  const missCond: PlayerState = {
    ...missXp,
    techniqueComprehension: {
      [t1.id]: {
        level: 'vien_man',
        xp: qMeta.xpRequired,
        practiceDays: 999,
        completedConditionIds: [],
      },
    },
  };
  if (condSpecs.some((c) => c.required)) {
    assert.equal(getTechniqueComprehensionStatus(missCond, t1).isVienMan, false);
  }

  // Fulfill Triple-Lock -> unlock ONCE (idempotent!)
  const unlocked1 = syncPerfectedTechniqueUnlocks(fulfillTripleLock(g.player, t1, 15), 15);
  assert.deepEqual(unlocked1.newlyUnlockedTechIds, [t1.id]);
  const lifeAfter1 = unlocked1.player.lifespan;
  const qiAfter1 = unlocked1.player.qiPurity;
  const unlocked2 = syncPerfectedTechniqueUnlocks(unlocked1.player, 16);
  assert.equal(unlocked2.newlyUnlockedTechIds.length, 0, 'Must never unlock twice');
  assert.equal(unlocked2.player.lifespan, lifeAfter1, 'Permanent lifespan bonus must not double');
  assert.equal(unlocked2.player.qiPurity, qiAfter1, 'Permanent qiPurity bonus must not double');

  // Verify active_only effect updates cleanly on equip vs unequip & breakthroughBonusPct is always finite
  let bothP = fulfillTripleLock(unlocked2.player, t2, 16);
  bothP = syncPerfectedTechniqueUnlocks(bothP, 16).player;
  const activeBoth: PlayerState = {
    ...bothP,
    activeTechniqueId: t1.id,
    secondaryTechniqueIds: [t2.id],
  };
  const aggBoth = computePerfectedCultivationAggregate(activeBoth);
  assert.ok(Number.isFinite(aggBoth.breakthroughBonusPct) && aggBoth.breakthroughBonusPct >= 0 && aggBoth.breakthroughBonusPct <= 12);

  const effStats = getEffectiveStats(activeBoth, g.world);
  assert.ok(Number.isFinite(effStats.atk) && Number.isFinite(effStats.def) && Number.isFinite(effStats.comprehension));

  const bt = getBreakthroughBreakdown(activeBoth, getUnifiedExpRequired(activeBoth.realmIndex, activeBoth.stage), effStats, g.world);
  assert.ok(Number.isFinite(bt.totalChance) && Number.isFinite(bt.clampedChance));

  const eff1 = getPerfectedTechniqueManifestation(t1)?.cultivationEffect!;
  if (eff1.scope === 'active_only') {
    const unequipped = { ...activeBoth, activeTechniqueId: 'dan_khi_quyet', secondaryTechniqueIds: [] };
    const aggOff = computePerfectedCultivationAggregate(unequipped);
    assert.ok(
      !aggOff.appliedEffects.some((e) => e.id === eff1.id),
      'active_only perfected effect must vanish when unequipped'
    );
  }
});

// ============================================================================
// SECTION II.C – REGIONAL SUPPLY CEILINGS & AUCTION INTEGRITY
// ============================================================================

test('MIR-C1: All 5 continents city shops obey dual ceilings; auctions reject bad bids & prevent double settle', () => {
  const safeShops = LOCATIONS.filter((l) => l.hasShop && l.type !== 'tong_mon');
  assert.ok(safeShops.length > 0);
  for (const loc of safeShops) {
    const maxGradeIdx = GRADE_TIER_ORDER.indexOf(getMaxShopGradeForLocation(loc));
    const maxRealm = getMaxShopRealmForLocation(loc);
    const stock = getLocationShopItems(loc, ALL_ITEMS, 50);
    for (const it of stock) {
      assert.equal(isItemSectExclusive(it), false, `Sect exclusive leaked into shop ${loc.id}: ${it.id}`);
      if (it.category === 'cong_phap') {
        const gInfo = resolveGradeInfo({
          rarity: it.rarity,
          gradeTier: it.gradeTier,
          subGrade: it.subGrade,
          minRealm: getRequiredRealmForItem(it),
          name: it.name,
        });
        assert.ok(GRADE_TIER_ORDER.indexOf(gInfo.tier) <= maxGradeIdx, `Shop ${loc.id} leaked grade ${gInfo.tier}`);
        assert.ok(getRequiredRealmForItem(it) <= maxRealm, `Shop ${loc.id} leaked over-realm manual ${it.id}`);
      }
    }
  }

  // Auction integrity: negative/NaN/self-bid/double-settle
  const base = makeGame();
  let g: GameSaveData = {
    ...base,
    version: 5,
    saveId: 'test_auc',
    label: 'Auction Test',
    savedAt: new Date().toISOString(),
    player: { ...base.player, spiritStones: 50000 },
  };
  const started = startAuctionNow(g);
  assert.equal(started.ok, true);
  g = started.save;
  const lot = g.world.auction!.lots[0];
  assert.ok(Number.isFinite(lot.startPrice) && lot.startPrice > 0);

  assert.equal(placeAuctionBid(g, lot.id, -100).ok, false);
  assert.equal(placeAuctionBid(g, lot.id, Number.NaN).ok, false);
  assert.equal(placeAuctionBid(g, lot.id, Number.POSITIVE_INFINITY).ok, false);
  assert.equal(placeAuctionBid(g, 'nonexistent_lot', 9999).ok, false);

  const okBid = placeAuctionBid(g, lot.id, lot.startPrice);
  assert.equal(okBid.ok, true);
  g = okBid.save;
  assert.equal(placeAuctionBid(g, lot.id, lot.startPrice + 500).ok, false, 'Must block self-outbid');

  // Advance auction to end & settle exactly once
  const ended = advanceAuction({ ...g.world, day: g.world.auction!.endDay }, g.player, g.npcs, g.logs, 15);
  g = { ...g, ...ended };
  const settled1 = settleAuctionNow(g);
  assert.equal(settled1.ok, true);
  const settled2 = settleAuctionNow(settled1.save);
  assert.equal(settled2.ok, false, 'Double auction settlement must be blocked');
});

// ============================================================================
// SECTION II.D – THREE SPECIAL ORGANIZATIONS, DEAD NPCs, EXPIRED INTEL & LEAVE
// ============================================================================

test('MIR-D1: Dead NPC contracts auto-expire, expired intel unbuyable, leaving org cancels dangling state', () => {
  assert.equal(SPECIAL_ORGANIZATIONS.length, 3);
  assert.equal(getSpecialOrgBranchesAtLocation('pham_nhan_thanh').length, 2); // Thiên Ảnh + Vạn Bảo

  let g = makeGame();
  g = { ...g, player: { ...g.player, realmIndex: 5, spiritStones: 50000 } };

  // Join all 3 special organizations at valid branches
  for (const org of SPECIAL_ORGANIZATIONS) {
    const res = joinSpecialOrg({ ...g, world: { ...g.world, locationId: org.branches[0].locationId } }, org.id);
    assert.equal(res.ok, true, `Join failed for ${org.id}: ${res.message}`);
    g = { ...g, ...res.ctx };
  }
  assert.equal(Object.keys(g.player.specialOrgMemberships ?? {}).length, 3);

  // Inject a contract targeting a DEAD npc + an expired intel item
  const orgState = ensureSpecialOrgWorldState(g.world, g.npcs);
  const targetNpc = g.npcs[0];
  const deadContract = {
    ...orgState.assassinationContracts[0],
    id: 'tac_dead_test',
    targetNpcId: targetNpc.id,
    targetName: targetNpc.name,
    status: 'open' as const,
    expiryDay: g.world.day + 30,
  };
  const expiredIntel = {
    ...orgState.intelCatalog[0],
    id: 'intel_expired_test',
    purchased: false,
    createdDay: 1,
    expiryDay: g.world.day - 1,
  };
  g = {
    ...g,
    npcs: g.npcs.map((n, i) => (i === 0 ? { ...n, alive: false, deathDay: g.world.day } : n)),
    world: {
      ...g.world,
      specialOrganizations: {
        ...orgState,
        assassinationContracts: [deadContract, ...orgState.assassinationContracts],
        intelCatalog: [expiredIntel, ...orgState.intelCatalog],
      },
    },
  };

  // Must refuse accepting contract for dead NPC
  const accDead = acceptAssassinationContract(g, 'tac_dead_test');
  assert.equal(accDead.ok, false, 'Must NOT allow accepting assassination contract targeting a dead NPC');

  // Must refuse buying expired intel
  const buyExpIntel = purchaseOrgIntel(g, 'intel_expired_test');
  assert.equal(buyExpIntel.ok, false, 'Must NOT allow purchasing expired intel');

  // Tick must auto-expire dead NPC open contracts & prune expired unpurchased intel
  const ticked = tickSpecialOrganizationsDay(g.player, g.world, g.npcs, g.logs);
  const afterDeadContract = ticked.world.specialOrganizations!.assassinationContracts.find((c) => c.id === 'tac_dead_test');
  assert.equal(afterDeadContract?.status, 'expired', 'Tick must auto-expire open contract when target dies');
  const afterExpIntel = ticked.world.specialOrganizations!.intelCatalog.find((i) => i.id === 'intel_expired_test');
  assert.equal(afterExpIntel, undefined, 'Tick must prune expired unpurchased intel');

  // Suspended member must be blocked from org actions
  const suspPlayer: PlayerState = {
    ...ticked.player,
    specialOrgMemberships: {
      ...ticked.player.specialOrgMemberships,
      van_bao_thuong_minh: {
        ...ticked.player.specialOrgMemberships!.van_bao_thuong_minh!,
        suspendedUntilDay: ticked.world.day + 5,
      },
      van_tri_cac: {
        ...ticked.player.specialOrgMemberships!.van_tri_cac!,
        suspendedUntilDay: ticked.world.day + 5,
      },
      thien_anh_cac: {
        ...ticked.player.specialOrgMemberships!.thien_anh_cac!,
        suspendedUntilDay: ticked.world.day + 5,
      },
    },
  };
  const validGood = ticked.world.specialOrganizations!.merchantGoods[0];
  assert.equal(buySpecialOrgGood({ ...g, player: suspPlayer, world: ticked.world }, validGood.itemId, 1).ok, false);
  const openCar = ticked.world.specialOrganizations!.caravanMissions.find((m) => m.status === 'open');
  if (openCar) {
    assert.equal(acceptCaravanMission({ ...g, player: suspPlayer, world: ticked.world }, openCar.id).ok, false);
  }
  assert.equal(hireOrgEscortOrHit({ ...g, player: suspPlayer, world: ticked.world }, 'bodyguard').ok, false);

  // Leaving Thiên Ảnh Các cancels accepted contract & preserves the other 2 orgs
  const aliveOpen = ticked.world.specialOrganizations!.assassinationContracts.find((c) => c.status === 'open');
  let leavingCtx = { ...g, player: ticked.player, world: ticked.world, npcs: ticked.npcs, logs: ticked.logs };
  if (aliveOpen) {
    const acc = acceptAssassinationContract(leavingCtx, aliveOpen.id);
    assert.equal(acc.ok, true);
    leavingCtx = { ...leavingCtx, ...acc.ctx };
  }
  const openCar2 = leavingCtx.world.specialOrganizations!.caravanMissions.find((m) => m.status === 'open');
  if (openCar2) {
    const ac = acceptCaravanMission(leavingCtx, openCar2.id);
    assert.equal(ac.ok, true);
    leavingCtx = { ...leavingCtx, ...ac.ctx };
  }

  const leaveShadow = leaveSpecialOrg(leavingCtx, 'thien_anh_cac');
  assert.equal(leaveShadow.ok, true);
  assert.equal(leaveShadow.ctx.player.specialOrgMemberships?.thien_anh_cac, undefined);
  assert.ok(leaveShadow.ctx.player.specialOrgMemberships?.van_tri_cac);
  assert.ok(leaveShadow.ctx.player.specialOrgMemberships?.van_bao_thuong_minh);
  if (aliveOpen) {
    const cAfter = leaveShadow.ctx.world.specialOrganizations!.assassinationContracts.find((c) => c.id === aliveOpen.id);
    assert.equal(cAfter?.status, 'expired', 'Leaving Thiên Ảnh Các must close accepted contracts');
  }

  const leaveMerchant = leaveSpecialOrg(leaveShadow.ctx, 'van_bao_thuong_minh');
  assert.equal(leaveMerchant.ok, true);
  if (openCar2) {
    const mAfter = leaveMerchant.ctx.world.specialOrganizations!.caravanMissions.find((m) => m.id === openCar2.id);
    assert.notEqual(mAfter?.status, 'in_transit', 'Leaving Vạn Bảo must cancel dangling player caravan mission');
  }

  // Secret guild auction requires rank >= 2
  const secAuc = openSecretGuildAuction({ ...g, player: ticked.player, world: ticked.world });
  assert.equal(secAuc.ok, false);
});

// ============================================================================
// SECTION II.E & V – MULTI-CONTINENT SECTS, DESTROYED SECT & STRESS TESTS
// ============================================================================

test('MIR-E1: Multi-continent sect cycle, leave/rejoin Đông Lâm while preserving Tây Kim & block destroyed sect', () => {
  const trueSects = SECTS.filter((s) => !s.isNonSectFaction);
  const dlSects = trueSects.filter((s) => s.continentId === 'chau_dong_lam');
  const tkSects = trueSects.filter((s) => s.continentId === 'chau_tay_kim');
  assert.ok(dlSects.length >= 2 && tkSects.length >= 1);

  let g = makeGame();
  g = {
    ...g,
    player: {
      ...g.player,
      realmIndex: 5,
      spiritStones: 30000,
      rootAptitude: { score: 95, tierLabel: 'Thượng', purityPct: 90, cultivationPotentialPct: 90, stabilityBonus: 10 },
    },
  };

  // Join Đông Lâm sect 1
  const dl1 = dlSects[0];
  const jDl1 = joinSect({ ...g, world: { ...g.world, locationId: dl1.headquartersLocationId || dl1.locationId } }, dl1.id);
  assert.equal(jDl1.ok, true);
  g = jDl1.ctx;

  // Join Tây Kim sect 1
  const tk1 = tkSects[0];
  const jTk1 = joinSect({ ...g, world: { ...g.world, locationId: tk1.headquartersLocationId || tk1.locationId } }, tk1.id);
  assert.equal(jTk1.ok, true);
  g = jTk1.ctx;

  // Switch back to Đông Lâm & leave it peacefully
  const sw1 = switchActiveContinentSect(g.player, 'chau_dong_lam');
  assert.equal(sw1.ok, true);
  g = { ...g, player: sw1.player };
  const lvDl = leaveSect(g, 'peaceful');
  assert.equal(lvDl.ok, true);
  g = lvDl.ctx;

  // Tây Kim membership must stay intact!
  const memsAfterLeave = getContinentSectMemberships(g.player);
  assert.equal(memsAfterLeave.chau_dong_lam, undefined);
  assert.equal(memsAfterLeave.chau_tay_kim?.sectId, tk1.id);
  assert.equal(g.player.sectId, tk1.id);

  // Join a DIFFERENT Đông Lâm sect
  const dl2 = dlSects[1];
  const jDl2 = joinSect({ ...g, world: { ...g.world, locationId: dl2.headquartersLocationId || dl2.locationId } }, dl2.id);
  assert.equal(jDl2.ok, true);
  g = jDl2.ctx;
  assert.equal(Object.keys(getContinentSectMemberships(g.player)).length, 2);
  assert.equal(getContinentSectMemberships(g.player).chau_dong_lam.sectId, dl2.id);
  assert.equal(getContinentSectMemberships(g.player).chau_tay_kim.sectId, tk1.id);

  // Destroyed sect must NOT be joinable!
  const bhSect = trueSects.find((s) => s.continentId === 'chau_bac_huyen')!;
  const worldDestroyed = {
    ...g.world,
    locationId: bhSect.headquartersLocationId || bhSect.locationId,
    destroyedFactionIds: [bhSect.id],
    factions: {
      ...(g.world.factions ?? {}),
      [bhSect.id]: {
        ...(g.world.factions?.[bhSect.id] ?? ({} as any)),
        id: bhSect.id,
        name: bhSect.name,
        destroyed: true,
      },
    },
  };
  const canDestroyed = canJoinSect(g.player, bhSect, worldDestroyed);
  assert.equal(canDestroyed.ok, false, 'Destroyed sect must be blocked in canJoinSect');
});

// ============================================================================
// SECTION III.6, III.8 & V – WORLD TIME, SAVE v5 LEGACY SYNC & STRESS TEST
// ============================================================================

test('MIR-S1: World Time pause/0.25x..72x, 90-day stress test, legacy v5 migration & 45x1d === 3x15d determinism', () => {
  assert.equal(CURRENT_SCHEMA_VERSION, 5);
  let g = makeGame();

  // Pause & resume + speed range 0.25x..72x
  const startedWt = startWorldTime(g, 1000);
  assert.equal(startedWt.ok, true);
  assert.equal(startedWt.ctx.world.worldTime?.running, true);
  const pausedWt = pauseWorldTime(startedWt.ctx, 2000, 'manual');
  assert.equal(pausedWt.ctx.world.worldTime?.running, false);
  const slowWt = changeWorldTimeSpeed(pausedWt.ctx, 0.25, 3000);
  assert.equal(slowWt.ctx.world.worldTime?.speedMultiplier, 0.25);
  const fastWt = changeWorldTimeSpeed(slowWt.ctx, 72, 4000);
  assert.equal(fastWt.ctx.world.worldTime?.speedMultiplier, 72);

  // Legacy v5 save with player.sectId set but MISSING sectMembershipsByContinent -> normalized cleanly!
  const legacySave = {
    ...g,
    version: 5,
    schemaVersion: 5,
    player: {
      ...g.player,
      sectId: 'thanh_van',
      sectRank: 2,
      sectContrib: 240,
      sectJoinedDay: 5,
      sectMembershipsByContinent: undefined,
      perfectedTechniques: undefined,
      specialOrgMemberships: undefined,
      dailyComprehensionBudgetDay: undefined,
      dailyComprehensionBudgetUsed: undefined,
    },
    world: {
      ...g.world,
      specialOrganizations: undefined,
      recentAuctionItemIds: undefined,
    },
  };
  assert.equal(validateSaveData(legacySave), true);
  const migrated = migrateSaveData(JSON.parse(JSON.stringify(legacySave)));
  assert.equal(migrated.version, 5);
  assert.equal(
    migrated.player.sectMembershipsByContinent?.chau_dong_lam?.sectId,
    'thanh_van',
    'Legacy v5 save migration must backfill player.sectId into sectMembershipsByContinent'
  );
  assert.equal(migrated.player.sectMembershipsByContinent?.chau_dong_lam?.rank, 2);
  assert.equal(migrated.player.sectMembershipsByContinent?.chau_dong_lam?.contrib, 240);

  // Multi-month stress simulation + repeated save/load roundtrip
  let stress = makeGame('Stress Runner');
  stress = { ...stress, player: { ...stress.player, realmIndex: 3, spiritStones: 20000 } };
  const cult = performCultivation(stress, 5);
  stress = cult.ctx;
  for (let m = 0; m < 3; m++) {
    stress = advanceTime(stress, 30, { suppressEvents: true }).ctx;
    const rt = migrateSaveData(JSON.parse(JSON.stringify({ ...stress, version: 5, schemaVersion: 5 })));
    assert.equal(rt.world.day, stress.world.day);
    assert.equal(rt.world.simRngState, stress.world.simRngState);
    assert.ok(Number.isFinite(getCultivationRatePerDay(rt.player, rt.world)));
    stress = { ...stress, player: rt.player, world: rt.world, npcs: rt.npcs };
  }
  assert.ok(stress.world.day >= 95);

  // Determinism: 45 x 1d === 3 x 15d
  let a = makeGame('DetA');
  let b = makeGame('DetB');
  for (let i = 0; i < 45; i++) a = advanceTime(a, 1, { suppressEvents: true }).ctx;
  for (let i = 0; i < 3; i++) b = advanceTime(b, 15, { suppressEvents: true }).ctx;
  assert.equal(a.world.day, b.world.day);
  assert.equal(a.world.simRngState, b.world.simRngState);
  assert.equal(
    a.world.specialOrganizations?.assassinationContracts.length,
    b.world.specialOrganizations?.assassinationContracts.length
  );
  assert.equal(
    a.world.specialOrganizations?.caravanMissions.length,
    b.world.specialOrganizations?.caravanMissions.length
  );
  assert.equal(SPECIAL_ORG_MAP.van_tri_cac.branches.length, 5);
  assert.equal(LOCATIONS.length, 223);
  assert.equal(SECTS.length, 76);
  assert.equal(NON_SECT_FACTIONS.length, 19);
  assert.equal(INITIAL_NPCS.length, 42);
});
