// ============================================================================
// THIÊN ĐẠO V1.0 – GOVERNANCE SERVICE
// Unified facade implementing GovernanceServiceContract.
// Delegates cleanly to RuleRegistry, ExceptionManager, ProvenanceService,
// GovernanceAuditLog, GovernancePipeline, and WorldAudit.
// ============================================================================

import { GovernanceAuditLog } from '../audit/GovernanceAudit';
import { runWorldAudit } from '../audit/WorldAudit';
import { DEFAULT_GOVERNANCE_MODE } from '../constants';
import { ExceptionManager } from '../exceptions/ExceptionManager';
import { ProvenanceService } from '../provenance/ProvenanceService';
import { RuleRegistry } from '../registry/RuleRegistry';
import type {
  GovernanceContext,
  GovernanceMode,
  GovernanceResult,
  GovernanceServiceContract,
  WorldAuditReport,
} from '../types';
import { GOVERNANCE_RULESET_VERSION } from '../version';
import { GovernancePipeline } from './GovernancePipeline';
import type { PlayerState } from '../../../types/game';

export interface GovernanceServiceOptions {
  registry?: RuleRegistry;
  exceptions?: ExceptionManager;
  provenance?: ProvenanceService;
  auditLog?: GovernanceAuditLog;
  mode?: GovernanceMode;
  rulesetVersion?: string;
  enableCache?: boolean;
  recordAudit?: boolean;
}

export class GovernanceService implements GovernanceServiceContract {
  public readonly registry: RuleRegistry;
  public readonly exceptions: ExceptionManager;
  public readonly provenance: ProvenanceService;
  public readonly auditLog: GovernanceAuditLog;
  public readonly rulesetVersion: string;

  private mode: GovernanceMode;
  private readonly pipeline: GovernancePipeline;

  constructor(opts?: GovernanceServiceOptions) {
    this.registry = opts?.registry ?? new RuleRegistry();
    this.exceptions = opts?.exceptions ?? new ExceptionManager();
    this.rulesetVersion = opts?.rulesetVersion ?? GOVERNANCE_RULESET_VERSION;
    this.provenance = opts?.provenance ?? new ProvenanceService(this.rulesetVersion);
    this.auditLog = opts?.auditLog ?? new GovernanceAuditLog();
    this.mode = opts?.mode ?? DEFAULT_GOVERNANCE_MODE;

    this.pipeline = new GovernancePipeline({
      registry: this.registry,
      exceptions: this.exceptions,
      provenance: this.provenance,
      auditLog: this.auditLog,
      rulesetVersion: this.rulesetVersion,
      getMode: () => this.mode,
      enableCache: opts?.enableCache ?? false,
      recordAudit: opts?.recordAudit ?? true,
    });
  }

  getMode(): GovernanceMode {
    return this.mode;
  }

  setMode(mode: GovernanceMode): void {
    if (this.mode !== mode) {
      this.mode = mode;
      this.pipeline.invalidateCache();
    }
  }

  clearCache(): void {
    this.pipeline.invalidateCache();
  }

  getCacheSize(): number {
    return this.pipeline.getCacheSize();
  }

  validateDefinition(
    entity: unknown,
    context?: GovernanceContext
  ): GovernanceResult {
    return this.pipeline.execute(entity, {
      ...context,
      operation: context?.operation ?? 'validate_definition',
      targetType: context?.targetType ?? 'definition',
    });
  }

  evaluateCandidate(
    entity: unknown,
    context: GovernanceContext
  ): GovernanceResult {
    return this.pipeline.execute(
      entity,
      {
        ...context,
        operation: context.operation ?? 'evaluate_candidate',
        targetType: context.targetType ?? 'candidate',
      },
      {
        recordProvenance: Boolean(context.entityId && context.sourceType),
      }
    );
  }

  authorizeTransition(
    transition: unknown,
    context: GovernanceContext
  ): GovernanceResult {
    return this.pipeline.execute(
      transition,
      {
        ...context,
        operation: context.operation ?? 'authorize_transition',
        targetType: context.targetType ?? 'transition',
      },
      {
        bypassCache: true,
        recordProvenance: Boolean(context.entityId && context.sourceType),
      }
    );
  }

  auditEntity(
    entity: unknown,
    context?: GovernanceContext
  ): GovernanceResult {
    return this.pipeline.execute(
      entity,
      {
        ...context,
        operation: context?.operation ?? 'audit_entity',
      },
      {
        bypassCache: true,
      }
    );
  }

  auditWorld(opts?: { player?: PlayerState; worldDay?: number }): WorldAuditReport {
    return runWorldAudit(this, opts);
  }
}
