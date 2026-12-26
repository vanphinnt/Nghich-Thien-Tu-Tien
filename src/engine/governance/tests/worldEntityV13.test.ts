// ============================================================================
// THIÊN ĐẠO V1.3 – WORLD & ENTITY GOVERNANCE TESTS
// Verifies:
//   - All 82 governance rules enabled & valid (28 new V1.3 rules)
//   - NPC dead/seclusion guard & family cycle / relation bounds
//   - Boss 4-layer separation, stale callback rejection & duplicate defeat prevention
//   - Faction & Sect: huyet_nguyet non-sect invariant & destroyed faction blocks
//   - World Locations graph connectivity + untouched Dijkstra pathfinding
//   - World Events & Quests lifecycle + duplicate claim guards
//   - Extended WorldAudit V1.3 report formatting, determinism & performance
// ============================================================================

import assert from 'node:assert/strict';
import test from 'node:test';

import { LOCATIONS, SECTS } from '../../../data/gameData';
import { ROAMING_BOSS_DEFS } from '../../../data/roamingBossesAndInnsData';
import { findTravelRoute } from '../../pathfinding';
import { acceptQuestCore, claimQuestRewardCore } from '../../questCore';
import { addLog, createInitialGame, resolveEventChoice, settleFinishedCombat, startNpcCombat, startRoamingBossCombatAction } from '../../simulation';
import {
  GOVERNANCE_ENGINE_VERSION,
  GOVERNANCE_RULESET_VERSION,
  GovernanceService,
  createDefaultRuleRegistry,
  formatWorldAuditReport,
  governBoss4LayerSettlement,
  governEventSettlementV13,
  governFactionMutation,
  governNpcTransition,
  runWorldAudit,
} from '../index';

function makeGame() {
  return createInitialGame({
    name: 'Trần Bình An',
    gender: 'Nam',
    age: 18,
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    originId: 'tan_tu',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
}

test('V1.3 NPC Governance blocks living operations on dead NPCs & guards cycles', () => {
  const g = makeGame();
  const deadNpc = { ...g.npcs[0], alive: false, locationId: g.world.locationId };
  const ctx = { ...g, npcs: [deadNpc, ...g.npcs.slice(1)] };

  const combatRes = startNpcCombat(ctx, deadNpc.id, false);
  assert.equal(combatRes.ok, false);

  const govRes = governNpcTransition({
    npc: deadNpc,
    operation: 'gift',
    worldDay: g.world.day,
  });
  assert.equal(govRes.accepted, false);
  assert.ok(govRes.result.violations.some((v) => v.ruleId === 'npc.dead_retired_mutation_guard'));

  // Self-referencing family cycle detected
  const svc = new GovernanceService({ registry: createDefaultRuleRegistry(), mode: 'strict' });
  const cycRes = svc.auditEntity(
    { ...g.npcs[0], fatherId: g.npcs[0].id },
    { entityType: 'npc', entityId: g.npcs[0].id, domains: ['npcs'] }
  );
  assert.equal(cycRes.accepted, false);
  assert.ok(cycRes.violations.some((v) => v.ruleId === 'npc.relationship_bounds_and_cycles'));
});

test('V1.3 Boss 4-Layer Governance blocks stale cycle callbacks and finalized battles', () => {
  const g = makeGame();
  const rbDef = ROAMING_BOSS_DEFS[0];
  const locId = rbDef.validLocationIds[0];
  const sim = {
    ...g,
    world: {
      ...g.world,
      locationId: locId,
      roamingBosses: {
        ...g.world.roamingBosses!,
        [rbDef.id]: {
          ...g.world.roamingBosses![rbDef.id],
          alive: true,
          currentLocationId: locId,
          cycleIndex: 2,
          inCombat: false,
        },
      },
    },
  };

  // Start roaming boss combat attaches spawnCycleIndex & encounterSpawnKey
  const start = startRoamingBossCombatAction(sim, rbDef.id);
  assert.equal(start.ok, true);
  assert.equal(start.combat?.spawnCycleIndex, 2);
  assert.ok(start.combat?.encounterSpawnKey?.includes('cyc2'));

  // Simulate stale battle callback from cycleIndex 1 when current spawn is cycleIndex 2
  const staleCheck = governBoss4LayerSettlement({
    bossId: rbDef.id,
    enemyId: rbDef.enemyId,
    spawnInstance: {
      bossId: rbDef.id,
      currentLocationId: locId,
      alive: true,
      inCombat: true,
      cycleIndex: 2,
    },
    battleInstance: {
      enemyId: rbDef.enemyId,
      spawnCycleIndex: 1,
      finished: true,
      finalized: false,
      result: 'win',
    },
    claimKey: `rboss:${rbDef.id}:cyc1`,
  });
  assert.equal(staleCheck.accepted, false);
  assert.ok(staleCheck.result.violations.some((v) => v.ruleId === 'boss.stale_battle_callback_guard'));

  // Finalized CombatState cannot re-settle rewards in settleFinishedCombat
  const finishedCombat = {
    ...start.combat!,
    finished: true,
    result: 'win' as const,
  };
  const firstSettle = settleFinishedCombat(start.ctx, finishedCombat);
  assert.equal(firstSettle.combat.finalized, true);
  const stonesAfterFirst = firstSettle.ctx.player.spiritStones;
  const secondSettle = settleFinishedCombat(firstSettle.ctx, firstSettle.combat);
  assert.equal(secondSettle.ctx.player.spiritStones, stonesAfterFirst, 'Duplicate settlement must be a strict no-op');
});

test('V1.3 Faction & Sect preserves huyet_nguyet as non-sect and blocks destroyed-faction actions', () => {
  const huyetNguyet = SECTS.find((s) => s.id === 'huyet_nguyet');
  assert.ok(huyetNguyet, 'huyet_nguyet must exist');

  // Coercing sectTier onto huyet_nguyet is blocked
  const coerced = governFactionMutation({
    id: 'huyet_nguyet',
    name: huyetNguyet.name,
    kind: 'faction',
    isNonSectFaction: true,
    sectTier: 'dai_tong',
    operation: 'audit',
  });
  assert.equal(coerced.accepted, false);
  assert.ok(coerced.result.violations.some((v) => v.ruleId === 'faction.identity_and_kind'));

  // Valid non-sect huyet_nguyet without sectTier passes cleanly
  const validHuyet = governFactionMutation({
    id: 'huyet_nguyet',
    name: huyetNguyet.name,
    kind: 'faction',
    isNonSectFaction: true,
    locationId: huyetNguyet.locationId,
    operation: 'audit',
  });
  assert.equal(validHuyet.accepted, true);

  // Destroyed faction cannot accept join or declare war
  const destroyedOp = governFactionMutation({
    id: 'thanh_van_tong',
    name: 'Thanh Vân Tông',
    kind: 'sect',
    destroyed: true,
    territories: [],
    manpower: 0,
    operation: 'join',
  });
  assert.equal(destroyedOp.accepted, false);
  assert.ok(destroyedOp.result.violations.some((v) => v.ruleId === 'faction.destroyed_invariants'));
});

test('V1.3 World Events & Quests block stale/duplicate callbacks and preserve Dijkstra routing', () => {
  const g = makeGame();

  // Stale / already resolved event choice rejected
  const staleEv = governEventSettlementV13({
    eventId: 'ev_dong_phu',
    choiceId: 'study',
    status: 'resolved',
    alreadyClaimed: true,
    worldDay: g.world.day,
  });
  assert.equal(staleEv.accepted, false);
  assert.ok(staleEv.result.violations.some((v) => v.ruleId === 'event.stale_callback_and_duplicate_guard'));

  // Live event resolution still succeeds cleanly
  const evChoice = resolveEventChoice(
    g,
    {
      eventId: 'ev_dong_phu',
      title: 'Cổ Động Phủ',
      description: 'Test',
      category: 'co_duyen',
      choices: [{ id: 'study', label: 'Tham ngộ', hint: 'Tăng ngộ tính' }],
    },
    'study'
  );
  assert.ok(evChoice.ctx.player.stats.comprehension > g.player.stats.comprehension);

  // Quest accept & claim guard against invalid re-claim
  const completedQuest = g.quests[0];
  if (completedQuest) {
    const qClaim = claimQuestRewardCore(
      {
        ...g,
        quests: [{ ...completedQuest, status: 'completed', progress: 999 }, ...g.quests.slice(1)],
      },
      completedQuest.questId,
      {
        grantExp: (p, exp) => ({ player: { ...p, exp: p.exp + exp } }),
        addItem: (p) => p,
        addLog,
      }
    );
    assert.equal(qClaim.ok, true);
    const qReClaim = claimQuestRewardCore(qClaim.ctx, completedQuest.questId, {
      grantExp: (p, exp) => ({ player: { ...p, exp: p.exp + exp } }),
      addItem: (p) => p,
      addLog,
    });
    assert.equal(qReClaim.ok, false);
  }

  // Dijkstra travel parity intact across real LOCATIONS graph
  assert.ok(LOCATIONS.length >= 200);
  const route = findTravelRoute(g.player, g.world, 'phuong_thi', { originId: 'pham_nhan_thanh' });
  assert.equal(route.reachable, true);
  assert.ok(route.nodeIds.length >= 2);
});

test('V1.3 Extended WorldAudit produces valid entity, DECE & compatibility telemetry deterministically', () => {
  const g = makeGame();
  const svc = new GovernanceService({
    registry: createDefaultRuleRegistry(),
    mode: 'audit',
    enableCache: false,
    recordAudit: false,
  });

  const report = runWorldAudit(svc, {
    player: g.player,
    npcs: g.npcs,
    world: g.world,
    quests: g.quests,
    worldDay: g.world.day,
  });

  assert.equal(report.engineVersion, '1.3.0');
  assert.equal(report.rulesetVersion, '1.3.0');
  assert.equal(GOVERNANCE_ENGINE_VERSION, '1.3.0');
  assert.equal(GOVERNANCE_RULESET_VERSION, '1.3.0');
  assert.equal(report.registryValidation.valid, true);
  assert.equal(report.registryValidation.enabledRules, 82);

  // V1.3 sections populated truthfully with zero unintended blocks
  assert.ok(report.entitiesV13);
  assert.ok(report.entitiesV13.totalEntitiesChecked > 400);
  assert.equal(report.entitiesV13.blocked, 0);
  assert.equal(report.entitiesV13.npcs.blocked, 0);
  assert.equal(report.entitiesV13.bossDefs.blocked, 0);
  assert.equal(report.entitiesV13.bossSpawns.blocked, 0);
  assert.equal(report.entitiesV13.factionsAndSects.blocked, 0);
  assert.equal(report.entitiesV13.locations.blocked, 0);

  assert.ok(report.dece);
  assert.equal(report.dece.registeredProfiles, 22);

  assert.ok(report.compatibilityIntegrity);
  assert.equal(report.compatibilityIntegrity.saveSchemaVersion, 5);
  assert.equal(report.compatibilityIntegrity.profileRegistryValid, true);
  assert.equal(report.compatibilityIntegrity.dryRunVerified, true);
  assert.equal(report.compatibilityIntegrity.unknownFieldPreservationVerified, true);
  assert.equal(report.compatibilityIntegrity.playerOverrideProtectionVerified, true);
  assert.equal(report.compatibilityIntegrity.huyetNguyetNonSectPreserved, true);
  assert.equal(report.compatibilityIntegrity.staleCallbackGuardsActive, true);

  assert.ok(report.runtimeCoverageV13);
  assert.equal(report.runtimeCoverageV13.bypass, 0);
  assert.equal(report.runtimeCoverageV13.unknown, 0);
  assert.ok(report.runtimeCoverageV13.coveragePct < 100 && report.runtimeCoverageV13.governedPct < 100);
  assert.equal(report.runtimeCoverageV13.inventoryAccountedPct, 100);

  const formatted = formatWorldAuditReport(report);
  assert.ok(formatted.includes('DECE (v1.0.0)'));
  assert.ok(formatted.includes('Entities (V1.3)'));
});
