import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GovernanceService,
  PROGRESSION_RULES,
  REWARD_V12_RULES,
  createDefaultRuleRegistry,
  evaluateBreakthroughTransition,
  evaluateExpTransition,
  evaluateRealmTransition,
  evaluateRewardSettlement,
  evaluateTechniqueMasteryTransition,
  runProgressionAudit,
  runRewardV12Audit,
} from '../index';
import { learnTechniqueManual } from '../../items/techniqueManager';
import { createInitialGame } from '../../simulation';
import { ALL_TECHNIQUES } from '../../../data/gameData';

function makeStrictService(): GovernanceService {
  return new GovernanceService({
    registry: createDefaultRuleRegistry(),
    mode: 'strict',
    enableCache: false,
    recordAudit: false,
  });
}

test('K3 Rewards: V1.2 reward rules coexist cleanly with V1.1 reward rules (zero duplicate IDs)', () => {
  const svc = makeStrictService();
  assert.equal(REWARD_V12_RULES.length, 3);
  assert.equal(svc.registry.validateRegistry().valid, true);

  // Valid reward settlement
  const ok = evaluateRewardSettlement(svc, {
    sourceType: 'quest',
    sourceId: 'q_valid_1',
    generationReason: 'quest_complete',
    claimKey: 'claim_1',
    claimedKeys: new Set(),
    spiritStones: 50,
    exp: 100,
    items: [{ itemId: 'hoi_xuan_dan', qty: 1 }],
  });
  assert.equal(ok.accepted, true);

  // Duplicate claim -> BLOCK
  const dup = evaluateRewardSettlement(svc, {
    sourceType: 'quest',
    sourceId: 'q_valid_1',
    generationReason: 'quest_complete',
    claimKey: 'claim_1',
    claimedKeys: new Set(['claim_1']),
    spiritStones: 50,
  });
  assert.equal(dup.accepted, false);
  assert.ok(dup.violations.some((v) => v.ruleId === 'reward.no_duplicate_claim'));

  // Negative reward value -> BLOCK
  const neg = evaluateRewardSettlement(svc, {
    sourceType: 'boss_drop',
    sourceId: 'boss_1',
    generationReason: 'boss_kill',
    spiritStones: -10,
  });
  assert.equal(neg.accepted, false);
  assert.ok(neg.violations.some((v) => v.ruleId === 'reward.value_integrity'));

  // Static V1.2 reward audit passes cleanly across all quests/bosses/roaming bosses
  const rw = runRewardV12Audit();
  assert.ok(rw.questsChecked > 50);
  assert.ok(rw.bossesChecked > 0);
  assert.ok(rw.roamingBossesChecked > 0);
  assert.equal(rw.blocked, 0);
});

test('K4 Progression: 9 progression rules govern realms, EXP, breakthroughs (incl. Đạo Cơ), and technique mastery', () => {
  const svc = makeStrictService();
  assert.equal(PROGRESSION_RULES.length, 9);

  // Realm bounds: jumping 0 -> 2 blocked
  const badJump = evaluateRealmTransition(svc, {
    beforeRealm: 0,
    beforeStage: 9,
    afterRealm: 2,
    afterStage: 1,
    isMajor: true,
  });
  assert.equal(badJump.accepted, false);
  assert.ok(badJump.violations.some((v) => v.ruleId === 'progression.realm_transition_valid'));

  // Valid Trúc Cơ transition 0.9 -> 1.1
  const okRealm = evaluateRealmTransition(svc, {
    beforeRealm: 0,
    beforeStage: 9,
    afterRealm: 1,
    afterStage: 1,
    isMajor: true,
  });
  assert.equal(okRealm.accepted, true);

  // EXP mismatch blocked
  const badExp = evaluateExpTransition(svc, {
    before: 100,
    delta: 50,
    after: 999,
    realmIndex: 0,
    stage: 1,
    sourceType: 'cultivation',
  });
  assert.equal(badExp.accepted, false);
  assert.ok(badExp.violations.some((v) => v.ruleId === 'progression.exp_balance_integrity'));

  // Breakthrough missing foundationPath at Luyện Khí -> Trúc Cơ blocked
  const noPath = evaluateBreakthroughTransition(svc, {
    beforeRealm: 0,
    beforeStage: 9,
    targetRealm: 1,
    isMajor: true,
    expBefore: 1000,
    expRequired: 1000,
    spiritStonesBefore: 500,
    spiritStonesRequired: 200,
    foundationPath: null,
    techniqueCapOk: true,
    requiredMaterials: [],
  });
  assert.equal(noPath.accepted, false);
  assert.ok(noPath.violations.some((v) => v.ruleId === 'progression.breakthrough_requirements'));

  // Breakthrough missing materials blocked
  const noMat = evaluateBreakthroughTransition(svc, {
    beforeRealm: 0,
    beforeStage: 9,
    targetRealm: 1,
    isMajor: true,
    expBefore: 1000,
    expRequired: 1000,
    spiritStonesBefore: 500,
    spiritStonesRequired: 200,
    foundationPath: 'thien',
    techniqueCapOk: true,
    requiredMaterials: [{ itemId: 'truc_co_dan', qty: 1, owned: 0 }],
  });
  assert.equal(noMat.accepted, false);
  assert.ok(noMat.violations.some((v) => v.ruleId === 'progression.material_requirements'));

  // Technique mastery negative XP regression blocked
  const badMastery = evaluateTechniqueMasteryTransition(svc, {
    techniqueId: 'thanh_van_quyet',
    beforeXp: 50,
    deltaXp: -10,
    afterXp: 40,
  });
  assert.equal(badMastery.accepted, false);
  assert.ok(badMastery.violations.some((v) => v.ruleId === 'progression.technique_mastery_integrity'));

  // Real learnTechniqueManual works cleanly in default audit mode
  const g = createInitialGame({
    name: 'MasteryHero',
    gender: 'Nam',
    age: 18,
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    originId: 'tan_tu',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
  const basicTech = ALL_TECHNIQUES.find((t) => (t.minRealm ?? 0) === 0 && !g.player.knownTechniqueIds.includes(t.id));
  if (basicTech) {
    const res = learnTechniqueManual({ ...g.player, realmIndex: 9 }, basicTech.id);
    assert.equal(res.ok, true);
    assert.ok(res.player.knownTechniqueIds.includes(basicTech.id));
  }

  // Static progression audit checks all 10x9 realms/sub-realms, all breakthrough bundles, and heritage profiles
  const prog = runProgressionAudit();
  assert.equal(prog.realmsChecked, 10);
  assert.equal(prog.subRealmsChecked, 90);
  assert.equal(prog.breakthroughBundlesChecked, 11);
  assert.ok(prog.heritageProfilesChecked > 0);
  assert.equal(prog.blocked, 0);
});
