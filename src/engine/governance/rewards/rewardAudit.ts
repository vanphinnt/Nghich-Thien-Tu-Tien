// ============================================================================
// THIÊN ĐẠO V1.2 – REWARD ADAPTERS & AUDIT
// ============================================================================

import { ENEMIES, ITEM_MAP, QUESTS } from '../../../data/gameData';
import { ALL_NEW_REWORK_QUESTS } from '../../../data/quests';
import { ROAMING_BOSS_DEFS } from '../../../data/roamingBossesAndInnsData';
import { WORLD_QUESTS_5D } from '../../../data/worldContentData';
import { WORLD_BOSSES_5D } from '../../../data/worldMonstersData';
import type { GovernanceService } from '../core/GovernanceService';
import type { GovernanceResult } from '../types';
import { GOVERNANCE_RULESET_VERSION } from '../version';
import type { RewardAuditSummary, RewardSettlementCandidate } from './rewardTypes';

export function evaluateRewardSettlement(
  service: GovernanceService,
  candidate: Omit<RewardSettlementCandidate, 'entityType'>
): GovernanceResult {
  const full: RewardSettlementCandidate = {
    ...candidate,
    entityType: 'reward_settlement',
    policyVersion: candidate.policyVersion ?? GOVERNANCE_RULESET_VERSION,
  };
  return service.authorizeTransition(full, {
    entityType: 'reward_settlement',
    entityId: full.claimKey ?? `${full.sourceType}:${full.sourceId}`,
    sourceType: full.sourceType,
    sourceId: full.sourceId,
    playerRealmIndex: full.playerRealmIndex,
    locationId: full.locationId,
    domains: ['rewards'],
    operation: 'reward_settlement',
    metadata: full.generationReason ? { generationReason: full.generationReason } : undefined,
  });
}

export function runRewardV12Audit(): RewardAuditSummary {
  const issues: RewardAuditSummary['issues'] = [];
  let passed = 0;
  let warned = 0;
  let blocked = 0;

  // 1. All quests (core + rework + 5-continent world quests)
  const allQuests = [...QUESTS, ...ALL_NEW_REWORK_QUESTS, ...WORLD_QUESTS_5D];
  let questsChecked = 0;
  for (const q of allQuests) {
    questsChecked += 1;
    let ok = true;
    const r = q.rewards;
    if (!r) {
      ok = false;
      warned += 1;
      issues.push({
        ruleId: 'reward.context_complete',
        severity: 'warning',
        entityId: q.id,
        message: `Nhiệm vụ "${q.id}" thiếu đối tượng rewards.`,
      });
      continue;
    }
    for (const [k, v] of [
      ['spiritStones', r.spiritStones],
      ['sectContrib', r.sectContrib],
      ['reputation', r.reputation],
      ['exp', r.exp],
    ] as const) {
      if (v !== undefined && (!Number.isFinite(v) || v < 0)) {
        ok = false;
        blocked += 1;
        issues.push({
          ruleId: 'reward.value_integrity',
          severity: 'critical',
          entityId: q.id,
          message: `Nhiệm vụ "${q.id}" có reward.${k} không hợp lệ (${v}).`,
        });
      }
    }
    for (const it of r.items ?? []) {
      if (!ITEM_MAP[it.itemId] || !Number.isInteger(it.qty) || it.qty <= 0) {
        ok = false;
        blocked += 1;
        issues.push({
          ruleId: 'reward.value_integrity',
          severity: 'critical',
          entityId: q.id,
          message: `Nhiệm vụ "${q.id}" có reward item không hợp lệ (${it.itemId} x${it.qty}).`,
        });
      }
    }
    if (ok) passed += 1;
  }

  // 2. Bosses (ENEMIES bosses + WORLD_BOSSES_5D)
  const bosses = [...ENEMIES.filter((e) => e.isBoss), ...WORLD_BOSSES_5D];
  let bossesChecked = 0;
  for (const b of bosses) {
    bossesChecked += 1;
    let ok = true;
    if (!Number.isFinite(b.expReward) || b.expReward < 0) {
      ok = false;
      blocked += 1;
      issues.push({
        ruleId: 'reward.value_integrity',
        severity: 'critical',
        entityId: b.id,
        message: `Boss "${b.id}" có expReward không hợp lệ (${b.expReward}).`,
      });
    }
    if (
      !Number.isFinite(b.spiritStoneMin) ||
      !Number.isFinite(b.spiritStoneMax) ||
      b.spiritStoneMin < 0 ||
      b.spiritStoneMax < b.spiritStoneMin
    ) {
      ok = false;
      blocked += 1;
      issues.push({
        ruleId: 'reward.value_integrity',
        severity: 'critical',
        entityId: b.id,
        message: `Boss "${b.id}" có khoảng spiritStoneMin/Max không hợp lệ (${b.spiritStoneMin}..${b.spiritStoneMax}).`,
      });
    }
    if (ok) passed += 1;
  }

  // 3. Roaming bosses
  let roamingBossesChecked = 0;
  for (const rb of ROAMING_BOSS_DEFS) {
    roamingBossesChecked += 1;
    let ok = true;
    const refs = [
      rb.guaranteedBreakthroughMatId,
      ...(rb.bonusBreakthroughMatIds ?? []),
      ...(rb.exclusiveFoundationTreasureId ? [rb.exclusiveFoundationTreasureId] : []),
      ...(rb.fragmentItemId ? [rb.fragmentItemId] : []),
    ];
    for (const itemId of refs) {
      if (!ITEM_MAP[itemId]) {
        ok = false;
        blocked += 1;
        issues.push({
          ruleId: 'reward.value_integrity',
          severity: 'critical',
          entityId: rb.id,
          message: `Boss lưu động "${rb.id}" tham chiếu vật phẩm không tồn tại "${itemId}".`,
        });
      }
    }
    if (ok) passed += 1;
  }

  return {
    questsChecked,
    bossesChecked,
    roamingBossesChecked,
    passed,
    warned,
    blocked,
    issues,
  };
}
