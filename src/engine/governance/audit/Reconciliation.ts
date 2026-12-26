// ============================================================================
// THIÊN ĐẠO V1.0 – RECONCILIATION PROPOSALS (READ-ONLY)
// Suggests human-reviewable remediation actions without ever auto-mutating data.
// Every proposal strictly sets `autoApplySafe: false`.
// ============================================================================

import type {
  GovernanceReconciliationProposal,
  GovernanceViolation,
} from '../types';

function mapProposedAction(
  v: GovernanceViolation
): GovernanceReconciliationProposal['proposedAction'] {
  if (v.ruleId.startsWith('legacy.') || v.message.includes('[Legacy v5')) {
    return 'keep_legacy_readonly';
  }
  if (v.ruleId === 'item.provenance_present' || v.ruleId === 'reward.provenance_and_source') {
    return 'attach_provenance';
  }
  if (v.ruleId.startsWith('shop.')) {
    return 'remove_from_supply';
  }
  if (v.kind === 'balance' || v.ruleId === 'item.price_sanity' || v.ruleId.startsWith('economy.')) {
    return 'review_balance';
  }
  if (
    v.ruleId === 'item.metadata_valid' ||
    v.ruleId === 'item.unique_id' ||
    v.ruleId.startsWith('technique.')
  ) {
    return 'fix_definition';
  }
  return 'manual_review';
}

export function buildReconciliationProposals(
  violations: readonly GovernanceViolation[],
  warnings: readonly GovernanceViolation[]
): GovernanceReconciliationProposal[] {
  const proposals: GovernanceReconciliationProposal[] = [];
  const combined = [...violations, ...warnings];

  for (let i = 0; i < combined.length; i += 1) {
    const v = combined[i];
    const proposedAction = mapProposedAction(v);
    proposals.push({
      id: `recon_${i + 1}`,
      ruleId: v.ruleId,
      severity: v.severity,
      entityType: v.entityType,
      entityId: v.entityId,
      issueSummary: v.message,
      proposedAction,
      suggestion:
        v.remediation ??
        'Rà soát lại dữ liệu/nguồn phát sinh liên quan trước khi áp dụng chỉnh sửa thủ công.',
      autoApplySafe: false,
    });
  }

  return proposals;
}
