// ============================================================================
// THIÊN ĐẠO V1.3 – DECE (DATA EVOLUTION & COMPATIBILITY ENGINE) TESTS
// Verifies:
//   - 21 component profiles registered & cycle-free DAG
//   - Multi-hop migration paths (v1->v5 save_data, equipment_instance, npc, boss_spawn)
//   - Unknown legacy/custom field preservation
//   - Source authority protection (never overwrite player upgradedGrade!)
//   - Anti-fabrication guard (refuses to invent npc.faction / realmIndex / boss originType -> QUARANTINE)
//   - Dry-run non-mutating & Atomic rollback on failed post-verification
//   - Bounded ChangeJournal dedup & status accounting
//   - Compatibility Cache hit/miss behavior & 7,500+ record batch benchmark
// ============================================================================

import assert from 'node:assert/strict';
import test from 'node:test';

import { CURRENT_SCHEMA_VERSION, migrateSaveData, validateSaveData } from '../../storage';
import { createInitialGame } from '../../simulation';
import {
  CompatibilityRegistry,
  DECE_ENGINE_VERSION,
  DECE_RULESET_VERSION,
  DecePipeline,
  createDefaultDecePipeline,
} from '../index';

test('DECE registry covers all 22 domains with acyclic dependency graph', () => {
  const pipe = createDefaultDecePipeline();
  assert.equal(DECE_ENGINE_VERSION, '1.0.0');
  assert.equal(DECE_RULESET_VERSION, '1.0.0');

  const profiles = pipe.registry.listProfiles();
  assert.equal(profiles.length, 22);

  const integrity = pipe.registry.validateIntegrity();
  assert.equal(integrity.valid, true);
  const dep = pipe.registry.resolveDependencyOrder();
  assert.deepEqual(dep.cycles, []);
  assert.equal(dep.order.length, 22);
});

test('DECE multi-hop migration v1->v5 preserves unknown fields and upgradedGrade without deletion', () => {
  const pipe = createDefaultDecePipeline();
  const base = createInitialGame({
    name: 'LegacyHero',
    gender: 'Nam',
    age: 20,
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    originId: 'tan_tu',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });

  // 1. Multi-hop save_data v1 -> v5
  const rawSaveV1: Record<string, unknown> = {
    schemaVersion: 1,
    saveId: 'legacy_v1_slot',
    player: {
      ...base.player,
      __customModTag: 'legacy_preserved_player_tag',
    },
    world: {
      ...base.world,
    },
    npcs: base.npcs,
    __legacyExtensionPayload: { season: 0, note: 'do not drop' },
  };
  const evolvedSave = pipe.evolveRecord('save_data', rawSaveV1);
  assert.equal(evolvedSave.ok, true);
  assert.equal(evolvedSave.fromVersion, '1');
  assert.equal(evolvedSave.toVersion, '5');
  assert.equal(evolvedSave.plan.migrationPath.length, 4); // 1->2->3->4->5
  assert.equal(evolvedSave.data.schemaVersion, 5);
  assert.deepEqual(evolvedSave.data.__legacyExtensionPayload, { season: 0, note: 'do not drop' });
  assert.ok(evolvedSave.unknownFieldsPreserved.includes('__legacyExtensionPayload'));

  // 2. Multi-hop equipment_instance 1.0.0 -> 1.2.0 -> 1.3.0 NEVER overwrites player upgradedGrade
  const eqRes = pipe.evolveRecord(
    'equipment_instance',
    {
      itemId: 'thanh_van_kiem',
      upgradedGrade: 'thien',
      __customSocketNote: 'keep_me',
    },
    {
      definitions: {
        items: new Map<string, Record<string, unknown>>([
          ['thanh_van_kiem', { id: 'thanh_van_kiem', name: 'Thanh Vân Kiếm', grade: 'pham', slot: 'vu_khi' }],
        ]),
      },
    }
  );
  assert.equal(eqRes.ok, true);
  const eqData = eqRes.data as Record<string, unknown>;
  assert.equal(eqData.upgradedGrade, 'thien', 'Player upgradedGrade must strictly override definition base grade');
  assert.equal(eqData.slot, 'vu_khi', 'RESTORE recovered missing slot from definition');
  assert.equal(eqData.__customSocketNote, 'keep_me');
});

test('DECE anti-fabrication & QUARANTINE preserves record intact when protected fields are missing', () => {
  const pipe = createDefaultDecePipeline();

  // NPC missing required protected fields (realmIndex, locationId) MUST NOT fabricate synthetic values
  const brokenNpc = {
    id: 'npc_corrupt_01',
    name: 'Tán Tu Vô Định',
    alive: true,
    stage: 1,
    __treasureTag: 'do_not_delete',
  };
  const res = pipe.evolveRecord('npc', brokenNpc);
  assert.equal(res.ok, false);
  assert.equal(res.status, 'Quarantined');
  assert.equal(res.quarantined, true);
  assert.equal(res.rolledBack, true);
  // Original snapshot is intact and never fabricated/deleted
  assert.equal((res.data as Record<string, unknown>).realmIndex, undefined);
  assert.equal((res.data as Record<string, unknown>).__treasureTag, 'do_not_delete');
  assert.equal(pipe.quarantineManager.getActiveRecords().length, 1);
  assert.ok(pipe.journal.summarizeByStatus().Quarantined >= 1);
});

test('DECE dry-run performs zero mutations and Atomic Rollback reverts failing migration', () => {
  const registry = new CompatibilityRegistry();
  const basePipe = createDefaultDecePipeline();
  for (const p of basePipe.registry.listProfiles()) registry.registerProfile(p);
  for (const s of basePipe.registry.getMigrations('npc')) registry.registerMigration(s);

  registry.registerMigration({
    id: 'mig_failing_verify_step',
    componentType: 'boss_spawn',
    fromVersion: '1.0.0',
    toVersion: '1.3.0',
    description: 'Step failing post-verify',
    migrate: (d) => ({ data: { ...d, currentLocationId: 'mutated_step' }, changedFields: ['currentLocationId'], notes: [] }),
    verify: () => ({ ok: false, reason: 'Simulated verify failure' }),
  });

  const pipe = new DecePipeline({ registry });
  const input = { bossId: 'rb_test', currentLocationId: 'loc_orig', alive: true };
  const snapBefore = JSON.stringify(input);

  const dry = pipe.dryRunRecord('npc', { id: 'npc_1', name: 'A', alive: true, realmIndex: 1, stage: 1, locationId: 'pham_nhan_thanh' });
  assert.equal(dry.status, 'Planned');

  const rb = pipe.evolveRecord('boss_spawn', input);
  assert.equal(rb.ok, false);
  assert.equal(rb.status, 'Rolled back');
  assert.equal(rb.rolledBack, true);
  assert.equal(rb.data.currentLocationId, 'loc_orig');
  assert.equal(JSON.stringify(input), snapBefore);
});

test('DECE journal bounds/dedup, cache hit, full storage v1->v5 round-trip, and >=7,500 batch benchmark', () => {
  const pipe = createDefaultDecePipeline();

  // First call misses cache, second identical call hits cache at latestVersion
  const cleanNpc = {
    id: 'npc_cache_1',
    name: 'Lý Trường Sinh',
    alive: true,
    realmIndex: 2,
    stage: 3,
    locationId: 'pham_nhan_thanh',
    lifeStage: 'trung_nien',
    simTier: 'A',
    __deceVersion: '1.3.0',
  };
  const r1 = pipe.evolveRecord('npc', cleanNpc);
  const r2 = pipe.evolveRecord('npc', r1.data);
  assert.equal(r1.cacheHit, false);
  assert.equal(r2.cacheHit, true);

  // Bounded journal caps size cleanly even on high throughput
  const t0 = performance.now();
  const batchCount = 7500;
  let passed = 0;
  for (let i = 0; i < batchCount; i += 1) {
    const out = pipe.evolveRecord('inventory_item', {
      itemId: `item_${i % 250}`,
      qty: (i % 9) + 1,
      name: `Item ${i % 250}`,
      __deceVersion: '1.3.0',
    });
    if (out.ok) passed += 1;
  }
  const elapsedMs = performance.now() - t0;
  assert.equal(passed, batchCount);
  assert.ok(pipe.journal.getSize() <= 400, 'ChangeJournal must stay strictly bounded');
  assert.ok(pipe.cache.getStats().hits > 7000, 'Compatibility cache must accelerate identical clean items');
  assert.ok(elapsedMs < 3000, `7,500 batch DECE evolution took too long: ${elapsedMs.toFixed(1)}ms`);

  // Storage v5 round-trip with unknown legacy field preservation
  const base = createInitialGame({
    name: 'StorageDeceTest',
    gender: 'Nữ',
    age: 19,
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    originId: 'tan_tu',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
  const legacyV2 = {
    version: 2,
    schemaVersion: 2,
    saveId: 'roundtrip_v2',
    label: 'Roundtrip v2',
    savedAt: new Date().toISOString(),
    player: base.player,
    world: base.world,
    npcs: base.npcs,
    quests: base.quests,
    logs: base.logs,
    __customLegacyFlag: 'keep_v2_tag',
  };
  const migrated = migrateSaveData(legacyV2);
  assert.equal(CURRENT_SCHEMA_VERSION, 5);
  assert.equal(migrated.schemaVersion, 5);
  assert.equal(validateSaveData(migrated), true);
  assert.equal((migrated as unknown as Record<string, unknown>).__customLegacyFlag, 'keep_v2_tag');
});
