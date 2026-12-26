// ============================================================================
// THIÊN ĐẠO V1.0 – RULE METADATA VALIDATION & HELPERS
// ============================================================================

import {
  GOVERNANCE_DOMAIN_SET,
  GOVERNANCE_PRECEDENCE_RANK,
  GOVERNANCE_SEVERITY_SET,
} from '../constants';
import type {
  GovernancePrecedenceTier,
  GovernanceRule,
  GovernanceRuleKind,
  RegistryValidationIssue,
} from '../types';

export function resolveRuleKind(rule: GovernanceRule<any>): GovernanceRuleKind {
  if (rule.kind === 'validity' || rule.kind === 'balance') return rule.kind;
  return rule.severity === 'warning' || rule.severity === 'info' ? 'balance' : 'validity';
}

export function resolveRulePrecedence(rule: GovernanceRule<any>): GovernancePrecedenceTier {
  if (rule.precedence) return rule.precedence;
  if (rule.isHardInvariant) return 'hard_invariant';
  if (resolveRuleKind(rule) === 'balance') return 'balance_warning';
  if (rule.domain === 'shops') return 'source_specific';
  if (rule.domain === 'world' || rule.domain === 'factions') return 'world_location';
  if (rule.domain === 'cultivation') return 'progression';
  return 'hard_invariant';
}

export function validateRuleMetadata(rule: GovernanceRule<any>): RegistryValidationIssue[] {
  const issues: RegistryValidationIssue[] = [];
  if (!rule || typeof rule !== 'object') {
    issues.push({
      code: 'invalid_config',
      message: 'Rule definition must be a non-null object.',
    });
    return issues;
  }

  if (typeof rule.id !== 'string' || rule.id.trim().length === 0) {
    issues.push({
      code: 'missing_metadata',
      message: 'Rule is missing a non-empty string id.',
    });
  }

  if (typeof rule.version !== 'string' || rule.version.trim().length === 0) {
    issues.push({
      ruleId: rule.id,
      code: 'missing_metadata',
      message: `Rule "${rule.id}" is missing a valid version string.`,
    });
  }

  if (typeof rule.description !== 'string' || rule.description.trim().length === 0) {
    issues.push({
      ruleId: rule.id,
      code: 'missing_metadata',
      message: `Rule "${rule.id}" is missing a description.`,
    });
  }

  if (typeof rule.domain !== 'string' || !GOVERNANCE_DOMAIN_SET.has(rule.domain)) {
    issues.push({
      ruleId: rule.id,
      code: 'invalid_domain',
      message: `Rule "${rule.id}" uses unrecognized domain "${String(rule.domain)}".`,
    });
  }

  if (typeof rule.severity !== 'string' || !GOVERNANCE_SEVERITY_SET.has(rule.severity)) {
    issues.push({
      ruleId: rule.id,
      code: 'invalid_severity',
      message: `Rule "${rule.id}" uses unrecognized severity "${String(rule.severity)}".`,
    });
  }

  if (typeof rule.enabled !== 'boolean') {
    issues.push({
      ruleId: rule.id,
      code: 'invalid_config',
      message: `Rule "${rule.id}" must specify a boolean enabled flag.`,
    });
  }

  if (rule.kind !== undefined && rule.kind !== 'validity' && rule.kind !== 'balance') {
    issues.push({
      ruleId: rule.id,
      code: 'invalid_config',
      message: `Rule "${rule.id}" has invalid kind "${String(rule.kind)}".`,
    });
  }

  if (rule.priority !== undefined && (typeof rule.priority !== 'number' || !Number.isFinite(rule.priority))) {
    issues.push({
      ruleId: rule.id,
      code: 'invalid_config',
      message: `Rule "${rule.id}" priority must be a finite number.`,
    });
  }

  if (typeof rule.evaluate !== 'function') {
    issues.push({
      ruleId: rule.id,
      code: 'invalid_evaluator',
      message: `Rule "${rule.id}" must provide an evaluate(entity, context) function.`,
    });
  }

  return issues;
}

export function compareRulesDeterministically(
  a: GovernanceRule<any>,
  b: GovernanceRule<any>
): number {
  const precA = GOVERNANCE_PRECEDENCE_RANK[resolveRulePrecedence(a)];
  const precB = GOVERNANCE_PRECEDENCE_RANK[resolveRulePrecedence(b)];
  if (precA !== precB) return precA - precB;
  const prioA = a.priority ?? 100;
  const prioB = b.priority ?? 100;
  if (prioA !== prioB) return prioA - prioB;
  return a.id.localeCompare(b.id);
}
