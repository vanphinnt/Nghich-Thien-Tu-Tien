// ============================================================================
// THIÊN ĐẠO V1.2 – RESOURCE GOVERNANCE RULES
// Distinguishes create / consume / convert / transfer / destroy cleanly so
// designed crafting/synthesis loss never produces false positives.
// ============================================================================

import type { GovernanceRule, GovernanceViolation } from '../types';
import type { ResourceTransitionCandidate } from './economyTypes';

function asResourceCandidate(entity: unknown): ResourceTransitionCandidate | null {
  if (!entity || typeof entity !== 'object') return null;
  const obj = entity as Record<string, unknown>;
  if (obj.entityType !== 'resource_transition') return null;
  return obj as unknown as ResourceTransitionCandidate;
}

export const economyResourceDeltaValidRule: GovernanceRule = {
  id: 'economy.resource_delta_valid',
  version: '1.2.0',
  domain: 'economy',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 9,
  appliesTo: ['resource_transition', 'transition'],
  description: 'Mọi delta tài nguyên (input/output) phải có itemId hợp lệ và số lượng nguyên dương hữu hạn.',
  enabled: true,
  remediation: 'Đảm bảo qty là số nguyên > 0 cho mọi input/output tài nguyên.',
  evaluate(entity, context): GovernanceViolation[] {
    const cand = asResourceCandidate(entity);
    if (!cand) return [];
    const out: GovernanceViolation[] = [];
    for (const [bucket, list] of [
      ['inputs', cand.inputs],
      ['outputs', cand.outputs],
    ] as const) {
      for (const e of list ?? []) {
        if (!e.itemId || typeof e.itemId !== 'string') {
          out.push({
            ruleId: 'economy.resource_delta_valid',
            severity: 'critical',
            entityType: 'resource_transition',
            entityId: cand.transactionId ?? context.entityId,
            fieldPath: `${bucket}.itemId`,
            actual: e.itemId,
            expected: 'non-empty string',
            message: `Tài nguyên ${bucket} thiếu itemId hợp lệ.`,
            isHardInvariant: true,
            violationAction: 'block',
          });
        }
        if (!Number.isInteger(e.qty) || e.qty <= 0) {
          out.push({
            ruleId: 'economy.resource_delta_valid',
            severity: 'critical',
            entityType: 'resource_transition',
            entityId: e.itemId ?? cand.transactionId ?? context.entityId,
            fieldPath: `${bucket}.${e.itemId}.qty`,
            actual: e.qty,
            expected: 'positive integer',
            message: `Số lượng tài nguyên "${e.itemId}" trong ${bucket} không hợp lệ (${e.qty}).`,
            isHardInvariant: true,
            violationAction: 'block',
          });
        }
      }
    }
    return out;
  },
};

export const economyResourceSourceValidRule: GovernanceRule = {
  id: 'economy.resource_source_valid',
  version: '1.2.0',
  domain: 'economy',
  severity: 'major',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 14,
  appliesTo: ['resource_transition', 'transition'],
  description: 'Mọi tài nguyên được sinh mới (create / convert output) phải có nguồn phát sinh rõ ràng.',
  enabled: true,
  remediation: 'Khai báo sourceType và sourceId/reason cho giao dịch tạo tài nguyên.',
  evaluate(entity, context): GovernanceViolation[] {
    const cand = asResourceCandidate(entity);
    if (!cand) return [];
    if (cand.operation !== 'create' && cand.operation !== 'convert') return [];
    if ((cand.outputs ?? []).length === 0) return [];
    const srcType = cand.sourceType ?? context.sourceType;
    const srcId = cand.sourceId ?? context.sourceId ?? cand.reason;
    if (!srcType || !srcId) {
      return [
        {
          ruleId: 'economy.resource_source_valid',
          severity: 'major',
          entityType: 'resource_transition',
          entityId: cand.transactionId ?? context.entityId,
          fieldPath: 'sourceType/sourceId',
          actual: { sourceType: srcType, sourceId: srcId },
          expected: 'non-empty sourceType and sourceId/reason',
          message: `Thao tác "${cand.operation}" tạo tài nguyên nhưng thiếu sourceType/sourceId.`,
          violationAction: context.allowQuarantine ? 'quarantine' : 'block',
        },
      ];
    }
    return [];
  },
};

export const economyResourceConservationRule: GovernanceRule = {
  id: 'economy.resource_conservation',
  version: '1.2.0',
  domain: 'economy',
  severity: 'major',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 16,
  appliesTo: ['resource_transition', 'transition'],
  description: 'Kiểm tra bảo toàn theo loại thao tác: transfer phải bảo toàn đúng SL, consume/destroy không sinh output, convert cho phép hao hụt theo công thức.',
  enabled: true,
  remediation: 'Phân loại đúng create/consume/convert/transfer/destroy và kiểm tra input/output khớp thiết kế.',
  evaluate(entity, context): GovernanceViolation[] {
    const cand = asResourceCandidate(entity);
    if (!cand) return [];
    const out: GovernanceViolation[] = [];
    if ((cand.operation === 'consume' || cand.operation === 'destroy') && (cand.outputs ?? []).length > 0) {
      out.push({
        ruleId: 'economy.resource_conservation',
        severity: 'major',
        entityType: 'resource_transition',
        entityId: cand.transactionId ?? context.entityId,
        fieldPath: 'outputs',
        actual: cand.outputs.length,
        expected: 0,
        message: `Thao tác "${cand.operation}" không được sinh output tài nguyên (${cand.outputs.length} mục).`,
        violationAction: 'block',
      });
    }
    if (cand.operation === 'transfer' && cand.transferOutputs) {
      const inMap = new Map<string, number>();
      const outMap = new Map<string, number>();
      for (const e of cand.inputs) inMap.set(e.itemId, (inMap.get(e.itemId) ?? 0) + e.qty);
      for (const e of cand.transferOutputs) outMap.set(e.itemId, (outMap.get(e.itemId) ?? 0) + e.qty);
      if (inMap.size !== outMap.size) {
        out.push({
          ruleId: 'economy.resource_conservation',
          severity: 'critical',
          entityType: 'resource_transition',
          entityId: cand.transactionId ?? context.entityId,
          fieldPath: 'transferOutputs',
          actual: Object.fromEntries(outMap),
          expected: Object.fromEntries(inMap),
          message: `Chuyển nhượng tài nguyên không bảo toàn số lượng loại vật phẩm.`,
          isHardInvariant: true,
          violationAction: 'block',
        });
      } else {
        for (const [id, q] of inMap.entries()) {
          if (outMap.get(id) !== q) {
            out.push({
              ruleId: 'economy.resource_conservation',
              severity: 'critical',
              entityType: 'resource_transition',
              entityId: id,
              fieldPath: `transferOutputs.${id}`,
              actual: outMap.get(id) ?? 0,
              expected: q,
              message: `Chuyển nhượng "${id}" làm thất thoát hoặc nhân bản (${q} -> ${outMap.get(id) ?? 0}).`,
              isHardInvariant: true,
              violationAction: 'block',
            });
          }
        }
      }
    }
    if (cand.operation === 'convert' && !cand.isDesignedFailure && (cand.inputs ?? []).length === 0) {
      out.push({
        ruleId: 'economy.resource_conservation',
        severity: 'major',
        entityType: 'resource_transition',
        entityId: cand.transactionId ?? context.entityId,
        fieldPath: 'inputs',
        actual: 0,
        expected: '>= 1 input item for convert',
        message: `Chuyển đổi tài nguyên (convert) không có nguyên liệu đầu vào.`,
        violationAction: 'block',
      });
    }
    return out;
  },
};

export const economyResourceQuantityIntegrityRule: GovernanceRule = {
  id: 'economy.resource_quantity_integrity',
  version: '1.2.0',
  domain: 'economy',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 10,
  appliesTo: ['resource_transition', 'transition'],
  description: 'Số lượng tài nguyên trước/sau không được âm hoặc NaN/Infinity.',
  enabled: true,
  remediation: 'Kiểm tra đủ tồn kho trước khi trừ nguyên liệu.',
  evaluate(entity, context): GovernanceViolation[] {
    const cand = asResourceCandidate(entity);
    if (!cand) return [];
    const out: GovernanceViolation[] = [];
    for (const e of [...(cand.inputs ?? []), ...(cand.outputs ?? [])]) {
      if (e.afterQty !== undefined && (!Number.isFinite(e.afterQty) || e.afterQty < 0)) {
        out.push({
          ruleId: 'economy.resource_quantity_integrity',
          severity: 'critical',
          entityType: 'resource_transition',
          entityId: e.itemId,
          fieldPath: `${e.itemId}.afterQty`,
          actual: e.afterQty,
          expected: '>= 0',
          message: `Số lượng sau giao dịch của "${e.itemId}" không hợp lệ (${e.afterQty}).`,
          isHardInvariant: true,
          violationAction: 'block',
        });
      }
      if (e.beforeQty !== undefined && (!Number.isFinite(e.beforeQty) || e.beforeQty < 0)) {
        out.push({
          ruleId: 'economy.resource_quantity_integrity',
          severity: 'critical',
          entityType: 'resource_transition',
          entityId: e.itemId,
          fieldPath: `${e.itemId}.beforeQty`,
          actual: e.beforeQty,
          expected: '>= 0',
          message: `Số lượng trước giao dịch của "${e.itemId}" không hợp lệ (${e.beforeQty}).`,
          isHardInvariant: true,
          violationAction: 'block',
        });
      }
    }
    return out;
  },
};

export const economyDuplicateCreditRule: GovernanceRule = {
  id: 'economy.duplicate_credit',
  version: '1.2.0',
  domain: 'economy',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 4,
  appliesTo: ['currency_transition', 'resource_transition', 'transition'],
  description: 'Chặn cộng lặp tiền tệ hoặc tài nguyên khi transactionId / idempotencyKey đã được commit trước đó.',
  enabled: true,
  remediation: 'Dùng idempotencyKey duy nhất cho mỗi giao dịch và bỏ qua retry trùng lặp.',
  evaluate(entity, context): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const obj = entity as {
      transactionId?: string;
      idempotencyKey?: string;
      seenTransactionIds?: ReadonlySet<string>;
      entityType?: string;
    };
    const key = obj.idempotencyKey ?? obj.transactionId;
    if (!key || !obj.seenTransactionIds) return [];
    if (obj.seenTransactionIds.has(key)) {
      return [
        {
          ruleId: 'economy.duplicate_credit',
          severity: 'critical',
          entityType: obj.entityType ?? context.entityType ?? 'transition',
          entityId: key,
          fieldPath: 'idempotencyKey',
          actual: key,
          expected: 'unique uncommitted transaction key',
          message: `Phát hiện ghi có trùng lặp (duplicate credit) cho khóa "${key}".`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const RESOURCE_RULES: GovernanceRule[] = [
  economyResourceDeltaValidRule,
  economyResourceSourceValidRule,
  economyResourceConservationRule,
  economyResourceQuantityIntegrityRule,
  economyDuplicateCreditRule,
];
