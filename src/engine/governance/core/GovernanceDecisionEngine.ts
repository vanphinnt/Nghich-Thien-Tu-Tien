// ============================================================================
// THIÊN ĐẠO V1.0 – GOVERNANCE DECISION ENGINE
// Single authority determining GovernanceStatus and `accepted` boolean.
// Enforces precedence:
//   1. Hard invariants (never overridable in normal gameplay)
//   2. World/location constraints
//   3. Progression constraints
//   4. Source-specific constraints
//   5. Balance warnings
//   6. Presentation warnings
// ============================================================================

import {
  GOVERNANCE_PRECEDENCE_RANK,
  GOVERNANCE_SEVERITY_RANK,
} from '../constants';
import type {
  GovernanceContext,
  GovernanceMode,
  GovernanceResult,
  GovernanceStatus,
  GovernanceViolation,
} from '../types';

export interface DecisionInput {
  findings: GovernanceViolation[];
  appliedExceptions: string[];
  rulesetVersion: string;
  mode: GovernanceMode;
  context: GovernanceContext;
  evaluatedRuleCount: number;
  auditId?: string;
}

function sortViolationsByPrecedence(list: GovernanceViolation[]): GovernanceViolation[] {
  return [...list].sort((a, b) => {
    const pA = GOVERNANCE_PRECEDENCE_RANK[a.precedence ?? 'hard_invariant'];
    const pB = GOVERNANCE_PRECEDENCE_RANK[b.precedence ?? 'hard_invariant'];
    if (pA !== pB) return pA - pB;
    const sA = GOVERNANCE_SEVERITY_RANK[a.severity];
    const sB = GOVERNANCE_SEVERITY_RANK[b.severity];
    if (sA !== sB) return sB - sA;
    return a.ruleId.localeCompare(b.ruleId);
  });
}

function isWarningOnly(v: GovernanceViolation): boolean {
  if (v.violationAction === 'warn') return true;
  if (v.kind === 'balance' && v.violationAction !== 'block' && v.violationAction !== 'quarantine') {
    return true;
  }
  return v.severity === 'warning' || v.severity === 'info';
}

export function decideGovernanceOutcome(input: DecisionInput): GovernanceResult {
  const sorted = sortViolationsByPrecedence(input.findings);
  const violations: GovernanceViolation[] = [];
  const warnings: GovernanceViolation[] = [];

  for (const item of sorted) {
    if (isWarningOnly(item)) {
      warnings.push(item);
    } else {
      violations.push(item);
    }
  }

  let status: GovernanceStatus = 'pass';
  if (violations.length > 0) {
    const hasHardInvariant = violations.some(
      (v) => v.isHardInvariant || v.precedence === 'hard_invariant'
    );
    const hasQuarantine = violations.some((v) => v.violationAction === 'quarantine');
    const hasOverrideRequired = violations.some(
      (v) => v.violationAction === 'override_required' && !v.isHardInvariant
    );
    const hasCritical = violations.some((v) => v.severity === 'critical');

    if (hasHardInvariant) {
      status = hasQuarantine && input.context.allowQuarantine ? 'quarantine' : 'block';
    } else if (hasQuarantine) {
      status = 'quarantine';
    } else if (hasOverrideRequired) {
      status = 'override_required';
    } else if (hasCritical) {
      status = input.context.allowQuarantine ? 'quarantine' : 'block';
    } else {
      status = 'block';
    }
  } else if (warnings.length > 0) {
    status = 'warn';
  }

  // In `audit` mode, legacy compatibility allows continuing while reporting real status.
  // In `strict` or `development`, any block/quarantine/override_required sets accepted = false.
  const accepted =
    status === 'pass' ||
    status === 'warn' ||
    input.mode === 'audit';

  return {
    status,
    accepted,
    violations,
    warnings,
    appliedExceptions: [...input.appliedExceptions],
    rulesetVersion: input.rulesetVersion,
    auditId: input.auditId,
    mode: input.mode,
    evaluatedRuleCount: input.evaluatedRuleCount,
    cached: false,
  };
}
