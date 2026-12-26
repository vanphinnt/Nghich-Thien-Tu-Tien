// ============================================================================
// THIÊN ĐẠO V1.3.1 – STANDARD 10-STEP DECE PIPELINE & ATOMIC BATCH EXECUTION
// Orchestrates:
//   1. Profile lookup & version detection
//   2. Completed-migration watermark & Cache fast-path (Skipped if clean)
//   3. Dry-run pre-validation
//   4. Evolution Plan construction (multi-hop steps + unknown-field retention)
//   5. Conflict & Source Authority check
//   6. Checkpoint snapshot before mutation
//   7. Schema evolution steps (deterministic, idempotent)
//   8. Safe Enrichment & Cross-entity Reconciliation
//   9. Post-verification (atomic rollback on critical error / quarantine routing)
//  10. Bounded ChangeJournal entry (with executionId & watermark) + Cache update
// ============================================================================

import { ChangeJournal } from './ChangeJournal';
import { CompatibilityRegistry } from './CompatibilityRegistry';
import { CompatibilityValidator } from './CompatibilityValidator';
import { DataEnrichmentEngine } from './DataEnrichmentEngine';
import { DataReconciliationEngine } from './DataReconciliationEngine';
import { RecoveryQuarantineManager, cloneCheckpoint } from './RecoveryQuarantineManager';
import { SchemaEvolutionManager } from './SchemaEvolutionManager';
import { SourceAuthorityManager } from './SourceAuthorityManager';
import { DeceCompatibilityCache, buildDeceFingerprint } from './deceCache';
import type {
  DeceAuditSummary,
  DeceBatchItem,
  DeceBatchResult,
  DeceComponentType,
  DeceEnrichmentStrategy,
  DeceEvolutionActionPlan,
  DeceEvolutionPlan,
  DeceExecutionContext,
  DecePipelineResult,
  DeceRunMode,
} from './deceTypes';
import {
  DECE_ENGINE_VERSION,
  DECE_RULESET_VERSION,
} from './deceTypes';

export class DecePipeline {
  readonly registry: CompatibilityRegistry;
  readonly authority: SourceAuthorityManager;
  readonly schemaEvolution: SchemaEvolutionManager;
  readonly enrichment: DataEnrichmentEngine;
  readonly reconciliation: DataReconciliationEngine;
  readonly validator: CompatibilityValidator;
  readonly quarantineManager: RecoveryQuarantineManager;
  readonly journal: ChangeJournal;
  readonly cache: DeceCompatibilityCache;
  private executionSeq = 0;

  constructor(opts?: {
    registry?: CompatibilityRegistry;
    journal?: ChangeJournal;
    quarantineManager?: RecoveryQuarantineManager;
    cache?: DeceCompatibilityCache;
  }) {
    this.registry = opts?.registry ?? new CompatibilityRegistry();
    this.authority = new SourceAuthorityManager();
    this.schemaEvolution = new SchemaEvolutionManager(this.registry);
    this.enrichment = new DataEnrichmentEngine();
    this.reconciliation = new DataReconciliationEngine(this.authority);
    this.validator = new CompatibilityValidator();
    this.quarantineManager = opts?.quarantineManager ?? new RecoveryQuarantineManager();
    this.journal = opts?.journal ?? new ChangeJournal();
    this.cache = opts?.cache ?? new DeceCompatibilityCache();
  }

  nextExecutionId(prefix = 'dece_exec'): string {
    this.executionSeq += 1;
    return `${prefix}_${this.executionSeq}`;
  }

  evolveRecord<T extends Record<string, unknown> = Record<string, unknown>>(
    componentType: DeceComponentType,
    rawRecord: T,
    ctx: DeceExecutionContext = {}
  ): DecePipelineResult<T> {
    const mode: DeceRunMode = ctx.mode ?? (ctx.dryRun ? 'dry-run' : 'apply');
    const isDryRun = mode === 'dry-run' || Boolean(ctx.dryRun);
    const executionId = ctx.executionId;
    const profile = this.registry.getProfile(componentType);
    const entityId = String(
      rawRecord.id ?? rawRecord.uid ?? rawRecord.questId ?? rawRecord.bossId ?? rawRecord.itemId ?? 'anonymous'
    );

    if (!profile) {
      const errMsg = `No DECE profile registered for componentType="${componentType}".`;
      const journalEntry = this.journal.record({
        componentType,
        entityId,
        fromVersion: 'unknown',
        toVersion: 'unknown',
        status: 'Failed',
        executionId,
        error: errMsg,
        worldDay: ctx.worldDay,
      });
      return {
        ok: false,
        mode,
        executionId,
        status: 'Failed',
        componentType,
        entityId,
        fromVersion: 'unknown',
        toVersion: 'unknown',
        data: rawRecord,
        plan: {
          componentType,
          entityId,
          detectedVersion: 'unknown',
          targetVersion: 'unknown',
          migrationPath: [],
          actions: [],
          unknownFieldsPreserved: [],
          dryRunIssues: [{ code: 'dece.no_profile', severity: 'critical', fieldPath: '', message: errMsg }],
        },
        changedFields: [],
        unknownFieldsPreserved: [],
        warnings: [],
        issues: [{ code: 'dece.no_profile', severity: 'critical', fieldPath: '', message: errMsg }],
        rolledBack: false,
        quarantined: false,
        cacheHit: false,
        journalEntry,
      };
    }

    // Step 1: Version detection
    const detectedVersion = this.registry.detectVersion(componentType, rawRecord);
    const targetVersion = profile.latestVersion;
    const unknownFields = this.authority.identifyUnknownTopLevelFields(rawRecord, profile);

    // Step 2: Fast-path Cache & completed-migration check when already at latestVersion
    const fingerprint = buildDeceFingerprint({
      componentType,
      entityId,
      detectedVersion,
      targetVersion,
      record: rawRecord,
    });

    if (!ctx.forceReevaluate && !isDryRun && detectedVersion === targetVersion) {
      const cached = this.cache.get(fingerprint);
      if (cached && cached.valid && cached.targetVersion === targetVersion) {
        const journalEntry = this.journal.record({
          componentType,
          entityId,
          fromVersion: detectedVersion,
          toVersion: targetVersion,
          status: 'Skipped',
          executionId,
          unknownFieldsPreserved: unknownFields,
          worldDay: ctx.worldDay,
        });
        return {
          ok: true,
          mode,
          executionId,
          status: 'Skipped',
          componentType,
          entityId,
          fromVersion: detectedVersion,
          toVersion: targetVersion,
          data: rawRecord,
          plan: {
            componentType,
            entityId,
            detectedVersion,
            targetVersion,
            migrationPath: [],
            actions: [],
            unknownFieldsPreserved: unknownFields,
            dryRunIssues: [],
          },
          changedFields: [],
          unknownFieldsPreserved: unknownFields,
          warnings: [],
          issues: [],
          rolledBack: false,
          quarantined: false,
          cacheHit: true,
          journalEntry,
        };
      }
    }

    // Step 3: Dry-run validation
    const dryRunIssues = this.validator.validate(profile, rawRecord, ctx);

    // Step 4: Plan evolution (respect completed-migration watermark if already at targetVersion)
    const alreadyMigratedAtTarget =
      detectedVersion === targetVersion &&
      this.journal.hasCompletedMigration(componentType, entityId, targetVersion);
    const migrationPath =
      alreadyMigratedAtTarget && !ctx.forceReevaluate
        ? []
        : this.schemaEvolution.findMigrationPath(componentType, detectedVersion, targetVersion);
    const actions: DeceEvolutionActionPlan[] = migrationPath.map((step) => ({
      kind: 'migrate',
      stepId: step.id,
      reason: step.description,
    }));
    for (const u of unknownFields) {
      actions.push({
        kind: 'preserve_unknown',
        fieldPath: u,
        reason: `Preserve unknown legacy/custom field "${u}" intact.`,
      });
    }

    const plan: DeceEvolutionPlan = {
      componentType,
      entityId,
      detectedVersion,
      targetVersion,
      migrationPath,
      actions,
      unknownFieldsPreserved: unknownFields,
      dryRunIssues,
    };

    if (isDryRun) {
      const plannedEntry = this.journal.record({
        componentType,
        entityId,
        fromVersion: detectedVersion,
        toVersion: targetVersion,
        status: 'Planned',
        executionId,
        unknownFieldsPreserved: unknownFields,
        warnings: dryRunIssues.filter((i) => i.severity !== 'critical').map((i) => i.message),
        worldDay: ctx.worldDay,
      });
      return {
        ok: dryRunIssues.every((i) => i.severity !== 'critical'),
        mode: 'dry-run',
        executionId,
        status: 'Planned',
        componentType,
        entityId,
        fromVersion: detectedVersion,
        toVersion: targetVersion,
        data: rawRecord,
        plan,
        changedFields: [],
        unknownFieldsPreserved: unknownFields,
        warnings: dryRunIssues.filter((i) => i.severity !== 'critical').map((i) => i.message),
        issues: dryRunIssues,
        rolledBack: false,
        quarantined: false,
        cacheHit: false,
        journalEntry: plannedEntry,
      };
    }

    // Step 5 & 6: Snapshot checkpoint before applying changes
    const checkpoint = cloneCheckpoint(rawRecord);
    let working: Record<string, unknown> = cloneCheckpoint(rawRecord);
    const changedFields = new Set<string>();
    const authorityOverrides: string[] = [];
    const warnings: string[] = [];

    // Step 7: Schema evolution migration path
    if (migrationPath.length > 0) {
      const migOutcome = this.schemaEvolution.executeMigrationPath(
        componentType,
        working,
        migrationPath,
        ctx
      );
      working = migOutcome.data;
      for (const f of migOutcome.changedFields) changedFields.add(f);
      if (migOutcome.verificationErrors.length > 0) {
        const err = migOutcome.verificationErrors.join('; ');
        const rbEntry = this.journal.record({
          componentType,
          entityId,
          fromVersion: detectedVersion,
          toVersion: targetVersion,
          status: 'Rolled back',
          executionId,
          error: err,
          worldDay: ctx.worldDay,
        });
        return {
          ok: false,
          mode,
          executionId,
          status: 'Rolled back',
          componentType,
          entityId,
          fromVersion: detectedVersion,
          toVersion: targetVersion,
          data: checkpoint,
          plan,
          changedFields: [],
          unknownFieldsPreserved: unknownFields,
          warnings,
          issues: [
            ...dryRunIssues,
            { code: 'dece.migration_verify_failed', severity: 'critical', fieldPath: '', message: err },
          ],
          rolledBack: true,
          quarantined: false,
          cacheHit: false,
          journalEntry: rbEntry,
        };
      }
    }

    // Step 8a: Data Enrichment (never fabricates protected fields)
    const enrichOutcome = this.enrichment.enrichRecord(profile, working, ctx);
    working = enrichOutcome.data;
    for (const f of enrichOutcome.changedFields) changedFields.add(f);

    let dominantStrategy: DeceEnrichmentStrategy | undefined;
    for (const act of enrichOutcome.actions) {
      if (act.applied) {
        dominantStrategy = dominantStrategy ?? act.strategy;
      } else if (act.refusedFabrication) {
        warnings.push(act.note);
      }
    }

    // Step 8b: Cross-entity Reconciliation
    const recOutcome = this.reconciliation.reconcile(profile, working, ctx);
    working = recOutcome.data;
    for (const f of recOutcome.changedFields) changedFields.add(f);
    authorityOverrides.push(...recOutcome.authorityOverrides);
    if (recOutcome.changedFields.length > 0 && !dominantStrategy) {
      dominantStrategy = 'RECONCILE';
    }

    // Re-preserve every unknown top-level field strictly intact
    for (const unknownKey of unknownFields) {
      if (checkpoint[unknownKey] !== undefined && !(unknownKey in working)) {
        working[unknownKey] = checkpoint[unknownKey];
      }
    }

    // Step 9: Post-Verify Compatibility
    const postIssues = [
      ...this.validator.validate(profile, working, ctx),
      ...recOutcome.issues,
    ];
    for (const iss of postIssues) {
      if (iss.severity !== 'critical') {
        warnings.push(iss.message);
      }
    }

    const criticalIssues = postIssues.filter((i) => i.severity === 'critical');
    const quarantineNeeded =
      enrichOutcome.quarantineReasons.length > 0 ||
      postIssues.some((i) => i.quarantineRecommended || i.severity === 'critical');

    if (quarantineNeeded && criticalIssues.length > 0) {
      const reason =
        enrichOutcome.quarantineReasons[0] ??
        criticalIssues[0]?.message ??
        'Compatibility verification failed.';
      this.quarantineManager.quarantine({
        componentType,
        entityId,
        detectedVersion,
        reason,
        issues: postIssues,
        snapshot: checkpoint,
        worldDay: ctx.worldDay,
      });
      const qEntry = this.journal.record({
        componentType,
        entityId,
        fromVersion: detectedVersion,
        toVersion: targetVersion,
        status: 'Quarantined',
        executionId,
        strategy: 'QUARANTINE',
        changedFields: [],
        unknownFieldsPreserved: unknownFields,
        authorityOverrides,
        warnings,
        error: reason,
        worldDay: ctx.worldDay,
      });
      return {
        ok: false,
        mode,
        executionId,
        status: 'Quarantined',
        componentType,
        entityId,
        fromVersion: detectedVersion,
        toVersion: targetVersion,
        data: checkpoint,
        plan,
        changedFields: [],
        unknownFieldsPreserved: unknownFields,
        warnings,
        issues: postIssues,
        rolledBack: true,
        quarantined: true,
        cacheHit: false,
        journalEntry: qEntry,
      };
    }

    // Commit cache & completed watermark when valid at target version
    const postFingerprint = buildDeceFingerprint({
      componentType,
      entityId,
      detectedVersion: targetVersion,
      targetVersion,
      record: working,
    });
    this.cache.set(postFingerprint, { valid: true, targetVersion });
    this.quarantineManager.markRecovered(componentType, entityId);

    const status = changedFields.size > 0 || migrationPath.length > 0 ? 'Verified' : 'Skipped';
    const journalEntry = this.journal.record({
      componentType,
      entityId,
      fromVersion: detectedVersion,
      toVersion: targetVersion,
      status,
      executionId,
      strategy: dominantStrategy,
      changedFields: Array.from(changedFields),
      unknownFieldsPreserved: unknownFields,
      authorityOverrides,
      warnings,
      worldDay: ctx.worldDay,
    });

    return {
      ok: true,
      mode,
      executionId,
      status,
      componentType,
      entityId,
      fromVersion: detectedVersion,
      toVersion: targetVersion,
      data: working as T,
      plan,
      changedFields: Array.from(changedFields),
      unknownFieldsPreserved: unknownFields,
      warnings,
      issues: postIssues,
      rolledBack: false,
      quarantined: false,
      cacheHit: false,
      journalEntry,
    };
  }

  /**
   * Executes multiple component evolutions atomically in topological dependency order
   * under a shared `executionId`. If any critical/migration failure occurs in apply mode,
   * rolls back ALL items in the batch to their pre-batch checkpoints cleanly.
   */
  evolveBatch(
    items: readonly DeceBatchItem[],
    ctx: DeceExecutionContext = {}
  ): DeceBatchResult {
    const mode: DeceRunMode = ctx.mode ?? (ctx.dryRun ? 'dry-run' : 'apply');
    const isDryRun = mode === 'dry-run' || Boolean(ctx.dryRun);
    const executionId = ctx.executionId ?? this.nextExecutionId();
    const rollbackOnFailure = ctx.rollbackOnFailure !== false;
    const rollbackOnQuarantine = Boolean(ctx.rollbackOnQuarantine);

    const depResolution = this.registry.resolveDependencyOrder();
    const rank = new Map<DeceComponentType, number>();
    depResolution.order.forEach((ct, idx) => rank.set(ct, idx));

    const sortedItems = [...items].sort(
      (a, b) => (rank.get(a.componentType) ?? 999) - (rank.get(b.componentType) ?? 999)
    );

    const checkpoints = new Map<string, Record<string, unknown>>();
    const watermarkBefore = !isDryRun && rollbackOnFailure
      ? this.journal.snapshotState().completedMigrations
      : undefined;

    if (!isDryRun && rollbackOnFailure) {
      for (const it of sortedItems) {
        checkpoints.set(it.key, cloneCheckpoint(it.record));
      }
    }

    const results: Record<string, DecePipelineResult> = {};
    const orderedKeys: string[] = [];
    const warnings: string[] = [];
    const errors: string[] = [];
    const failedKeys: string[] = [];
    let mutatedCount = 0;
    let quarantinedCount = 0;

    for (const it of sortedItems) {
      orderedKeys.push(it.key);
      const itemCtx: DeceExecutionContext = {
        ...ctx,
        ...it.ctx,
        mode,
        dryRun: isDryRun,
        executionId,
      };
      const res = this.evolveRecord(it.componentType, it.record, itemCtx);
      results[it.key] = res;
      warnings.push(...res.warnings);
      if (res.changedFields.length > 0) mutatedCount += 1;
      if (res.quarantined) quarantinedCount += 1;
      if (!res.ok) {
        failedKeys.push(it.key);
        const msg = res.issues.find((i) => i.severity === 'critical')?.message ?? res.journalEntry.error;
        if (msg) errors.push(`[${it.key}] ${msg}`);
      }
    }

    const hardFailureKeys = orderedKeys.filter((k) => {
      const r = results[k];
      if (r.status === 'Rolled back' || r.status === 'Failed') return true;
      if (rollbackOnQuarantine && r.status === 'Quarantined') return true;
      return false;
    });

    if (!isDryRun && rollbackOnFailure && hardFailureKeys.length > 0) {
      const rbReason = errors[0] ?? `Batch atomic rollback on failure at [${hardFailureKeys.join(', ')}].`;
      this.journal.rollbackExecution(executionId, rbReason, watermarkBefore);
      for (const k of orderedKeys) {
        const orig = checkpoints.get(k);
        if (orig) {
          const prev = results[k];
          results[k] = {
            ...prev,
            ok: false,
            status: 'Rolled back',
            data: cloneCheckpoint(orig),
            changedFields: [],
            rolledBack: true,
          };
        }
      }
      this.cache.invalidateAll();
      return {
        ok: false,
        mode,
        executionId,
        rolledBack: true,
        mutatedCount: 0,
        quarantinedCount,
        failedKeys,
        results,
        orderedKeys,
        warnings,
        errors,
      };
    }

    return {
      ok: hardFailureKeys.length === 0 && (rollbackOnQuarantine ? quarantinedCount === 0 : true),
      mode,
      executionId,
      rolledBack: false,
      mutatedCount,
      quarantinedCount,
      failedKeys,
      results,
      orderedKeys,
      warnings,
      errors,
    };
  }

  /**
   * Dry-run helper returning plan & validation issues without mutating state.
   */
  dryRunRecord<T extends Record<string, unknown> = Record<string, unknown>>(
    componentType: DeceComponentType,
    rawRecord: T,
    ctx: DeceExecutionContext = {}
  ): DecePipelineResult<T> {
    return this.evolveRecord(componentType, rawRecord, { ...ctx, dryRun: true, mode: 'dry-run' });
  }

  getAuditSummary(): DeceAuditSummary {
    return {
      deceEngineVersion: DECE_ENGINE_VERSION,
      deceRulesetVersion: DECE_RULESET_VERSION,
      registeredProfiles: this.registry.listProfiles().length,
      supportedComponentTypes: this.registry.listProfiles().length,
      migrationStepsRegistered: this.registry.getTotalMigrationStepCount(),
      journalTotal: this.journal.getSize(),
      journalByStatus: this.journal.summarizeByStatus(),
      quarantineActiveCount: this.quarantineManager.getActiveRecords().length,
      quarantineRecoveredCount: this.quarantineManager.getRecoveredRecords().length,
      cacheStats: this.cache.getStats(),
    };
  }
}
