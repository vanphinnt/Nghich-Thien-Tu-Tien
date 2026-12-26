// ============================================================================
// THIÊN ĐẠO V1.0 – GOVERNANCE PIPELINE
// Pure evaluation flow:
//   Entity/Action -> Normalize Context -> Resolve Applicable Rules
//   -> Execute Rule Evaluators (isolated try/catch) -> Exception Filter
//   -> Decision Engine -> Audit / Provenance -> GovernanceResult
// ============================================================================

import { MAX_GOVERNANCE_CACHE_ENTRIES } from '../constants';
import type { GovernanceAuditLog } from '../audit/GovernanceAudit';
import type { ExceptionManager } from '../exceptions/ExceptionManager';
import type { ProvenanceService } from '../provenance/ProvenanceService';
import type { RuleRegistry } from '../registry/RuleRegistry';
import { resolveRuleKind, resolveRulePrecedence } from '../registry/RuleMetadata';
import type {
  GovernanceContext,
  GovernanceDomain,
  GovernanceMode,
  GovernanceResult,
  GovernanceRule,
  GovernanceViolation,
} from '../types';
import {
  buildGovernanceCacheKey,
  getMissingRequiredContextFields,
  normalizeGovernanceContext,
} from './GovernanceContext';
import { decideGovernanceOutcome } from './GovernanceDecisionEngine';

export interface PipelineDependencies {
  registry: RuleRegistry;
  exceptions: ExceptionManager;
  provenance: ProvenanceService;
  auditLog: GovernanceAuditLog;
  rulesetVersion: string;
  getMode: () => GovernanceMode;
  enableCache?: boolean;
  recordAudit?: boolean;
}

export class GovernancePipeline {
  private readonly deps: PipelineDependencies;
  private readonly cache = new Map<string, GovernanceResult>();
  private cacheEpoch = 0;

  constructor(deps: PipelineDependencies) {
    this.deps = deps;
  }

  invalidateCache(): void {
    this.cache.clear();
    this.cacheEpoch += 1;
  }

  getCacheSize(): number {
    return this.cache.size;
  }

  private resolveApplicableRules(
    entity: unknown,
    context: GovernanceContext
  ): GovernanceRule<any>[] {
    let pool: GovernanceRule<any>[];
    if (context.domains && context.domains.length > 0) {
      const seen = new Set<string>();
      pool = [];
      for (const dom of context.domains) {
        for (const r of this.deps.registry.getByDomain(dom)) {
          if (!seen.has(r.id)) {
            seen.add(r.id);
            pool.push(r);
          }
        }
      }
    } else {
      pool = this.deps.registry.getAll({ includeDisabled: false });
    }

    return pool.filter((rule) => {
      if (!rule.appliesTo || rule.appliesTo.length === 0) return true;
      if (context.entityType && rule.appliesTo.includes(context.entityType)) return true;
      if (context.targetType && rule.appliesTo.includes(context.targetType)) return true;
      if (context.operation && rule.appliesTo.includes(context.operation)) return true;
      if (
        entity &&
        typeof entity === 'object' &&
        'entityType' in (entity as Record<string, unknown>) &&
        typeof (entity as Record<string, unknown>).entityType === 'string'
      ) {
        return rule.appliesTo.includes((entity as Record<string, unknown>).entityType as string);
      }
      return false;
    });
  }

  execute(
    entity: unknown,
    rawContext?: GovernanceContext,
    opts?: { bypassCache?: boolean; recordProvenance?: boolean; skipAudit?: boolean }
  ): GovernanceResult {
    const context = normalizeGovernanceContext(rawContext);
    const mode = this.deps.getMode();
    const useCache = Boolean(this.deps.enableCache && !opts?.bypassCache);
    const cacheKey = useCache
      ? `${this.cacheEpoch}|${buildGovernanceCacheKey(entity, context, this.deps.rulesetVersion, mode)}`
      : null;

    if (cacheKey && this.cache.has(cacheKey)) {
      const hit = this.cache.get(cacheKey)!;
      return {
        ...hit,
        violations: [...hit.violations],
        warnings: [...hit.warnings],
        appliedExceptions: [...hit.appliedExceptions],
        cached: true,
      };
    }

    const applicableRules = this.resolveApplicableRules(entity, context);
    const collectedFindings: GovernanceViolation[] = [];
    const appliedExceptions: string[] = [];
    const evaluatedPolicyIds: string[] = [];

    for (const rule of applicableRules) {
      evaluatedPolicyIds.push(rule.id);

      // Check required context declaration cleanly (never silently crash)
      const missingCtx = getMissingRequiredContextFields(context, rule.requiresContext);
      if (missingCtx.length > 0) {
        collectedFindings.push({
          ruleId: rule.id,
          severity: 'warning',
          entityType: context.entityType,
          entityId: context.entityId,
          fieldPath: `context.${missingCtx.join(',context.')}`,
          actual: missingCtx,
          expected: rule.requiresContext,
          message: `Thiếu ngữ cảnh bắt buộc [${missingCtx.join(', ')}] để đánh giá đầy đủ luật "${rule.id}".`,
          remediation: 'Bổ sung các trường ngữ cảnh còn thiếu khi gọi Governance API.',
          kind: 'balance',
          precedence: 'presentation_warning',
          violationAction: 'warn',
        });
        continue;
      }

      let rawViolations: GovernanceViolation[] = [];
      try {
        const res = rule.evaluate(entity, context);
        rawViolations = Array.isArray(res) ? res : [];
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        collectedFindings.push({
          ruleId: rule.id,
          severity: 'warning',
          entityType: context.entityType,
          entityId: context.entityId,
          message: `Lỗi nội bộ khi thực thi luật "${rule.id}": ${errMsg} (đã cô lập để bảo vệ Governance Core).`,
          remediation: 'Kiểm tra lại evaluator của luật và dữ liệu đầu vào.',
          kind: 'balance',
          precedence: 'presentation_warning',
          violationAction: 'warn',
          context: { evaluatorError: true },
        });
        continue;
      }

      const ruleKind = resolveRuleKind(rule);
      const rulePrecedence = resolveRulePrecedence(rule);

      for (const v of rawViolations) {
        const normalizedViolation: GovernanceViolation = {
          ...v,
          ruleId: v.ruleId || rule.id,
          severity: v.severity ?? rule.severity,
          entityType: v.entityType ?? context.entityType,
          entityId: v.entityId ?? context.entityId,
          remediation: v.remediation ?? rule.remediation,
          kind: v.kind ?? ruleKind,
          precedence: v.precedence ?? rulePrecedence,
          isHardInvariant: v.isHardInvariant ?? rule.isHardInvariant ?? false,
          violationAction:
            v.violationAction ??
            rule.violationAction ??
            (ruleKind === 'balance' ? 'warn' : 'block'),
        };

        // Scoped exception check (hard invariants are strictly non-overridable)
        const matchedException = this.deps.exceptions.findMatchingException(normalizedViolation, context);
        if (matchedException) {
          appliedExceptions.push(matchedException.id);
          collectedFindings.push({
            ...normalizedViolation,
            severity: 'info',
            kind: 'balance',
            precedence: 'presentation_warning',
            violationAction: 'warn',
            message: `[Ngoại lệ ${matchedException.id}] ${normalizedViolation.message}`,
            context: {
              ...(normalizedViolation.context ?? {}),
              exceptionId: matchedException.id,
            },
          });
          continue;
        }

        collectedFindings.push(normalizedViolation);
      }
    }

    const preliminary = decideGovernanceOutcome({
      findings: collectedFindings,
      appliedExceptions: Array.from(new Set(appliedExceptions)),
      rulesetVersion: this.deps.rulesetVersion,
      mode,
      context,
      evaluatedRuleCount: applicableRules.length,
    });

    let auditId: string | undefined;
    if ((this.deps.recordAudit ?? true) && !opts?.skipAudit) {
      const domainHints: GovernanceDomain[] = context.domains
        ? [...context.domains]
        : Array.from(new Set(applicableRules.map((r) => r.domain)));
      const entry = this.deps.auditLog.append({
        operation: context.operation ?? 'evaluate',
        entityType: context.entityType,
        entityId: context.entityId,
        domainHints,
        status: preliminary.status,
        accepted: preliminary.accepted,
        mode,
        violationCount: preliminary.violations.length,
        warningCount: preliminary.warnings.length,
        appliedExceptions: preliminary.appliedExceptions,
        worldDay: context.worldDay,
        locationId: context.locationId,
        rulesetVersion: this.deps.rulesetVersion,
        violations: preliminary.violations,
        warnings: preliminary.warnings,
      });
      auditId = entry.auditId;
    }

    if (opts?.recordProvenance && context.entityId && context.sourceType) {
      this.deps.provenance.record({
        entityId: context.entityId,
        sourceType: context.sourceType,
        sourceId: context.sourceId,
        generatorId: context.operation ?? 'governance_pipeline',
        worldDay: context.worldDay,
        locationId: context.locationId,
        generationSeed: context.worldSeed,
        policyIds: evaluatedPolicyIds,
        exceptionIds: preliminary.appliedExceptions,
        ownershipKind: context.isLegacyAsset
          ? 'legacy_ownership'
          : context.targetType === 'shop_stock'
            ? 'new_supply'
            : 'new_generation',
      });
    }

    const finalResult: GovernanceResult = {
      ...preliminary,
      auditId,
    };

    if (cacheKey) {
      if (this.cache.size >= MAX_GOVERNANCE_CACHE_ENTRIES) {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey !== undefined) this.cache.delete(oldestKey);
      }
      this.cache.set(cacheKey, {
        ...finalResult,
        violations: [...finalResult.violations],
        warnings: [...finalResult.warnings],
        appliedExceptions: [...finalResult.appliedExceptions],
      });
    }

    return finalResult;
  }
}
