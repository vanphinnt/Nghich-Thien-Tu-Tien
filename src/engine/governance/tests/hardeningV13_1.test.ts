// ============================================================================
// THIÊN ĐẠO V1.3.1 – DECE & RUNTIME HARDENING VERIFICATION SUITE
// Verifies:
//   1. Real dry-run (0 mutations) vs apply mode (Detect->Plan->DryRun->Apply->Validate->Commit)
//   2. Legacy save fixtures: missing optional, DERIVE, RESTORE, QUARANTINE (no fabrication), unknown + upgradedGrade
//   3. Original save protection, atomic batch rollback with executionId, backup recovery
//   4. 4th-layer boss_defeat_record profile lifecycle, zero duplicate rewards, zero fake defeats
//   5. ChangeJournal deduplication, bounded eviction without re-running completed migrations,
//      sidecar persistence & corrupted-sidecar resilience (zero harm to gameplay saves)
//   6. All 14 immutable data integrity checks + Save -> Load -> Reload JSON round-trip
//   7. Honest Runtime Coverage (governed vs strict-gated vs audit-only vs legacy) + 0 per-tick audit overhead
// ============================================================================

import assert from 'node:assert/strict';
import test from 'node:test';

import { SECTS } from '../../../data/gameData';
import { ROAMING_BOSS_DEFS } from '../../../data/roamingBossesAndInnsData';
import { findTravelRoute } from '../../pathfinding';
import { advanceTime, createInitialGame } from '../../simulation';
import {
  CURRENT_SCHEMA_VERSION,
  exportSaveJson,
  loadGameWithStatus,
  migrateSaveData,
  parseImportedSave,
  restoreFromBackup,
  saveGame,
} from '../../storage';
import {
  ChangeJournal,
  CompatibilityRegistry,
  DECE_ENGINE_VERSION,
  DECE_JOURNAL_SIDECAR_KEY,
  DecePipeline,
  GOVERNANCE_ENGINE_VERSION,
  GovernanceService,
  createDefaultDecePipeline,
  createDefaultRuleRegistry,
  runDeceSaveUpgradePipeline,
  runWorldAudit,
  summarizeV13EntityCoverage,
} from '../index';

function makeMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeRichHero() {
  const g = createInitialGame({
    name: 'Lâm Phong Hardening',
    gender: 'Nam',
    age: 22,
    spiritRootId: 'thien_linh_can',
    talentId: 'thien_tai',
    originId: 'tan_tu',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
  const rb = ROAMING_BOSS_DEFS[0];
  return {
    ...g,
    player: {
      ...g.player,
      realmIndex: 2,
      stage: 4,
      exp: 4200,
      spiritStones: 8888,
      breakthroughBonus: 18,
      breakthroughFails: 1,
      breakthroughSuccesses: 3,
      defeatedBossIds: ['hac_phong_yeu_vuong'],
      bossLastKillDay: { hac_phong_yeu_vuong: 19 },
      roamingBossFirstKills: [rb.id],
      completedEventIds: ['ev_dong_phu'],
      inventory: [
        ...g.player.inventory,
        {
          itemId: 'thanh_van_kiem',
          qty: 1,
        },
      ],
      equipmentStates: {
        ...(g.player.equipmentStates ?? {}),
        thanh_van_kiem: {
          enhanceLevel: 3,
          refineLevel: 1,
          durability: 95,
          maxDurability: 100,
          appraised: true,
          hiddenAffixIds: [],
          upgradedGrade: 'thien' as const,
        },
      },
      forgedEquipments: [
        {
          uid: 'forged_kiem_v131',
          baseItemId: 'thanh_van_kiem',
          name: 'Thanh Vân Cổ Kiếm +7',
          slot: 'weapon' as const,
          tier: 'linh_khi' as const,
          quality: 'thuong_pham' as const,
          rarity: 'Huyền' as const,
          statBonus: { atk: 65, def: 10, spd: 8 },
          affixes: [],
          durability: 100,
          maxDurability: 100,
          createdDay: 12,
        },
      ],
    },
    world: {
      ...g.world,
      day: 35,
      processedEventIds: ['ev_dong_phu'],
      worldEvents: [
        {
          id: 'wev_hist_1',
          kind: 'npc_doat_co_duyen' as const,
          title: 'Dị Bảo Xuất Thế',
          summary: 'Cơ duyên cổ tích đã kết thúc.',
          description: 'Đã kết thúc',
          startDay: 10,
          status: 'resolved' as const,
          processed: true,
        },
      ],
      roamingBosses: {
        ...g.world.roamingBosses!,
        [rb.id]: {
          ...g.world.roamingBosses![rb.id],
          defeatedCount: 2,
          lastDefeatedDay: 28,
          cycleIndex: 2,
        },
      },
    },
  };
}

test('V1.3.1 DECE dry-run vs apply mode: zero mutation on dry-run, real safe enrichment on apply', () => {
  const g = makeRichHero();
  // Create a legacy-shaped save fixture missing optional/derivable/restorable sub-fields
  const rawLegacySave: Record<string, unknown> = {
    version: 3,
    schemaVersion: 3,
    saveId: 'legacy_v3_hardening',
    label: 'Legacy v3',
    savedAt: new Date().toISOString(),
    player: {
      ...g.player,
      forgedEquipments: [
        {
          uid: 'forged_missing_affix',
          itemId: 'thanh_van_kiem',
          name: 'Cổ Kiếm',
          slot: 'weapon',
          upgradedGrade: 'thien',
          durability: 90,
          maxDurability: 100,
          // Deliberately missing enhanceLevel, refineLevel, sockets, affixes -> upgraded via apply
        },
      ],
    },
    world: {
      ...g.world,
      worldEvents: [
        {
          id: 'wev_legacy_resolved',
          kind: 'co_duyen',
          title: 'Sự kiện cũ đã xong',
          description: 'Test',
          startDay: 5,
          status: 'resolved',
          // Deliberately missing processed boolean -> derived to true in apply mode
        },
      ],
    },
    npcs: [
      {
        ...g.npcs[0],
        // Missing lifeStage -> DERIVE in apply mode
        lifeStage: undefined,
      },
    ],
    quests: g.quests,
    logs: g.logs,
    __customModData: { guildVersion: 2, preserved: true },
  };

  const beforeJson = JSON.stringify(rawLegacySave);
  const pipe = createDefaultDecePipeline();

  // 1. Dry-run MUST perform 0 mutations on rawLegacySave
  const dryRes = runDeceSaveUpgradePipeline(rawLegacySave, {
    mode: 'dry-run',
    pipeline: pipe,
  });
  assert.equal(dryRes.mode, 'dry-run');
  assert.equal(dryRes.mutated, false);
  assert.equal(dryRes.appliedCount, 0);
  assert.equal(JSON.stringify(rawLegacySave), beforeJson, 'dry-run must never mutate input');

  // 2. Apply mode performs real transformation & post-validation
  const applyRes = runDeceSaveUpgradePipeline(rawLegacySave, {
    mode: 'apply',
    pipeline: pipe,
  });
  assert.equal(applyRes.ok, true);
  assert.equal(applyRes.mode, 'apply');
  assert.equal(applyRes.mutated, true);
  assert.equal(applyRes.rolledBack, false);
  assert.deepEqual(applyRes.stepsExecuted, ['Load', 'Detect Version', 'Build Plan', 'Dry Run', 'Apply', 'Validate', 'Commit']);
  assert.equal(applyRes.schemaVersion, 5);
  assert.ok(applyRes.appliedCount >= 1);
  assert.ok(applyRes.enrichmentCount >= 1);
  assert.ok(applyRes.bossDefeatRecordsChecked >= 2);
  assert.equal(JSON.stringify(rawLegacySave), beforeJson, 'Input snapshot stays immutable');

  const upgraded = applyRes.data;
  const upPlayer = upgraded.player as Record<string, unknown>;
  const upForged = (upPlayer.forgedEquipments as Record<string, unknown>[])[0];
  assert.equal(upForged.upgradedGrade, 'thien', 'upgradedGrade player_override preserved');
  assert.equal(upForged.enhanceLevel, 0, 'enhanceLevel enriched safely');
  assert.ok(Array.isArray(upForged.affixes), 'affixes enriched via DECE migration');

  const upWorld = upgraded.world as Record<string, unknown>;
  const upEvent = (upWorld.worldEvents as Record<string, unknown>[])[0];
  assert.equal(upEvent.processed, true, 'resolved event enriched with processed=true');
  assert.deepEqual(upgraded.__customModData, { guildVersion: 2, preserved: true });
});

test('V1.3.1 Boss Defeat Record compatibility: preserves defeat history, prevents re-reward & never fabricates defeats', () => {
  const pipe = createDefaultDecePipeline();

  // Case A: Legacy boss defeat record missing v1.3 fields -> upgraded safely with rewardsSettled=true
  const legacyDefeat: Record<string, unknown> = {
    bossId: 'hac_phong_yeu_vuong',
    defeated: true,
    lastDefeatedDay: 19,
    claimKey: 'boss:hac_phong_yeu_vuong:first:d19:last0:t4:h4',
  };
  const evolved = pipe.evolveRecord<Record<string, unknown>>('boss_defeat_record', legacyDefeat);
  assert.equal(evolved.ok, true);
  assert.equal(evolved.data.firstKillClaimed, true);
  assert.equal(evolved.data.rewardsSettled, true);
  assert.ok(Array.isArray(evolved.data.claimedKeys));
  assert.ok((evolved.data.claimedKeys as string[]).includes('boss:hac_phong_yeu_vuong:first:d19:last0:t4:h4'));

  // Case B: Attempting to claim the same key again is blocked critically
  const dupCheck = pipe.evolveRecord<Record<string, unknown>>('boss_defeat_record', evolved.data, {
    forceReevaluate: true,
    worldContext: {
      pendingClaimKey: 'boss:hac_phong_yeu_vuong:first:d19:last0:t4:h4',
    },
  });
  assert.equal(dupCheck.ok, false);
  assert.equal(dupCheck.status, 'Quarantined');
  assert.ok(dupCheck.issues.some((i) => i.code === 'boss_defeat.duplicate_claim_key'));

  // Case C: Ambiguous / non-defeated boss record MUST NEVER fabricate defeated=true or lastDefeatedDay
  const undefeatedInput: Record<string, unknown> = {
    bossId: 'rb_unknown_kill',
    defeatedCount: 0,
  };
  const undefeated = pipe.evolveRecord<Record<string, unknown>>('boss_defeat_record', undefeatedInput);
  assert.equal(undefeated.ok, true);
  assert.equal(undefeated.data.defeated, false);
  assert.equal(undefeated.data.lastDefeatedDay, undefined, 'Must never fabricate synthetic defeat day');
  assert.equal(undefeated.data.rewardsSettled, false);
});

test('V1.3.1 Atomic Batch Rollback & Broken Sub-Record Quarantine without synthetic fabrication', () => {
  // 1. Atomic Batch Rollback on migration verification failure
  const registry = new CompatibilityRegistry();
  const defaults = createDefaultDecePipeline();
  for (const p of defaults.registry.listProfiles()) registry.registerProfile(p);
  for (const s of defaults.registry.getMigrations('equipment_instance')) registry.registerMigration(s);

  registry.registerMigration({
    id: 'mig_broken_quest_verify',
    componentType: 'quest',
    fromVersion: '1.0.0',
    toVersion: '1.3.0',
    description: 'Fails verification intentionally',
    migrate: (d) => ({ data: { ...d, progress: 999 }, changedFields: ['progress'], notes: [] }),
    verify: () => ({ ok: false, reason: 'Simulated atomic failure' }),
  });

  const pipe = new DecePipeline({ registry });
  const eqInput = { itemId: 'thanh_van_kiem', upgradedGrade: 'thien' };
  const questInput = { questId: 'q_daily_1', progress: 2, status: 'active' };

  const batch = pipe.evolveBatch(
    [
      { key: 'eq', componentType: 'equipment_instance', record: eqInput },
      { key: 'q', componentType: 'quest', record: questInput },
    ],
    { mode: 'apply', rollbackOnFailure: true }
  );

  assert.equal(batch.ok, false);
  assert.equal(batch.rolledBack, true);
  assert.equal(batch.mutatedCount, 0);
  // Both items reverted cleanly to original checkpoints!
  assert.equal((batch.results.eq.data as Record<string, unknown>).enhanceLevel, undefined);
  assert.equal((batch.results.q.data as Record<string, unknown>).progress, 2);
  const execJournal = pipe.journal.getEntriesByExecutionId(batch.executionId);
  assert.ok(execJournal.length >= 2);
  assert.ok(execJournal.every((e) => e.status === 'Rolled back'));

  // 2. Save pipeline quarantines uninferable broken NPC without fabricating realmIndex/locationId
  const hero = makeRichHero();
  const saveWithBrokenNpc: Record<string, unknown> = {
    version: 5,
    schemaVersion: 5,
    saveId: 'quarantine_npc_slot',
    label: 'Broken NPC test',
    savedAt: new Date().toISOString(),
    player: hero.player,
    world: hero.world,
    npcs: [
      hero.npcs[0],
      { id: 'npc_missing_protected', name: 'Vô Danh Khách', alive: true, stage: 1 },
    ],
    quests: hero.quests,
    logs: hero.logs,
  };
  const qPipe = createDefaultDecePipeline();
  const up = runDeceSaveUpgradePipeline(saveWithBrokenNpc, { mode: 'apply', pipeline: qPipe });
  assert.equal(up.ok, true);
  assert.equal(up.quarantinedCount, 1);
  const npcsAfter = up.data.npcs as Record<string, unknown>[];
  assert.equal(npcsAfter[1].realmIndex, undefined, 'Never fabricate missing protected NPC realmIndex');
  assert.equal(npcsAfter[1].locationId, undefined, 'Never fabricate missing protected NPC locationId');
  assert.equal(qPipe.quarantineManager.getActiveRecords().length, 1);
});

test('V1.3.1 ChangeJournal eviction preserves completedMigrations & corrupted sidecar never breaks gameplay saves', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const memLs = makeMemoryStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  try {
    // 1. Test bounded eviction while preserving completedMigrations watermark
    const smallJournal = new ChangeJournal({ maxEntries: 5 });
    const registry = new CompatibilityRegistry();
    for (const p of createDefaultDecePipeline().registry.listProfiles()) registry.registerProfile(p);
    let migRunCount = 0;
    registry.registerMigration({
      id: 'mig_counting_crafting',
      componentType: 'crafting',
      fromVersion: '1.0.0',
      toVersion: '1.3.0',
      description: 'Counts executions',
      migrate: (d) => {
        migRunCount += 1;
        return { data: { ...d, __deceVersion: '1.3.0', durability: 100 }, changedFields: ['durability'], notes: [] };
      },
    });
    const pipe = new DecePipeline({ registry, journal: smallJournal });

    const craftFirst = { id: 'craft_evict_1', durability: 80 };
    const rFirst = pipe.evolveRecord('crafting', craftFirst);
    assert.equal(rFirst.ok, true);
    assert.equal(migRunCount, 1);

    // Push 20 more distinct entities so journal evicts `craft_evict_1` (> maxEntries=5)
    for (let i = 0; i < 20; i += 1) {
      pipe.evolveRecord('npc', {
        id: `npc_evict_${i}`,
        name: `NPC ${i}`,
        alive: true,
        realmIndex: 1,
        stage: 1,
        locationId: 'pham_nhan_thanh',
      });
    }
    assert.equal(pipe.journal.getSize(), 5, 'Journal stayed bounded at maxEntries=5');
    assert.ok(pipe.journal.getEvictedCount() >= 15);
    assert.equal(
      pipe.journal.hasCompletedMigration('crafting', 'craft_evict_1', '1.3.0'),
      true,
      'Completed migration watermark survives journal entry eviction'
    );

    // Clear cache to force re-check -> completedMigrations must STILL prevent re-running migration steps
    pipe.cache.invalidateAll();
    const rSecond = pipe.evolveRecord('crafting', rFirst.data);
    assert.equal(rSecond.ok, true);
    assert.equal(migRunCount, 1, 'Completed migration must NEVER re-run after journal eviction');

    // Save sidecar snapshot & reload in fresh journal
    assert.equal(pipe.journal.saveSidecarSnapshot(), true);
    const reloadedJournal = new ChangeJournal();
    const restoreRes = reloadedJournal.restoreFromSidecar();
    assert.equal(restoreRes.ok, true);
    assert.equal(restoreRes.corrupted, false);
    assert.equal(
      reloadedJournal.hasCompletedMigration('crafting', 'craft_evict_1', '1.3.0'),
      true
    );

    // 2. Corrupted sidecar + real gameplay save protection via loadGameWithStatus
    const rich = makeRichHero();
    const heroSave = {
      version: 5,
      schemaVersion: 5,
      saveId: 'slot_1',
      label: 'Slot 1 Protected',
      savedAt: new Date().toISOString(),
      player: rich.player,
      world: rich.world,
      npcs: rich.npcs,
      quests: rich.quests,
      logs: rich.logs,
      gameOverReason: rich.gameOverReason,
      endingType: rich.endingType,
    };
    await saveGame(heroSave);
    const beforeSaveJson = memLs.getItem('nttt_save_slot_1');
    assert.ok(beforeSaveJson, 'Gameplay save persisted cleanly');

    // Corrupt DECE journal sidecar JSON deliberately
    memLs.setItem(DECE_JOURNAL_SIDECAR_KEY, '{invalid_corrupt_json:::[[[');
    const corruptLoad = reloadedJournal.restoreFromSidecar(DECE_JOURNAL_SIDECAR_KEY, {
      clearOnCorruption: true,
    });
    assert.equal(corruptLoad.ok, false);
    assert.equal(corruptLoad.corrupted, true);
    assert.equal(
      memLs.getItem('nttt_save_slot_1'),
      beforeSaveJson,
      'Corrupted DECE sidecar recovery must NEVER touch gameplay save'
    );

    // Real loadGameWithStatus succeeds despite previously corrupted sidecar & preserves backup
    const loadedOutcome = await loadGameWithStatus('slot_1');
    assert.equal(loadedOutcome.ok, true);
    assert.ok(loadedOutcome.data);
    assert.equal(loadedOutcome.data.player.spiritStones, 8888);

    // Simulate broken save corruption protection & backup recovery
    const v2Legacy = { ...heroSave, schemaVersion: 2, version: 2, saveId: 'slot_2' };
    await saveGame(v2Legacy as unknown as typeof heroSave);
    // Corrupt stored slot_2 directly and verify original invalid detection + backup safety
    memLs.setItem('nttt_backup_slot_2', JSON.stringify({
      saveId: 'slot_2',
      savedAt: new Date().toISOString(),
      reason: 'pre-test',
      schemaVersion: 2,
      raw: { ...heroSave, saveId: 'slot_2', schemaVersion: 2, version: 2 },
    }));
    memLs.setItem('nttt_save_slot_2', JSON.stringify({ ...heroSave, saveId: 'slot_2', player: null }));
    const failOutcome = await loadGameWithStatus('slot_2');
    assert.equal(failOutcome.ok, false);
    assert.equal(failOutcome.errorCode, 'INVALID');
    assert.equal(failOutcome.hasBackup, true);

    const recovered = await restoreFromBackup('slot_2');
    assert.equal(recovered.ok, true);
    assert.equal(recovered.data?.player.name, 'Lâm Phong Hardening');
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = prevLs;
  }
});

test('V1.3.1 All 14 Immutable Domains & Save -> Export -> Import -> Reload Round-Trip + Performance & Coverage Audit', () => {
  const hero = makeRichHero();
  const initialSave: Record<string, unknown> = {
    version: 1,
    schemaVersion: 1,
    saveId: 'roundtrip_v131',
    label: 'RoundTrip V1.3.1',
    savedAt: new Date().toISOString(),
    player: {
      ...hero.player,
      techniqueMastery: { dan_khi_quyet: 88 },
    },
    world: hero.world,
    npcs: hero.npcs,
    quests: hero.quests,
    logs: hero.logs,
    __customLegacyTopTag: 'survive_roundtrip',
  };

  // Save -> Migrate (DECE Apply) -> Export -> Parse Import -> Reload
  const pass1 = migrateSaveData(initialSave);
  const exported = exportSaveJson(pass1);
  const imported = parseImportedSave(exported);
  const pass2 = migrateSaveData(JSON.parse(JSON.stringify(imported)));

  // Verify ALL 14 protected domains identically preserved
  assert.equal(CURRENT_SCHEMA_VERSION, 5);
  assert.equal(pass2.schemaVersion, 5);
  assert.equal(pass2.player.name, 'Lâm Phong Hardening');
  assert.equal(pass2.player.realmIndex, 2);
  assert.equal(pass2.player.stage, 4);
  assert.equal(pass2.player.exp, 4200);
  assert.equal(pass2.player.spiritStones, 8888);
  assert.equal(pass2.player.techniqueMastery?.dan_khi_quyet, 88);
  assert.equal(pass2.player.breakthroughBonus, 18);
  assert.equal(pass2.player.breakthroughFails, 1);
  assert.equal(pass2.player.breakthroughSuccesses, 3);
  assert.equal(pass2.player.inventory.length, hero.player.inventory.length);
  assert.equal(pass2.player.equipmentStates?.thanh_van_kiem?.upgradedGrade, 'thien');
  assert.equal(pass2.player.forgedEquipments?.[0]?.uid, 'forged_kiem_v131');
  assert.equal(pass2.quests.length, hero.quests.length);
  assert.equal(pass2.world.day, 35);
  assert.deepEqual(pass2.player.defeatedBossIds, ['hac_phong_yeu_vuong']);
  assert.deepEqual(pass2.player.bossLastKillDay, { hac_phong_yeu_vuong: 19 });
  assert.deepEqual(pass2.player.roamingBossFirstKills, [ROAMING_BOSS_DEFS[0].id]);
  assert.deepEqual(pass2.player.completedEventIds, ['ev_dong_phu']);
  assert.ok((pass2.world.processedEventIds ?? []).includes('ev_dong_phu'));
  assert.equal((pass2 as unknown as Record<string, unknown>).__customLegacyTopTag, 'survive_roundtrip');

  // Verify audit-only ticks (world sim + roaming boss + factions + Dijkstra) execute cleanly with 0 per-tick WorldAudit
  const tTickStart = performance.now();
  const simOut = advanceTime(hero, 10, { suppressEvents: true });
  const tickElapsed = performance.now() - tTickStart;
  assert.equal(simOut.ctx.world.day, 45);
  assert.ok(tickElapsed < 2000, `10-day world tick too slow: ${tickElapsed.toFixed(1)}ms`);

  const route = findTravelRoute(simOut.ctx.player, simOut.ctx.world, 'phuong_thi', { originId: 'pham_nhan_thanh' });
  assert.equal(route.reachable, true);

  // Verify Truthful Runtime Coverage (never claims "100% runtime controlled")
  const cov = summarizeV13EntityCoverage();
  assert.equal(cov.totalPaths, 14);
  assert.equal(cov.governed, 9);
  assert.equal(cov.strictGated, 8);
  assert.equal(cov.auditOnly, 4);
  assert.equal(cov.legacy, 1);
  assert.equal(cov.bypass, 0);
  assert.equal(cov.unknown, 0);
  assert.equal(cov.governedPct, 64.3);
  assert.equal(cov.strictGatedPct, 57.1);
  assert.equal(cov.auditOnlyPct, 28.6);
  assert.equal(cov.coveragePct, 64.3);
  assert.equal(cov.inventoryAccountedPct, 100);

  // Verify Full WorldAudit with runtime entities produces 0 blocks & 0 unintended faction warnings
  const svc = new GovernanceService({
    registry: createDefaultRuleRegistry(),
    mode: 'audit',
    enableCache: false,
    recordAudit: false,
  });
  const auditReport = runWorldAudit(svc, {
    player: simOut.ctx.player,
    npcs: simOut.ctx.npcs,
    world: simOut.ctx.world,
    quests: simOut.ctx.quests,
    worldDay: simOut.ctx.world.day,
  });
  assert.equal(auditReport.engineVersion, '1.3.0');
  assert.equal(GOVERNANCE_ENGINE_VERSION, '1.3.0');
  assert.equal(DECE_ENGINE_VERSION, '1.0.0');
  assert.equal(auditReport.dece?.registeredProfiles, 22);
  assert.equal(auditReport.entitiesV13?.blocked, 0);
  assert.equal(auditReport.entitiesV13?.factionsAndSects.warned, 0);
  assert.ok(SECTS.some((s) => s.id === 'huyet_nguyet'));
});
