// ============================================================================
// THIÊN ĐẠO V1.0 – COMMON HARD-INVARIANT RULES
// ============================================================================

import type { GovernanceRule, GovernanceViolation } from '../../types';

export const commonValidEntityEnvelopeRule: GovernanceRule = {
  id: 'common.valid_entity_envelope',
  version: '1.0.0',
  domain: 'common',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 1,
  description: 'Mọi đối tượng được Thiên Đạo đánh giá phải là object hợp lệ (không null/undefined).',
  enabled: true,
  remediation: 'Truyền đối tượng entity hợp lệ khi gọi Governance API.',
  evaluate(entity, context): GovernanceViolation[] {
    if (entity === null || entity === undefined || typeof entity !== 'object') {
      return [
        {
          ruleId: 'common.valid_entity_envelope',
          severity: 'critical',
          entityType: context.entityType,
          entityId: context.entityId,
          actual: entity === null ? 'null' : typeof entity,
          expected: 'object',
          message: 'Đối tượng đánh giá bị thiếu hoặc không phải object hợp lệ.',
          isHardInvariant: true,
          precedence: 'hard_invariant',
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const COMMON_RULES: GovernanceRule[] = [commonValidEntityEnvelopeRule];
