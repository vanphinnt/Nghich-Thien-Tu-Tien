// ============================================================================
// THIÊN ĐẠO V1.2 – TRANSACTION GOVERNANCE RULES
// 3 hard-invariant rules verifying ID uniqueness, balance integrity, and
// zero duplicate commits.
// ============================================================================

import { NON_NEGATIVE_CURRENCIES } from '../economy/economyTypes';
import type { GovernanceRule, GovernanceViolation } from '../types';
import type { TransactionContext } from './transactionTypes';

function asTxCandidate(entity: unknown): TransactionContext | null {
  if (!entity || typeof entity !== 'object') return null;
  const obj = entity as Record<string, unknown>;
  if (typeof obj.transactionType !== 'string' || !Array.isArray(obj.currencyDeltas)) return null;
  return obj as unknown as TransactionContext;
}

export const transactionIdPresentRule: GovernanceRule = {
  id: 'transaction.id_present_and_unique',
  version: '1.2.0',
  domain: 'economy',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 2,
  appliesTo: ['transaction_context', 'transition'],
  description: 'Mỗi giao dịch phải có transactionId hợp lệ và không rỗng.',
  enabled: true,
  remediation: 'Sinh transactionId duy nhất (deterministic hoặc sequence-based) trước khi gọi pipeline.',
  evaluate(entity, context): GovernanceViolation[] {
    const tx = asTxCandidate(entity);
    if (!tx) return [];
    if (!tx.transactionId || typeof tx.transactionId !== 'string' || tx.transactionId.trim().length === 0) {
      return [
        {
          ruleId: 'transaction.id_present_and_unique',
          severity: 'critical',
          entityType: 'transaction_context',
          entityId: context.entityId ?? tx.transactionType,
          fieldPath: 'transactionId',
          actual: tx.transactionId,
          expected: 'non-empty unique string',
          message: `Giao dịch "${tx.transactionType}" thiếu transactionId hợp lệ.`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const transactionBalanceBalancedRule: GovernanceRule = {
  id: 'transaction.balance_balanced',
  version: '1.2.0',
  domain: 'economy',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 3,
  appliesTo: ['transaction_context', 'transition'],
  description: 'Mọi currencyDelta trong giao dịch phải khớp before + delta === after, đúng giá và không tạo số dư âm.',
  enabled: true,
  remediation: 'Kiểm tra đủ tiền và đồng bộ giá trước khi commit.',
  evaluate(entity): GovernanceViolation[] {
    const tx = asTxCandidate(entity);
    if (!tx) return [];
    const out: GovernanceViolation[] = [];
    for (const d of tx.currencyDeltas) {
      if (!Number.isFinite(d.before) || !Number.isFinite(d.delta) || !Number.isFinite(d.after)) {
        out.push({
          ruleId: 'transaction.balance_balanced',
          severity: 'critical',
          entityType: 'transaction_context',
          entityId: tx.transactionId,
          fieldPath: `currencyDeltas.${d.currency}`,
          actual: d,
          expected: 'finite numbers',
          message: `Giao dịch "${tx.transactionId}" chứa số tiền không hữu hạn cho "${d.currency}".`,
          isHardInvariant: true,
          violationAction: 'block',
        });
        continue;
      }
      if (d.before + d.delta !== d.after) {
        out.push({
          ruleId: 'transaction.balance_balanced',
          severity: 'critical',
          entityType: 'transaction_context',
          entityId: tx.transactionId,
          fieldPath: `currencyDeltas.${d.currency}.after`,
          actual: d.after,
          expected: d.before + d.delta,
          message: `Giao dịch "${tx.transactionId}" lệch cân bằng "${d.currency}": ${d.before} + ${d.delta} !== ${d.after}.`,
          isHardInvariant: true,
          violationAction: 'block',
        });
      }
      if (NON_NEGATIVE_CURRENCIES.has(d.currency) && d.after < 0) {
        out.push({
          ruleId: 'transaction.balance_balanced',
          severity: 'critical',
          entityType: 'transaction_context',
          entityId: tx.transactionId,
          fieldPath: `currencyDeltas.${d.currency}.after`,
          actual: d.after,
          expected: '>= 0',
          message: `Giao dịch "${tx.transactionId}" làm âm "${d.currency}" (${d.after}).`,
          isHardInvariant: true,
          violationAction: 'block',
        });
      }
      if (typeof d.expectedTotalPrice === 'number' && Math.abs(d.delta) !== d.expectedTotalPrice) {
        out.push({
          ruleId: 'transaction.balance_balanced',
          severity: 'critical',
          entityType: 'transaction_context',
          entityId: tx.transactionId,
          fieldPath: `currencyDeltas.${d.currency}.delta`,
          actual: Math.abs(d.delta),
          expected: d.expectedTotalPrice,
          message: `Giao dịch "${tx.transactionId}" trừ/cộng (${Math.abs(d.delta)}) không khớp tổng giá (${d.expectedTotalPrice}).`,
          isHardInvariant: true,
          violationAction: 'block',
        });
      }
    }
    return out;
  },
};

export const transactionNoDuplicateCommitRule: GovernanceRule = {
  id: 'transaction.no_duplicate_commit',
  version: '1.2.0',
  domain: 'economy',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 1,
  appliesTo: ['transaction_context', 'transition'],
  description: 'Chặn retry/replay commit lặp trên cùng transactionId hoặc idempotencyKey.',
  enabled: true,
  remediation: 'Bỏ qua giao dịch đã commit trong ledger trước khi thực hiện mutation.',
  evaluate(entity): GovernanceViolation[] {
    const tx = asTxCandidate(entity);
    if (!tx || !tx.seenTransactionIds) return [];
    const key = tx.idempotencyKey ?? tx.transactionId;
    if (tx.seenTransactionIds.has(key) || tx.seenTransactionIds.has(tx.transactionId)) {
      return [
        {
          ruleId: 'transaction.no_duplicate_commit',
          severity: 'critical',
          entityType: 'transaction_context',
          entityId: key,
          fieldPath: 'idempotencyKey',
          actual: key,
          expected: 'not previously committed',
          message: `Chặn commit trùng lặp cho giao dịch "${key}".`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const TRANSACTION_RULES: GovernanceRule[] = [
  transactionNoDuplicateCommitRule,
  transactionIdPresentRule,
  transactionBalanceBalancedRule,
];
