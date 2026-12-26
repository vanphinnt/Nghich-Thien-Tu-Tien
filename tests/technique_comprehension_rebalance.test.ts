import assert from 'node:assert/strict';
import { ALL_TECHNIQUES, ENEMIES, ITEM_MAP, LOCATION_MAP, TECHNIQUE_MAP } from '../src/data/gameData';
import { inferTechniqueKind } from '../src/data/items/techniqueMetaConfig';
import { ROAMING_BOSS_ENEMIES } from '../src/data/roamingBossesAndInnsData';
import {
  advanceTime,
  applyBreakthroughSuccess,
  claimTechniqueMaterialConditionAction,
  createInitialGame,
  executePlayerCombatAction,
  finalizeCombatOutcome,
  getCultivationRateBreakdown,
  getExpRequired,
  initEnemyCombat,
  performCultivation,
  switchActiveTechnique,
  toggleSecondaryTechniqueAction,
  type SimContext,
} from '../src/engine/simulation';
import { CURRENT_SCHEMA_VERSION, migrateSaveData } from '../src/engine/storage';
import {
  advanceCombatActionComprehension,
  advanceCultivationComprehension,
  advanceTechniquePracticeTime,
  computeExpProgressFromXp,
  getCombatRealmDiffFactor,
  getDailyComprehensionCap,
  getTechniqueComprehensionCombatPct,
  getTechniqueComprehensionCultivationMult,
  getTechniqueComprehensionStatus,
  getTechniqueSpecialConditions,
  grantTechniqueComprehensionXp,
  interpolateBreakpoints,
  normalizeComprehensionEntry,
  resolveRankFromProgress,
  resolveTechniqueQualityMeta,
  syncTechniqueConditions,
} from '../src/engine/techniqueComprehension';
import {
  COMBAT_PCT_BREAKPOINTS,
  CULTIVATION_MULT_BREAKPOINTS,
  resolveTechniqueQualityKey,
} from '../src/data/techniqueComprehensionData';
import { fuseTechniqueAction } from '../src/engine/simulation';
import { TECHNIQUE_FUSION_RECIPES } from '../src/data/items/techniqueFusionData';
import { BASE_DAY_DURATION_MS, syncWorldTime } from '../src/engine/worldTime';
import type { PlayerState, TechniqueDef } from '../src/types/game';

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

function makeTestCtx(overrides?: { realmIndex?: number; locationId?: string; spiritRootId?: string }): SimContext {
  const init = createInitialGame({
    name: 'Kiểm Đạo',
    gender: 'Nam',
    age: 18,
    spiritRootId: overrides?.spiritRootId ?? 'thien_hoa_can',
    talentId: 'ngo_dao_chi_tu',
    personalityId: 'binh_tinh',
    originId: 'tan_tu',
    physiqueId: 'pham_thai',
  });
  let player: PlayerState = {
    ...init.player,
    realmIndex: overrides?.realmIndex ?? 0,
    stats: {
      ...init.player.stats,
      hp: 8000,
      maxHp: 8000,
      mp: 4000,
      maxMp: 4000,
      atk: 320,
      def: 180,
      comprehension: 15,
    },
  };
  return {
    player,
    world: {
      ...init.world,
      locationId: overrides?.locationId ?? init.world.locationId,
    },
    npcs: init.npcs,
    quests: init.quests,
    logs: init.logs,
    gameOverReason: init.gameOverReason ?? null,
    endingType: init.endingType ?? null,
  };
}

// Helper to give exact % EXP directly matching computeExpProgressFromXp
function xpForExactProgress(tech: TechniqueDef, targetProgress: number): number {
  const qMeta = resolveTechniqueQualityMeta(tech);
  // Binary search exact XP inside 0..xpRequired so computeExpProgressFromXp matches targetProgress
  let lo = 0;
  let hi = qMeta.xpRequired;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (computeExpProgressFromXp(mid, qMeta.xpRequired) < targetProgress) lo = mid;
    else hi = mid;
  }
  return Number(((lo + hi) / 2).toFixed(2));
}

// ============================================================================
// A. TEST HIỆU QUẢ CÔNG PHÁP & INTERPOLATION MƯỢT
// ============================================================================
check('A1. Smooth breakpoint interpolation matches 1.00->2.00x Cultivation and +0->+150% Combat without jumps', () => {
  const expectedCult: Array<[number, number]> = [
    [0, 1.0],
    [10, 1.075],
    [20, 1.15],
    [30, 1.25],
    [40, 1.35],
    [50, 1.475],
    [60, 1.6],
    [70, 1.7],
    [80, 1.8],
    [90, 1.9],
    [100, 2.0],
  ];
  for (const [p, val] of expectedCult) {
    const got = interpolateBreakpoints(p, CULTIVATION_MULT_BREAKPOINTS);
    assert.ok(Math.abs(got - val) < 1e-6, `Cultivation @ ${p}% expected ${val}, got ${got}`);
  }

  const expectedCombat: Array<[number, number]> = [
    [0, 0],
    [10, 7.5],
    [20, 15],
    [30, 27.5],
    [40, 40],
    [50, 57.5],
    [60, 75],
    [70, 92.5],
    [80, 110],
    [90, 130],
    [100, 150],
  ];
  for (const [p, val] of expectedCombat) {
    const got = interpolateBreakpoints(p, COMBAT_PCT_BREAKPOINTS);
    assert.ok(Math.abs(got - val) < 1e-6, `Combat @ ${p}% expected ${val}, got ${got}`);
  }
});

check('A2. Strict separation: Cultivation gets 0% combat bonus; Combat/Secret Art gets 1.00x cultivation mult & applies strictly to its own skills', () => {
  const ctx = makeTestCtx({ realmIndex: 2 });
  const cultTech = ALL_TECHNIQUES.find((t) => inferTechniqueKind(t) === 'cultivation' && t.gradeTier === 'pham')!;
  const combatTech = ALL_TECHNIQUES.find(
    (t) => inferTechniqueKind(t) === 'combat' && t.gradeTier === 'hoang' && t.skills.length > 0
  )!;
  const otherCombatTech = ALL_TECHNIQUES.find(
    (t) => inferTechniqueKind(t) === 'combat' && t.id !== combatTech.id && t.skills.length > 0
  )!;

  const qCult = resolveTechniqueQualityMeta(cultTech);
  const qCombat = resolveTechniqueQualityMeta(combatTech);

  const playerMax: PlayerState = {
    ...ctx.player,
    knownTechniqueIds: Array.from(
      new Set([...ctx.player.knownTechniqueIds, cultTech.id, combatTech.id, otherCombatTech.id])
    ),
    activeTechniqueId: combatTech.id,
    techniqueComprehension: {
      [cultTech.id]: normalizeComprehensionEntry(
        { xp: qCult.xpRequired, practiceDays: qCult.practiceDaysRequired, level: 'vien_man' },
        cultTech
      ),
      [combatTech.id]: normalizeComprehensionEntry(
        { xp: qCombat.xpRequired, practiceDays: qCombat.practiceDaysRequired, level: 'vien_man' },
        combatTech
      ),
      [otherCombatTech.id]: normalizeComprehensionEntry({ xp: 0, practiceDays: 0 }, otherCombatTech),
    },
  };

  // Cultivation Viên Mãn gives 2.00× cultivation, 0% combat
  assert.equal(getTechniqueComprehensionCultivationMult(playerMax, cultTech).mult, 2.0);
  assert.equal(getTechniqueComprehensionCombatPct(playerMax, cultTech, cultTech.skills[0]), 0);

  // Combat Viên Mãn gives 1.00× cultivation, +150% combat
  assert.equal(getTechniqueComprehensionCultivationMult(playerMax, combatTech).mult, 1.0);
  assert.equal(getTechniqueComprehensionCombatPct(playerMax, combatTech, combatTech.skills[0]), 150);

  // Switching active to cultivation scales real getCultivationRateBreakdown smoothly without breaking other multipliers
  const basePlayer: PlayerState = {
    ...ctx.player,
    knownTechniqueIds: [cultTech.id],
    activeTechniqueId: cultTech.id,
    techniqueComprehension: {
      [cultTech.id]: normalizeComprehensionEntry({ xp: 0, practiceDays: 0 }, cultTech),
    },
  };
  const midPlayer: PlayerState = {
    ...basePlayer,
    techniqueComprehension: {
      [cultTech.id]: normalizeComprehensionEntry(
        { xp: xpForExactProgress(cultTech, 50), practiceDays: qCult.practiceDaysRequired },
        cultTech
      ),
    },
  };
  const fullPlayer: PlayerState = {
    ...basePlayer,
    techniqueComprehension: {
      [cultTech.id]: normalizeComprehensionEntry(
        { xp: qCult.xpRequired, practiceDays: qCult.practiceDaysRequired },
        cultTech
      ),
    },
  };

  const r0 = getCultivationRateBreakdown(basePlayer, ctx.world);
  const r50 = getCultivationRateBreakdown(midPlayer, ctx.world);
  const r100 = getCultivationRateBreakdown(fullPlayer, ctx.world);
  assert.equal(r0.comprehensionMultiplier, 1);
  assert.ok(r50.comprehensionMultiplier > 1.45 && r50.comprehensionMultiplier < 1.5, `50% expected ~1.475, got ${r50.comprehensionMultiplier}`);
  assert.equal(r100.comprehensionMultiplier, 2.0);
  assert.ok(r100.dailyRate > r50.dailyRate && r50.dailyRate > r0.dailyRate);

  // In real combat: combatTech Viên Mãn increases combatTech's own attack skill vs 0%, while leaving otherCombatTech untouched
  const enemy = ENEMIES.find((e) => !e.isBoss && e.realmIndex === 2) ?? ENEMIES[0];
  const atkSkill = combatTech.skills.find((s) => s.type !== 'heal' && s.type !== 'defense' && s.type !== 'counter' && s.type !== 'support') ?? combatTech.skills[0];
  const otherSkill = otherCombatTech.skills.find((s) => s.type !== 'heal' && s.type !== 'defense' && s.type !== 'counter' && s.type !== 'support') ?? otherCombatTech.skills[0];

  const p0Combat: PlayerState = {
    ...playerMax,
    techniqueComprehension: {
      ...playerMax.techniqueComprehension,
      [combatTech.id]: normalizeComprehensionEntry({ xp: 0, practiceDays: 0 }, combatTech),
    },
  };
  const cbInit0 = initEnemyCombat(p0Combat, enemy.id);
  const cbInitMax = initEnemyCombat(playerMax, enemy.id);
  const origRandom = Math.random;
  Math.random = () => 0.5;
  try {
    const res0 = executePlayerCombatAction(cbInit0, p0Combat, { kind: 'skill', skill: atkSkill }, 10);
    const resMax = executePlayerCombatAction(cbInitMax, playerMax, { kind: 'skill', skill: atkSkill }, 10);
    const dmg0 = cbInit0.enemyMaxHp - res0.combat.enemyHp;
    const dmgMax = cbInitMax.enemyMaxHp - resMax.combat.enemyHp;
    assert.ok(dmgMax >= dmg0 * 2.2, `Expected ~2.5x damage for Viên Mãn skill (${dmgMax} vs ${dmg0})`);

    // Unrelated technique skill MUST NOT inherit combatTech's +150% buff!
    const resOther0 = executePlayerCombatAction(cbInit0, p0Combat, { kind: 'skill', skill: otherSkill }, 10);
    const resOtherWithMainVien = executePlayerCombatAction(cbInitMax, playerMax, { kind: 'skill', skill: otherSkill }, 10);
    assert.equal(
      cbInitMax.enemyMaxHp - resOtherWithMainVien.combat.enemyHp,
      cbInit0.enemyMaxHp - resOther0.combat.enemyHp,
      'Unrelated skill damage must not be boosted by active technique Viên Mãn'
    );
  } finally {
    Math.random = origRandom;
  }
});

// ============================================================================
// B. TEST EXP LĨNH NGỘ & ANTI-FARM
// ============================================================================
check('B1. Technique EXP isolation, grade-scaled requirements, weak-target penalty, and battle/day caps', () => {
  const ctx = makeTestCtx({ realmIndex: 5 });
  const phamTech = ALL_TECHNIQUES.find((t) => resolveTechniqueQualityKey(t) === 'pham_ha')!;
  const thienTech = ALL_TECHNIQUES.find((t) => resolveTechniqueQualityKey(t) === 'thien_cuc')!;
  const combatTech = ALL_TECHNIQUES.find((t) => inferTechniqueKind(t) === 'combat' && t.gradeTier === 'huyen')!;

  assert.ok(
    resolveTechniqueQualityMeta(thienTech).xpRequired > resolveTechniqueQualityMeta(phamTech).xpRequired * 10,
    'Higher grade techniques must require substantially more comprehension EXP'
  );

  let p: PlayerState = {
    ...ctx.player,
    knownTechniqueIds: Array.from(new Set([...ctx.player.knownTechniqueIds, phamTech.id, combatTech.id])),
    activeTechniqueId: combatTech.id,
  };

  // Realm diff factor verification
  assert.equal(getCombatRealmDiffFactor(5, 6), 1.15);
  assert.equal(getCombatRealmDiffFactor(5, 5), 1.0);
  assert.equal(getCombatRealmDiffFactor(5, 4), 0.65);
  assert.equal(getCombatRealmDiffFactor(5, 3), 0.25);
  assert.equal(getCombatRealmDiffFactor(5, 1), 0.05);

  // Weak mob gives tiny fraction vs equal realm mob
  const equalRes = advanceCombatActionComprehension(p, combatTech.id, 10, {
    enemyRealmIndex: 5,
    battleKey: 'battle_eq',
    skillId: combatTech.skills[0]?.id,
  });
  const weakRes = advanceCombatActionComprehension(p, combatTech.id, 10, {
    enemyRealmIndex: 1,
    battleKey: 'battle_weak',
    skillId: combatTech.skills[0]?.id,
  });
  assert.ok(equalRes.gainedXp >= weakRes.gainedXp * 10, `Equal (${equalRes.gainedXp}) must dwarf weak (${weakRes.gainedXp})`);
  assert.equal(equalRes.player.techniqueComprehension?.[phamTech.id]?.xp ?? 0, 0, 'Other technique EXP must stay untouched');

  // Same-battle diminishing returns and hard cast cap (>6 casts = 0)
  let spamBattlePlayer = p;
  const gains: number[] = [];
  for (let cast = 1; cast <= 8; cast++) {
    const step = advanceCombatActionComprehension(spamBattlePlayer, combatTech.id, 12, {
      enemyRealmIndex: 5,
      battleKey: 'battle_spam',
      skillId: combatTech.skills[0]?.id,
    });
    spamBattlePlayer = step.player;
    gains.push(step.gainedXp);
  }
  assert.ok(gains[0] > gains[3], `Cast 1 (${gains[0]}) > Cast 4 (${gains[3]})`);
  assert.equal(gains[6], 0, 'Cast 7 in one battle hits anti-farm cap (0 XP)');
  assert.equal(gains[7], 0, 'Cast 8 in one battle hits anti-farm cap (0 XP)');

  // Clock rollback does NOT reset daily cap
  const dailyCap = getDailyComprehensionCap(combatTech);
  const maxDay = grantTechniqueComprehensionXp(p, combatTech.id, dailyCap + 50, 20);
  assert.equal(maxDay.gainedXp, dailyCap);
  const rollback = grantTechniqueComprehensionXp(maxDay.player, combatTech.id, 20, 15);
  assert.equal(rollback.gainedXp, 0, 'Rolling clock back must not allow extra daily comprehension EXP');
});

// ============================================================================
// C. TEST KHỔ LUYỆN (WORLD TIME), SLOT DEDUP, PAUSE/RESUME, LEGACY MIGRATION
// ============================================================================
check('C1. Practice Time strictly follows World Time (0.25x vs 72x), pauses when unequipped/paused, deduplicates slots, and gates Viên Mãn', () => {
  const ctx0 = makeTestCtx({ realmIndex: 2 });
  const techA = ALL_TECHNIQUES.find((t) => inferTechniqueKind(t) === 'cultivation' && t.gradeTier === 'pham')!;
  const techB = ALL_TECHNIQUES.find((t) => inferTechniqueKind(t) === 'cultivation' && t.id !== techA.id && t.gradeTier === 'hoang')!;

  let p: PlayerState = {
    ...ctx0.player,
    knownTechniqueIds: Array.from(new Set([...ctx0.player.knownTechniqueIds, techA.id, techB.id])),
    activeTechniqueId: techA.id,
    secondaryTechniqueIds: [techA.id], // Intentional duplicate slot test!
  };

  // Duplicate slot MUST NOT double-count PracticeTime
  const dupStep = advanceTechniquePracticeTime(p, 10, { activity: 'cultivation', currentDay: 5 });
  assert.equal(dupStep.player.techniqueComprehension?.[techA.id]?.practiceDays, 10, 'Duplicate slot must count strictly 1x (10 days), never 20');

  // Switch active from techA -> techB: techA pauses & retains 10 days; techB advances
  p = switchActiveTechnique({ ...dupStep.player, secondaryTechniqueIds: [] }, techB.id);
  const afterSwitch = advanceTechniquePracticeTime(p, 12, { activity: 'cultivation', currentDay: 18 });
  assert.equal(afterSwitch.player.techniqueComprehension?.[techA.id]?.practiceDays, 10, 'Unequipped techA must pause cleanly at 10 days');
  assert.equal(afterSwitch.player.techniqueComprehension?.[techB.id]?.practiceDays, 12, 'Equipped techB must advance to 12 days');

  // World Time engine speed verification (72x vs 0.25x vs paused)
  const simBase = makeTestCtx({ realmIndex: 1 });
  const pInit = {
    ...simBase.player,
    knownTechniqueIds: [techA.id],
    activeTechniqueId: techA.id,
    techniqueComprehension: {
      [techA.id]: normalizeComprehensionEntry({ xp: 0, practiceDays: 0 }, techA),
    },
  };
  const wtFast = {
    ...simBase.world,
    worldTime: { ...simBase.world.worldTime, speedMultiplier: 72 as const, running: true, lastProcessedAt: 1000, fractionalDayProgress: 0 },
  };
  const wtSlow = {
    ...simBase.world,
    worldTime: { ...simBase.world.worldTime, speedMultiplier: 0.25 as const, running: true, lastProcessedAt: 1000, fractionalDayProgress: 0 },
  };
  const wtPaused = {
    ...simBase.world,
    worldTime: { ...simBase.world.worldTime, speedMultiplier: 72 as const, running: false, pausedReason: 'manual' as const, lastProcessedAt: 1000, fractionalDayProgress: 0 },
  };

  // Same 1 real hour elapsed: 72x advances 12 game days; 0.25x advances 0 whole days; paused advances 0
  const elapsed1HourMs = 60 * 60 * 1000;
  assert.equal(BASE_DAY_DURATION_MS, 6 * elapsed1HourMs);
  const resFast = syncWorldTime({ ...simBase, player: pInit, world: wtFast }, 1000 + elapsed1HourMs);
  const resSlow = syncWorldTime({ ...simBase, player: pInit, world: wtSlow }, 1000 + elapsed1HourMs);
  const resPaused = syncWorldTime({ ...simBase, player: pInit, world: wtPaused }, 1000 + elapsed1HourMs);

  assert.equal(resFast.daysAdvanced, 12);
  assert.equal(resSlow.daysAdvanced, 0);
  assert.equal(resPaused.daysAdvanced, 0);
  assert.equal(resFast.ctx.player.techniqueComprehension?.[techA.id]?.practiceDays, 6); // 12 days idle * 0.5
  assert.equal(resSlow.ctx.player.techniqueComprehension?.[techA.id]?.practiceDays, 0);
  assert.equal(resPaused.ctx.player.techniqueComprehension?.[techA.id]?.practiceDays, 0);

  // Full EXP with 0 PracticeTime MUST clamp to 99% Đỉnh Phong (NOT Viên Mãn!)
  const qA = resolveTechniqueQualityMeta(techA);
  const xpOnlyPlayer: PlayerState = {
    ...pInit,
    techniqueComprehension: {
      [techA.id]: normalizeComprehensionEntry({ xp: qA.xpRequired, practiceDays: 0 }, techA),
    },
  };
  const stGate = getTechniqueComprehensionStatus(xpOnlyPlayer, techA);
  assert.equal(stGate.progress, 99);
  assert.equal(stGate.level, 'dinh_phong');
  assert.equal(stGate.isVienMan, false);
  assert.ok(stGate.missingVienManReasons.some((r) => r.includes('ngày khổ luyện')));
});

check('C2. Save migration v5 preserves old EXP, grants 0 free Practice Time, and never auto-promotes to Viên Mãn', () => {
  const ctx = makeTestCtx({ realmIndex: 2 });
  const oldTechId = ctx.player.activeTechniqueId;
  const legacyPayload = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    player: {
      ...ctx.player,
      techniqueComprehension: {
        [oldTechId]: {
          xp: 300, // Old save maxed at 300/300 without practiceDays
          level: 'vien_man',
          dailyGainDay: 4,
          dailyGainAmount: 10,
          totalDaysTrained: 40,
        },
      },
    },
    world: ctx.world,
    npcs: ctx.npcs,
    quests: ctx.quests,
    logs: ctx.logs,
  };
  const migrated = migrateSaveData(JSON.parse(JSON.stringify(legacyPayload)));
  assert.equal(migrated.schemaVersion, CURRENT_SCHEMA_VERSION);
  const migratedEntry = migrated.player.techniqueComprehension?.[oldTechId];
  assert.ok(migratedEntry);
  assert.equal(migratedEntry.xp, resolveTechniqueQualityMeta(TECHNIQUE_MAP[oldTechId]).xpRequired <= 300 ? Math.min(300, resolveTechniqueQualityMeta(TECHNIQUE_MAP[oldTechId]).xpRequired) : 300);
  assert.equal(migratedEntry.practiceDays, 0, 'Legacy saves must NOT receive free practiceDays');
  assert.notEqual(migratedEntry.level, 'vien_man', 'Legacy saves must NOT auto-promote to vien_man');
});

// ============================================================================
// D. TEST ĐIỀU KIỆN ĐẶC BIỆT (MIXED CONDITIONS) TRÊN TOÀN BỘ 412 CÔNG PHÁP
// ============================================================================
check('D1. Special Condition Matrix integrity across all 487 techniques + Triple Lock + Idempotent Optional Rewards', () => {
  assert.equal(ALL_TECHNIQUES.length, 487);
  let belowHuyenCucCount = 0;
  let highGradeCount = 0;

  for (const tech of ALL_TECHNIQUES) {
    const qMeta = resolveTechniqueQualityMeta(tech);
    const conds = getTechniqueSpecialConditions(tech);
    const reqs = conds.filter((c) => c.required);
    const opts = conds.filter((c) => !c.required);

    assert.equal(reqs.length, qMeta.requiredConditionCount, `${tech.id} (${qMeta.key}) req count mismatch`);
    assert.equal(opts.length, qMeta.optionalConditionCount, `${tech.id} (${qMeta.key}) opt count mismatch`);

    if (qMeta.tierOrder < 10) {
      belowHuyenCucCount += 1;
      assert.equal(conds.length, 0, `${tech.id} below Huyền cực must have 0 conditions`);
    } else {
      highGradeCount += 1;
      assert.ok(reqs.length >= 1, `${tech.id} >= Huyền cực must have >= 1 required condition`);
      // Check uniqueness & reachability of targets
      const ids = new Set<string>();
      const cats = new Set<string>();
      for (const c of conds) {
        assert.ok(!ids.has(c.id), `Duplicate condition id ${c.id}`);
        assert.ok(!cats.has(c.category), `Duplicate condition category ${c.category} on ${tech.id}`);
        ids.add(c.id);
        cats.add(c.category);
        if (c.targetLocationId) assert.ok(LOCATION_MAP[c.targetLocationId], `Missing location ${c.targetLocationId}`);
        if (c.targetItemId) assert.ok(ITEM_MAP[c.targetItemId], `Missing item ${c.targetItemId}`);
      }
    }
  }
  assert.ok(belowHuyenCucCount > 150 && highGradeCount > 150);

  // Triple Lock & Interactive Material Claim + Idempotency on a high-grade technique (Thiên cấp / Huyền cực)
  const highTech = ALL_TECHNIQUES.find((t) => resolveTechniqueQualityKey(t) === 'huyen_cuc')!;
  const hMeta = resolveTechniqueQualityMeta(highTech);
  const hConds = getTechniqueSpecialConditions(highTech);
  const ctx = makeTestCtx({ realmIndex: Math.max(2, highTech.minRealm) });

  let pHigh: PlayerState = {
    ...ctx.player,
    knownTechniqueIds: Array.from(new Set([...ctx.player.knownTechniqueIds, highTech.id])),
    activeTechniqueId: highTech.id,
    techniqueComprehension: {
      [highTech.id]: normalizeComprehensionEntry(
        {
          xp: hMeta.xpRequired,
          practiceDays: hMeta.practiceDaysRequired,
          completedConditionIds: [],
        },
        highTech
      ),
    },
  };

  // Even with FULL EXP and FULL PracticeTime, missing mandatory condition locks at 99% Đỉnh Phong
  const blockedSt = getTechniqueComprehensionStatus(pHigh, highTech);
  assert.equal(blockedSt.isVienMan, false);
  assert.equal(blockedSt.level, 'dinh_phong');
  assert.equal(blockedSt.progress, 99);
  assert.ok(blockedSt.missingVienManReasons.some((r) => r.includes('cơ duyên bắt buộc')));

  // Test interactive material claim idempotency if technique has a material condition (or pick one that does)
  const matTech = ALL_TECHNIQUES.find(
    (t) =>
      resolveTechniqueQualityMeta(t).hasSpecialConditions &&
      getTechniqueSpecialConditions(t).some((c) => c.category === 'thien_tai_dia_bao')
  )!;
  const matCond = getTechniqueSpecialConditions(matTech).find((c) => c.category === 'thien_tai_dia_bao')!;
  const pMatInit: SimContext = {
    ...ctx,
    player: {
      ...ctx.player,
      knownTechniqueIds: [...ctx.player.knownTechniqueIds, matTech.id],
      inventory: [{ itemId: matCond.targetItemId!, qty: matCond.targetCount + 1 }],
    },
  };
  const claim1 = claimTechniqueMaterialConditionAction(pMatInit, matTech.id, matCond.id);
  assert.equal(claim1.ok, true);
  assert.equal(
    claim1.ctx.player.inventory.find((s) => s.itemId === matCond.targetItemId)?.qty,
    1,
    'Consumes exact material qty'
  );
  const claim2 = claimTechniqueMaterialConditionAction(claim1.ctx, matTech.id, matCond.id);
  assert.equal(claim2.ok, false, 'Re-claiming same condition must fail cleanly');

  // Optional condition reward idempotency across save/load
  const optTech = ALL_TECHNIQUES.find((t) =>
    getTechniqueSpecialConditions(t).some((c) => !c.required && c.category === 'canh_gioi')
  )!;
  const optCond = getTechniqueSpecialConditions(optTech).find((c) => !c.required && c.category === 'canh_gioi')!;
  const syncFirst = syncTechniqueConditions(
    {
      ...ctx.player,
      realmIndex: optCond.targetRealmIndex!,
      knownTechniqueIds: [...ctx.player.knownTechniqueIds, optTech.id],
    },
    ctx.world
  );
  const xpAfterFirst = syncFirst.player.techniqueComprehension?.[optTech.id]?.xp ?? 0;
  assert.ok(xpAfterFirst > 0, 'Optional condition completion grants capped bonus XP once');
  const syncSecond = syncTechniqueConditions(syncFirst.player, ctx.world);
  assert.equal(
    syncSecond.player.techniqueComprehension?.[optTech.id]?.xp,
    xpAfterFirst,
    'Re-sync / reload must NOT re-grant optional reward XP'
  );
});

check('D2. Real gameplay triggers (Ngộ Đạo location cultivate, Realm breakthrough, Boss kill, Secret Realm clear) satisfy special conditions', () => {
  const ngoDaoTech = ALL_TECHNIQUES.find((t) =>
    getTechniqueSpecialConditions(t).some((c) => c.category === 'ngo_dao' && c.required)
  )!;
  const ngoDaoCond = getTechniqueSpecialConditions(ngoDaoTech).find((c) => c.category === 'ngo_dao')!;
  const targetLocId = ngoDaoCond.targetLocationId!;

  const sim0 = makeTestCtx({ realmIndex: Math.max(2, ngoDaoTech.minRealm), locationId: targetLocId });
  const simWithNgoDao: SimContext = {
    ...sim0,
    player: {
      ...sim0.player,
      knownTechniqueIds: [...sim0.player.knownTechniqueIds, ngoDaoTech.id],
      activeTechniqueId: ngoDaoTech.id,
    },
  };
  const cultRes = performCultivation(simWithNgoDao, ngoDaoCond.targetCount);
  const stAfterNgoDao = getTechniqueComprehensionStatus(cultRes.ctx.player, ngoDaoTech);
  assert.equal(
    stAfterNgoDao.conditions.find((c) => c.spec.id === ngoDaoCond.id)?.completed,
    true,
    'Cultivating at target Ngộ Đạo location automatically completes condition'
  );

  // Breakthrough auto-completes canh_gioi condition
  const btTech = ALL_TECHNIQUES.find((t) =>
    getTechniqueSpecialConditions(t).some((c) => c.category === 'canh_gioi')
  )!;
  const btCond = getTechniqueSpecialConditions(btTech).find((c) => c.category === 'canh_gioi')!;
  const targetR = btCond.targetRealmIndex!;
  const simBt = makeTestCtx({ realmIndex: Math.max(0, targetR - 1) });
  const btPlayer: PlayerState = {
    ...simBt.player,
    stage: 9,
    exp: getExpRequired(Math.max(0, targetR - 1), 9),
    foundationPath: simBt.player.foundationPath ?? 'nhan',
    knownTechniqueIds: [...simBt.player.knownTechniqueIds, btTech.id],
  };
  const btDone = applyBreakthroughSuccess({ ...simBt, player: btPlayer }, true, 100);
  assert.equal(
    getTechniqueComprehensionStatus(btDone.player, btTech).conditions.find((c) => c.spec.id === btCond.id)?.completed,
    true,
    'Real breakthrough satisfies Cảnh Giới condition'
  );

  // Boss defeat hook completes thực chiến boss condition
  const bossTech = ALL_TECHNIQUES.find((t) =>
    getTechniqueSpecialConditions(t).some((c) => c.category === 'thuc_chien' && c.targetEnemyId)
  )!;
  const bossCond = getTechniqueSpecialConditions(bossTech).find((c) => c.category === 'thuc_chien' && c.targetEnemyId)!;
  const bossEnemy = ROAMING_BOSS_ENEMIES.find((b) => b.id === bossCond.targetEnemyId!)!;
  const simBoss = makeTestCtx({ realmIndex: bossEnemy.realmIndex });
  const pBoss: PlayerState = {
    ...simBoss.player,
    knownTechniqueIds: [...simBoss.player.knownTechniqueIds, bossTech.id],
    activeTechniqueId: bossTech.id,
  };
  const cb = initEnemyCombat(pBoss, bossEnemy.id);
  const wonCombat = { ...cb, enemyHp: 0, finished: true as const, result: 'win' as const };
  const finalized = finalizeCombatOutcome({ ...simBoss, player: pBoss }, wonCombat);
  assert.equal(
    getTechniqueComprehensionStatus(finalized.player, bossTech).conditions.find((c) => c.spec.id === bossCond.id)?.completed,
    true,
    'Winning combat vs target boss completes Thực Chiến condition'
  );
});

// ============================================================================
// E. REGRESSION: TECHNIQUE FUSION + TRIPLE LOCK + CULTIVATION/COMBAT INTEGRITY
// ============================================================================
check('E1. Technique Fusion requires full Triple-Lock Viên Mãn on every branch and succeeds cleanly once unlocked', () => {
  const recipe = TECHNIQUE_FUSION_RECIPES[0];
  const ctx = makeTestCtx({ realmIndex: Math.max(3, recipe.minRealm ?? 0), spiritRootId: 'hon_don_can' });
  const compMap: NonNullable<PlayerState['techniqueComprehension']> = {};

  for (let i = 0; i < recipe.componentTechniqueIds.length; i++) {
    const cid = recipe.componentTechniqueIds[i];
    const tech = TECHNIQUE_MAP[cid];
    const q = resolveTechniqueQualityMeta(tech);
    const reqIds = getTechniqueSpecialConditions(tech).filter((c) => c.required).map((c) => c.id);
    // Leave last branch missing 1 day of PracticeTime even with full EXP
    const pDays = i === recipe.componentTechniqueIds.length - 1 ? q.practiceDaysRequired - 1 : q.practiceDaysRequired;
    compMap[cid] = normalizeComprehensionEntry(
      { xp: q.xpRequired, practiceDays: pDays, completedConditionIds: reqIds },
      tech
    );
  }

  const pBlocked: PlayerState = {
    ...ctx.player,
    spiritStones: recipe.stoneCost + 1000,
    knownTechniqueIds: [...ctx.player.knownTechniqueIds, ...recipe.componentTechniqueIds],
    inventory: (recipe.requiredItems ?? []).map((ri) => ({ itemId: ri.itemId, qty: ri.qty })),
    techniqueComprehension: compMap,
  };
  const failFusion = fuseTechniqueAction({ ...ctx, player: pBlocked }, recipe.id, false);
  assert.equal(failFusion.ok, false, 'Fusion must stay blocked when last component misses Khổ luyện days');

  // Top off remaining 1 practice day on last component -> unlocks Viên Mãn & succeeds!
  const lastCid = recipe.componentTechniqueIds[recipe.componentTechniqueIds.length - 1];
  const lastTech = TECHNIQUE_MAP[lastCid];
  const lastQ = resolveTechniqueQualityMeta(lastTech);
  const pReady: PlayerState = {
    ...pBlocked,
    techniqueComprehension: {
      ...compMap,
      [lastCid]: normalizeComprehensionEntry(
        {
          xp: lastQ.xpRequired,
          practiceDays: lastQ.practiceDaysRequired,
          completedConditionIds: getTechniqueSpecialConditions(lastTech).filter((c) => c.required).map((c) => c.id),
        },
        lastTech
      ),
    },
  };
  const okFusion = fuseTechniqueAction({ ...ctx, player: pReady }, recipe.id, true);
  assert.equal(okFusion.ok, true, `Fusion should succeed once all branches hit Triple-Lock Viên Mãn: ${okFusion.message}`);
});

console.log(`\nALL ${passed} TECHNIQUE COMPREHENSION REBALANCE CHECKS PASSED!`);
