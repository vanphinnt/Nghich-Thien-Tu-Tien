// ============================================================================
// THIÊN ĐẠO V1.0 – EXCEPTION MANAGER
// Strict scoped exceptions for ancient inheritances, relics, secret realms,
// special bosses, story quests, and rare opportunities.
// Prohibits:
//   - Unbounded global exceptions (must specify ruleId, sourceType, sourceId, reason, issuedBy)
//   - Overriding hard invariants
//   - Using expired exceptions (expiresAtWorldDay < worldDay)
// ============================================================================

import type { GovernanceContext, GovernanceException, GovernanceViolation } from '../types';
import type { ExceptionAuditRecord } from './ExceptionTypes';

export class ExceptionManagerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExceptionManagerError';
  }
}

export class ExceptionManager {
  private readonly exceptions = new Map<string, GovernanceException>();
  private readonly auditLog: ExceptionAuditRecord[] = [];
  private seq = 0;

  register(exception: GovernanceException): void {
    if (!exception.id || !exception.id.trim()) {
      throw new ExceptionManagerError('Exception must have a non-empty id.');
    }
    if (!exception.ruleId || !exception.ruleId.trim() || exception.ruleId === '*') {
      throw new ExceptionManagerError('Exception must target a specific ruleId (wildcard "*" is forbidden).');
    }
    if (!exception.sourceType || !exception.sourceType.trim() || exception.sourceType === '*') {
      throw new ExceptionManagerError('Exception must specify a concrete sourceType.');
    }
    if (!exception.sourceId || !exception.sourceId.trim() || exception.sourceId === '*') {
      throw new ExceptionManagerError('Exception must specify a concrete sourceId.');
    }
    if (!exception.reason || !exception.reason.trim()) {
      throw new ExceptionManagerError('Exception must include a non-empty reason.');
    }
    if (!exception.issuedBy || !exception.issuedBy.trim()) {
      throw new ExceptionManagerError('Exception must specify issuedBy.');
    }
    if (this.exceptions.has(exception.id)) {
      throw new ExceptionManagerError(`Duplicate governance exception ID: "${exception.id}".`);
    }
    this.exceptions.set(exception.id, { ...exception });
  }

  revoke(exceptionId: string): boolean {
    return this.exceptions.delete(exceptionId);
  }

  get(exceptionId: string): GovernanceException | undefined {
    const found = this.exceptions.get(exceptionId);
    return found ? { ...found } : undefined;
  }

  getAll(): GovernanceException[] {
    return Array.from(this.exceptions.values()).map((e) => ({ ...e }));
  }

  getAuditLog(): ExceptionAuditRecord[] {
    return this.auditLog.map((e) => ({ ...e }));
  }

  private pushAudit(entry: Omit<ExceptionAuditRecord, 'seq'>): void {
    this.seq += 1;
    this.auditLog.push({ seq: this.seq, ...entry });
    if (this.auditLog.length > 1000) {
      this.auditLog.shift();
    }
  }

  findMatchingException(
    violation: GovernanceViolation,
    context: GovernanceContext
  ): GovernanceException | null {
    for (const ex of this.exceptions.values()) {
      if (ex.ruleId !== violation.ruleId) continue;

      // Hard invariants can NEVER be overridden in normal gameplay
      if (violation.isHardInvariant || violation.precedence === 'hard_invariant') {
        this.pushAudit({
          exceptionId: ex.id,
          ruleId: violation.ruleId,
          entityId: violation.entityId ?? context.entityId,
          sourceType: context.sourceType,
          sourceId: context.sourceId,
          locationId: context.locationId,
          worldDay: context.worldDay,
          outcome: 'rejected_hard_invariant',
          reason: `Hard invariant rule "${violation.ruleId}" cannot be overridden by exception "${ex.id}".`,
        });
        continue;
      }

      // Source scope must match strictly
      if (context.sourceType !== ex.sourceType || context.sourceId !== ex.sourceId) {
        continue;
      }

      // Optional entityId scope
      const actualEntityId = violation.entityId ?? context.entityId;
      if (ex.entityId && ex.entityId !== actualEntityId) {
        continue;
      }

      // Optional locationId scope
      if (ex.locationId && ex.locationId !== context.locationId) {
        continue;
      }

      // Expiration check
      if (
        ex.expiresAtWorldDay !== undefined &&
        context.worldDay !== undefined &&
        context.worldDay > ex.expiresAtWorldDay
      ) {
        this.pushAudit({
          exceptionId: ex.id,
          ruleId: violation.ruleId,
          entityId: actualEntityId,
          sourceType: context.sourceType,
          sourceId: context.sourceId,
          locationId: context.locationId,
          worldDay: context.worldDay,
          outcome: 'rejected_expired',
          reason: `Exception "${ex.id}" expired at worldDay ${ex.expiresAtWorldDay} (current: ${context.worldDay}).`,
        });
        continue;
      }

      this.pushAudit({
        exceptionId: ex.id,
        ruleId: violation.ruleId,
        entityId: actualEntityId,
        sourceType: context.sourceType,
        sourceId: context.sourceId,
        locationId: context.locationId,
        worldDay: context.worldDay,
        outcome: 'applied',
        reason: ex.reason,
      });
      return { ...ex };
    }
    return null;
  }

  clear(): void {
    this.exceptions.clear();
    this.auditLog.length = 0;
    this.seq = 0;
  }
}
