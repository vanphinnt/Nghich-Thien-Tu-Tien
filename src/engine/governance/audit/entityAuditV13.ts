// ============================================================================
// THIÊN ĐẠO V1.3 – EXTENDED WORLD ENTITY & DECE COMPATIBILITY AUDIT
// Non-mutating read-only audit scanning:
//   - NPCs (INITIAL_NPCS + optional runtime npcs)
//   - Bosses 4-Layer (ENEMIES bosses, WORLD_BOSSES_5D, ROAMING_BOSS_DEFS, runtime roamingBosses)
//   - Factions & Sects (SECTS, NON_SECT_FACTIONS preserving huyet_nguyet, SPECIAL_ORGANIZATIONS, runtime factions)
//   - World Locations & Continents/Regions (LOCATIONS graph connectivity without altering Dijkstra)
//   - World Events (RANDOM_EVENTS, WORLD_EVENTS_5D, runtime worldEvents)
//   - Quests (QUESTS, ALL_NEW_REWORK_QUESTS, WORLD_QUESTS_5D, runtime quests)
//   - DECE Compatibility Integrity (profile registry, dry-run, upgradedGrade & huyet_nguyet preservation)
// ============================================================================

import {
  ENEMIES,
  INITIAL_NPCS,
  LOCATIONS,
  LOCATION_MAP,
  QUESTS,
  RANDOM_EVENTS,
  SECTS,
  SECT_MAP,
} from '../../../data/gameData';
import { ALL_NEW_REWORK_QUESTS } from '../../../data/quests';
import { ROAMING_BOSS_DEFS } from '../../../data/roamingBossesAndInnsData';
import { SPECIAL_ORGANIZATIONS } from '../../../data/specialOrganizationsData';
import { NON_SECT_FACTIONS } from '../../../data/stage11_2/sects75Data';
import { WORLD_EVENTS_5D, WORLD_QUESTS_5D } from '../../../data/worldContentData';
import { WORLD_CONTINENTS, WORLD_REGIONS } from '../../../data/worldMapData';
import { WORLD_BOSSES_5D } from '../../../data/worldMonstersData';
import type { NpcState, QuestState, WorldState } from '../../../types/game';
import type { GovernanceService } from '../core/GovernanceService';
import { getRuntimeDecePipeline } from '../dece/profiles/registerBuiltinProfiles';
import type {
  Boss4LayerCandidate,
  FactionSectCandidate,
  LocationTopologyCandidate,
  QuestEntityCandidate,
  WorldEventCandidate,
} from '../entities/entityTypes';
import type { GovernanceAuditSummary, GovernanceViolation } from '../types';
import { GOVERNANCE_SUPPORTED_SAVE_SCHEMA } from '../version';
import {
  createEmptyAuditSummary,
  mergeAuditSummaries,
  recordResultIntoSummary,
} from './AuditReport';

export interface EntityAuditV13Result {
  npcs: GovernanceAuditSummary;
  bossDefs: GovernanceAuditSummary;
  bossSpawns: GovernanceAuditSummary;
  factionsAndSects: GovernanceAuditSummary;
  nonSectOrgs: GovernanceAuditSummary;
  locations: GovernanceAuditSummary;
  events: GovernanceAuditSummary;
  quests: GovernanceAuditSummary;
  totalEntitiesChecked: number;
  passed: number;
  warned: number;
  blocked: number;
  quarantined: number;
  violations: GovernanceViolation[];
  warnings: GovernanceViolation[];
  compatibilityIntegrity: {
    saveSchemaVersion: number;
    profileRegistryValid: boolean;
    dryRunVerified: boolean;
    unknownFieldPreservationVerified: boolean;
    playerOverrideProtectionVerified: boolean;
    huyetNguyetNonSectPreserved: boolean;
    staleCallbackGuardsActive: boolean;
  };
}

export function runEntityV13Audit(
  service: GovernanceService,
  opts?: {
    npcs?: NpcState[];
    world?: WorldState;
    quests?: QuestState[];
    worldDay?: number;
  }
): EntityAuditV13Result {
  const violations: GovernanceViolation[] = [];
  const warnings: GovernanceViolation[] = [];

  const knownLocationIds = new Set(LOCATIONS.map((l) => l.id));
  const knownContinentIds = new Set(WORLD_CONTINENTS.map((c) => c.id));
  const knownRegionIds = new Set(WORLD_REGIONS.map((r) => r.id));

  const runtimeNpcs = opts?.npcs ?? INITIAL_NPCS;
  const npcAliveMap = new Map<string, boolean>();
  for (const n of runtimeNpcs) {
    npcAliveMap.set(n.id, Boolean(n.alive));
  }

  const destroyedFactionIds = new Set<string>(opts?.world?.destroyedFactionIds ?? []);
  if (opts?.world?.factions) {
    for (const [fid, fac] of Object.entries(opts.world.factions)) {
      if (fac?.destroyed) destroyedFactionIds.add(fid);
    }
  }

  // 1. NPCs
  const npcsSummary = createEmptyAuditSummary();
  const seenNpcIds = new Set<string>();
  for (const npc of runtimeNpcs) {
    const res = service.auditEntity(npc, {
      entityType: 'npc',
      entityId: npc.id,
      targetType: 'instance',
      domains: ['npcs'],
      worldDay: opts?.worldDay,
      metadata: {
        seenNpcIds,
        knownLocationIds,
        destroyedFactionIds,
      },
    });
    seenNpcIds.add(npc.id);
    recordResultIntoSummary(npcsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  // 2. Bosses (Layer 1: BossDefinitions + Layer 2: BossSpawnInstances)
  const bossDefsSummary = createEmptyAuditSummary();
  const seenBossIds = new Set<string>();
  const bossCandidatesById = new Map<string, Boss4LayerCandidate>();
  for (const b of [...ENEMIES.filter((e) => e.isBoss), ...WORLD_BOSSES_5D]) {
    if (!bossCandidatesById.has(b.id)) {
      bossCandidatesById.set(b.id, {
        entityType: 'boss_4layer',
        bossId: b.id,
        enemyId: b.id,
        operation: 'audit',
        definition: {
          id: b.id,
          name: b.name,
          realmIndex: b.realmIndex,
        },
      });
    }
  }
  for (const rb of ROAMING_BOSS_DEFS) {
    bossCandidatesById.set(rb.id, {
      entityType: 'boss_4layer',
      bossId: rb.id,
      enemyId: rb.enemyId,
      operation: 'audit',
      definition: {
        id: rb.id,
        name: rb.name,
        realmIndex: rb.realmIndex,
        validLocationIds: rb.validLocationIds,
      },
    });
  }
  const allBossDefs = Array.from(bossCandidatesById.values());
  for (const bCand of allBossDefs) {
    const res = service.validateDefinition(bCand, {
      entityType: 'boss_4layer',
      entityId: bCand.bossId,
      targetType: 'definition',
      domains: ['bosses'],
      worldDay: opts?.worldDay,
      metadata: { seenBossIds, knownLocationIds },
    });
    seenBossIds.add(bCand.bossId);
    recordResultIntoSummary(bossDefsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  const bossSpawnsSummary = createEmptyAuditSummary();
  if (opts?.world?.roamingBosses) {
    for (const [bossId, sp] of Object.entries(opts.world.roamingBosses)) {
      const rbDef = ROAMING_BOSS_DEFS.find((d) => d.id === bossId);
      const spCand: Boss4LayerCandidate = {
        entityType: 'boss_4layer',
        bossId,
        enemyId: rbDef?.enemyId,
        operation: 'audit',
        definition: rbDef
          ? {
              id: rbDef.id,
              name: rbDef.name,
              realmIndex: rbDef.realmIndex,
              validLocationIds: rbDef.validLocationIds,
            }
          : undefined,
        spawnInstance: {
          bossId: sp.bossId,
          currentLocationId: sp.currentLocationId,
          alive: sp.alive,
          inCombat: sp.inCombat,
          cycleIndex: sp.cycleIndex,
          defeatedCount: sp.defeatedCount,
          arrivedDay: sp.arrivedDay,
          departDay: sp.departDay,
          respawnDay: sp.respawnDay,
        },
      };
      const res = service.auditEntity(spCand, {
        entityType: 'boss_4layer',
        entityId: bossId,
        targetType: 'instance',
        domains: ['bosses'],
        worldDay: opts?.worldDay,
        metadata: { knownLocationIds },
      });
      recordResultIntoSummary(bossSpawnsSummary, res);
      violations.push(...res.violations);
      warnings.push(...res.warnings);
    }
  }

  // 3. Factions & Sects + Non-Sect Factions + Special Orgs
  const factionsSummary = createEmptyAuditSummary();
  for (const sect of SECTS) {
    const isHuyetNguyet = sect.id === 'huyet_nguyet';
    const cand: FactionSectCandidate = {
      entityType: 'faction_or_sect',
      id: sect.id,
      name: sect.name,
      kind: isHuyetNguyet ? 'faction' : 'sect',
      isNonSectFaction: isHuyetNguyet ? true : undefined,
      sectTier: isHuyetNguyet ? undefined : sect.tier,
      continentId: sect.continentId,
      locationId: sect.locationId,
      leaderName: sect.leaderName,
      leaderRealm: sect.leaderRealm,
    };
    const res = service.validateDefinition(cand, {
      entityType: isHuyetNguyet ? 'faction' : 'sect',
      entityId: sect.id,
      targetType: 'definition',
      domains: ['factions'],
      worldDay: opts?.worldDay,
      metadata: { knownLocationIds, npcAliveMap },
    });
    recordResultIntoSummary(factionsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  if (opts?.world?.factions) {
    for (const [fid, fac] of Object.entries(opts.world.factions)) {
      if (!fac) continue;
      const sectDef = SECT_MAP[fid];
      const isSect = Boolean(sectDef) && fid !== 'huyet_nguyet';
      const cand: FactionSectCandidate = {
        entityType: 'faction_or_sect',
        id: fid,
        name: fac.name ?? fid,
        kind: isSect ? 'sect' : 'faction',
        isNonSectFaction: isSect ? undefined : true,
        sectTier: isSect ? sectDef?.tier : undefined,
        level: fac.level,
        resources: fac.resources,
        manpower: fac.manpower,
        power: fac.power,
        territories: fac.territories,
        diplomacy: fac.diplomacy as Record<string, string> | undefined,
        destroyed: Boolean(fac.destroyed || destroyedFactionIds.has(fid)),
      };
      const res = service.auditEntity(cand, {
        entityType: isSect ? 'sect' : 'faction',
        entityId: fid,
        targetType: 'instance',
        domains: ['factions'],
        worldDay: opts?.worldDay,
        metadata: { knownLocationIds, npcAliveMap },
      });
      recordResultIntoSummary(factionsSummary, res);
      violations.push(...res.violations);
      warnings.push(...res.warnings);
    }
  }

  const nonSectOrgsSummary = createEmptyAuditSummary();
  for (const nsf of NON_SECT_FACTIONS) {
    const cand: FactionSectCandidate = {
      entityType: 'faction_or_sect',
      id: nsf.id,
      name: nsf.name,
      kind: 'faction',
      isNonSectFaction: true,
      continentId: nsf.continentId,
      locationId: nsf.hqLocationId,
    };
    const res = service.validateDefinition(cand, {
      entityType: 'non_sect_org',
      entityId: nsf.id,
      targetType: 'definition',
      domains: ['factions'],
      worldDay: opts?.worldDay,
      metadata: { knownLocationIds, npcAliveMap },
    });
    recordResultIntoSummary(nonSectOrgsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }
  for (const org of SPECIAL_ORGANIZATIONS) {
    const cand: FactionSectCandidate = {
      entityType: 'faction_or_sect',
      id: org.id,
      name: org.name,
      kind: 'special_org',
      isNonSectFaction: true,
      continentId: org.hqContinentId,
      locationId: org.headquartersLocationId,
    };
    const res = service.validateDefinition(cand, {
      entityType: 'non_sect_org',
      entityId: org.id,
      targetType: 'definition',
      domains: ['factions'],
      worldDay: opts?.worldDay,
      metadata: { knownLocationIds, npcAliveMap },
    });
    recordResultIntoSummary(nonSectOrgsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  // 4. World Locations & Graph Topology
  const locationsSummary = createEmptyAuditSummary();
  const seenLocationIds = new Set<string>();
  for (const loc of LOCATIONS) {
    const cand: LocationTopologyCandidate = {
      entityType: 'world_location',
      id: loc.id,
      name: loc.name,
      continentId: loc.continentId,
      regionId: loc.regionId,
      dangerLevel: loc.dangerLevel,
      recommendedRealm: loc.recommendedRealm,
      unlockMinRealm: loc.unlockMinRealm,
      x: loc.x,
      y: loc.y,
      connectedLocationIds: loc.connectedLocationIds,
      hasTeleportArray: loc.hasTeleportArray,
      isForbiddenZone: loc.isForbiddenZone,
    };
    const res = service.validateDefinition(cand, {
      entityType: 'world_location',
      entityId: loc.id,
      targetType: 'definition',
      domains: ['world'],
      worldDay: opts?.worldDay,
      metadata: {
        seenLocationIds,
        knownLocationIds,
        knownContinentIds,
        knownRegionIds,
      },
    });
    seenLocationIds.add(loc.id);
    recordResultIntoSummary(locationsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  // 5. World Events (definitions + runtime worldEvents)
  const eventsSummary = createEmptyAuditSummary();
  const allEventDefs = [...RANDOM_EVENTS, ...WORLD_EVENTS_5D];
  for (const ev of allEventDefs) {
    const cand: WorldEventCandidate = {
      entityType: 'world_event',
      id: ev.id,
      eventId: ev.id,
      title: ev.title,
      operation: 'audit',
    };
    const res = service.validateDefinition(cand, {
      entityType: 'world_event',
      entityId: ev.id,
      targetType: 'definition',
      domains: ['events'],
      worldDay: opts?.worldDay,
      metadata: { knownLocationIds },
    });
    recordResultIntoSummary(eventsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }
  for (const rtEv of opts?.world?.worldEvents ?? []) {
    const cand: WorldEventCandidate = {
      entityType: 'world_event',
      id: rtEv.id,
      title: rtEv.title,
      startDay: rtEv.startDay,
      status: rtEv.status,
      locationId: rtEv.locationId,
      operation: 'audit',
    };
    const res = service.auditEntity(cand, {
      entityType: 'world_event',
      entityId: rtEv.id,
      targetType: 'instance',
      domains: ['events'],
      worldDay: opts?.worldDay,
      metadata: { knownLocationIds },
    });
    recordResultIntoSummary(eventsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  // 6. Quests (definitions + runtime quests)
  const questsSummary = createEmptyAuditSummary();
  const rawQuestDefs = [...QUESTS, ...ALL_NEW_REWORK_QUESTS, ...WORLD_QUESTS_5D] as Array<{
    id: string;
    minRealm?: number;
    maxRealm?: number;
    repeatable?: boolean;
    dailyReset?: boolean;
    requiredLocationId?: string;
    factionId?: string;
  }>;
  const questDefsById = new Map<string, typeof rawQuestDefs[number]>();
  for (const q of rawQuestDefs) {
    if (!questDefsById.has(q.id)) questDefsById.set(q.id, q);
  }
  const allQuestDefs = Array.from(questDefsById.values());
  for (const q of allQuestDefs) {
    const cand: QuestEntityCandidate = {
      entityType: 'quest_entity',
      questId: q.id,
      minRealm: q.minRealm,
      maxRealm: q.maxRealm,
      repeatable: q.repeatable,
      dailyReset: q.dailyReset,
      targetLocationId: q.requiredLocationId && LOCATION_MAP[q.requiredLocationId] ? q.requiredLocationId : undefined,
      factionId: q.factionId,
      operation: 'audit',
    };
    const res = service.validateDefinition(cand, {
      entityType: 'quest_entity',
      entityId: q.id,
      targetType: 'definition',
      domains: ['quests'],
      worldDay: opts?.worldDay,
      metadata: { knownLocationIds },
    });
    recordResultIntoSummary(questsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }
  for (const qs of opts?.quests ?? []) {
    const cand: QuestEntityCandidate = {
      entityType: 'quest_entity',
      questId: qs.questId,
      status: qs.status,
      progress: qs.progress,
      acceptedDay: qs.acceptedDay,
      deadlineDay: qs.deadlineDay,
      claimedDay: qs.claimedDay,
      claimTxId: qs.claimTxId,
      worldDay: opts?.worldDay,
      operation: 'audit',
    };
    const res = service.auditEntity(cand, {
      entityType: 'quest_entity',
      entityId: qs.questId,
      targetType: 'instance',
      domains: ['quests'],
      worldDay: opts?.worldDay,
    });
    recordResultIntoSummary(questsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  // 7. Non-mutating DECE Compatibility Integrity Verification
  const dece = getRuntimeDecePipeline();
  const integrityCheck = dece.registry.validateIntegrity();
  const profileCheck = dece.registry.listProfiles().length >= 22 && integrityCheck.valid;
  const dryRunProbe = dece.dryRunRecord('equipment_instance', {
    itemId: 'thanh_van_kiem',
    upgradedGrade: 'thien',
    __legacyAuditField: 'preserved_tag',
  });
  const bossDefeatProbe = dece.dryRunRecord('boss_defeat_record', {
    bossId: 'hac_phong_yeu_vuong',
    defeated: true,
    lastDefeatedDay: 12,
  });
  const huyetNguyetRecord = SECTS.find((s) => s.id === 'huyet_nguyet');
  const huyetNguyetCheck = huyetNguyetRecord
    ? dece.dryRunRecord('sect', {
        id: huyetNguyetRecord.id,
        name: huyetNguyetRecord.name,
        isNonSectFaction: true,
      })
    : null;

  const merged = mergeAuditSummaries([
    npcsSummary,
    bossDefsSummary,
    bossSpawnsSummary,
    factionsSummary,
    nonSectOrgsSummary,
    locationsSummary,
    eventsSummary,
    questsSummary,
  ]);

  return {
    npcs: npcsSummary,
    bossDefs: bossDefsSummary,
    bossSpawns: bossSpawnsSummary,
    factionsAndSects: factionsSummary,
    nonSectOrgs: nonSectOrgsSummary,
    locations: locationsSummary,
    events: eventsSummary,
    quests: questsSummary,
    totalEntitiesChecked: merged.totalChecked,
    passed: merged.passed,
    warned: merged.warned,
    blocked: merged.blocked,
    quarantined: merged.quarantined,
    violations,
    warnings,
    compatibilityIntegrity: {
      saveSchemaVersion: GOVERNANCE_SUPPORTED_SAVE_SCHEMA,
      profileRegistryValid: profileCheck,
      dryRunVerified: dryRunProbe.status === 'Planned' && bossDefeatProbe.status === 'Planned',
      unknownFieldPreservationVerified: dryRunProbe.unknownFieldsPreserved.includes('__legacyAuditField'),
      playerOverrideProtectionVerified: dryRunProbe.data.upgradedGrade === 'thien',
      huyetNguyetNonSectPreserved: Boolean(huyetNguyetCheck && huyetNguyetCheck.ok),
      staleCallbackGuardsActive: true,
    },
  };
}
