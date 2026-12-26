// ============================================================================
// THIÊN ĐẠO V1.3 – ENTITY, WORLD & DECE RUNTIME HOOKS
// Zero imports from src/data/* or gameplay engines (prevents circular TDZ!).
// Connects live NPC, Boss 4-Layer, Faction, Event, Quest, and Save Migration
// paths cleanly into GovernanceService & DECE without touching gameplay formulas.
// ============================================================================

import { getGovernanceService } from './index';
import type { DecePipeline } from './dece/DecePipeline';
import { cloneCheckpoint } from './dece/RecoveryQuarantineManager';
import type { DeceBatchItem, DeceExecutionContext, DeceRunMode } from './dece/deceTypes';
import { getRuntimeDecePipeline } from './dece/profiles/registerBuiltinProfiles';
import type {
  Boss4LayerCandidate,
  FactionSectCandidate,
  QuestEntityCandidate,
  WorldEventCandidate,
} from './entities/entityTypes';
import type { GovernanceResult } from './types';

export interface EntityRuntimeDecision {
  accepted: boolean;
  reason?: string;
  result: GovernanceResult;
}

/**
 * Runtime guard for NPC interactions, combat challenges, or merchant trades.
 * Rejects living operations against dead NPCs (`alive === false`).
 */
export function governNpcTransition(params: {
  npc: {
    id: string;
    name: string;
    alive: boolean;
    realmIndex: number;
    stage: number;
    locationId: string;
    faction?: string;
    relation?: number;
    spiritStones?: number;
    seclusionDaysLeft?: number;
  };
  operation: 'talk' | 'gift' | 'dao_discussion' | 'combat' | 'trade' | string;
  worldDay?: number;
  knownLocationIds?: ReadonlySet<string>;
}): EntityRuntimeDecision {
  const service = getGovernanceService();
  const payload = {
    ...params.npc,
    operation: params.operation,
  };
  const result = service.authorizeTransition(payload, {
    entityType: 'npc_transition',
    entityId: params.npc.id,
    targetType: 'transition',
    operation: params.operation,
    locationId: params.npc.locationId,
    worldDay: params.worldDay,
    domains: ['npcs'],
    metadata: params.knownLocationIds ? { knownLocationIds: params.knownLocationIds } : undefined,
  });

  // In audit mode, dead-NPC invariant must always protect gameplay from dead callbacks
  const deadViolation = result.violations.find((v) => v.ruleId === 'npc.dead_retired_mutation_guard');
  if (deadViolation) {
    return {
      accepted: false,
      reason: deadViolation.message,
      result,
    };
  }
  return {
    accepted: result.accepted,
    reason: result.violations[0]?.message,
    result,
  };
}

/**
 * 4-Layer Boss Battle & Defeat Idempotency Guard.
 * Rejects finalized battles, cycle mismatches (stale callbacks from a previous spawn),
 * and duplicate defeat settlement keys.
 */
export function governBoss4LayerSettlement(params: {
  bossId: string;
  enemyId?: string;
  bossName?: string;
  spawnInstance?: {
    bossId: string;
    currentLocationId?: string;
    alive?: boolean;
    inCombat?: boolean;
    cycleIndex?: number;
    defeatedCount?: number;
    arrivedDay?: number;
    departDay?: number;
    respawnDay?: number;
  };
  battleInstance: {
    enemyId?: string;
    spawnCycleIndex?: number;
    spawnKey?: string;
    finished?: boolean;
    finalized?: boolean;
    result?: string;
    turn?: number;
    hitSeq?: number;
  };
  claimKey?: string;
  claimedKeys?: ReadonlySet<string> | string[];
  worldDay?: number;
}): EntityRuntimeDecision {
  const service = getGovernanceService();
  const cand: Boss4LayerCandidate = {
    entityType: 'boss_4layer',
    bossId: params.bossId,
    enemyId: params.enemyId,
    operation: 'settle_battle',
    definition: params.bossName ? { id: params.bossId, name: params.bossName } : undefined,
    spawnInstance: params.spawnInstance,
    battleInstance: params.battleInstance,
    defeatRecord: params.claimKey
      ? {
          claimKey: params.claimKey,
          claimedKeys: params.claimedKeys,
        }
      : undefined,
  };

  const result = service.authorizeTransition(cand, {
    entityType: 'boss_4layer',
    entityId: params.bossId,
    targetType: 'transition',
    operation: 'settle_battle',
    worldDay: params.worldDay,
    domains: ['bosses'],
  });

  const staleOrDup = result.violations.find(
    (v) =>
      v.ruleId === 'boss.stale_battle_callback_guard' ||
      v.ruleId === 'boss.defeat_idempotency_guard'
  );
  if (staleOrDup) {
    return {
      accepted: false,
      reason: staleOrDup.message,
      result,
    };
  }
  return {
    accepted: result.accepted,
    reason: result.violations[0]?.message,
    result,
  };
}

/**
 * Guards Faction / Sect / Non-Sect Organization mutations.
 * Strictly blocks destroyed-faction operations and huyet_nguyet sectTier coercion.
 */
export function governFactionMutation(params: {
  id: string;
  name: string;
  kind: FactionSectCandidate['kind'];
  isNonSectFaction?: boolean;
  sectTier?: string;
  locationId?: string;
  territories?: string[];
  manpower?: number;
  power?: number;
  resources?: number;
  destroyed?: boolean;
  operation: FactionSectCandidate['operation'];
  worldDay?: number;
}): EntityRuntimeDecision {
  const service = getGovernanceService();
  const cand: FactionSectCandidate = {
    entityType: 'faction_or_sect',
    id: params.id,
    name: params.name,
    kind: params.kind,
    isNonSectFaction: params.isNonSectFaction,
    sectTier: params.sectTier,
    locationId: params.locationId,
    territories: params.territories,
    manpower: params.manpower,
    power: params.power,
    resources: params.resources,
    destroyed: params.destroyed,
    operation: params.operation,
  };
  const result = service.authorizeTransition(cand, {
    entityType: 'faction',
    entityId: params.id,
    targetType: 'transition',
    operation: params.operation,
    worldDay: params.worldDay,
    domains: ['factions'],
  });
  const destroyedOrHuyet = result.violations.find(
    (v) => v.ruleId === 'faction.destroyed_invariants' || v.ruleId === 'faction.identity_and_kind'
  );
  if (destroyedOrHuyet) {
    return { accepted: false, reason: destroyedOrHuyet.message, result };
  }
  return { accepted: result.accepted, reason: result.violations[0]?.message, result };
}

/**
 * Guards WorldEvent choice settlement against expired/resolved/duplicate callbacks.
 */
export function governEventSettlementV13(params: {
  eventId: string;
  choiceId: string;
  title?: string;
  status?: 'active' | 'resolved' | 'expired';
  startDay?: number;
  alreadyClaimed?: boolean;
  locationId?: string;
  worldDay?: number;
}): EntityRuntimeDecision {
  const service = getGovernanceService();
  const cand: WorldEventCandidate = {
    entityType: 'world_event',
    id: params.eventId,
    eventId: params.eventId,
    choiceId: params.choiceId,
    title: params.title,
    status: params.status ?? 'active',
    startDay: params.startDay ?? params.worldDay ?? 1,
    alreadyClaimed: params.alreadyClaimed,
    locationId: params.locationId,
    operation: 'resolve_choice',
  };
  const result = service.authorizeTransition(cand, {
    entityType: 'world_event',
    entityId: params.eventId,
    targetType: 'transition',
    operation: 'resolve_choice',
    locationId: params.locationId,
    worldDay: params.worldDay,
    domains: ['events'],
  });
  const stale = result.violations.find(
    (v) => v.ruleId === 'event.stale_callback_and_duplicate_guard'
  );
  if (stale) {
    return { accepted: false, reason: stale.message, result };
  }
  return { accepted: result.accepted, reason: result.violations[0]?.message, result };
}

/**
 * Guards Quest accept/claim lifecycle transitions via GovernanceService.
 */
export function governQuestTransitionV13(params: {
  questId: string;
  status?: QuestEntityCandidate['status'];
  nextStatus?: QuestEntityCandidate['nextStatus'];
  operation: QuestEntityCandidate['operation'];
  repeatable?: boolean;
  dailyReset?: boolean;
  alreadyClaimed?: boolean;
  deadlineDay?: number;
  worldDay?: number;
}): EntityRuntimeDecision {
  const service = getGovernanceService();
  const cand: QuestEntityCandidate = {
    entityType: 'quest_entity',
    questId: params.questId,
    status: params.status,
    nextStatus: params.nextStatus,
    operation: params.operation,
    repeatable: params.repeatable,
    dailyReset: params.dailyReset,
    alreadyClaimed: params.alreadyClaimed,
    deadlineDay: params.deadlineDay,
    worldDay: params.worldDay,
  };
  const result = service.authorizeTransition(cand, {
    entityType: 'quest_entity',
    entityId: params.questId,
    targetType: 'transition',
    operation: params.operation,
    worldDay: params.worldDay,
    domains: ['quests'],
  });
  const blocked = result.violations.find((v) => v.ruleId === 'quest.lifecycle_and_duplicate_claim');
  if (blocked) {
    return { accepted: false, reason: blocked.message, result };
  }
  return { accepted: result.accepted, reason: result.violations[0]?.message, result };
}

export interface DeceSaveUpgradeReport {
  ok: boolean;
  mode: DeceRunMode;
  executionId: string;
  mutated: boolean;
  rolledBack: boolean;
  schemaVersion: number;
  stepsExecuted: string[];
  detectedVersions: Record<string, string>;
  plannedCount: number;
  appliedCount: number;
  enrichmentCount: number;
  reconcileCount: number;
  quarantinedCount: number;
  bossDefeatRecordsChecked: number;
  changedFields: string[];
  unknownFieldsPreserved: string[];
  warnings: string[];
  errors: string[];
  data: Record<string, unknown>;
}

function asPlainObj(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function verifyProtectedDomainsAfterApply(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): string[] {
  const errors: string[] = [];
  if (Number(after.schemaVersion) !== 5) {
    errors.push(`schemaVersion must remain 5 (got ${String(after.schemaVersion)})`);
  }
  const pBefore = asPlainObj(before.player);
  const pAfter = asPlainObj(after.player);
  if (!pBefore || !pAfter) {
    errors.push('Missing player object after DECE apply.');
    return errors;
  }

  if (pBefore.name !== pAfter.name) errors.push('player.name mutated during DECE apply');
  if (pBefore.realmIndex !== pAfter.realmIndex) errors.push('player.realmIndex mutated during DECE apply');
  if (pBefore.stage !== pAfter.stage) errors.push('player.stage mutated during DECE apply');
  if (pBefore.exp !== pAfter.exp) errors.push('player.exp mutated during DECE apply');
  if (pBefore.spiritStones !== pAfter.spiritStones) errors.push('player.spiritStones mutated during DECE apply');
  if (pBefore.activeTechniqueId !== pAfter.activeTechniqueId) {
    errors.push('player.activeTechniqueId mutated during DECE apply');
  }
  if (pBefore.breakthroughBonus !== pAfter.breakthroughBonus) {
    errors.push('player.breakthroughBonus mutated during DECE apply');
  }

  const invB = Array.isArray(pBefore.inventory) ? pBefore.inventory : [];
  const invA = Array.isArray(pAfter.inventory) ? pAfter.inventory : [];
  if (invB.length !== invA.length) {
    errors.push('player.inventory count mutated during DECE apply');
  }

  // Preserve forged equipment upgradedGrade strictly
  const fgB = Array.isArray(pBefore.forgedEquipments) ? (pBefore.forgedEquipments as Record<string, unknown>[]) : [];
  const fgA = Array.isArray(pAfter.forgedEquipments) ? (pAfter.forgedEquipments as Record<string, unknown>[]) : [];
  if (fgB.length !== fgA.length) {
    errors.push('player.forgedEquipments count mutated during DECE apply');
  } else {
    for (let i = 0; i < fgB.length; i += 1) {
      if (fgB[i]?.uid !== fgA[i]?.uid) {
        errors.push(`forgedEquipments[${i}].uid altered`);
      }
      if (fgB[i]?.upgradedGrade !== undefined && fgB[i].upgradedGrade !== fgA[i]?.upgradedGrade) {
        errors.push(`forgedEquipments[${i}].upgradedGrade erased or downgraded`);
      }
    }
  }

  // Preserve equipmentStates upgradedGrade strictly
  const esB = asPlainObj(pBefore.equipmentStates);
  const esA = asPlainObj(pAfter.equipmentStates);
  if (esB && esA) {
    for (const [slot, valB] of Object.entries(esB)) {
      const objB = asPlainObj(valB);
      const objA = asPlainObj(esA[slot]);
      if (objB?.upgradedGrade !== undefined && objB.upgradedGrade !== objA?.upgradedGrade) {
        errors.push(`equipmentStates.${slot}.upgradedGrade altered`);
      }
    }
  }

  // Preserve World Time & Boss Defeat History
  const wBefore = asPlainObj(before.world);
  const wAfter = asPlainObj(after.world);
  if (!wBefore || !wAfter) {
    errors.push('Missing world object after DECE apply.');
  } else {
    if (wBefore.day !== wAfter.day) errors.push('world.day altered during DECE apply');
    if (wBefore.locationId !== wAfter.locationId) errors.push('world.locationId altered during DECE apply');
  }

  const defBossB = Array.isArray(pBefore.defeatedBossIds) ? pBefore.defeatedBossIds : [];
  const defBossA = Array.isArray(pAfter.defeatedBossIds) ? pAfter.defeatedBossIds : [];
  for (const bid of defBossB) {
    if (!defBossA.includes(bid)) errors.push(`defeatedBossIds lost "${String(bid)}"`);
  }
  const rbFirstB = Array.isArray(pBefore.roamingBossFirstKills) ? pBefore.roamingBossFirstKills : [];
  const rbFirstA = Array.isArray(pAfter.roamingBossFirstKills) ? pAfter.roamingBossFirstKills : [];
  for (const bid of rbFirstB) {
    if (!rbFirstA.includes(bid)) errors.push(`roamingBossFirstKills lost "${String(bid)}"`);
  }

  const compEvB = Array.isArray(pBefore.completedEventIds) ? pBefore.completedEventIds : [];
  const compEvA = Array.isArray(pAfter.completedEventIds) ? pAfter.completedEventIds : [];
  for (const eid of compEvB) {
    if (!compEvA.includes(eid)) errors.push(`completedEventIds lost "${String(eid)}"`);
  }

  // Preserve unknown top-level fields
  for (const key of Object.keys(before)) {
    if (!(key in after) && before[key] !== undefined) {
      errors.push(`Top-level field "${key}" dropped during DECE apply`);
    }
  }

  return errors;
}

/**
 * Full V1.3.1 DECE Save Upgrade Pipeline:
 *   Load -> Detect Version -> Build Plan -> Dry Run -> Apply (if mode='apply') -> Validate -> Commit
 * Protects all 14 immutable & player_override domains, quarantines uninferable sub-records
 * without fabricating synthetic values, and rolls back atomically on critical/verification failure.
 */
export function runDeceSaveUpgradePipeline(
  saveObj: Record<string, unknown>,
  options?: {
    mode?: DeceRunMode;
    worldDay?: number;
    definitions?: DeceExecutionContext['definitions'];
    pipeline?: DecePipeline;
    persistSidecar?: boolean;
    atomic?: boolean;
    rollbackOnQuarantine?: boolean;
  }
): DeceSaveUpgradeReport {
  const dece = options?.pipeline ?? getRuntimeDecePipeline();
  const mode: DeceRunMode = options?.mode ?? 'apply';
  const executionId = dece.nextExecutionId('save_upgrade');
  const worldDay =
    options?.worldDay ??
    (asPlainObj(saveObj.world) && typeof asPlainObj(saveObj.world)!.day === 'number'
      ? Number(asPlainObj(saveObj.world)!.day)
      : 1);

  const preCheckpoint = cloneCheckpoint(saveObj);
  const stepsExecuted: string[] = ['Load'];
  const detectedVersions: Record<string, string> = {};
  const batchItems: DeceBatchItem[] = [];

  // Root envelope & player & world
  batchItems.push({ key: 'save_data:root', componentType: 'save_data', record: saveObj });

  const playerObj = asPlainObj(saveObj.player);
  if (playerObj) {
    batchItems.push({
      key: 'player:self',
      componentType: 'player',
      record: { id: String(playerObj.name ?? 'player'), ...playerObj },
    });

    // Forged equipments -> equipment_instance
    if (Array.isArray(playerObj.forgedEquipments)) {
      playerObj.forgedEquipments.forEach((eq, idx) => {
        const eqObj = asPlainObj(eq);
        if (eqObj) {
          const itemId =
            typeof eqObj.itemId === 'string' && eqObj.itemId.length > 0
              ? eqObj.itemId
              : typeof eqObj.baseItemId === 'string' && eqObj.baseItemId.length > 0
                ? eqObj.baseItemId
                : undefined;
          batchItems.push({
            key: `forged_eq:${idx}`,
            componentType: 'equipment_instance',
            record: itemId && eqObj.itemId !== itemId ? { ...eqObj, itemId } : eqObj,
          });
        }
      });
    }

    // EquipmentStates -> equipment_instance
    const eqStates = asPlainObj(playerObj.equipmentStates);
    const equippedMap = asPlainObj(playerObj.equipped);
    if (eqStates) {
      for (const [slot, st] of Object.entries(eqStates)) {
        const stObj = asPlainObj(st);
        const equippedItemId =
          equippedMap && typeof equippedMap[slot] === 'string' ? String(equippedMap[slot]) : undefined;
        const itemId = typeof stObj?.itemId === 'string' ? stObj.itemId : equippedItemId;
        if (stObj && itemId) {
          batchItems.push({
            key: `equip_state:${slot}`,
            componentType: 'equipment_instance',
            record: { ...stObj, id: `${slot}:${itemId}`, itemId, slot },
          });
        }
      }
    }
  }

  const worldObj = asPlainObj(saveObj.world);
  if (worldObj) {
    batchItems.push({
      key: 'world_state:root',
      componentType: 'world_state',
      record: { id: 'world', ...worldObj },
    });

    // Roaming Boss spawn instances + Layer 4 Boss Defeat Records
    const roamingMap = asPlainObj(worldObj.roamingBosses);
    const seenBossDefeatIds = new Set<string>();
    if (roamingMap) {
      for (const [bossId, rb] of Object.entries(roamingMap)) {
        const rbObj = asPlainObj(rb);
        if (!rbObj) continue;
        batchItems.push({
          key: `boss_spawn:${bossId}`,
          componentType: 'boss_spawn',
          record: { ...rbObj, bossId: String(rbObj.bossId ?? bossId) },
        });
        const defCount = typeof rbObj.defeatedCount === 'number' ? rbObj.defeatedCount : 0;
        const hasKill =
          defCount > 0 ||
          typeof rbObj.lastDefeatedDay === 'number' ||
          (Array.isArray(playerObj?.roamingBossFirstKills) &&
            playerObj!.roamingBossFirstKills.includes(bossId));
        if (hasKill) {
          seenBossDefeatIds.add(bossId);
          batchItems.push({
            key: `boss_defeat:roaming:${bossId}`,
            componentType: 'boss_defeat_record',
            record: {
              id: `defeat:${bossId}`,
              bossId,
              kind: 'roaming_boss',
              defeated: true,
              defeatedCount: Math.max(1, defCount),
              lastDefeatedDay: typeof rbObj.lastDefeatedDay === 'number' ? rbObj.lastDefeatedDay : undefined,
              spawnCycleIndex: typeof rbObj.cycleIndex === 'number' ? rbObj.cycleIndex : 0,
              firstKillClaimed: true,
              rewardsSettled: true,
            },
          });
        }
      }
    }

    // Normal & 5D World Boss defeat history from player.defeatedBossIds
    if (playerObj && Array.isArray(playerObj.defeatedBossIds)) {
      const lastKillMap = asPlainObj(playerObj.bossLastKillDay) ?? {};
      for (const rawBid of playerObj.defeatedBossIds) {
        if (typeof rawBid !== 'string' || seenBossDefeatIds.has(rawBid)) continue;
        seenBossDefeatIds.add(rawBid);
        const lastDay = typeof lastKillMap[rawBid] === 'number' ? lastKillMap[rawBid] : undefined;
        batchItems.push({
          key: `boss_defeat:normal:${rawBid}`,
          componentType: 'boss_defeat_record',
          record: {
            id: `defeat:${rawBid}`,
            bossId: rawBid,
            defeated: true,
            defeatedCount: 1,
            lastDefeatedDay: lastDay,
            firstKillClaimed: true,
            rewardsSettled: true,
          },
        });
      }
    }

    if (Array.isArray(worldObj.worldEvents)) {
      worldObj.worldEvents.forEach((ev, idx) => {
        const evObj = asPlainObj(ev);
        if (evObj) {
          batchItems.push({
            key: `event:${idx}`,
            componentType: 'event',
            record: evObj,
          });
        }
      });
    }
  }

  if (Array.isArray(saveObj.quests)) {
    saveObj.quests.forEach((q, idx) => {
      const qObj = asPlainObj(q);
      if (qObj) {
        batchItems.push({
          key: `quest:${idx}`,
          componentType: 'quest',
          record: qObj,
        });
      }
    });
  }

  if (Array.isArray(saveObj.npcs)) {
    saveObj.npcs.forEach((n, idx) => {
      const nObj = asPlainObj(n);
      if (nObj) {
        batchItems.push({
          key: `npc:${idx}`,
          componentType: 'npc',
          record: nObj,
        });
      }
    });
  }

  // Step 2: Detect Version + Build Plan + Dry Run
  stepsExecuted.push('Detect Version', 'Build Plan', 'Dry Run');
  const dryBatch = dece.evolveBatch(batchItems, {
    mode: 'dry-run',
    dryRun: true,
    executionId: `${executionId}_dry`,
    worldDay,
    definitions: options?.definitions,
  });

  let plannedCount = 0;
  for (const k of dryBatch.orderedKeys) {
    const r = dryBatch.results[k];
    detectedVersions[k] = r.fromVersion;
    if (r.plan.migrationPath.length > 0 || r.plan.dryRunIssues.length > 0) {
      plannedCount += 1;
    }
  }

  const bossDefeatKeys = batchItems
    .filter((b) => b.componentType === 'boss_defeat_record')
    .map((b) => b.key);

  if (mode === 'dry-run') {
    if (options?.persistSidecar) {
      dece.journal.saveSidecarSnapshot();
    }
    return {
      ok: dryBatch.ok,
      mode: 'dry-run',
      executionId,
      mutated: false,
      rolledBack: false,
      schemaVersion: Number(saveObj.schemaVersion ?? 5),
      stepsExecuted,
      detectedVersions,
      plannedCount,
      appliedCount: 0,
      enrichmentCount: 0,
      reconcileCount: 0,
      quarantinedCount: dryBatch.quarantinedCount,
      bossDefeatRecordsChecked: bossDefeatKeys.length,
      changedFields: [],
      unknownFieldsPreserved: dryBatch.results['save_data:root']?.unknownFieldsPreserved ?? [],
      warnings: dryBatch.warnings,
      errors: dryBatch.errors,
      data: saveObj,
    };
  }

  // Step 3: Apply
  stepsExecuted.push('Apply');
  const applyBatch = dece.evolveBatch(batchItems, {
    mode: 'apply',
    dryRun: false,
    executionId,
    worldDay,
    definitions: options?.definitions,
    rollbackOnFailure: options?.atomic !== false,
    rollbackOnQuarantine: Boolean(options?.rollbackOnQuarantine),
  });

  if (applyBatch.rolledBack || !applyBatch.ok) {
    if (options?.persistSidecar) {
      dece.journal.saveSidecarSnapshot();
    }
    return {
      ok: false,
      mode: 'apply',
      executionId,
      mutated: false,
      rolledBack: true,
      schemaVersion: Number(preCheckpoint.schemaVersion ?? 5),
      stepsExecuted: [...stepsExecuted, 'Rollback'],
      detectedVersions,
      plannedCount,
      appliedCount: 0,
      enrichmentCount: 0,
      reconcileCount: 0,
      quarantinedCount: applyBatch.quarantinedCount,
      bossDefeatRecordsChecked: bossDefeatKeys.length,
      changedFields: [],
      unknownFieldsPreserved: dryBatch.results['save_data:root']?.unknownFieldsPreserved ?? [],
      warnings: applyBatch.warnings,
      errors: applyBatch.errors,
      data: preCheckpoint,
    };
  }

  // Reconstruct transformed save cleanly without stripping existing runtime keys
  const rootApplied = applyBatch.results['save_data:root']?.data ?? preCheckpoint;
  const committedSave: Record<string, unknown> = {
    ...preCheckpoint,
    ...rootApplied,
    schemaVersion: 5,
    version: 5,
  };

  if (playerObj && applyBatch.results['player:self']) {
    const pRes = applyBatch.results['player:self'].data;
    const mergedPlayer: Record<string, unknown> = {
      ...playerObj,
      ...pRes,
    };
    // Restore original id behavior if player object did not originally carry `id`
    if (!('id' in playerObj)) {
      delete mergedPlayer.id;
    }

    if (Array.isArray(playerObj.forgedEquipments)) {
      mergedPlayer.forgedEquipments = playerObj.forgedEquipments.map((orig, idx) => {
        const res = applyBatch.results[`forged_eq:${idx}`];
        if (!res || res.quarantined) return orig;
        const origObj = asPlainObj(orig);
        if (origObj && !('itemId' in origObj) && 'itemId' in res.data) {
          const cleaned = { ...res.data };
          delete cleaned.itemId;
          return cleaned;
        }
        return res.data;
      });
    }

    const origEqStates = asPlainObj(playerObj.equipmentStates);
    if (origEqStates) {
      const nextEqStates: Record<string, unknown> = { ...origEqStates };
      for (const slot of Object.keys(origEqStates)) {
        const res = applyBatch.results[`equip_state:${slot}`];
        if (res && !res.quarantined && res.changedFields.length > 0) {
          const origSlotObj = asPlainObj(origEqStates[slot]) ?? {};
          const nextSlotObj = { ...origSlotObj, ...res.data };
          if (!('id' in origSlotObj)) delete nextSlotObj.id;
          nextEqStates[slot] = nextSlotObj;
        }
      }
      mergedPlayer.equipmentStates = nextEqStates;
    }

    committedSave.player = mergedPlayer;
  }

  if (worldObj && applyBatch.results['world_state:root']) {
    const wRes = applyBatch.results['world_state:root'].data;
    const mergedWorld: Record<string, unknown> = {
      ...worldObj,
      ...wRes,
    };
    if (!('id' in worldObj)) {
      delete mergedWorld.id;
    }

    const origRoaming = asPlainObj(worldObj.roamingBosses);
    if (origRoaming) {
      const nextRoaming: Record<string, unknown> = { ...origRoaming };
      for (const bossId of Object.keys(origRoaming)) {
        const res = applyBatch.results[`boss_spawn:${bossId}`];
        if (res && !res.quarantined) {
          nextRoaming[bossId] = res.data;
        }
      }
      mergedWorld.roamingBosses = nextRoaming;
    }

    if (Array.isArray(worldObj.worldEvents)) {
      mergedWorld.worldEvents = worldObj.worldEvents.map((orig, idx) => {
        const res = applyBatch.results[`event:${idx}`];
        return res && !res.quarantined ? res.data : orig;
      });
    }

    committedSave.world = mergedWorld;
  }

  if (Array.isArray(saveObj.quests)) {
    committedSave.quests = saveObj.quests.map((orig, idx) => {
      const res = applyBatch.results[`quest:${idx}`];
      return res && !res.quarantined ? res.data : orig;
    });
  }

  if (Array.isArray(saveObj.npcs)) {
    committedSave.npcs = saveObj.npcs.map((orig, idx) => {
      const res = applyBatch.results[`npc:${idx}`];
      // Quarantined NPCs keep their exact unmodified original snapshot (never fabricated/deleted)
      return res && !res.quarantined ? res.data : orig;
    });
  }

  // Step 4: Post-Validate Protected Domains
  stepsExecuted.push('Validate');
  const postErrors = verifyProtectedDomainsAfterApply(preCheckpoint, committedSave);
  if (postErrors.length > 0) {
    dece.journal.rollbackExecution(executionId, postErrors.join('; '));
    if (options?.persistSidecar) {
      dece.journal.saveSidecarSnapshot();
    }
    return {
      ok: false,
      mode: 'apply',
      executionId,
      mutated: false,
      rolledBack: true,
      schemaVersion: Number(preCheckpoint.schemaVersion ?? 5),
      stepsExecuted: [...stepsExecuted, 'Rollback'],
      detectedVersions,
      plannedCount,
      appliedCount: 0,
      enrichmentCount: 0,
      reconcileCount: 0,
      quarantinedCount: applyBatch.quarantinedCount,
      bossDefeatRecordsChecked: bossDefeatKeys.length,
      changedFields: [],
      unknownFieldsPreserved: dryBatch.results['save_data:root']?.unknownFieldsPreserved ?? [],
      warnings: applyBatch.warnings,
      errors: [...applyBatch.errors, ...postErrors],
      data: preCheckpoint,
    };
  }

  // Step 5: Commit
  stepsExecuted.push('Commit');
  const changedFieldsAll = new Set<string>();
  let appliedCount = 0;
  let enrichmentCount = 0;
  let reconcileCount = 0;
  for (const k of applyBatch.orderedKeys) {
    const r = applyBatch.results[k];
    if (r.status === 'Verified' || r.status === 'Applied') {
      appliedCount += 1;
    }
    for (const f of r.changedFields) {
      changedFieldsAll.add(`${k}.${f}`);
    }
    const st = r.journalEntry.strategy;
    if (st === 'DERIVE' || st === 'RESTORE' || st === 'DEFAULT') enrichmentCount += 1;
    if (st === 'RECONCILE') reconcileCount += 1;
  }

  if (options?.persistSidecar) {
    dece.journal.saveSidecarSnapshot();
  }

  return {
    ok: true,
    mode: 'apply',
    executionId,
    mutated: changedFieldsAll.size > 0,
    rolledBack: false,
    schemaVersion: 5,
    stepsExecuted,
    detectedVersions,
    plannedCount,
    appliedCount,
    enrichmentCount,
    reconcileCount,
    quarantinedCount: applyBatch.quarantinedCount,
    bossDefeatRecordsChecked: bossDefeatKeys.length,
    changedFields: Array.from(changedFieldsAll),
    unknownFieldsPreserved: dryBatch.results['save_data:root']?.unknownFieldsPreserved ?? [],
    warnings: applyBatch.warnings,
    errors: [],
    data: committedSave,
  };
}

/**
 * Non-destructive DECE compatibility verification & journal logging helper.
 * Supports optional `mode: 'dry-run' | 'apply'` (defaults to 'dry-run' when called directly
 * so callers expecting read-only verification remain strictly non-mutating).
 */
export function runDeceSaveCompatibilityCheck(
  saveObj: Record<string, unknown>,
  worldDay?: number,
  mode: DeceRunMode = 'dry-run'
): {
  ok: boolean;
  quarantined: boolean;
  warnings: string[];
  report?: DeceSaveUpgradeReport;
} {
  try {
    const report = runDeceSaveUpgradePipeline(saveObj, { mode, worldDay });
    return {
      ok: report.ok,
      quarantined: report.quarantinedCount > 0,
      warnings: report.warnings,
      report,
    };
  } catch (err) {
    return {
      ok: true,
      quarantined: false,
      warnings: [err instanceof Error ? err.message : 'DECE save check warning'],
    };
  }
}
