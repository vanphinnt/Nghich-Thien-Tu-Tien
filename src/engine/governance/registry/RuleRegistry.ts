// ============================================================================
// THIÊN ĐẠO V1.0 – RULE REGISTRY
// Central registry preventing duplicate IDs, validating metadata, and supporting
// domain filtering, enable/disable toggles, and deterministic rule retrieval.
// ============================================================================

import type {
  GovernanceDomain,
  GovernanceRule,
  RegistryValidationIssue,
  RegistryValidationResult,
} from '../types';
import { compareRulesDeterministically, validateRuleMetadata } from './RuleMetadata';

export class RuleRegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuleRegistryError';
  }
}

export class RuleRegistry {
  private readonly rules = new Map<string, GovernanceRule<any>>();

  register<T = unknown>(rule: GovernanceRule<T>): void {
    const issues = validateRuleMetadata(rule);
    if (issues.length > 0) {
      throw new RuleRegistryError(
        `Cannot register invalid rule "${rule?.id ?? 'unknown'}": ${issues.map((i) => i.message).join(' ')}`
      );
    }
    if (this.rules.has(rule.id)) {
      throw new RuleRegistryError(`Duplicate governance rule ID: "${rule.id}".`);
    }
    // Store shallow frozen metadata copy to prevent accidental runtime mutation
    const stored: GovernanceRule<any> = {
      ...rule,
      appliesTo: rule.appliesTo ? [...rule.appliesTo] : undefined,
      requiresContext: rule.requiresContext ? [...rule.requiresContext] : undefined,
      tags: rule.tags ? [...rule.tags] : undefined,
      testCases: rule.testCases ? [...rule.testCases] : undefined,
    };
    this.rules.set(rule.id, stored);
  }

  unregister(ruleId: string): boolean {
    return this.rules.delete(ruleId);
  }

  get(ruleId: string): GovernanceRule<any> | undefined {
    return this.rules.get(ruleId);
  }

  setEnabled(ruleId: string, enabled: boolean): boolean {
    const existing = this.rules.get(ruleId);
    if (!existing) return false;
    this.rules.set(ruleId, { ...existing, enabled });
    return true;
  }

  getByDomain(domain: GovernanceDomain, opts?: { includeDisabled?: boolean }): GovernanceRule<any>[] {
    const includeDisabled = opts?.includeDisabled ?? false;
    const out: GovernanceRule<any>[] = [];
    for (const rule of this.rules.values()) {
      if (rule.domain !== domain) continue;
      if (!includeDisabled && !rule.enabled) continue;
      out.push(rule);
    }
    return out.sort(compareRulesDeterministically);
  }

  getAll(opts?: { includeDisabled?: boolean }): GovernanceRule<any>[] {
    const includeDisabled = opts?.includeDisabled ?? true;
    const out: GovernanceRule<any>[] = [];
    for (const rule of this.rules.values()) {
      if (!includeDisabled && !rule.enabled) continue;
      out.push(rule);
    }
    return out.sort(compareRulesDeterministically);
  }

  validateRegistry(): RegistryValidationResult {
    const issues: RegistryValidationIssue[] = [];
    const seenIds = new Set<string>();
    let enabledRules = 0;

    for (const [key, rule] of this.rules.entries()) {
      if (key !== rule.id) {
        issues.push({
          ruleId: rule.id,
          code: 'invalid_config',
          message: `Registry key "${key}" does not match rule.id "${rule.id}".`,
        });
      }
      if (seenIds.has(rule.id)) {
        issues.push({
          ruleId: rule.id,
          code: 'duplicate_id',
          message: `Duplicate rule ID detected: "${rule.id}".`,
        });
      }
      seenIds.add(rule.id);
      issues.push(...validateRuleMetadata(rule));
      if (rule.enabled) enabledRules += 1;
    }

    return {
      valid: issues.length === 0,
      totalRules: this.rules.size,
      enabledRules,
      issues,
    };
  }

  clone(): RuleRegistry {
    const next = new RuleRegistry();
    for (const rule of this.rules.values()) {
      next.register(rule);
    }
    return next;
  }

  size(): number {
    return this.rules.size;
  }
}
