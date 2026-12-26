// ============================================================================
// THIÊN ĐẠO V1.3 – DECE COMPATIBILITY GOVERNANCE RULES
// Protects authority hierarchy, anti-fabrication discipline, and non-destructive
// quarantine / rollback invariants inside GovernanceService.
// ============================================================================

import type { DeceTransitionCandidate } from '../../entities/entityTypes';
import type { GovernanceContext, GovernanceRule, GovernanceViolation } from '../../types';
import { GOVERNANCE_RULESET_VERSION } from '../../version';

function isDeceTarget(entity: unknown, ctx: GovernanceContext): entity is DeceTransitionCandidate {
  if (!entity || typeof entity !== 'object') return false;
  const r = entity as Record<string, unknown>;
  return r.entityType === 'dece_transition' || ctx.entityType === 'dece_transition';
}

export const DECE_GOVERNANCE_RULES: readonly GovernanceRule[] = [
  {
    id: 'dece.profile_registry_valid',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'dece',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Mọi thành phần tham gia tiến hóa dữ liệu DECE phải khai báo componentType và version hợp lệ.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isDeceTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (!entity.componentType || entity.componentType.trim().length === 0) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'dece_transition',
          entityId: entity.entityId,
          fieldPath: 'componentType',
          message: 'DECE transition thiếu componentType.',
        });
      }
      if (!entity.fromVersion || !entity.toVersion) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'dece_transition',
          entityId: entity.entityId,
          fieldPath: 'fromVersion/toVersion',
          message: 'DECE transition thiếu thông tin phiên bản nguồn/đích.',
        });
      }
      return violations;
    },
  },
  {
    id: 'dece.authority_and_no_fabrication',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'dece',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Chặn ghi đè player_override (như upgradedGrade) bởi dữ liệu mặc định/định nghĩa và cấm bịa đặt dữ liệu nhạy cảm.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isDeceTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      for (const upd of entity.attemptedFieldUpdates ?? []) {
        if (upd.fabricated) {
          violations.push({
            ruleId: this.id,
            severity: 'critical',
            entityType: 'dece_transition',
            entityId: entity.entityId,
            fieldPath: upd.fieldPath,
            message: `DECE cấm bịa đặt dữ liệu nhạy cảm tại trường "${upd.fieldPath}".`,
          });
        }
        if (upd.existingAuthority === 'player_override' && upd.source !== 'player_override') {
          violations.push({
            ruleId: this.id,
            severity: 'critical',
            entityType: 'dece_transition',
            entityId: entity.entityId,
            fieldPath: upd.fieldPath,
            actual: upd.source,
            expected: 'player_override preserved',
            message: `DECE cấm ghi đè player_override "${upd.fieldPath}" bằng nguồn "${upd.source}".`,
          });
        }
      }
      return violations;
    },
  },
  {
    id: 'dece.quarantine_and_rollback_integrity',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'dece',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Khi cách ly (quarantine) hoặc rollback DECE, tuyệt đối không được xóa tài sản hợp lệ của người chơi.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isDeceTarget(entity, ctx)) return [];
      if (entity.assetDeleted) {
        return [
          {
            ruleId: this.id,
            severity: 'critical',
            entityType: 'dece_transition',
            entityId: entity.entityId,
            fieldPath: 'assetDeleted',
            actual: true,
            expected: false,
            message: `DECE vi phạm bất biến không phá hủy tài sản trên "${entity.entityId}".`,
          },
        ];
      }
      return [];
    },
  },
];
