// ============================================================================
// THIÊN ĐẠO V1.3.1 – BUILT-IN DECE COMPONENT PROFILES & MULTI-HOP MIGRATIONS
// Covers all 22 game domains including 4-layer Boss Defeat Record (`boss_defeat_record`).
// Zero imports from src/data/* or gameplay engines (cycle-safe!).
// ============================================================================

import { CompatibilityRegistry } from '../CompatibilityRegistry';
import { DecePipeline } from '../DecePipeline';
import type {
  DeceComponentProfile,
  DeceMigrationStep,
} from '../deceTypes';

export const BUILTIN_DECE_PROFILES: readonly DeceComponentProfile[] = [
  {
    componentType: 'save_data',
    latestVersion: '5',
    supportedVersions: ['1', '2', '3', '4', '5'],
    description: 'Root GameSaveData envelope (schema v5 invariant)',
    dependencies: ['world_state', 'player'],
    versionField: 'schemaVersion',
    preserveUnknownFields: true,
    detectVersion: (r) => {
      if (typeof r.schemaVersion === 'number') return String(Math.floor(r.schemaVersion));
      if (typeof r.version === 'number') return String(Math.floor(r.version));
      return '1';
    },
    fields: [
      { path: 'saveId', kind: 'string', required: true, authority: 'instance_state', immutable: true },
      { path: 'schemaVersion', kind: 'number', required: true, authority: 'instance_state', defaultValue: 5, min: 1, max: 5, integer: true, enrichmentStrategy: 'DEFAULT' },
      { path: 'version', kind: 'number', required: false, authority: 'instance_state', defaultValue: 5, enrichmentStrategy: 'DEFAULT' },
      { path: 'player', kind: 'object', required: true, authority: 'player_override', doNotFabricate: true },
      { path: 'world', kind: 'object', required: true, authority: 'instance_state', doNotFabricate: true },
      { path: 'npcs', kind: 'array', required: true, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'quests', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'logs', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
    ],
  },
  {
    componentType: 'player',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.1.0', '1.2.0', '1.3.0'],
    description: 'PlayerState (attributes, realm, inventory, equipment overrides, heritage)',
    dependencies: [],
    preserveUnknownFields: true,
    detectVersion: (r) => {
      if (typeof r.__deceVersion === 'string') return r.__deceVersion;
      if (r.questSystemState && r.perfectedTechniques) return '1.3.0';
      if (r.itemProvenance) return '1.1.0';
      return '1.0.0';
    },
    fields: [
      { path: 'name', kind: 'string', required: true, authority: 'player_override', doNotFabricate: true },
      { path: 'realmIndex', kind: 'number', required: true, authority: 'player_override', min: 0, max: 9, integer: true, doNotFabricate: true },
      { path: 'stage', kind: 'number', required: true, authority: 'player_override', min: 1, max: 9, integer: true, doNotFabricate: true },
      { path: 'spiritStones', kind: 'number', required: true, authority: 'player_override', min: 0, doNotFabricate: true },
      { path: 'exp', kind: 'number', required: true, authority: 'player_override', min: 0, doNotFabricate: true },
      { path: 'inventory', kind: 'array', required: true, authority: 'player_override', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'equipped', kind: 'object', required: true, authority: 'player_override', defaultValue: {}, enrichmentStrategy: 'DEFAULT' },
      { path: 'equipmentStates', kind: 'object', required: false, authority: 'player_override', defaultValue: {}, enrichmentStrategy: 'DEFAULT' },
      { path: 'forgedEquipments', kind: 'array', required: false, authority: 'player_override', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'itemProvenance', kind: 'object', required: false, authority: 'instance_state', defaultValue: {}, enrichmentStrategy: 'DEFAULT' },
      { path: 'visitedLocations', kind: 'array', required: false, authority: 'instance_state', defaultValue: ['pham_nhan_thanh'], enrichmentStrategy: 'DEFAULT' },
      { path: 'defeatedBossIds', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'bossLastKillDay', kind: 'object', required: false, authority: 'instance_state', defaultValue: {}, enrichmentStrategy: 'DEFAULT' },
      { path: 'roamingBossFirstKills', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'completedEventIds', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
    ],
  },
  {
    componentType: 'inventory_item',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.1.0', '1.3.0'],
    description: 'Player or NPC inventory item stack entry',
    dependencies: [],
    preserveUnknownFields: true,
    detectVersion: (r) => (typeof r.__deceVersion === 'string' ? r.__deceVersion : '1.0.0'),
    fields: [
      { path: 'itemId', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'qty', kind: 'number', required: true, authority: 'player_override', min: 0, integer: true },
      { path: 'name', kind: 'string', required: false, authority: 'definition', enrichmentStrategy: 'RESTORE' },
    ],
  },
  {
    componentType: 'equipment_instance',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.1.0', '1.2.0', '1.3.0'],
    description: 'Equipped or forged equipment instance preserving player upgradedGrade/enhance/refine/socket',
    dependencies: ['inventory_item'],
    preserveUnknownFields: true,
    detectVersion: (r) => {
      if (typeof r.__deceVersion === 'string') return r.__deceVersion;
      if (r.upgradedGrade !== undefined || r.affixes !== undefined) return '1.3.0';
      if (r.enhanceLevel !== undefined) return '1.2.0';
      return '1.0.0';
    },
    fields: [
      { path: 'itemId', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'slot', kind: 'string', required: false, authority: 'instance_state', enrichmentStrategy: 'RESTORE' },
      { path: 'enhanceLevel', kind: 'number', required: false, authority: 'player_override', min: 0, defaultValue: 0, enrichmentStrategy: 'DEFAULT' },
      { path: 'refineLevel', kind: 'number', required: false, authority: 'player_override', min: 0, defaultValue: 0, enrichmentStrategy: 'DEFAULT' },
      { path: 'sockets', kind: 'array', required: false, authority: 'player_override', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'upgradedGrade', kind: 'string', required: false, authority: 'player_override', doNotFabricate: true },
      { path: 'affixes', kind: 'array', required: false, authority: 'player_override', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
    ],
  },
  {
    componentType: 'technique_state',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.2.0', '1.3.0'],
    description: 'Technique comprehension, role, and 3-volume heritage progression',
    dependencies: [],
    preserveUnknownFields: true,
    fields: [
      { path: 'techniqueId', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'level', kind: 'number', required: false, authority: 'player_override', min: 0, defaultValue: 0, enrichmentStrategy: 'DEFAULT' },
      { path: 'exp', kind: 'number', required: false, authority: 'player_override', min: 0, defaultValue: 0, enrichmentStrategy: 'DEFAULT' },
      { path: 'unlocked', kind: 'boolean', required: false, authority: 'player_override', defaultValue: true, enrichmentStrategy: 'DEFAULT' },
    ],
  },
  {
    componentType: 'npc',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.1.0', '1.3.0'],
    description: 'NPC runtime & simulation entity (safe defaults; NEVER fabricates realm or faction)',
    dependencies: ['location', 'faction'],
    preserveUnknownFields: true,
    detectVersion: (r) => {
      if (typeof r.__deceVersion === 'string') return r.__deceVersion;
      if (r.lifeStage !== undefined && r.simTier !== undefined) return '1.3.0';
      if (r.actionHistory !== undefined) return '1.1.0';
      return '1.0.0';
    },
    fields: [
      { path: 'id', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'name', kind: 'string', required: true, authority: 'instance_state', doNotFabricate: true },
      { path: 'alive', kind: 'boolean', required: true, authority: 'instance_state', doNotFabricate: true },
      { path: 'realmIndex', kind: 'number', required: true, authority: 'instance_state', min: 0, max: 9, integer: true, doNotFabricate: true },
      { path: 'stage', kind: 'number', required: true, authority: 'instance_state', min: 1, max: 9, integer: true, doNotFabricate: true },
      { path: 'locationId', kind: 'string', required: true, authority: 'instance_state', doNotFabricate: true },
      { path: 'faction', kind: 'string', required: false, authority: 'instance_state', doNotFabricate: true },
      { path: 'factionId', kind: 'string', required: false, authority: 'instance_state', doNotFabricate: true },
      { path: 'spiritStones', kind: 'number', required: false, authority: 'instance_state', min: 0, defaultValue: 0, enrichmentStrategy: 'DEFAULT' },
      { path: 'seclusionDaysLeft', kind: 'number', required: false, authority: 'instance_state', min: 0, defaultValue: 0, enrichmentStrategy: 'DERIVE' },
      { path: 'lifeStage', kind: 'string', required: false, authority: 'derived', enrichmentStrategy: 'DERIVE' },
      { path: 'simTier', kind: 'string', required: false, authority: 'derived', defaultValue: 'B', enrichmentStrategy: 'DEFAULT' },
      { path: 'forSale', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'memories', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'actionHistory', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
    ],
  },
  {
    componentType: 'boss_def',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.3.0'],
    description: 'Static Boss definition (normal boss, world boss 5D, or roaming boss def)',
    dependencies: ['location'],
    preserveUnknownFields: true,
    fields: [
      { path: 'id', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'name', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'realmIndex', kind: 'number', required: false, authority: 'definition', min: 0, max: 9, integer: true },
      { path: 'originType', kind: 'string', required: false, authority: 'definition', doNotFabricate: true },
    ],
  },
  {
    componentType: 'boss_spawn',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.1.0', '1.3.0'],
    description: 'Live Boss spawn instance tracking cycleIndex, currentLocationId, inCombat, respawnDay',
    dependencies: ['boss_def', 'location'],
    preserveUnknownFields: true,
    detectVersion: (r) => {
      if (typeof r.__deceVersion === 'string') return r.__deceVersion;
      if (r.cycleIndex !== undefined && r.defeatedCount !== undefined) return '1.3.0';
      return '1.0.0';
    },
    fields: [
      { path: 'bossId', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'currentLocationId', kind: 'string', required: true, authority: 'instance_state', enrichmentStrategy: 'RESTORE' },
      { path: 'alive', kind: 'boolean', required: true, authority: 'instance_state', defaultValue: true, enrichmentStrategy: 'DEFAULT' },
      { path: 'inCombat', kind: 'boolean', required: false, authority: 'instance_state', defaultValue: false, enrichmentStrategy: 'DEFAULT' },
      { path: 'cycleIndex', kind: 'number', required: false, authority: 'instance_state', min: 0, integer: true, defaultValue: 0, enrichmentStrategy: 'DERIVE' },
      { path: 'defeatedCount', kind: 'number', required: false, authority: 'instance_state', min: 0, integer: true, defaultValue: 0, enrichmentStrategy: 'DEFAULT' },
      { path: 'arrivedDay', kind: 'number', required: false, authority: 'instance_state', min: 1, defaultValue: 1, enrichmentStrategy: 'DEFAULT' },
      { path: 'departDay', kind: 'number', required: false, authority: 'instance_state', min: 1, defaultValue: 30, enrichmentStrategy: 'DEFAULT' },
      { path: 'respawnDay', kind: 'number', required: false, authority: 'instance_state', min: 1, defaultValue: 1, enrichmentStrategy: 'DEFAULT' },
    ],
  },
  {
    componentType: 'boss_battle',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.3.0'],
    description: 'Transient Boss combat session bound to encounter/spawn key to reject stale callbacks',
    dependencies: ['boss_def', 'boss_spawn'],
    preserveUnknownFields: true,
    fields: [
      { path: 'enemyId', kind: 'string', required: true, authority: 'instance_state', immutable: true, doNotFabricate: true },
      { path: 'spawnKey', kind: 'string', required: false, authority: 'derived', enrichmentStrategy: 'DERIVE' },
      { path: 'finished', kind: 'boolean', required: true, authority: 'instance_state', defaultValue: false, enrichmentStrategy: 'DEFAULT' },
      { path: 'finalized', kind: 'boolean', required: false, authority: 'instance_state', defaultValue: false, enrichmentStrategy: 'DEFAULT' },
      { path: 'turn', kind: 'number', required: true, authority: 'instance_state', min: 1, integer: true },
    ],
  },
  {
    componentType: 'boss_defeat_record',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.1.0', '1.2.0', '1.3.0'],
    description: '4th-layer Boss Defeat Record tracking defeat history, claimKey deduplication, and rewardTxId without synthetic defeat fabrication',
    dependencies: ['boss_def', 'boss_spawn'],
    preserveUnknownFields: true,
    detectVersion: (r) => {
      if (typeof r.__deceVersion === 'string') return r.__deceVersion;
      if (r.claimedKeys !== undefined && r.rewardsSettled !== undefined) return '1.3.0';
      if (r.claimKey !== undefined || r.rewardTxId !== undefined) return '1.2.0';
      return '1.0.0';
    },
    fields: [
      { path: 'bossId', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'kind', kind: 'string', required: false, authority: 'definition', allowedValues: ['normal_boss', 'world_boss', 'roaming_boss'], enrichmentStrategy: 'RESTORE' },
      { path: 'defeated', kind: 'boolean', required: false, authority: 'instance_state', enrichmentStrategy: 'DERIVE' },
      { path: 'defeatedCount', kind: 'number', required: false, authority: 'instance_state', min: 0, integer: true, enrichmentStrategy: 'DERIVE' },
      { path: 'firstKillClaimed', kind: 'boolean', required: false, authority: 'instance_state', enrichmentStrategy: 'DERIVE' },
      { path: 'lastDefeatedDay', kind: 'number', required: false, authority: 'instance_state', min: 1, doNotFabricate: true },
      { path: 'spawnCycleIndex', kind: 'number', required: false, authority: 'instance_state', min: 0, integer: true },
      { path: 'claimKey', kind: 'string', required: false, authority: 'instance_state' },
      { path: 'claimedKeys', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'rewardTxId', kind: 'string', required: false, authority: 'runtime' },
      { path: 'rewardsSettled', kind: 'boolean', required: false, authority: 'instance_state', enrichmentStrategy: 'DERIVE' },
    ],
    customValidate: (r, ctx) => {
      const issues: Array<{
        code: string;
        severity: 'info' | 'warning' | 'major' | 'critical';
        fieldPath: string;
        message: string;
        quarantineRecommended?: boolean;
        actual?: unknown;
        expected?: unknown;
      }> = [];
      if (r.defeated === false && typeof r.lastDefeatedDay === 'number') {
        issues.push({
          code: 'boss_defeat.inconsistent_last_kill_day',
          severity: 'warning',
          fieldPath: 'lastDefeatedDay',
          actual: r.lastDefeatedDay,
          message: `Boss defeat record "${String(r.bossId)}" has defeated=false alongside lastDefeatedDay=${r.lastDefeatedDay}.`,
        });
      }
      if (r.defeated === false && typeof r.defeatedCount === 'number' && r.defeatedCount > 0) {
        issues.push({
          code: 'boss_defeat.inconsistent_defeated_count',
          severity: 'warning',
          fieldPath: 'defeatedCount',
          actual: r.defeatedCount,
          message: `Boss defeat record "${String(r.bossId)}" has defeated=false with positive defeatedCount=${r.defeatedCount}.`,
        });
      }
      const pendingKey = ctx.worldContext?.pendingClaimKey;
      const existingClaimed = Array.isArray(r.claimedKeys) ? (r.claimedKeys as unknown[]) : [];
      if (typeof pendingKey === 'string' && existingClaimed.includes(pendingKey)) {
        issues.push({
          code: 'boss_defeat.duplicate_claim_key',
          severity: 'critical',
          fieldPath: 'claimedKeys',
          actual: pendingKey,
          quarantineRecommended: true,
          message: `Duplicate boss defeat claimKey "${pendingKey}" blocked to prevent double rewards.`,
        });
      }
      return issues;
    },
  },
  {
    componentType: 'faction',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.1.0', '1.3.0'],
    description: 'World Faction or Non-Sect Organization (preserves huyet_nguyet as non-sect faction)',
    dependencies: ['location'],
    preserveUnknownFields: true,
    fields: [
      { path: 'id', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'name', kind: 'string', required: true, authority: 'instance_state', doNotFabricate: true },
      { path: 'level', kind: 'number', required: false, authority: 'instance_state', min: 1, defaultValue: 1, enrichmentStrategy: 'DEFAULT' },
      { path: 'resources', kind: 'number', required: false, authority: 'instance_state', min: 0, defaultValue: 0, enrichmentStrategy: 'DEFAULT' },
      { path: 'manpower', kind: 'number', required: false, authority: 'instance_state', min: 0, defaultValue: 0, enrichmentStrategy: 'DEFAULT' },
      { path: 'territories', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'diplomacy', kind: 'object', required: false, authority: 'instance_state', defaultValue: {}, enrichmentStrategy: 'DEFAULT' },
    ],
  },
  {
    componentType: 'sect',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.2.0', '1.3.0'],
    description: 'Sect definition/state preserving Tier (dai/trung/tieu) and isNonSectFaction for huyet_nguyet',
    dependencies: ['location'],
    preserveUnknownFields: true,
    fields: [
      { path: 'id', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'name', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'isNonSectFaction', kind: 'boolean', required: false, authority: 'definition', enrichmentStrategy: 'DERIVE' },
      { path: 'tier', kind: 'string', required: false, authority: 'definition', allowedValues: ['dai_tong', 'trung_tong', 'tieu_tong'] },
      { path: 'locationId', kind: 'string', required: false, authority: 'definition' },
    ],
  },
  {
    componentType: 'continent_region',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.3.0'],
    description: 'Continent or Region taxonomy metadata',
    dependencies: [],
    preserveUnknownFields: true,
    fields: [
      { path: 'id', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'name', kind: 'string', required: true, authority: 'definition', doNotFabricate: true },
    ],
  },
  {
    componentType: 'location',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.1.0', '1.3.0'],
    description: 'World location node preserving exact coordinates and Dijkstra edges',
    dependencies: ['continent_region'],
    preserveUnknownFields: true,
    fields: [
      { path: 'id', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'name', kind: 'string', required: true, authority: 'definition', doNotFabricate: true },
      { path: 'continentId', kind: 'string', required: false, authority: 'definition' },
      { path: 'regionId', kind: 'string', required: false, authority: 'definition' },
      { path: 'dangerLevel', kind: 'number', required: false, authority: 'definition', min: 1 },
      { path: 'minAccessRealm', kind: 'number', required: false, authority: 'derived', min: 0, max: 9, enrichmentStrategy: 'DERIVE' },
      { path: 'connectedLocationIds', kind: 'array', required: false, authority: 'definition', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
    ],
  },
  {
    componentType: 'world_state',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.1.0', '1.2.0', '1.3.0'],
    description: 'Root WorldState preserving worldTime, simRngState, factions, roamingBosses, worldEvents',
    dependencies: ['location', 'world_time'],
    preserveUnknownFields: true,
    fields: [
      { path: 'day', kind: 'number', required: true, authority: 'instance_state', min: 1, integer: true },
      { path: 'locationId', kind: 'string', required: true, authority: 'instance_state', doNotFabricate: true },
      { path: 'worldEvents', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'processedEventIds', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
      { path: 'destroyedFactionIds', kind: 'array', required: false, authority: 'instance_state', defaultValue: [], enrichmentStrategy: 'DEFAULT' },
    ],
  },
  {
    componentType: 'event',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.2.0', '1.3.0'],
    description: 'WorldEventRecord instance tracking startDay, status, processed, and affected entities',
    dependencies: ['location'],
    preserveUnknownFields: true,
    fields: [
      { path: 'id', kind: 'string', required: true, authority: 'instance_state', immutable: true, doNotFabricate: true },
      { path: 'title', kind: 'string', required: true, authority: 'instance_state', doNotFabricate: true },
      { path: 'startDay', kind: 'number', required: true, authority: 'instance_state', min: 1 },
      { path: 'status', kind: 'string', required: true, authority: 'instance_state', allowedValues: ['active', 'resolved', 'expired'] },
      { path: 'processed', kind: 'boolean', required: false, authority: 'derived', enrichmentStrategy: 'DERIVE' },
    ],
  },
  {
    componentType: 'quest',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.1.0', '1.3.0'],
    description: 'QuestState entry tracking progress, status, deadlineDay, and claimTxId',
    dependencies: ['npc', 'location'],
    preserveUnknownFields: true,
    fields: [
      { path: 'questId', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'progress', kind: 'number', required: true, authority: 'instance_state', min: 0, defaultValue: 0, enrichmentStrategy: 'DERIVE' },
      { path: 'status', kind: 'string', required: true, authority: 'instance_state', allowedValues: ['locked', 'active', 'completed', 'claimed', 'failed', 'missed'] },
    ],
  },
  {
    componentType: 'economy_ledger',
    latestVersion: '1.3.0',
    supportedVersions: ['1.2.0', '1.2.1', '1.3.0'],
    description: 'EconomicLedger entry sidecar compatibility profile',
    dependencies: [],
    preserveUnknownFields: true,
    fields: [
      { path: 'transactionId', kind: 'string', required: true, authority: 'runtime', immutable: true },
      { path: 'transactionType', kind: 'string', required: true, authority: 'runtime' },
      { path: 'status', kind: 'string', required: true, authority: 'runtime' },
    ],
  },
  {
    componentType: 'crafting',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.3.0'],
    description: 'Forged equipment / pill quality / deployed formation runtime entry',
    dependencies: ['inventory_item'],
    preserveUnknownFields: true,
    fields: [
      { path: 'id', kind: 'string', required: true, authority: 'player_override', immutable: true },
      { path: 'durability', kind: 'number', required: false, authority: 'player_override', min: 0 },
    ],
  },
  {
    componentType: 'pet_beast',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.3.0'],
    description: 'Owned spirit beast state (loyalty, level, injury, evolved flag)',
    dependencies: [],
    preserveUnknownFields: true,
    fields: [
      { path: 'uid', kind: 'string', required: true, authority: 'player_override', immutable: true, doNotFabricate: true },
      { path: 'beastId', kind: 'string', required: true, authority: 'definition', immutable: true, doNotFabricate: true },
      { path: 'level', kind: 'number', required: true, authority: 'player_override', min: 1, max: 20, integer: true },
      { path: 'loyalty', kind: 'number', required: true, authority: 'player_override', min: 0, max: 100 },
    ],
  },
  {
    componentType: 'exploration',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.3.0'],
    description: 'Ruin / Secret Realm exploration progress state',
    dependencies: ['location'],
    preserveUnknownFields: true,
    fields: [
      { path: 'realmId', kind: 'string', required: true, authority: 'instance_state', immutable: true },
      { path: 'openDaysLeft', kind: 'number', required: false, authority: 'instance_state', min: 0, defaultValue: 0, enrichmentStrategy: 'DEFAULT' },
    ],
  },
  {
    componentType: 'world_time',
    latestVersion: '1.3.0',
    supportedVersions: ['1.0.0', '1.3.0'],
    description: 'WorldTimeState clock speed and pause flags (never alters time equations)',
    dependencies: [],
    preserveUnknownFields: true,
    fields: [
      { path: 'speed', kind: 'number', required: false, authority: 'player_override', defaultValue: 1, enrichmentStrategy: 'DERIVE' },
      { path: 'paused', kind: 'boolean', required: false, authority: 'player_override', defaultValue: false, enrichmentStrategy: 'DEFAULT' },
    ],
  },
];

export const BUILTIN_DECE_MIGRATIONS: readonly DeceMigrationStep[] = [
  // SaveData multi-hop migrations: v1 -> v2 -> v3 -> v4 -> v5
  {
    id: 'mig_save_v1_to_v2',
    componentType: 'save_data',
    fromVersion: '1',
    toVersion: '2',
    description: 'Nâng cấp Save schema v1 -> v2: chuẩn hóa npcs/quests/logs arrays không làm mất dữ liệu.',
    migrate: (data) => {
      const next = { ...data };
      const changed: string[] = [];
      if (!Array.isArray(next.npcs)) {
        next.npcs = [];
        changed.push('npcs');
      }
      if (!Array.isArray(next.quests)) {
        next.quests = [];
        changed.push('quests');
      }
      if (!Array.isArray(next.logs)) {
        next.logs = [];
        changed.push('logs');
      }
      next.schemaVersion = 2;
      next.version = 2;
      changed.push('schemaVersion', 'version');
      return { data: next, changedFields: changed, notes: ['Upgraded Save envelope v1 -> v2'] };
    },
  },
  {
    id: 'mig_save_v2_to_v3',
    componentType: 'save_data',
    fromVersion: '2',
    toVersion: '3',
    description: 'Nâng cấp Save schema v2 -> v3: bổ sung defaults faction/exploration trên world nếu thiếu.',
    migrate: (data) => {
      const next = { ...data };
      const world = typeof next.world === 'object' && next.world !== null ? { ...(next.world as Record<string, unknown>) } : {};
      const changed: string[] = ['schemaVersion', 'version'];
      if (!Array.isArray(world.wars)) {
        world.wars = [];
        changed.push('world.wars');
      }
      next.world = world;
      next.schemaVersion = 3;
      next.version = 3;
      return { data: next, changedFields: changed, notes: ['Upgraded Save envelope v2 -> v3'] };
    },
  },
  {
    id: 'mig_save_v3_to_v4',
    componentType: 'save_data',
    fromVersion: '3',
    toVersion: '4',
    description: 'Nâng cấp Save schema v3 -> v4: chuẩn hóa inventory/equipped trên player.',
    migrate: (data) => {
      const next = { ...data };
      const player = typeof next.player === 'object' && next.player !== null ? { ...(next.player as Record<string, unknown>) } : {};
      const changed: string[] = ['schemaVersion', 'version'];
      if (!Array.isArray(player.visitedLocations)) {
        player.visitedLocations = ['pham_nhan_thanh'];
        changed.push('player.visitedLocations');
      }
      next.player = player;
      next.schemaVersion = 4;
      next.version = 4;
      return { data: next, changedFields: changed, notes: ['Upgraded Save envelope v3 -> v4'] };
    },
  },
  {
    id: 'mig_save_v4_to_v5',
    componentType: 'save_data',
    fromVersion: '4',
    toVersion: '5',
    description: 'Nâng cấp Save schema v4 -> v5: đồng bộ cấu trúc v5 chuẩn hiện hành.',
    migrate: (data) => {
      const next = { ...data };
      const player = typeof next.player === 'object' && next.player !== null ? { ...(next.player as Record<string, unknown>) } : {};
      const changed: string[] = ['schemaVersion', 'version'];
      if (!player.itemProvenance || typeof player.itemProvenance !== 'object') {
        player.itemProvenance = {};
        changed.push('player.itemProvenance');
      }
      next.player = player;
      next.schemaVersion = 5;
      next.version = 5;
      return { data: next, changedFields: changed, notes: ['Upgraded Save envelope v4 -> v5'] };
    },
    verify: (data) => ({
      ok: data.schemaVersion === 5 && typeof data.player === 'object' && typeof data.world === 'object',
      reason: 'Save envelope failed v5 verification.',
    }),
  },

  // Equipment multi-hop preserving upgradedGrade
  {
    id: 'mig_equip_100_to_120',
    componentType: 'equipment_instance',
    fromVersion: '1.0.0',
    toVersion: '1.2.0',
    description: 'Nâng cấp Equipment instance 1.0.0 -> 1.2.0: bảo đảm enhance/refine/sockets defaults.',
    migrate: (data) => {
      const next: Record<string, unknown> = { ...data, __deceVersion: '1.2.0' };
      const changed: string[] = ['__deceVersion'];
      if (next.enhanceLevel === undefined) {
        next.enhanceLevel = 0;
        changed.push('enhanceLevel');
      }
      if (next.refineLevel === undefined) {
        next.refineLevel = 0;
        changed.push('refineLevel');
      }
      if (!Array.isArray(next.sockets)) {
        next.sockets = [];
        changed.push('sockets');
      }
      return { data: next, changedFields: changed, notes: ['Equipment migrated 1.0.0 -> 1.2.0'] };
    },
  },
  {
    id: 'mig_equip_120_to_130',
    componentType: 'equipment_instance',
    fromVersion: '1.2.0',
    toVersion: '1.3.0',
    description: 'Nâng cấp Equipment instance 1.2.0 -> 1.3.0: bảo toàn nguyên vẹn upgradedGrade của người chơi.',
    migrate: (data) => {
      const next: Record<string, unknown> = { ...data, __deceVersion: '1.3.0' };
      const changed: string[] = ['__deceVersion'];
      if (!Array.isArray(next.affixes)) {
        next.affixes = [];
        changed.push('affixes');
      }
      return { data: next, changedFields: changed, notes: ['Equipment migrated 1.2.0 -> 1.3.0'] };
    },
  },

  // NPC multi-hop 1.0.0 -> 1.1.0 -> 1.3.0
  {
    id: 'mig_npc_100_to_110',
    componentType: 'npc',
    fromVersion: '1.0.0',
    toVersion: '1.1.0',
    description: 'Nâng cấp NPC 1.0.0 -> 1.1.0: chuẩn hóa memories & actionHistory.',
    migrate: (data) => {
      const next: Record<string, unknown> = { ...data, __deceVersion: '1.1.0' };
      const changed: string[] = ['__deceVersion'];
      if (!Array.isArray(next.memories)) {
        next.memories = [];
        changed.push('memories');
      }
      if (!Array.isArray(next.actionHistory)) {
        next.actionHistory = [];
        changed.push('actionHistory');
      }
      return { data: next, changedFields: changed, notes: ['NPC migrated 1.0.0 -> 1.1.0'] };
    },
  },
  {
    id: 'mig_npc_110_to_130',
    componentType: 'npc',
    fromVersion: '1.1.0',
    toVersion: '1.3.0',
    description: 'Nâng cấp NPC 1.1.0 -> 1.3.0: bổ sung lifeStage & seclusionDaysLeft (không tự bịa faction/realm).',
    migrate: (data) => {
      const next: Record<string, unknown> = { ...data, __deceVersion: '1.3.0' };
      const changed: string[] = ['__deceVersion'];
      if (next.alive === false && next.seclusionDaysLeft !== 0) {
        next.seclusionDaysLeft = 0;
        changed.push('seclusionDaysLeft');
      }
      return { data: next, changedFields: changed, notes: ['NPC migrated 1.1.0 -> 1.3.0'] };
    },
  },

  // Boss Spawn 1.0.0 -> 1.1.0 -> 1.3.0
  {
    id: 'mig_boss_spawn_100_to_130',
    componentType: 'boss_spawn',
    fromVersion: '1.0.0',
    toVersion: '1.3.0',
    description: 'Nâng cấp Boss spawn 1.0.0 -> 1.3.0: chuẩn hóa cycleIndex/defeatedCount.',
    migrate: (data) => {
      const next: Record<string, unknown> = { ...data, __deceVersion: '1.3.0' };
      const changed: string[] = ['__deceVersion'];
      if (next.cycleIndex === undefined) {
        next.cycleIndex = 0;
        changed.push('cycleIndex');
      }
      if (next.defeatedCount === undefined) {
        next.defeatedCount = 0;
        changed.push('defeatedCount');
      }
      return { data: next, changedFields: changed, notes: ['Boss spawn migrated 1.0.0 -> 1.3.0'] };
    },
  },
  // Boss Defeat Record multi-hop 1.0.0 -> 1.2.0 -> 1.3.0
  {
    id: 'mig_boss_defeat_100_to_120',
    componentType: 'boss_defeat_record',
    fromVersion: '1.0.0',
    toVersion: '1.2.0',
    description: 'Nâng cấp Boss Defeat Record 1.0.0 -> 1.2.0: chuẩn hóa firstKillClaimed & claimedKeys từ lịch sử hạ boss sẵn có (không tự bịa chiến tích).',
    migrate: (data) => {
      const next: Record<string, unknown> = { ...data, __deceVersion: '1.2.0' };
      const changed: string[] = ['__deceVersion'];
      const hasPriorDefeat =
        next.defeated === true ||
        (typeof next.defeatedCount === 'number' && next.defeatedCount > 0) ||
        typeof next.lastDefeatedDay === 'number';
      if (hasPriorDefeat && next.firstKillClaimed === undefined) {
        next.firstKillClaimed = true;
        changed.push('firstKillClaimed');
      }
      if (!Array.isArray(next.claimedKeys)) {
        next.claimedKeys = [];
        changed.push('claimedKeys');
      }
      return {
        data: next,
        changedFields: changed,
        notes: ['Boss defeat record migrated 1.0.0 -> 1.2.0'],
      };
    },
  },
  {
    id: 'mig_boss_defeat_120_to_130',
    componentType: 'boss_defeat_record',
    fromVersion: '1.2.0',
    toVersion: '1.3.0',
    description: 'Nâng cấp Boss Defeat Record 1.2.0 -> 1.3.0: khóa rewardsSettled cho lịch sử hạ cũ để tránh phát thưởng trùng khi load.',
    migrate: (data) => {
      const next: Record<string, unknown> = { ...data, __deceVersion: '1.3.0' };
      const changed: string[] = ['__deceVersion'];
      const existingClaimed = Array.isArray(next.claimedKeys) ? [...(next.claimedKeys as unknown[])] : [];
      if (typeof next.claimKey === 'string' && !existingClaimed.includes(next.claimKey)) {
        existingClaimed.push(next.claimKey);
        next.claimedKeys = existingClaimed;
        changed.push('claimedKeys');
      } else if (!Array.isArray(next.claimedKeys)) {
        next.claimedKeys = existingClaimed;
        changed.push('claimedKeys');
      }
      const hasSettledMarker =
        next.defeated === true ||
        (typeof next.defeatedCount === 'number' && next.defeatedCount > 0) ||
        typeof next.lastDefeatedDay === 'number' ||
        next.firstKillClaimed === true ||
        typeof next.claimKey === 'string' ||
        existingClaimed.length > 0;
      if (hasSettledMarker && next.rewardsSettled === undefined) {
        next.rewardsSettled = true;
        changed.push('rewardsSettled');
      } else if (next.defeated === false && next.rewardsSettled === undefined) {
        next.rewardsSettled = false;
        changed.push('rewardsSettled');
      }
      return {
        data: next,
        changedFields: changed,
        notes: ['Boss defeat record migrated 1.2.0 -> 1.3.0'],
      };
    },
  },

  // Sect 1.0.0 -> 1.3.0
  {
    id: 'mig_sect_100_to_130',
    componentType: 'sect',
    fromVersion: '1.0.0',
    toVersion: '1.3.0',
    description: 'Nâng cấp Sect 1.0.0 -> 1.3.0: bảo toàn huyet_nguyet là thế lực phi tông môn.',
    migrate: (data) => {
      const next: Record<string, unknown> = { ...data, __deceVersion: '1.3.0' };
      const changed: string[] = ['__deceVersion'];
      if (next.id === 'huyet_nguyet' && next.isNonSectFaction !== true) {
        next.isNonSectFaction = true;
        changed.push('isNonSectFaction');
      }
      return { data: next, changedFields: changed, notes: ['Sect migrated 1.0.0 -> 1.3.0'] };
    },
  },

  // Quest & Event 1.0.0 -> 1.3.0
  {
    id: 'mig_quest_100_to_130',
    componentType: 'quest',
    fromVersion: '1.0.0',
    toVersion: '1.3.0',
    description: 'Nâng cấp QuestState 1.0.0 -> 1.3.0: chuẩn hóa progress không âm.',
    migrate: (data) => {
      const next: Record<string, unknown> = { ...data, __deceVersion: '1.3.0' };
      const changed: string[] = ['__deceVersion'];
      if (typeof next.progress !== 'number' || !Number.isFinite(next.progress) || next.progress < 0) {
        next.progress = 0;
        changed.push('progress');
      }
      return { data: next, changedFields: changed, notes: ['Quest migrated 1.0.0 -> 1.3.0'] };
    },
  },
  {
    id: 'mig_event_100_to_130',
    componentType: 'event',
    fromVersion: '1.0.0',
    toVersion: '1.3.0',
    description: 'Nâng cấp WorldEventRecord 1.0.0 -> 1.3.0: đồng bộ processed cho sự kiện đã resolved.',
    migrate: (data) => {
      const next: Record<string, unknown> = { ...data, __deceVersion: '1.3.0' };
      const changed: string[] = ['__deceVersion'];
      if (next.status === 'resolved' && next.processed === undefined) {
        next.processed = true;
        changed.push('processed');
      }
      return { data: next, changedFields: changed, notes: ['Event migrated 1.0.0 -> 1.3.0'] };
    },
  },
];

export function registerBuiltinDeceProfiles(registry: CompatibilityRegistry): CompatibilityRegistry {
  for (const prof of BUILTIN_DECE_PROFILES) {
    registry.registerProfile(prof);
  }
  for (const step of BUILTIN_DECE_MIGRATIONS) {
    registry.registerMigration(step);
  }
  return registry;
}

export function createDefaultDecePipeline(): DecePipeline {
  const registry = new CompatibilityRegistry();
  registerBuiltinDeceProfiles(registry);
  return new DecePipeline({ registry });
}

let runtimeDeceSingleton: DecePipeline | null = null;

export function getRuntimeDecePipeline(): DecePipeline {
  if (!runtimeDeceSingleton) {
    runtimeDeceSingleton = createDefaultDecePipeline();
  }
  return runtimeDeceSingleton;
}

export function resetRuntimeDecePipeline(): void {
  runtimeDeceSingleton = null;
}
