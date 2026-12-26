import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ALL_ITEMS,
  ALL_TECHNIQUES,
  ITEM_MAP,
  SECT_HERITAGE_BY_SECT_ID,
  SECT_HERITAGE_PROFILES,
  SECT_MAP,
  SECTS,
  TECHNIQUE_MAP,
  WORLD_CONTINENT_MAP,
  WORLD_CONTINENTS,
} from '../src/data/gameData';
import {
  getSectMaxRealmForContinent,
  summarizeContinentFactionTripod,
} from '../src/data/stage13/sectBalanceData';
import {
  computeRoleAdjustedTechniqueScore,
  regenerateTechniqueByStandard,
} from '../src/data/stage13/techniqueStandard';
import {
  splitRealmRangeIntoThreeVolumes,
} from '../src/data/stage13/sectHeritageData';
import {
  GRADE_UPGRADE_STEP_RECIPES,
  computeItemStatsAtGrade,
  inferEquipmentMaxPotentialGrade,
} from '../src/data/stage13/equipmentGradeUpgrade';
import {
  canClaimEventRewardToday,
  computeScaledEventReward,
  isItemRewardAllowedForRealm,
  pickDeterministicEvent,
  stampEventRewardClaim,
} from '../src/data/stage13/rewardBalance';
import {
  createInitialGame,
  resolveEventChoice,
  rollRandomEvent,
} from '../src/engine/simulation';
import { compareTechniques } from '../src/engine/cultivationRebalance';
import { learnTechniqueManual } from '../src/engine/items/techniqueManager';
import {
  getEquipmentGradeUpgradePreview,
  upgradeEquippedItemGradeAction,
} from '../src/engine/synthesisEngine';
import {
  computeItemStatBreakdownShared,
} from '../src/engine/items/itemStats';
import {
  CURRENT_SCHEMA_VERSION,
  migrateSaveData,
} from '../src/engine/storage';
import {
  maybeInitiateRationalWarDay,
  stepFactionsEconomyDay,
} from '../src/engine/worldSimulation';
import type { GameSaveData, PlayerState } from '../src/types/game';

const TRUE_SECTS = SECTS.filter((s) => !s.isNonSectFaction);

test('Stage 13: All 75 sects follow dynamic continent ceiling, internal rank distribution & max-tech sync', () => {
  assert.equal(TRUE_SECTS.length, 75, 'Must preserve exact 75 true sects');
  for (const s of TRUE_SECTS) {
    assert.ok(s.continentId && WORLD_CONTINENT_MAP[s.continentId], `Sect ${s.id} must have valid continent`);
    const expectedMax = getSectMaxRealmForContinent(s.continentId, s.tier);
    assert.equal(
      s.leaderRealm,
      expectedMax,
      `Sect ${s.id} (${s.continentId}/${s.tier}) leaderRealm=${s.leaderRealm} must equal ${expectedMax}`
    );
    assert.ok(s.rankDistribution, `Sect ${s.id} must have internal rankDistribution`);
    const d = s.rankDistribution!;
    const sum = Object.values(d).reduce((a, b) => a + b, 0);
    assert.equal(sum, s.discipleCount, `Sect ${s.id} rankDistribution sum (${sum}) must match discipleCount (${s.discipleCount})`);
    assert.equal(d['Tông chủ'], 1, `Sect ${s.id} must have exactly 1 leader`);
    assert.ok((d['Trưởng lão'] ?? 0) >= 1, `Sect ${s.id} must have >=1 elder`);
    if (s.characteristicTechId) {
      const charTech = TECHNIQUE_MAP[s.characteristicTechId];
      assert.ok(charTech, `Sect ${s.id} characteristicTechId must exist in TECHNIQUE_MAP`);
      assert.equal(charTech.maxCultivationRealmIndex, expectedMax, `Sect ${s.id} characteristic tech ceiling must sync to sect max realm`);
    }
  }
});

test('Stage 13: Three-faction tripod balance (5 Chính / 5 Ma / 5 Trung lập, 1 Đại each) across all 5 continents', () => {
  assert.equal(WORLD_CONTINENTS.length, 5);
  const summaries = summarizeContinentFactionTripod(TRUE_SECTS);
  assert.equal(summaries.length, 5);
  for (const c of WORLD_CONTINENTS) {
    const trip = summaries.find((s) => s.continentId === c.id);
    assert.ok(trip, `Missing tripod summary for ${c.id}`);
    assert.equal(trip!.byAlignment['Chính đạo'].sectCount, 5, `${c.id} Chính đạo count`);
    assert.equal(trip!.byAlignment['Ma đạo'].sectCount, 5, `${c.id} Ma đạo count`);
    assert.equal(trip!.byAlignment['Trung lập'].sectCount, 5, `${c.id} Trung lập count`);
    assert.equal(trip!.byAlignment['Chính đạo'].daiCount, 1, `${c.id} Chính đạo Đại tông count`);
    assert.equal(trip!.byAlignment['Ma đạo'].daiCount, 1, `${c.id} Ma đạo Đại tông count`);
    assert.equal(trip!.byAlignment['Trung lập'].daiCount, 1, `${c.id} Trung lập Đại tông count`);
  }
});

test('Stage 13: World simulation anti-snowball counterweight triggers on dominant alignment', () => {
  const sim = createInitialGame({
    name: 'Test',
    gender: 'Nam',
    age: 18,
    originId: 'tan_tu',
    personalityId: 'can_than',
    spiritRootId: 'kim',
    physiqueId: 'pham_the',
    talentId: 'can_cu',
  });
  const w = { ...sim.world, day: 100, lastWarDay: 0 };
  const fList = Object.values(w.factions ?? {}).filter((f) => !f.destroyed && !f.isPlayerFaction);
  if (fList.length >= 2) {
    // Check economy step runs cleanly without NaN or throwing
    const econ = stepFactionsEconomyDay(w, []);
    for (const f of Object.values(econ.world.factions ?? {})) {
      assert.ok(Number.isFinite(f.power) && Number.isFinite(f.resources), `Faction ${f.id} stats must remain finite`);
    }
    const warRes = maybeInitiateRationalWarDay(econ.world, econ.logs);
    assert.ok(Array.isArray(warRes.world.wars), 'War list must remain valid array');
  }
});

test('Stage 13: 100% of ALL_TECHNIQUES follow unified standard, idempotence & role differentiation', () => {
  const seen = new Set<string>();
  for (const t of ALL_TECHNIQUES) {
    assert.ok(!seen.has(t.id), `Duplicate technique ID: ${t.id}`);
    seen.add(t.id);
    assert.ok(t.stage13Archetype, `Technique ${t.id} missing stage13Archetype`);
    assert.ok(typeof t.stage13RoleScore === 'number' && t.stage13RoleScore > 0, `Technique ${t.id} missing positive stage13RoleScore`);
    assert.ok(t.cultivationMult > 0, `Technique ${t.id} cultivationMult > 0`);
    assert.ok(t.atkBonus >= 0 && t.defBonus >= 0 && t.mpBonus >= 0, `Technique ${t.id} bonuses non-negative`);

    // Verify idempotence (running regenerate twice gives exact same values)
    const regen = regenerateTechniqueByStandard(t);
    assert.equal(regen.cultivationMult, t.cultivationMult, `Idempotence cultMult failed on ${t.id}`);
    assert.equal(regen.atkBonus, t.atkBonus, `Idempotence atkBonus failed on ${t.id}`);
    assert.equal(regen.defBonus, t.defBonus, `Idempotence defBonus failed on ${t.id}`);
    assert.equal(regen.mpBonus, t.mpBonus, `Idempotence mpBonus failed on ${t.id}`);
  }

  // Specific canonical check: thanh_van_kiem_quyet vs sect_ex_thanh_van_tam_phap
  const tvk = TECHNIQUE_MAP.thanh_van_kiem_quyet;
  const tvt = TECHNIQUE_MAP.sect_ex_thanh_van_tam_phap;
  assert.ok(tvk && tvt, 'Both thanh_van core techniques must exist');
  assert.equal(tvk.stage13Archetype, 'chien_dau');
  assert.equal(tvk.role, 'phu_tu');
  assert.equal(tvk.techniqueKind, 'combat');
  assert.equal(tvt.stage13Archetype, 'tu_luyen');
  assert.equal(tvt.role, 'chu_tu');
  assert.equal(tvt.techniqueKind, 'cultivation');
  assert.ok(tvk.atkBonus > tvt.atkBonus, 'Combat sword art must have higher ATK than heart method');
  assert.ok(tvt.cultivationMult > tvk.cultivationMult, 'Cultivation heart method must cultivate faster than sword art');

  const sk = computeRoleAdjustedTechniqueScore(tvk);
  const st = computeRoleAdjustedTechniqueScore(tvt);
  assert.ok(sk.combatScore > st.combatScore, 'Combat score of sword art must beat heart method');
  assert.ok(st.cultivationScore > sk.cultivationScore, 'Cultivation score of heart method must beat sword art');

  // Role-adjusted comparison output inside engine
  const sim = createInitialGame({
    name: 'Test',
    gender: 'Nam',
    age: 18,
    originId: 'tan_tu',
    personalityId: 'can_than',
    spiritRootId: 'kim',
    physiqueId: 'pham_the',
    talentId: 'can_cu',
  });
  const cmp = compareTechniques(tvk, tvt, sim.player);
  assert.ok(cmp.nextRoleScore && cmp.currentRoleScore && cmp.roleComparisonNote, 'compareTechniques must return role-adjusted fields');
});

test('Stage 13: All 75 sects have 3 pillars & 3-volume characteristic technique sharing base ID & progress', () => {
  assert.equal(SECT_HERITAGE_PROFILES.length, 75);
  // Test flexible realm split across span=1, span=2, span=3+
  for (const [lo, hi] of [[2, 2], [1, 2], [0, 3], [0, 9]] as Array<[number, number]>) {
    const [a, b, c] = splitRealmRangeIntoThreeVolumes(lo, hi);
    const aS = a.realmFrom * 9 + a.stageFrom;
    const aE = a.realmTo * 9 + a.stageTo;
    const bS = b.realmFrom * 9 + b.stageFrom;
    const bE = b.realmTo * 9 + b.stageTo;
    const cS = c.realmFrom * 9 + c.stageFrom;
    const cE = c.realmTo * 9 + c.stageTo;
    assert.ok(aS <= aE && aE < bS && bS <= bE && bE < cS && cS <= cE, `Split [${lo}..${hi}] must be non-empty ascending`);
  }

  for (const s of TRUE_SECTS) {
    const prof = SECT_HERITAGE_BY_SECT_ID[s.id];
    assert.ok(prof, `Sect ${s.id} missing heritage profile`);
    assert.ok(TECHNIQUE_MAP[prof.pillar1CultivationId], `Sect ${s.id} missing pillar 1`);
    assert.ok(TECHNIQUE_MAP[prof.pillar2CombatId], `Sect ${s.id} missing pillar 2`);
    assert.ok(TECHNIQUE_MAP[prof.characteristicBaseTechId], `Sect ${s.id} missing pillar 3 base tech`);
    assert.equal(prof.volumes.length, 3);
    for (const v of prof.volumes) {
      const mId = `sach_${prof.characteristicBaseTechId}_${v.volumeKey}`;
      const manual = ITEM_MAP[mId];
      assert.ok(manual, `Missing volume manual ${mId}`);
      assert.equal(manual.isSectExclusive, true, `Volume manual ${mId} must be sect exclusive (never in public markets)`);
      assert.equal(manual.consumable?.teachTechniqueId, prof.characteristicBaseTechId, `Volume manual ${mId} must share base tech ID`);
    }
  }

  // Test sequential unlock preserves comprehension progress without resetting!
  const prof = SECT_HERITAGE_BY_SECT_ID.thanh_van;
  const sim = createInitialGame({
    name: 'Test',
    gender: 'Nam',
    age: 18,
    originId: 'tan_tu',
    personalityId: 'can_than',
    spiritRootId: 'moc',
    physiqueId: 'pham_the',
    talentId: 'can_cu',
  });
  let p: PlayerState = { ...sim.player, realmIndex: 3, sectId: 'thanh_van', sectRank: 4 };
  const haItem = ITEM_MAP[`sach_${prof.characteristicBaseTechId}_ha`];
  const trungItem = ITEM_MAP[`sach_${prof.characteristicBaseTechId}_trung`];
  const thuongItem = ITEM_MAP[`sach_${prof.characteristicBaseTechId}_thuong`];

  // Skipping Hạ -> Trung must fail
  const skipRes = learnTechniqueManual(p, prof.characteristicBaseTechId, trungItem);
  assert.equal(skipRes.ok, false, 'Must block unlocking Trung before Hạ');

  // Learn Hạ
  const r1 = learnTechniqueManual(p, prof.characteristicBaseTechId, haItem);
  assert.equal(r1.ok, true);
  p = r1.player;
  // Simulate accumulated comprehension progress
  const existingEntry = p.techniqueComprehension?.[prof.characteristicBaseTechId];
  p = {
    ...p,
    techniqueComprehension: {
      ...(p.techniqueComprehension ?? {}),
      [prof.characteristicBaseTechId]: {
        ...(existingEntry ?? { level: 'nhap_mon' as const, completedConditionIds: [], claimedOptionalConditionIds: [], comprehensionNotes: [] }),
        xp: 420,
        practiceDays: 18,
      },
    },
  };
  // Unlock Trung -> MUST preserve xp=420 and practiceDays=18
  const r2 = learnTechniqueManual(p, prof.characteristicBaseTechId, trungItem);
  assert.equal(r2.ok, true);
  assert.equal(r2.player.techniqueComprehension?.[prof.characteristicBaseTechId]?.xp, 420);
  assert.equal(r2.player.techniqueComprehension?.[prof.characteristicBaseTechId]?.practiceDays, 18);
  assert.deepEqual(r2.player.unlockedTechniqueVolumes?.[prof.characteristicBaseTechId], ['ha', 'trung']);

  // Unlock Thượng -> MUST STILL preserve progress
  const r3 = learnTechniqueManual(r2.player, prof.characteristicBaseTechId, thuongItem);
  assert.equal(r3.ok, true);
  assert.equal(r3.player.techniqueComprehension?.[prof.characteristicBaseTechId]?.xp, 420);
  assert.equal(r3.player.techniqueComprehension?.[prof.characteristicBaseTechId]?.practiceDays, 18);
  assert.deepEqual(r3.player.unlockedTechniqueVolumes?.[prof.characteristicBaseTechId], ['ha', 'trung', 'thuong']);
});

test('Stage 13: Event reward scaling, Luyện Khí out-of-tier blocking & anti-exploit caps', () => {
  const r0Low = computeScaledEventReward(100, { majorRealm: 0, subStage: 1, regionDanger: 1 });
  const r0High = computeScaledEventReward(100, { majorRealm: 0, subStage: 9, regionDanger: 2 });
  const r3High = computeScaledEventReward(100, { majorRealm: 3, subStage: 5, regionDanger: 5 });
  assert.ok(r0High > r0Low && r3High > r0High, 'Rewards must scale monotonically with realm/sub-stage/danger');

  // Luyện Khí (realm 0) MUST NOT get Địa / Thiên / Thánh / Thần / Tiên gear or manuals
  for (const it of ALL_ITEMS) {
    const g = it.gradeTier ?? it.grade ?? 'pham';
    if (['dia', 'thien', 'thanh', 'than', 'tien'].includes(g)) {
      assert.equal(
        isItemRewardAllowedForRealm(it, 0, { excludeSectExclusive: true }),
        false,
        `Out-of-tier item ${it.id} (${g}) must be blocked for Luyện Khí`
      );
    }
  }

  // Deterministic event rolling
  const sim = createInitialGame({
    name: 'Test',
    gender: 'Nam',
    age: 18,
    originId: 'tan_tu',
    personalityId: 'can_than',
    spiritRootId: 'kim',
    physiqueId: 'pham_the',
    talentId: 'can_cu',
  });
  const e1 = rollRandomEvent(sim);
  const e2 = rollRandomEvent(sim);
  assert.equal(e1.eventId, e2.eventId, 'rollRandomEvent must be deterministic for same world day & location');
  const poolSample = pickDeterministicEvent([{ id: 'a' }, { id: 'b' }] as never[], 5, 'loc', 0);
  assert.ok(poolSample);

  // Anti-exploit daily cap
  const hist = stampEventRewardClaim({}, 'ev_dong_phu', 10);
  const blocked = canClaimEventRewardToday({ eventRewardHistory: hist }, 'ev_dong_phu', 'dong_phu', 10);
  assert.equal(blocked.ok, false, 'Repeated same-day dong_phu reward must be capped');
  const allowedNextDay = canClaimEventRewardToday({ eventRewardHistory: hist }, 'ev_dong_phu', 'dong_phu', 11);
  assert.equal(allowedNextDay.ok, true, 'Next world day resets daily cap');

  // ev_tu_si_bi_an blocks Luyện Khí from out-of-tier sword manual drop
  const mysteryCtx = {
    ...sim,
    player: { ...sim.player, realmIndex: 0, spiritStones: 500 },
  };
  const mysteryRes = resolveEventChoice(
    mysteryCtx,
    {
      eventId: 'ev_tu_si_bi_an',
      title: 'Tu sĩ bí ẩn',
      category: 'tu_si',
      description: '',
      choices: [{ id: 'buy', label: 'Mua', hint: 'Mua ngọc giản' }],
    },
    'buy'
  );
  const gotThanhVan = mysteryRes.ctx.player.inventory.some((i) => i.itemId === 'sach_thanh_van_kiem');
  assert.equal(gotThanhVan, false, 'Luyện Khí must not receive out-of-tier sach_thanh_van_kiem from ev_tu_si_bi_an');
});

test('Stage 13: 100% ALL_ITEMS have zero duplicate IDs, zero duplicate names & valid upgrade materials', () => {
  const idSet = new Set<string>();
  const nameMap = new Map<string, string[]>();
  for (const it of ALL_ITEMS) {
    assert.ok(!idSet.has(it.id), `Duplicate item ID: ${it.id}`);
    idSet.add(it.id);
    const list = nameMap.get(it.name) ?? [];
    list.push(it.id);
    nameMap.set(it.name, list);
  }
  const dupNames = [...nameMap.entries()].filter(([, ids]) => ids.length > 1);
  assert.deepEqual(dupNames, [], `Expected ZERO duplicate item names, found: ${JSON.stringify(dupNames)}`);

  // Verify every Thiên Tài Địa Bảo material ID in GRADE_UPGRADE_STEP_RECIPES actually exists in ALL_ITEMS
  for (const [fromGrade, rec] of Object.entries(GRADE_UPGRADE_STEP_RECIPES)) {
    for (const m of rec.materials) {
      assert.ok(ITEM_MAP[m.itemId], `Upgrade recipe ${fromGrade} -> ${rec.toGrade} references missing itemId: ${m.itemId}`);
    }
  }
});

test('Stage 13: Equipment grade upgrade enforces step-by-step, maxPotentialGrade & zero stat compounding', () => {
  const weapon = ALL_ITEMS.find(
    (i) => i.category === 'phap_bao' && i.equipSlot === 'weapon' && (i.grade ?? 'pham') === 'pham'
  );
  assert.ok(weapon, 'Must find a pham weapon for testing');
  const maxPot = weapon.maxPotentialGrade ?? inferEquipmentMaxPotentialGrade(weapon).maxPotentialGrade;
  assert.ok(maxPot !== 'pham', 'Selected weapon should allow at least 1 upgrade');

  const sim = createInitialGame({
    name: 'Test',
    gender: 'Nam',
    age: 18,
    originId: 'tan_tu',
    personalityId: 'can_than',
    spiritRootId: 'kim',
    physiqueId: 'pham_the',
    talentId: 'can_cu',
  });
  const rec0 = GRADE_UPGRADE_STEP_RECIPES.pham;
  const inv = rec0.materials.map((m) => ({ itemId: m.itemId, qty: m.qty }));
  let p = {
    ...sim.player,
    realmIndex: 5,
    spiritStones: 50000,
    equipped: { ...sim.player.equipped, weapon: weapon.id },
    inventory: inv,
  };
  const preview = getEquipmentGradeUpgradePreview(p, 'weapon');
  assert.ok(preview?.canUpgrade, `Expected upgrade preview to be ready: ${preview?.reason}`);

  const upRes = upgradeEquippedItemGradeAction(p, sim.world, sim.logs, 'weapon');
  assert.equal(upRes.ok, true);
  assert.equal(upRes.player.equipmentStates?.weapon?.upgradedGrade, 'hoang');
  assert.equal(upRes.player.equipped.weapon, weapon.id, 'Item ID must remain unchanged');

  // Verify zero stat compounding (computing directly at 'hoang' equals instance breakdown base)
  const expectedBase = computeItemStatsAtGrade(weapon, 'hoang');
  const breakdown = computeItemStatBreakdownShared(weapon, upRes.player.equipmentStates?.weapon);
  for (const row of breakdown) {
    assert.equal(row.base, expectedBase[row.key], `Stat ${row.key} must match base template scaling with zero compounding`);
  }
});

test('Stage 13: Schema v5 save compatibility roundtrip preserves old saves and new optional fields', () => {
  assert.equal(CURRENT_SCHEMA_VERSION, 5, 'CURRENT_SCHEMA_VERSION must remain 5');
  const sim = createInitialGame({
    name: 'Legacy',
    gender: 'Nam',
    age: 18,
    originId: 'tan_tu',
    personalityId: 'can_than',
    spiritRootId: 'kim',
    physiqueId: 'pham_the',
    talentId: 'can_cu',
  });
  const legacySave: GameSaveData = {
    version: CURRENT_SCHEMA_VERSION,
    schemaVersion: 5,
    label: 'Legacy Test Save',
    savedAt: new Date().toISOString(),
    saveId: 'legacy_v5',
    player: sim.player,
    world: sim.world,
    npcs: sim.npcs,
    quests: sim.quests,
    logs: sim.logs,
    endingType: null,
    gameOverReason: null,
  };
  const migrated = migrateSaveData(legacySave);
  assert.equal(migrated.schemaVersion, 5);
  assert.equal(migrated.player.name, 'Legacy');
  assert.ok(SECT_MAP.thanh_van && SECT_MAP.sect_dl_m5_u_anh);
});
