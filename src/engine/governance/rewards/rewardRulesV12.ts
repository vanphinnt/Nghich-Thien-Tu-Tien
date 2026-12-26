// ============================================================================
// THIÊN ĐẠO V1.2 – COMPLEMENTARY REWARD GOVERNANCE RULES
// Strictly reuses V1.1 REWARD_RULES (zero duplicate IDs or overlap!).
// Adds:
//   - reward.no_duplicate_claim
//   - reward.value_integrity
//   - reward.context_complete
// ============================================================================

import type { GovernanceRule, GovernanceViolation } from '../types';
import type { RewardSettlementCandidate } from './rewardTypes';

function asRewardSettlement(entity: unknown): RewardSettlementCandidate | null {
  if (!entity || typeof entity !== 'object') return null;
  const obj = entity as Record<string, unknown>;
  if (obj.entityType !== 'reward_settlement') return null;
  return obj as unknown as RewardSettlementCandidate;
}

export const rewardNoDuplicateClaimRule: GovernanceRule = {
  id: 'reward.no_duplicate_claim',
  version: '1.2.0',
  domain: 'rewards',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 3,
  appliesTo: ['reward_settlement', 'transition'],
  description: 'Chặn nhận thưởng trùng lặp hoặc resolve cùng một reward nhiều lần qua claimKey.',
  enabled: true,
  remediation: 'Kiểm tra và gắn claimKey idempotent trước khi phát thưởng.',
  evaluate(entity): GovernanceViolation[] {
    const cand = asRewardSettlement(entity);
    if (!cand || !cand.claimKey || !cand.claimedKeys) return [];
    if (cand.claimedKeys.has(cand.claimKey)) {
      return [
        {
          ruleId: 'reward.no_duplicate_claim',
          severity: 'critical',
          entityType: 'reward_settlement',
          entityId: cand.claimKey,
          fieldPath: 'claimKey',
          actual: cand.claimKey,
          expected: 'unclaimed reward key',
          message: `Chặn nhận thưởng trùng lặp cho khóa "${cand.claimKey}" (${cand.sourceType}:${cand.sourceId}).`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const rewardValueIntegrityRule: GovernanceRule = {
  id: 'reward.value_integrity',
  version: '1.2.0',
  domain: 'rewards',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 6,
  appliesTo: ['reward_settlement', 'transition'],
  description: 'Phần thưởng linh thạch, cống hiến, danh vọng, EXP và số lượng item phải là số hữu hạn không âm.',
  enabled: true,
  remediation: 'Không phát giá trị âm hoặc NaN/Infinity trong bảng thưởng.',
  evaluate(entity): GovernanceViolation[] {
    const cand = asRewardSettlement(entity);
    if (!cand) return [];
    const out: GovernanceViolation[] = [];
    for (const [k, v] of [
      ['spiritStones', cand.spiritStones],
      ['sectContrib', cand.sectContrib],
      ['reputation', cand.reputation],
      ['exp', cand.exp],
    ] as const) {
      if (v === undefined) continue;
      if (!Number.isFinite(v) || v < 0) {
        out.push({
          ruleId: 'reward.value_integrity',
          severity: 'critical',
          entityType: 'reward_settlement',
          entityId: cand.sourceId,
          fieldPath: k,
          actual: v,
          expected: 'finite number >= 0',
          message: `Phần thưởng "${cand.sourceId}" có "${k}" không hợp lệ (${v}).`,
          isHardInvariant: true,
          violationAction: 'block',
        });
      }
    }
    for (const it of cand.items ?? []) {
      if (!it.itemId || !Number.isInteger(it.qty) || it.qty <= 0) {
        out.push({
          ruleId: 'reward.value_integrity',
          severity: 'critical',
          entityType: 'reward_settlement',
          entityId: it.itemId || cand.sourceId,
          fieldPath: 'items.qty',
          actual: it.qty,
          expected: 'positive integer',
          message: `Phần thưởng "${cand.sourceId}" có item "${it.itemId}" số lượng không hợp lệ (${it.qty}).`,
          isHardInvariant: true,
          violationAction: 'block',
        });
      }
    }
    return out;
  },
};

export const rewardContextCompleteRule: GovernanceRule = {
  id: 'reward.context_complete',
  version: '1.2.0',
  domain: 'rewards',
  severity: 'warning',
  kind: 'balance',
  precedence: 'source_specific',
  priority: 18,
  appliesTo: ['reward_settlement', 'transition'],
  description: 'Cảnh báo khi phần thưởng thiếu ngữ cảnh kiểm toán (sourceType, sourceId, generationReason, playerRealmIndex).',
  enabled: true,
  remediation: 'Bổ sung sourceType, sourceId, generationReason và playerRealmIndex khi phát thưởng.',
  evaluate(entity, context): GovernanceViolation[] {
    const cand = asRewardSettlement(entity);
    if (!cand) return [];
    const missing: string[] = [];
    if (!cand.sourceType) missing.push('sourceType');
    if (!cand.sourceId) missing.push('sourceId');
    if (!cand.generationReason) missing.push('generationReason');
    if (cand.playerRealmIndex === undefined && context.playerRealmIndex === undefined) {
      missing.push('playerRealmIndex');
    }
    if (missing.length === 0) return [];
    const shouldQuarantine = Boolean(context.allowQuarantine);
    return [
      {
        ruleId: 'reward.context_complete',
        severity: shouldQuarantine ? 'major' : 'warning',
        entityType: 'reward_settlement',
        entityId: cand.sourceId || context.entityId,
        fieldPath: `context.${missing.join(',context.')}`,
        actual: missing,
        expected: 'complete reward context',
        message: `Phần thưởng "${cand.sourceType}:${cand.sourceId}" thiếu ngữ cảnh: [${missing.join(', ')}].`,
        kind: shouldQuarantine ? 'validity' : 'balance',
        precedence: 'source_specific',
        violationAction: shouldQuarantine ? 'quarantine' : 'warn',
      },
    ];
  },
};

export const REWARD_V12_RULES: GovernanceRule[] = [
  rewardNoDuplicateClaimRule,
  rewardValueIntegrityRule,
  rewardContextCompleteRule,
];
