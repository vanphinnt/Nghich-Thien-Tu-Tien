// ============================================================================
// THIÊN ĐẠO V1.2 – CURRENCY GOVERNANCE RULES
// Keeps V1.0 economy.buy_sell_arbitrage untouched; adds 6 hard/validity rules.
// Never caps max player wealth and never changes pricing formulas.
// ============================================================================

import type { GovernanceRule, GovernanceViolation } from '../types';
import {
  INTEGER_CURRENCIES,
  NON_NEGATIVE_CURRENCIES,
  type CurrencyTransitionCandidate,
} from './economyTypes';

function asCurrencyCandidate(entity: unknown): CurrencyTransitionCandidate | null {
  if (!entity || typeof entity !== 'object') return null;
  const obj = entity as Record<string, unknown>;
  if (obj.entityType !== 'currency_transition') return null;
  return obj as unknown as CurrencyTransitionCandidate;
}

export const economyCurrencyNonNegativeRule: GovernanceRule = {
  id: 'economy.currency_non_negative',
  version: '1.2.0',
  domain: 'economy',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 5,
  appliesTo: ['currency_transition', 'transition'],
  description: 'Tiền tệ không hỗ trợ vay nợ (spiritStones, sectContrib, reputation, specialOrgContribution) tuyệt đối không được âm.',
  enabled: true,
  remediation: 'Kiểm tra số dư trước khi trừ tiền và chặn giao dịch nếu after < 0.',
  evaluate(entity, context): GovernanceViolation[] {
    const cand = asCurrencyCandidate(entity);
    if (!cand) return [];
    const allowsNegative = cand.allowNegative ?? !NON_NEGATIVE_CURRENCIES.has(cand.currency);
    if (allowsNegative) return [];
    if (!Number.isFinite(cand.after) || cand.after < 0) {
      return [
        {
          ruleId: 'economy.currency_non_negative',
          severity: 'critical',
          entityType: 'currency_transition',
          entityId: cand.transactionId ?? context.entityId ?? cand.currency,
          fieldPath: `currency.${cand.currency}.after`,
          actual: cand.after,
          expected: '>= 0',
          message: `Giao dịch làm "${cand.currency}" âm (${cand.after}). Hệ thống không hỗ trợ vay nợ.`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const economyCurrencyDeltaValidRule: GovernanceRule = {
  id: 'economy.currency_delta_valid',
  version: '1.2.0',
  domain: 'economy',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 6,
  appliesTo: ['currency_transition', 'transition'],
  description: 'Biến động tiền tệ phải hữu hạn (không NaN/Infinity) và đúng dấu theo chiều credit/debit.',
  enabled: true,
  remediation: 'Đảm bảo delta là số hữu hạn hợp lệ và đúng dấu giao dịch.',
  evaluate(entity, context): GovernanceViolation[] {
    const cand = asCurrencyCandidate(entity);
    if (!cand) return [];
    const out: GovernanceViolation[] = [];
    if (!Number.isFinite(cand.before) || !Number.isFinite(cand.delta) || !Number.isFinite(cand.after)) {
      out.push({
        ruleId: 'economy.currency_delta_valid',
        severity: 'critical',
        entityType: 'currency_transition',
        entityId: cand.transactionId ?? context.entityId ?? cand.currency,
        fieldPath: `currency.${cand.currency}`,
        actual: { before: cand.before, delta: cand.delta, after: cand.after },
        expected: 'finite numbers',
        message: `Giao dịch "${cand.currency}" chứa giá trị không hữu hạn (NaN/Infinity).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
      return out;
    }
    if (cand.direction === 'credit' && cand.delta < 0) {
      out.push({
        ruleId: 'economy.currency_delta_valid',
        severity: 'critical',
        entityType: 'currency_transition',
        entityId: cand.transactionId ?? context.entityId ?? cand.currency,
        fieldPath: 'delta',
        actual: cand.delta,
        expected: '>= 0 for credit',
        message: `Giao dịch cộng tiền (credit) cho "${cand.currency}" lại có delta âm (${cand.delta}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    if (cand.direction === 'debit' && cand.delta > 0) {
      out.push({
        ruleId: 'economy.currency_delta_valid',
        severity: 'critical',
        entityType: 'currency_transition',
        entityId: cand.transactionId ?? context.entityId ?? cand.currency,
        fieldPath: 'delta',
        actual: cand.delta,
        expected: '<= 0 for debit',
        message: `Giao dịch trừ tiền (debit) cho "${cand.currency}" lại có delta dương (${cand.delta}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    return out;
  },
};

export const economyCurrencySourceValidRule: GovernanceRule = {
  id: 'economy.currency_source_valid',
  version: '1.2.0',
  domain: 'economy',
  severity: 'major',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 12,
  appliesTo: ['currency_transition', 'transition'],
  description: 'Mọi khoản cộng tiền tệ phải khai báo nguồn phát sinh rõ ràng (sourceType & sourceId/reason).',
  enabled: true,
  remediation: 'Truyền sourceType và sourceId hoặc reason hợp lệ khi cộng tiền tệ.',
  evaluate(entity, context): GovernanceViolation[] {
    const cand = asCurrencyCandidate(entity);
    if (!cand || cand.delta <= 0) return [];
    const srcType = cand.sourceType ?? context.sourceType;
    const srcId = cand.sourceId ?? context.sourceId ?? cand.reason;
    if (!srcType || !srcType.trim() || !srcId || !String(srcId).trim()) {
      return [
        {
          ruleId: 'economy.currency_source_valid',
          severity: 'major',
          entityType: 'currency_transition',
          entityId: cand.transactionId ?? context.entityId ?? cand.currency,
          fieldPath: 'sourceType/sourceId',
          actual: { sourceType: srcType, sourceId: srcId },
          expected: 'non-empty sourceType and sourceId/reason',
          message: `Khoản cộng ${cand.delta} "${cand.currency}" thiếu nguồn phát sinh rõ ràng.`,
          violationAction: context.allowQuarantine ? 'quarantine' : 'block',
        },
      ];
    }
    return [];
  },
};

export const economyCurrencySinkValidRule: GovernanceRule = {
  id: 'economy.currency_sink_valid',
  version: '1.2.0',
  domain: 'economy',
  severity: 'major',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 13,
  appliesTo: ['currency_transition', 'transition'],
  description: 'Mọi khoản trừ tiền tệ phải khai báo mục đích tiêu thụ (sinkType / reason).',
  enabled: true,
  remediation: 'Truyền sinkType hoặc reason rõ ràng khi trừ tiền tệ.',
  evaluate(entity, context): GovernanceViolation[] {
    const cand = asCurrencyCandidate(entity);
    if (!cand || cand.delta >= 0) return [];
    const sinkType = cand.sinkType ?? context.sourceType ?? context.operation;
    const reason = cand.reason ?? cand.sinkId ?? context.sourceId;
    if (!sinkType || !sinkType.trim() || !reason || !String(reason).trim()) {
      return [
        {
          ruleId: 'economy.currency_sink_valid',
          severity: 'major',
          entityType: 'currency_transition',
          entityId: cand.transactionId ?? context.entityId ?? cand.currency,
          fieldPath: 'sinkType/reason',
          actual: { sinkType, reason },
          expected: 'non-empty sinkType and reason',
          message: `Khoản trừ ${Math.abs(cand.delta)} "${cand.currency}" thiếu mục đích tiêu thụ rõ ràng.`,
          violationAction: context.allowQuarantine ? 'quarantine' : 'block',
        },
      ];
    }
    return [];
  },
};

export const economyCurrencyPrecisionValidRule: GovernanceRule = {
  id: 'economy.currency_precision_valid',
  version: '1.2.0',
  domain: 'economy',
  severity: 'major',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 8,
  appliesTo: ['currency_transition', 'transition'],
  description: 'Các tiền tệ nguyên (spiritStones, sectContrib, reputation, karma, specialOrgContribution) không được có sai số số thực lẻ.',
  enabled: true,
  remediation: 'Làm tròn đúng quy tắc trước khi tạo transaction delta.',
  evaluate(entity, context): GovernanceViolation[] {
    const cand = asCurrencyCandidate(entity);
    if (!cand || !INTEGER_CURRENCIES.has(cand.currency)) return [];
    const fields: Array<[string, number]> = [
      ['before', cand.before],
      ['delta', cand.delta],
      ['after', cand.after],
    ];
    for (const [k, v] of fields) {
      if (Number.isFinite(v) && !Number.isInteger(v)) {
        return [
          {
            ruleId: 'economy.currency_precision_valid',
            severity: 'major',
            entityType: 'currency_transition',
            entityId: cand.transactionId ?? context.entityId ?? cand.currency,
            fieldPath: `currency.${cand.currency}.${k}`,
            actual: v,
            expected: 'integer',
            message: `Phát hiện sai số thập phân ở "${cand.currency}.${k}" = ${v}.`,
            isHardInvariant: true,
            violationAction: 'block',
          },
        ];
      }
    }
    return [];
  },
};

export const economyBalanceIntegrityRule: GovernanceRule = {
  id: 'economy.balance_integrity',
  version: '1.2.0',
  domain: 'economy',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 7,
  appliesTo: ['currency_transition', 'transition'],
  description: 'Kiểm tra cân bằng trước/sau (before + delta === after) và đồng bộ giữa giá giao dịch với số tiền trừ/nhận.',
  enabled: true,
  remediation: 'Đảm bảo after === before + delta và khớp với expectedTotalPrice khi có.',
  evaluate(entity, context): GovernanceViolation[] {
    const cand = asCurrencyCandidate(entity);
    if (!cand) return [];
    if (!Number.isFinite(cand.before) || !Number.isFinite(cand.delta) || !Number.isFinite(cand.after)) {
      return [];
    }
    const out: GovernanceViolation[] = [];
    if (cand.before + cand.delta !== cand.after) {
      out.push({
        ruleId: 'economy.balance_integrity',
        severity: 'critical',
        entityType: 'currency_transition',
        entityId: cand.transactionId ?? context.entityId ?? cand.currency,
        fieldPath: 'after',
        actual: cand.after,
        expected: cand.before + cand.delta,
        message: `Lệch số dư "${cand.currency}": before (${cand.before}) + delta (${cand.delta}) !== after (${cand.after}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    if (typeof cand.expectedTotalPrice === 'number' && Number.isFinite(cand.expectedTotalPrice)) {
      if (Math.abs(cand.delta) !== cand.expectedTotalPrice) {
        out.push({
          ruleId: 'economy.balance_integrity',
          severity: 'critical',
          entityType: 'currency_transition',
          entityId: cand.transactionId ?? context.entityId ?? cand.currency,
          fieldPath: 'delta',
          actual: Math.abs(cand.delta),
          expected: cand.expectedTotalPrice,
          message: `Số tiền giao dịch (${Math.abs(cand.delta)}) không khớp tổng giá (${cand.expectedTotalPrice}).`,
          isHardInvariant: true,
          violationAction: 'block',
        });
      }
    }
    if (
      typeof cand.expectedUnitPrice === 'number' &&
      typeof cand.qty === 'number' &&
      Number.isFinite(cand.expectedUnitPrice) &&
      Number.isFinite(cand.qty) &&
      typeof cand.expectedTotalPrice === 'number' &&
      cand.expectedUnitPrice * cand.qty !== cand.expectedTotalPrice
    ) {
      out.push({
        ruleId: 'economy.balance_integrity',
        severity: 'major',
        entityType: 'currency_transition',
        entityId: cand.transactionId ?? context.entityId ?? cand.currency,
        fieldPath: 'expectedTotalPrice',
        actual: cand.expectedTotalPrice,
        expected: cand.expectedUnitPrice * cand.qty,
        message: `Tổng giá (${cand.expectedTotalPrice}) !== đơn giá (${cand.expectedUnitPrice}) × SL (${cand.qty}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    return out;
  },
};

export const CURRENCY_RULES: GovernanceRule[] = [
  economyCurrencyNonNegativeRule,
  economyCurrencyDeltaValidRule,
  economyCurrencySourceValidRule,
  economyCurrencySinkValidRule,
  economyCurrencyPrecisionValidRule,
  economyBalanceIntegrityRule,
];
