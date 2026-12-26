// ============================================================================
// THIÊN ĐẠO V1.0 – REWARD & EVENT RULES (DETERMINISTIC, NO Math.random)
// ============================================================================

import { getRequiredRealmForItem } from '../../../../data/tierSystem';
import type { ItemDef } from '../../../../types/game';
import { isSpecialInheritanceSource } from '../../supply/supplyContext';
import { canSpecialSourceExceedOrdinaryCeiling } from '../../supply/supplyPolicies';
import type { GovernanceRule, GovernanceViolation } from '../../types';

export interface RewardCandidate {
  item: ItemDef;
  qty?: number;
  dangerLevel?: number;
}

export const rewardProvenanceAndSourceRule: GovernanceRule = {
  id: 'reward.provenance_and_source',
  version: '1.0.0',
  domain: 'rewards',
  severity: 'major',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 20,
  appliesTo: ['reward', 'candidate'],
  description: 'Mọi phần thưởng sinh mới phải có sourceType và sourceId rõ ràng để truy nguyên.',
  enabled: true,
  remediation: 'Khai báo context.sourceType và context.sourceId khi đánh giá reward candidate.',
  evaluate(entity, context): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const cand = entity as Partial<RewardCandidate>;
    if (!context.sourceType || !context.sourceId) {
      return [
        {
          ruleId: 'reward.provenance_and_source',
          severity: 'major',
          entityType: 'reward',
          entityId: cand.item?.id ?? context.entityId,
          fieldPath: 'context.sourceType/sourceId',
          actual: { sourceType: context.sourceType, sourceId: context.sourceId },
          expected: 'non-empty sourceType and sourceId',
          message: `Phần thưởng "${cand.item?.id ?? context.entityId}" thiếu nguồn phát sinh rõ ràng.`,
          violationAction: context.allowQuarantine ? 'quarantine' : 'block',
        },
      ];
    }
    return [];
  },
};

export const rewardRealmTierAlignmentRule: GovernanceRule = {
  id: 'reward.realm_tier_alignment',
  version: '1.0.0',
  domain: 'rewards',
  severity: 'warning',
  kind: 'balance',
  precedence: 'balance_warning',
  priority: 60,
  appliesTo: ['reward', 'candidate'],
  description: 'Balance warning: cảnh báo khi phần thưởng vượt >= 2 đại cảnh giới so với người chơi/nguồn.',
  enabled: true,
  remediation: 'Xem xét lại bảng thưởng hoặc đăng ký GovernanceException có phạm vi cho di tích/cơ duyên hiếm.',
  evaluate(entity, context): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const cand = entity as Partial<RewardCandidate>;
    if (!cand.item) return [];
    const baseRealm = context.realmIndex ?? context.playerRealmIndex;
    if (baseRealm === undefined) return [];

    const reqRealm = getRequiredRealmForItem(cand.item);
    if (reqRealm >= baseRealm + 2) {
      return [
        {
          ruleId: 'reward.realm_tier_alignment',
          severity: 'warning',
          entityType: 'reward',
          entityId: cand.item.id,
          fieldPath: 'item.requiredRealm',
          actual: reqRealm,
          expected: `<= ${baseRealm + 1}`,
          message: `Phần thưởng "${cand.item.id}" (CG ${reqRealm}) cao hơn >= 2 đại cảnh giới so với ngữ cảnh (CG ${baseRealm}).`,
          kind: 'balance',
          precedence: 'balance_warning',
          violationAction: 'warn',
        },
      ];
    }
    return [];
  },
};

export const rewardSpecialInheritancePolicyRule: GovernanceRule = {
  id: 'reward.special_inheritance_policy',
  version: '1.1.0',
  domain: 'rewards',
  severity: 'major',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 25,
  appliesTo: ['reward', 'candidate'],
  description: 'Nguồn truyền thừa đặc biệt (bí cảnh, di tích, boss, quest cốt truyện, cơ duyên hiếm) vượt trần phổ thông phải có đủ sourceType, sourceId và generationReason.',
  enabled: true,
  remediation: 'Khai báo sourceType, sourceId và generationReason rõ ràng khi cấp phần thưởng truyền thừa đặc biệt.',
  evaluate(entity, context): GovernanceViolation[] {
    if (!isSpecialInheritanceSource(context.sourceType)) return [];
    const check = canSpecialSourceExceedOrdinaryCeiling(context);
    if (!check.allowed) {
      const itemId =
        entity && typeof entity === 'object' && 'id' in (entity as Record<string, unknown>)
          ? String((entity as Record<string, unknown>).id)
          : context.entityId;
      return [
        {
          ruleId: 'reward.special_inheritance_policy',
          severity: 'major',
          entityType: context.entityType ?? 'reward',
          entityId: itemId,
          fieldPath: 'context.generationReason',
          actual: {
            sourceType: context.sourceType,
            sourceId: context.sourceId,
            generationReason: context.metadata?.generationReason,
          },
          expected: 'valid sourceType, sourceId, and non-empty generationReason',
          message: check.reason ?? `Nguồn đặc biệt "${context.sourceType}" thiếu căn cứ truyền thừa.`,
          violationAction: context.allowQuarantine ? 'quarantine' : 'block',
        },
      ];
    }
    return [];
  },
};

export const REWARD_RULES: GovernanceRule[] = [
  rewardProvenanceAndSourceRule,
  rewardSpecialInheritancePolicyRule,
  rewardRealmTierAlignmentRule,
];
