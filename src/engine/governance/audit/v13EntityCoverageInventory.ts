// ============================================================================
// THIÊN ĐẠO V1.3 – ENTITY, WORLD & DECE RUNTIME COVERAGE INVENTORY
// Truthful accounting of V1.3 entity & compatibility runtime paths.
// Zero false positives: accurately lists governed, strict_gated, audit_only,
// and legacy paths.
// ============================================================================

export type EntityCoverageCategory = 'governed' | 'audit_only' | 'legacy' | 'bypass' | 'unknown';

export interface V13EntityCoveragePath {
  id: string;
  domain: 'npcs' | 'bosses' | 'factions' | 'world' | 'events' | 'quests' | 'dece';
  module: string;
  operation: string;
  category: EntityCoverageCategory;
  strictGated: boolean;
  notes: string;
}

export const V13_ENTITY_COVERAGE_PATHS: readonly V13EntityCoveragePath[] = [
  {
    id: 'npc.interact_transition',
    domain: 'npcs',
    module: 'src/engine/simulation.ts#interactNpc',
    operation: 'NPC dialogue / gift / dao discussion liveness & seclusion guard',
    category: 'governed',
    strictGated: true,
    notes: 'Kiểm tra alive & locationId qua governNpcTransition; chặn NPC đã chết.',
  },
  {
    id: 'npc.combat_start_transition',
    domain: 'npcs',
    module: 'src/engine/simulation.ts#startNpcCombat',
    operation: 'NPC challenge / spar liveness guard',
    category: 'governed',
    strictGated: true,
    notes: 'Kiểm tra NPC alive & location qua governNpcTransition.',
  },
  {
    id: 'npc.shop_buy_transition',
    domain: 'npcs',
    module: 'src/engine/simulation.ts#buyFromNpc',
    operation: 'NPC trade liveness & affiliation guard',
    category: 'governed',
    strictGated: true,
    notes: 'Kiểm tra NPC alive qua governNpcTransition + Economy V1.2.',
  },
  {
    id: 'npc.autonomous_tick_sim',
    domain: 'npcs',
    module: 'src/engine/worldSimulation.ts',
    operation: 'Autonomous NPC migration / relationship / cultivation tick',
    category: 'audit_only',
    strictGated: false,
    notes: 'Giám sát tốc độ cao ở chế độ audit / static invariant preservation.',
  },
  {
    id: 'boss.start_roaming_combat',
    domain: 'bosses',
    module: 'src/engine/simulation.ts#startRoamingBossCombatAction',
    operation: 'Bind BossBattleInstance to BossSpawnInstance spawnCycleIndex & spawnKey',
    category: 'governed',
    strictGated: true,
    notes: 'Đóng dấu spawnCycleIndex & encounterSpawnKey vào CombatState khi vào trận.',
  },
  {
    id: 'boss.settle_finished_combat',
    domain: 'bosses',
    module: 'src/engine/simulation.ts#settleFinishedCombat',
    operation: '4-layer Boss battle settlement & stale callback / duplicate defeat guard',
    category: 'governed',
    strictGated: true,
    notes: 'Chặn callback đã finalized hoặc sai spawnCycleIndex qua governBoss4LayerSettlement.',
  },
  {
    id: 'boss.roaming_respawn_cycle',
    domain: 'bosses',
    module: 'src/engine/roamingBossEngine.ts#advanceRoamingBosses',
    operation: 'Deterministic roaming boss relocation & respawn cycle',
    category: 'audit_only',
    strictGated: false,
    notes: 'Giữ nguyên công thức respawn & determinstic PRNG, kiểm toán qua WorldAudit V1.3.',
  },
  {
    id: 'faction.destroyed_invariant_check',
    domain: 'factions',
    module: 'src/engine/storage.ts#migrateSaveData',
    operation: 'Destroyed faction invariant enforcement (0 territories, 0 manpower, huyet_nguyet non-sect)',
    category: 'governed',
    strictGated: true,
    notes: 'Khẳng định thế lực diệt vong và giữ nguyên huyet_nguyet không ép sectTier.',
  },
  {
    id: 'faction.world_sim_evolution',
    domain: 'factions',
    module: 'src/engine/simulation.ts',
    operation: 'Sect/Faction/SpecialOrg join & war declaration checks',
    category: 'audit_only',
    strictGated: false,
    notes: 'Hợp lệ qua governFactionMutation ở audit mode, bảo toàn huyet_nguyet.',
  },
  {
    id: 'world.location_dijkstra_travel',
    domain: 'world',
    module: 'src/engine/pathfinding.ts',
    operation: 'World/Continent/Region/Location graph traversal',
    category: 'audit_only',
    strictGated: false,
    notes: 'Giữ nguyên 100% tọa độ và thuật toán Dijkstra; kiểm tra cạnh đồ thị trong WorldAudit.',
  },
  {
    id: 'event.resolve_choice',
    domain: 'events',
    module: 'src/engine/simulation.ts#resolveEventChoice',
    operation: 'WorldEvent resolution, stale/duplicate callback & reward guard',
    category: 'governed',
    strictGated: true,
    notes: 'Kết hợp governEventSettlementV13 + V1.2.1 governRewardSettlement + EconomicLedger.',
  },
  {
    id: 'quest.accept_and_claim',
    domain: 'quests',
    module: 'src/engine/questCore.ts#acceptQuestCore|claimQuestRewardCore',
    operation: 'Quest accept, transition & duplicate claim idempotency guard',
    category: 'governed',
    strictGated: true,
    notes: 'Kết hợp checkQuestEligibility + governQuestTransitionV13 + V1.2.1 EconomicLedger.',
  },
  {
    id: 'dece.save_migration_pipeline',
    domain: 'dece',
    module: 'src/engine/storage.ts#migrateSaveData',
    operation: 'DECE apply-mode upgrade, unknown-field preservation, rollback & player_override protection',
    category: 'governed',
    strictGated: false,
    notes: 'Chạy DECE Detect->Plan->DryRun->Apply->Validate->Commit không làm đổi CURRENT_SCHEMA_VERSION=5.',
  },
  {
    id: 'dece.legacy_player_assets',
    domain: 'dece',
    module: 'src/engine/governance/adapters/LegacyDataAdapter.ts',
    operation: 'Preserve legacy v5 items & upgradedGrade without deletion',
    category: 'legacy',
    strictGated: false,
    notes: 'Bảo toàn tài sản cũ của người chơi.',
  },
];

export function summarizeV13EntityCoverage(): {
  totalPaths: number;
  governed: number;
  strictGated: number;
  auditOnly: number;
  legacy: number;
  bypass: number;
  unknown: number;
  governedPct: number;
  strictGatedPct: number;
  auditOnlyPct: number;
  legacyPct: number;
  inventoryAccountedPct: number;
  coveragePct: number;
} {
  const totalPaths = V13_ENTITY_COVERAGE_PATHS.length;
  const governed = V13_ENTITY_COVERAGE_PATHS.filter((p) => p.category === 'governed').length;
  const strictGated = V13_ENTITY_COVERAGE_PATHS.filter((p) => p.strictGated).length;
  const auditOnly = V13_ENTITY_COVERAGE_PATHS.filter((p) => p.category === 'audit_only').length;
  const legacy = V13_ENTITY_COVERAGE_PATHS.filter((p) => p.category === 'legacy').length;
  const bypass = V13_ENTITY_COVERAGE_PATHS.filter((p) => p.category === 'bypass').length;
  const unknown = V13_ENTITY_COVERAGE_PATHS.filter((p) => p.category === 'unknown').length;
  const pct = (n: number) => (totalPaths > 0 ? Math.round((n / totalPaths) * 1000) / 10 : 0);
  const governedPct = pct(governed);
  const strictGatedPct = pct(strictGated);
  const auditOnlyPct = pct(auditOnly);
  const legacyPct = pct(legacy);
  const accounted = governed + auditOnly + legacy;
  const inventoryAccountedPct = pct(accounted);
  return {
    totalPaths,
    governed,
    strictGated,
    auditOnly,
    legacy,
    bypass,
    unknown,
    governedPct,
    strictGatedPct,
    auditOnlyPct,
    legacyPct,
    inventoryAccountedPct,
    coveragePct: governedPct,
  };
}
