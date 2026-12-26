// ============================================================================
// THIÊN ĐẠO V1.1 – EXTENDED SYNCHRONOUS WORLD AUDIT
// Non-mutating, read-only audit across:
//   - RuleRegistry integrity
//   - Item definitions (ALL_ITEMS) & optional Item instances (player equipped / dual rings)
//   - Technique definitions (ALL_TECHNIQUES) & duplicate ID check
//   - Manuals (cong_phap: effectiveMaxRealm & heritage volume alignment)
//   - Ordinary shops (LOCATIONS with hasShop)
//   - Sect treasuries (SECTS: actual sect.tier ceiling + exclusives)
//   - Merchant guild catalog (VAN_BAO_COMMON_GOOD_IDS)
//   - Inn shops (INN_DEFS)
//   - NPC inventories (INITIAL_NPCS + optional runtime npcs)
//   - Quest reward definitions (QUESTS, ALL_NEW_REWORK_QUESTS, WORLD_QUESTS_5D)
//   - Boss & roaming boss reward definitions (ENEMIES bosses, WORLD_BOSSES_5D, ROAMING_BOSS_DEFS)
//   - Event reward definitions (RANDOM_EVENTS, WORLD_EVENTS_5D)
//   - Crafting & synthesis recipes (RECIPES, SYNTHESIS_RECIPES)
//   - Optional PlayerState legacy v5 assets (tracked separately as legacyExempt!)
//   - Source inventory coverage summary & rejected runtime candidate count
// ============================================================================

import {
  ALL_ITEMS,
  ALL_TECHNIQUES,
  ENEMIES,
  INITIAL_NPCS,
  ITEM_MAP,
  LOCATION_MAP,
  LOCATIONS,
  QUESTS,
  RANDOM_EVENTS,
  RECIPES,
  SECTS,
} from '../../../data/gameData';
import { ALL_NEW_REWORK_QUESTS } from '../../../data/quests';
import { ROAMING_BOSS_DEFS } from '../../../data/roamingBossesAndInnsData';
import { SYNTHESIS_RECIPES } from '../../../data/synthesisRecipesData';
import { WORLD_EVENTS_5D, WORLD_QUESTS_5D } from '../../../data/worldContentData';
import { WORLD_BOSSES_5D } from '../../../data/worldMonstersData';
import type { EquipSlot, EquipmentInstanceState, NpcState, PlayerState, QuestState, WorldState } from '../../../types/game';
import { auditLegacyPlayerAssets } from '../adapters/LegacyDataAdapter';
import {
  auditAllInnShops,
  auditMerchantGuildCatalog,
  auditOrdinaryLocationShop,
  auditSectTreasuryShop,
} from '../adapters/ShopGovernanceAdapter';
import type { GovernanceService } from '../core/GovernanceService';
import { getRuntimeDecePipeline } from '../dece/profiles/registerBuiltinProfiles';
import { getPersistenceCapabilities } from '../provenance/ProvenancePersistence';
import { GOVERNANCE_DOMAIN_BOUNDARIES } from '../rules/domainBoundaries';
import { getRejectedCandidates } from '../supply/generationPipeline';
import { summarizeSourceInventory } from '../supply/sourceInventory';
import type {
  GovernanceAuditSummary,
  GovernanceViolation,
  WorldAuditReport,
} from '../types';
import { GOVERNANCE_ENGINE_VERSION, GOVERNANCE_RULESET_VERSION } from '../version';
import {
  createEmptyAuditSummary,
  mergeAuditSummaries,
  recordResultIntoSummary,
} from './AuditReport';
import { buildReconciliationProposals } from './Reconciliation';
import { runEconomyAudit } from '../economy/economyAudit';
import { runExploitScan } from '../exploitDetection/exploitScanner';
import { runProgressionAudit } from '../progression/progressionAudit';
import { runRewardV12Audit } from '../rewards/rewardAudit';
import { getRuntimeEconomicLedger } from '../transactions/transactionLedger';
import { runEntityV13Audit } from './entityAuditV13';
import { summarizeV12Coverage } from './v12CoverageInventory';
import { summarizeV13EntityCoverage } from './v13EntityCoverageInventory';

function getTimestampMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export function runWorldAudit(
  service: GovernanceService,
  opts?: { player?: PlayerState; npcs?: NpcState[]; world?: WorldState; quests?: QuestState[]; worldDay?: number }
): WorldAuditReport {
  const startedAt = getTimestampMs();
  const registryValidation = service.registry.validateRegistry();
  const violations: GovernanceViolation[] = [];
  const warnings: GovernanceViolation[] = [];

  // 1. Item definitions
  const itemsSummary = createEmptyAuditSummary();
  const seenItemIds = new Set<string>();
  for (const item of ALL_ITEMS) {
    const res = service.validateDefinition(item, {
      entityType: 'item',
      entityId: item.id,
      targetType: 'definition',
      domains: ['common', 'items'],
      worldDay: opts?.worldDay,
      metadata: { seenItemIds },
    });
    seenItemIds.add(item.id);
    recordResultIntoSummary(itemsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  // 2. Technique definitions (dynamic count, never hardcoded)
  const techniquesSummary = createEmptyAuditSummary();
  const seenTechniqueIds = new Set<string>();
  for (const tech of ALL_TECHNIQUES) {
    const res = service.validateDefinition(tech, {
      entityType: 'technique',
      entityId: tech.id,
      targetType: 'definition',
      domains: ['common', 'techniques'],
      worldDay: opts?.worldDay,
      metadata: { seenTechniqueIds },
    });
    seenTechniqueIds.add(tech.id);
    recordResultIntoSummary(techniquesSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  // 3. Manuals (cong_phap)
  const manualsSummary = createEmptyAuditSummary();
  for (const item of ALL_ITEMS) {
    if (item.category !== 'cong_phap') continue;
    const res = service.validateDefinition(item, {
      entityType: 'manual',
      entityId: item.id,
      targetType: 'definition',
      domains: ['techniques'],
      worldDay: opts?.worldDay,
    });
    recordResultIntoSummary(manualsSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  // 4. Ordinary shops
  const ordinaryShopsSummary = createEmptyAuditSummary();
  for (const loc of LOCATIONS) {
    if (!loc.hasShop) continue;
    const shopOutcome = auditOrdinaryLocationShop(service, loc, ALL_ITEMS, opts?.worldDay);
    for (const r of shopOutcome.results) {
      recordResultIntoSummary(ordinaryShopsSummary, r);
    }
    violations.push(...shopOutcome.violations);
    warnings.push(...shopOutcome.warnings);
  }

  // 5. Sect treasuries (checks exclusives, leaderRealm, sectTier ceiling, and missing context)
  const sectTreasuriesSummary = createEmptyAuditSummary();
  for (const sect of SECTS) {
    const sectOutcome = auditSectTreasuryShop(service, sect, ALL_ITEMS, opts?.worldDay);
    for (const r of sectOutcome.results) {
      recordResultIntoSummary(sectTreasuriesSummary, r);
    }
    violations.push(...sectOutcome.violations);
    warnings.push(...sectOutcome.warnings);
  }

  // 6. Merchant Guild catalog (Vạn Bảo Thương Minh)
  const merchantGuildSummary = createEmptyAuditSummary();
  const mgOutcome = auditMerchantGuildCatalog(service, opts?.worldDay);
  for (const r of mgOutcome.results) {
    recordResultIntoSummary(merchantGuildSummary, r);
  }
  violations.push(...mgOutcome.violations);
  warnings.push(...mgOutcome.warnings);

  // 7. Inn shops
  const innShopsSummary = createEmptyAuditSummary();
  const innOutcomes = auditAllInnShops(
    service,
    (locId) => LOCATION_MAP[locId]?.continentId,
    opts?.worldDay
  );
  for (const io of innOutcomes) {
    for (const r of io.results) {
      recordResultIntoSummary(innShopsSummary, r);
    }
    violations.push(...io.violations);
    warnings.push(...io.warnings);
  }

  // 8. NPC inventories (runtime npcs if provided, else INITIAL_NPCS)
  const npcInventoriesSummary = createEmptyAuditSummary();
  const npcsToAudit = opts?.npcs ?? INITIAL_NPCS;
  for (const npc of npcsToAudit) {
    for (const entry of npc.forSale ?? []) {
      const def = ITEM_MAP[entry.itemId];
      if (!def) {
        const v: GovernanceViolation = {
          ruleId: 'npc.for_sale_item_exists',
          severity: 'major',
          entityType: 'npc_inventory',
          entityId: entry.itemId,
          fieldPath: `npc.${npc.id}.forSale`,
          actual: entry.itemId,
          expected: 'existing ItemDef id',
          message: `NPC "${npc.id}" bày bán vật phẩm không tồn tại "${entry.itemId}".`,
          violationAction: 'block',
        };
        npcInventoriesSummary.totalChecked += 1;
        npcInventoriesSummary.blocked += 1;
        npcInventoriesSummary.violationCount += 1;
        violations.push(v);
        continue;
      }
      const loc = LOCATION_MAP[npc.locationId];
      const res = service.evaluateCandidate(def, {
        entityType: 'item',
        entityId: def.id,
        targetType: 'candidate',
        domains: ['common', 'items'],
        sourceType: 'npc_inventory',
        sourceId: npc.id,
        locationId: npc.locationId,
        continentId: loc?.continentId,
        worldDay: opts?.worldDay,
      });
      recordResultIntoSummary(npcInventoriesSummary, res);
      violations.push(...res.violations);
      warnings.push(...res.warnings);
    }
  }

  // 9. Quest reward definitions
  const questRewardsSummary = createEmptyAuditSummary();
  const allQuestSources = [...QUESTS, ...ALL_NEW_REWORK_QUESTS, ...WORLD_QUESTS_5D] as Array<{
    id: string;
    rewardItems?: Array<{ itemId: string; qty: number }>;
    rewards?: { items?: Array<{ itemId: string; qty: number }> };
  }>;
  for (const q of allQuestSources) {
    const items = q.rewards?.items ?? q.rewardItems ?? [];
    for (const rw of items) {
      const def = ITEM_MAP[rw.itemId];
      if (!def) {
        const v: GovernanceViolation = {
          ruleId: 'reward.quest_item_exists',
          severity: 'major',
          entityType: 'reward',
          entityId: rw.itemId,
          fieldPath: `quest.${q.id}.rewards.items`,
          actual: rw.itemId,
          expected: 'existing ItemDef id',
          message: `Nhiệm vụ "${q.id}" thưởng vật phẩm không tồn tại "${rw.itemId}".`,
          violationAction: 'block',
        };
        questRewardsSummary.totalChecked += 1;
        questRewardsSummary.blocked += 1;
        questRewardsSummary.violationCount += 1;
        violations.push(v);
        continue;
      }
      const res = service.evaluateCandidate(def, {
        entityType: 'reward',
        entityId: def.id,
        targetType: 'candidate',
        domains: ['common', 'items', 'rewards'],
        sourceType: 'quest_reward',
        sourceId: q.id,
        worldDay: opts?.worldDay,
        metadata: { generationReason: `quest_reward:${q.id}` },
      });
      recordResultIntoSummary(questRewardsSummary, res);
      violations.push(...res.violations);
      warnings.push(...res.warnings);
    }
  }

  // 10. Boss & roaming boss reward definitions
  const bossRewardsSummary = createEmptyAuditSummary();
  const bossEnemies = [...ENEMIES.filter((e) => e.isBoss), ...WORLD_BOSSES_5D];
  for (const b of bossEnemies) {
    const rewardIds = new Set<string>();
    for (const l of b.loot ?? []) rewardIds.add(l.itemId);
    for (const it of b.firstKillRewards?.items ?? []) rewardIds.add(it.itemId);
    for (const itemId of rewardIds) {
      const def = ITEM_MAP[itemId];
      if (!def) {
        const v: GovernanceViolation = {
          ruleId: 'reward.boss_item_exists',
          severity: 'major',
          entityType: 'reward',
          entityId: itemId,
          fieldPath: `boss.${b.id}.loot`,
          actual: itemId,
          expected: 'existing ItemDef id',
          message: `Boss "${b.id}" tham chiếu rơi đồ không tồn tại "${itemId}".`,
          violationAction: 'block',
        };
        bossRewardsSummary.totalChecked += 1;
        bossRewardsSummary.blocked += 1;
        bossRewardsSummary.violationCount += 1;
        violations.push(v);
        continue;
      }
      const res = service.evaluateCandidate(
        { item: def },
        {
          entityType: 'reward',
          entityId: def.id,
          targetType: 'candidate',
          domains: ['common', 'items', 'rewards'],
          sourceType: 'boss_drop',
          sourceId: b.id,
          worldDay: opts?.worldDay,
          metadata: { generationReason: `boss_loot:${b.id}` },
        }
      );
      recordResultIntoSummary(bossRewardsSummary, res);
      violations.push(...res.violations);
      warnings.push(...res.warnings);
    }
  }
  for (const rb of ROAMING_BOSS_DEFS) {
    const rewardIds = Array.from(
      new Set([
        rb.guaranteedBreakthroughMatId,
        ...(rb.bonusBreakthroughMatIds ?? []),
        ...(rb.exclusiveFoundationTreasureId ? [rb.exclusiveFoundationTreasureId] : []),
        ...(rb.fragmentItemId ? [rb.fragmentItemId] : []),
      ].filter((id): id is string => Boolean(id)))
    );
    for (const itemId of rewardIds) {
      const def = ITEM_MAP[itemId];
      if (!def) {
        const v: GovernanceViolation = {
          ruleId: 'reward.roaming_boss_item_exists',
          severity: 'major',
          entityType: 'reward',
          entityId: itemId,
          fieldPath: `roamingBoss.${rb.id}.drops`,
          actual: itemId,
          expected: 'existing ItemDef id',
          message: `Boss lưu động "${rb.id}" tham chiếu rơi đồ không tồn tại "${itemId}".`,
          violationAction: 'block',
        };
        bossRewardsSummary.totalChecked += 1;
        bossRewardsSummary.blocked += 1;
        bossRewardsSummary.violationCount += 1;
        violations.push(v);
        continue;
      }
      const res = service.evaluateCandidate(
        { item: def },
        {
          entityType: 'reward',
          entityId: def.id,
          targetType: 'candidate',
          domains: ['common', 'items', 'rewards'],
          sourceType: 'roaming_boss',
          sourceId: rb.id,
          worldDay: opts?.worldDay,
          metadata: { generationReason: `roaming_boss_drop:${rb.id}` },
        }
      );
      recordResultIntoSummary(bossRewardsSummary, res);
      violations.push(...res.violations);
      warnings.push(...res.warnings);
    }
  }

  // 11. Event reward definitions (item references declared on event choices)
  const eventRewardsSummary = createEmptyAuditSummary();
  const allEvents = [...RANDOM_EVENTS, ...WORLD_EVENTS_5D] as Array<{
    id: string;
    choices?: Array<{ id?: string; rewardItems?: Array<{ itemId: string; qty: number }> }>;
  }>;
  for (const ev of allEvents) {
    for (const ch of ev.choices ?? []) {
      for (const rw of ch.rewardItems ?? []) {
        const def = ITEM_MAP[rw.itemId];
        if (!def) {
          const v: GovernanceViolation = {
            ruleId: 'reward.event_item_exists',
            severity: 'major',
            entityType: 'reward',
            entityId: rw.itemId,
            fieldPath: `event.${ev.id}.choices`,
            actual: rw.itemId,
            expected: 'existing ItemDef id',
            message: `Sự kiện "${ev.id}" thưởng vật phẩm không tồn tại "${rw.itemId}".`,
            violationAction: 'block',
          };
          eventRewardsSummary.totalChecked += 1;
          eventRewardsSummary.blocked += 1;
          eventRewardsSummary.violationCount += 1;
          violations.push(v);
          continue;
        }
        const res = service.evaluateCandidate(
          { item: def },
          {
            entityType: 'reward',
            entityId: def.id,
            targetType: 'candidate',
            domains: ['common', 'items', 'rewards'],
            sourceType: 'rare_event',
            sourceId: ev.id,
            worldDay: opts?.worldDay,
            metadata: { generationReason: `event_choice:${ev.id}:${ch.id ?? 'default'}` },
          }
        );
        recordResultIntoSummary(eventRewardsSummary, res);
        violations.push(...res.violations);
        warnings.push(...res.warnings);
      }
    }
  }

  // 12. Crafting & synthesis recipes
  const craftingRecipesSummary = createEmptyAuditSummary();
  const allRecipes = [
    ...RECIPES.map((r) => ({ id: r.id, outputItemId: r.outputItemId, sourceType: 'crafting' })),
    ...SYNTHESIS_RECIPES.map((r) => ({ id: r.id, outputItemId: r.outputItemId, sourceType: 'synthesis' })),
  ];
  for (const rec of allRecipes) {
    const def = ITEM_MAP[rec.outputItemId];
    if (!def) {
      const v: GovernanceViolation = {
        ruleId: 'crafting.output_item_exists',
        severity: 'critical',
        entityType: 'item',
        entityId: rec.outputItemId,
        fieldPath: `recipe.${rec.id}.outputItemId`,
        actual: rec.outputItemId,
        expected: 'existing ItemDef id',
        message: `Công thức "${rec.id}" tạo vật phẩm không tồn tại "${rec.outputItemId}".`,
        isHardInvariant: true,
        violationAction: 'block',
      };
      craftingRecipesSummary.totalChecked += 1;
      craftingRecipesSummary.blocked += 1;
      craftingRecipesSummary.violationCount += 1;
      violations.push(v);
      continue;
    }
    const res = service.evaluateCandidate(def, {
      entityType: 'item',
      entityId: def.id,
      targetType: 'candidate',
      domains: ['common', 'items'],
      sourceType: rec.sourceType,
      sourceId: rec.id,
      worldDay: opts?.worldDay,
    });
    recordResultIntoSummary(craftingRecipesSummary, res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  // 13. Player item instances & legacy assets (tracked separately as legacyExempt!)
  let itemInstancesSummary: GovernanceAuditSummary | undefined;
  let playerAssetsSummary: GovernanceAuditSummary | undefined;
  let legacyExemptCount = 0;
  if (opts?.player) {
    itemInstancesSummary = createEmptyAuditSummary();
    const equippedEntries = Object.entries(opts.player.equipped ?? {}) as Array<[EquipSlot, string | undefined]>;
    const states = (opts.player.equipmentStates ?? {}) as Partial<Record<EquipSlot, EquipmentInstanceState>>;
    for (const [slot, itemId] of equippedEntries) {
      if (!itemId) continue;
      const def = ITEM_MAP[itemId];
      if (!def) continue;
      const inst = states[slot];
      const res = service.auditEntity(
        { item: def, slot, instance: inst },
        {
          entityType: 'item_instance',
          entityId: itemId,
          targetType: 'instance',
          domains: ['items', 'equipment'],
          sourceType: 'legacy_save_v5',
          sourceId: opts.player.name,
          isLegacyAsset: true,
          worldDay: opts?.worldDay,
          metadata: { hasProvenance: true },
        }
      );
      recordResultIntoSummary(itemInstancesSummary, res);
      violations.push(...res.violations);
      warnings.push(...res.warnings);
    }

    const legacyReport = auditLegacyPlayerAssets(service, opts.player, opts.worldDay);
    playerAssetsSummary = createEmptyAuditSummary();
    playerAssetsSummary.totalChecked = legacyReport.totalChecked;
    playerAssetsSummary.legacyExempt = legacyReport.preservedCount;
    playerAssetsSummary.warningCount = legacyReport.warnings.length;
    playerAssetsSummary.warned = legacyReport.warnings.length;
    legacyExemptCount = legacyReport.preservedCount;
    warnings.push(...legacyReport.warnings);
  }

  const totals = mergeAuditSummaries([
    itemsSummary,
    itemInstancesSummary,
    techniquesSummary,
    manualsSummary,
    ordinaryShopsSummary,
    sectTreasuriesSummary,
    merchantGuildSummary,
    innShopsSummary,
    npcInventoriesSummary,
    questRewardsSummary,
    bossRewardsSummary,
    eventRewardsSummary,
    craftingRecipesSummary,
    playerAssetsSummary,
  ]);

  const invSummary = summarizeSourceInventory();
  const persistenceCaps = getPersistenceCapabilities();
  const reconciliationProposals = buildReconciliationProposals(violations, warnings);

  // V1.2 read-only domain audits (tracked in dedicated report sections so V1.1 totals invariant remains intact)
  const ecoAudit = runEconomyAudit();
  const runtimeLedger = getRuntimeEconomicLedger();
  const rewV12Audit = runRewardV12Audit();
  const progAudit = runProgressionAudit();
  const exploitReport = runExploitScan({
    ledgerEntries: runtimeLedger.getEntries(),
    checkCatalogArbitrage: true,
  });
  const v12Cov = summarizeV12Coverage();

  // V1.3 World, Entity & DECE read-only audit (tracked in dedicated sections)
  const deceSummary = getRuntimeDecePipeline().getAuditSummary();
  const entityV13 = runEntityV13Audit(service, {
    npcs: opts?.npcs,
    world: opts?.world,
    quests: opts?.quests,
    worldDay: opts?.worldDay,
  });
  const v13Cov = summarizeV13EntityCoverage();

  const elapsedMs = Math.max(0, getTimestampMs() - startedAt);

  return {
    rulesetVersion: GOVERNANCE_RULESET_VERSION,
    engineVersion: GOVERNANCE_ENGINE_VERSION,
    mode: service.getMode(),
    worldDay: opts?.worldDay,
    registryValidation,
    domainStatuses: GOVERNANCE_DOMAIN_BOUNDARIES.map((d) => ({
      ...d,
      ruleIds: [...d.ruleIds],
    })),
    sections: {
      items: itemsSummary,
      itemInstances: itemInstancesSummary,
      techniques: techniquesSummary,
      manuals: manualsSummary,
      ordinaryShops: ordinaryShopsSummary,
      sectTreasuries: sectTreasuriesSummary,
      merchantGuild: merchantGuildSummary,
      innShops: innShopsSummary,
      npcInventories: npcInventoriesSummary,
      questRewards: questRewardsSummary,
      bossRewards: bossRewardsSummary,
      eventRewards: eventRewardsSummary,
      craftingRecipes: craftingRecipesSummary,
      playerAssets: playerAssetsSummary,
    },
    totals,
    violations,
    warnings,
    reconciliationProposals,
    elapsedMs,
    legacyExemptCount,
    missingContextCount: totals.missingContext ?? 0,
    rejectedRuntimeCount: getRejectedCandidates().length,
    sourceInventorySummary: {
      totalPaths: invSummary.totalPaths,
      governed: invSummary.governed,
      auditOnly: invSummary.auditOnly,
      legacy: invSummary.legacy,
      bypass: invSummary.bypass,
      unknown: invSummary.unknown,
      strictEligible: invSummary.strictEligible,
      coveragePct: invSummary.coveragePct,
      uncontrolledPathIds: invSummary.uncontrolledPaths.map((p) => p.id),
    },
    persistenceNote: persistenceCaps.modeNote,
    economy: {
      itemsPriceChecked: ecoAudit.itemsPriceChecked,
      priceAnomalies: ecoAudit.priceAnomalies,
      arbitrageWarnings: ecoAudit.arbitrageWarnings,
      craftingRecipesChecked: ecoAudit.craftingRecipesChecked,
      synthesisRecipesChecked: ecoAudit.synthesisRecipesChecked,
      salvageChecked: ecoAudit.salvageChecked,
      salvageAnomalies: ecoAudit.salvageAnomalies,
      vanBaoGoodsChecked: ecoAudit.vanBaoGoodsChecked,
      passed: ecoAudit.passed,
      warned: ecoAudit.warned,
      blocked: ecoAudit.blocked,
      issueCount: ecoAudit.issues.length,
    },
    transactions: {
      ledgerSize: runtimeLedger.getSize(),
      committedCount: runtimeLedger.getCommittedCount(),
      persistenceMode: 'memory_with_local_storage_sidecar',
    },
    rewardsV12: {
      questsChecked: rewV12Audit.questsChecked,
      bossesChecked: rewV12Audit.bossesChecked,
      roamingBossesChecked: rewV12Audit.roamingBossesChecked,
      passed: rewV12Audit.passed,
      warned: rewV12Audit.warned,
      blocked: rewV12Audit.blocked,
      issueCount: rewV12Audit.issues.length,
    },
    progression: {
      realmsChecked: progAudit.realmsChecked,
      subRealmsChecked: progAudit.subRealmsChecked,
      expThresholdsChecked: progAudit.expThresholdsChecked,
      breakthroughBundlesChecked: progAudit.breakthroughBundlesChecked,
      heritageProfilesChecked: progAudit.heritageProfilesChecked,
      passed: progAudit.passed,
      warned: progAudit.warned,
      blocked: progAudit.blocked,
      issueCount: progAudit.issues.length,
    },
    exploitDetection: {
      detectorCount: exploitReport.detectorCount,
      infoCount: exploitReport.infoCount,
      warnCount: exploitReport.warnCount,
      blockCount: exploitReport.blockCount,
      quarantineCount: exploitReport.quarantineCount,
      findingCount: exploitReport.findings.length,
      heuristicOnlyNote: exploitReport.heuristicOnlyNote,
    },
    v12CoverageSummary: {
      totalPaths: v12Cov.totalPaths,
      governed: v12Cov.governed,
      auditOnly: v12Cov.auditOnly,
      legacy: v12Cov.legacy,
      bypass: v12Cov.bypass,
      unknown: v12Cov.unknown,
      coveragePct: v12Cov.coveragePct,
    },
    dece: {
      deceEngineVersion: deceSummary.deceEngineVersion,
      deceRulesetVersion: deceSummary.deceRulesetVersion,
      registeredProfiles: deceSummary.registeredProfiles,
      migrationStepsRegistered: deceSummary.migrationStepsRegistered,
      journalTotal: deceSummary.journalTotal,
      quarantineActiveCount: deceSummary.quarantineActiveCount,
      quarantineRecoveredCount: deceSummary.quarantineRecoveredCount,
      cacheHits: deceSummary.cacheStats.hits,
      cacheMisses: deceSummary.cacheStats.misses,
    },
    entitiesV13: {
      npcs: entityV13.npcs,
      bossDefs: entityV13.bossDefs,
      bossSpawns: entityV13.bossSpawns,
      factionsAndSects: entityV13.factionsAndSects,
      nonSectOrgs: entityV13.nonSectOrgs,
      locations: entityV13.locations,
      events: entityV13.events,
      quests: entityV13.quests,
      totalEntitiesChecked: entityV13.totalEntitiesChecked,
      passed: entityV13.passed,
      warned: entityV13.warned,
      blocked: entityV13.blocked,
      quarantined: entityV13.quarantined,
      issueCount: entityV13.violations.length + entityV13.warnings.length,
    },
    runtimeCoverageV13: v13Cov,
    compatibilityIntegrity: entityV13.compatibilityIntegrity,
  };
}
