// ============================================================================
// THIÊN ĐẠO V1.0 – AUDIT REPORT SUMMARIZER & FORMATTER
// ============================================================================

import type {
  GovernanceAuditSummary,
  GovernanceResult,
  WorldAuditReport,
} from '../types';

export function createEmptyAuditSummary(): GovernanceAuditSummary {
  return {
    totalChecked: 0,
    passed: 0,
    warned: 0,
    blocked: 0,
    quarantined: 0,
    overrideRequired: 0,
    violationCount: 0,
    warningCount: 0,
    legacyExempt: 0,
    missingContext: 0,
  };
}

export function recordResultIntoSummary(
  summary: GovernanceAuditSummary,
  result: GovernanceResult
): void {
  summary.totalChecked += 1;
  summary.violationCount += result.violations.length;
  summary.warningCount += result.warnings.length;
  if (
    result.warnings.some((w) => w.ruleId === 'shop.supply_context_complete') ||
    result.violations.some((v) => v.ruleId === 'shop.supply_context_complete')
  ) {
    summary.missingContext = (summary.missingContext ?? 0) + 1;
  }
  switch (result.status) {
    case 'pass':
      summary.passed += 1;
      break;
    case 'warn':
      summary.warned += 1;
      break;
    case 'block':
      summary.blocked += 1;
      break;
    case 'quarantine':
      summary.quarantined += 1;
      break;
    case 'override_required':
      summary.overrideRequired += 1;
      break;
  }
}

export function mergeAuditSummaries(
  parts: readonly (GovernanceAuditSummary | undefined)[]
): GovernanceAuditSummary {
  const total = createEmptyAuditSummary();
  for (const part of parts) {
    if (!part) continue;
    total.totalChecked += part.totalChecked;
    total.passed += part.passed;
    total.warned += part.warned;
    total.blocked += part.blocked;
    total.quarantined += part.quarantined;
    total.overrideRequired += part.overrideRequired;
    total.violationCount += part.violationCount;
    total.warningCount += part.warningCount;
    total.legacyExempt = (total.legacyExempt ?? 0) + (part.legacyExempt ?? 0);
    total.missingContext = (total.missingContext ?? 0) + (part.missingContext ?? 0);
  }
  return total;
}

export function summarizeAuditResults(
  results: readonly GovernanceResult[]
): GovernanceAuditSummary {
  const summary = createEmptyAuditSummary();
  for (const r of results) {
    recordResultIntoSummary(summary, r);
  }
  return summary;
}

export function formatWorldAuditReport(report: WorldAuditReport): string {
  const lines: string[] = [
    `=== THIÊN ĐẠO WORLD AUDIT (engine ${report.engineVersion} | ruleset ${report.rulesetVersion} | mode=${report.mode}) ===`,
    `Registry: ${report.registryValidation.valid ? 'VALID' : 'INVALID'} (${report.registryValidation.enabledRules}/${report.registryValidation.totalRules} enabled)`,
    `Items: checked=${report.sections.items.totalChecked} pass=${report.sections.items.passed} warn=${report.sections.items.warned} block=${report.sections.items.blocked}`,
    `Techniques: checked=${report.sections.techniques.totalChecked} pass=${report.sections.techniques.passed} warn=${report.sections.techniques.warned} block=${report.sections.techniques.blocked}`,
    `Manuals: checked=${report.sections.manuals.totalChecked} pass=${report.sections.manuals.passed} warn=${report.sections.manuals.warned} block=${report.sections.manuals.blocked}`,
    `Ordinary Shops: checked=${report.sections.ordinaryShops.totalChecked} pass=${report.sections.ordinaryShops.passed} warn=${report.sections.ordinaryShops.warned} block=${report.sections.ordinaryShops.blocked}`,
    `Sect Treasuries: checked=${report.sections.sectTreasuries.totalChecked} pass=${report.sections.sectTreasuries.passed} warn=${report.sections.sectTreasuries.warned} block=${report.sections.sectTreasuries.blocked}`,
  ];
  const optRows: Array<[string, GovernanceAuditSummary | undefined]> = [
    ['Merchant Guild', report.sections.merchantGuild],
    ['Inn Shops', report.sections.innShops],
    ['NPC Inventories', report.sections.npcInventories],
    ['Quest Rewards', report.sections.questRewards],
    ['Boss Rewards', report.sections.bossRewards],
    ['Event Rewards', report.sections.eventRewards],
    ['Crafting/Synthesis', report.sections.craftingRecipes],
    ['Item Instances', report.sections.itemInstances],
  ];
  for (const [label, sec] of optRows) {
    if (!sec) continue;
    lines.push(
      `${label}: checked=${sec.totalChecked} pass=${sec.passed} warn=${sec.warned} block=${sec.blocked} quarantine=${sec.quarantined}`
    );
  }
  if (report.sections.playerAssets) {
    const p = report.sections.playerAssets;
    lines.push(
      `Player Assets (Legacy v5): checked=${p.totalChecked} legacyExempt=${p.legacyExempt ?? 0} pass=${p.passed} warn=${p.warned} block=${p.blocked}`
    );
  }
  if (report.sourceInventorySummary) {
    const s = report.sourceInventorySummary;
    lines.push(
      `Source Coverage (V1.1): total=${s.totalPaths} governed=${s.governed} auditOnly=${s.auditOnly} legacy=${s.legacy} bypass=${s.bypass} unknown=${s.unknown} coverage=${s.coveragePct}%`
    );
  }
  if (report.economy) {
    const e = report.economy;
    lines.push(
      `Economy (V1.2): items=${e.itemsPriceChecked} recipes=${e.craftingRecipesChecked} synthesis=${e.synthesisRecipesChecked} salvage=${e.salvageChecked} vanBao=${e.vanBaoGoodsChecked} pass=${e.passed} warn=${e.warned} block=${e.blocked}`
    );
  }
  if (report.transactions) {
    const t = report.transactions;
    lines.push(
      `Transactions Ledger (V1.2): size=${t.ledgerSize} committed=${t.committedCount}`
    );
  }
  if (report.rewardsV12) {
    const r = report.rewardsV12;
    lines.push(
      `Rewards (V1.2): quests=${r.questsChecked} bosses=${r.bossesChecked} roaming=${r.roamingBossesChecked} pass=${r.passed} warn=${r.warned} block=${r.blocked}`
    );
  }
  if (report.progression) {
    const p = report.progression;
    lines.push(
      `Progression (V1.2): realms=${p.realmsChecked} subRealms=${p.subRealmsChecked} bundles=${p.breakthroughBundlesChecked} heritage=${p.heritageProfilesChecked} pass=${p.passed} warn=${p.warned} block=${p.blocked}`
    );
  }
  if (report.exploitDetection) {
    const ex = report.exploitDetection;
    lines.push(
      `Exploit Scan (V1.2): detectors=${ex.detectorCount} info=${ex.infoCount} warn=${ex.warnCount} block=${ex.blockCount} quarantine=${ex.quarantineCount}`
    );
  }
  if (report.v12CoverageSummary) {
    const c = report.v12CoverageSummary;
    lines.push(
      `Coverage (V1.2): total=${c.totalPaths} governed=${c.governed} auditOnly=${c.auditOnly} legacy=${c.legacy} bypass=${c.bypass} unknown=${c.unknown} coverage=${c.coveragePct}%`
    );
  }
  if (report.dece) {
    const d = report.dece;
    lines.push(
      `DECE (v${d.deceEngineVersion}): profiles=${d.registeredProfiles} migrations=${d.migrationStepsRegistered} journal=${d.journalTotal} quarantineActive=${d.quarantineActiveCount} cache=${d.cacheHits}/${d.cacheHits + d.cacheMisses}`
    );
  }
  if (report.entitiesV13) {
    const e = report.entitiesV13;
    lines.push(
      `Entities (V1.3): checked=${e.totalEntitiesChecked} pass=${e.passed} warn=${e.warned} block=${e.blocked} quarantine=${e.quarantined} (npcs=${e.npcs.totalChecked}, bosses=${e.bossDefs.totalChecked}+${e.bossSpawns.totalChecked}, factions=${e.factionsAndSects.totalChecked}+${e.nonSectOrgs.totalChecked}, locations=${e.locations.totalChecked}, events=${e.events.totalChecked}, quests=${e.quests.totalChecked})`
    );
  }
  if (report.runtimeCoverageV13) {
    const c13 = report.runtimeCoverageV13;
    lines.push(
      `Coverage (V1.3 Entities & DECE): total=${c13.totalPaths} governed=${c13.governed} (${c13.governedPct}%) strict=${c13.strictGated} (${c13.strictGatedPct}%) auditOnly=${c13.auditOnly} (${c13.auditOnlyPct}%) legacy=${c13.legacy} (${c13.legacyPct}%) accounted=${c13.inventoryAccountedPct}%`
    );
  }
  lines.push(
    `Totals: checked=${report.totals.totalChecked} pass=${report.totals.passed} warn=${report.totals.warned} block=${report.totals.blocked} quarantine=${report.totals.quarantined} legacyExempt=${report.legacyExemptCount ?? 0} missingContext=${report.missingContextCount ?? 0} violations=${report.totals.violationCount} warnings=${report.totals.warningCount} proposals=${report.reconciliationProposals.length} elapsed=${report.elapsedMs.toFixed(1)}ms`
  );
  return lines.join('\n');
}
