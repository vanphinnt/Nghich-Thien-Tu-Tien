// ============================================================================
// THIÊN ĐẠO V1.0 – GOVERNANCE AUDIT LOG
// Bounded, deterministic audit trail (no Date.now/Math.random dependency).
// ============================================================================

import { MAX_GOVERNANCE_AUDIT_LOG_ENTRIES } from '../constants';
import type { GovernanceAuditEntry, GovernanceDomain } from '../types';

export class GovernanceAuditLog {
  private readonly entries: GovernanceAuditEntry[] = [];
  private seq = 0;
  private readonly maxEntries: number;

  constructor(maxEntries: number = MAX_GOVERNANCE_AUDIT_LOG_ENTRIES) {
    this.maxEntries = Math.max(10, maxEntries);
  }

  append(input: Omit<GovernanceAuditEntry, 'auditId' | 'seq'>): GovernanceAuditEntry {
    this.seq += 1;
    const entry: GovernanceAuditEntry = {
      auditId: `gov_audit_${this.seq}`,
      seq: this.seq,
      ...input,
      domainHints: [...input.domainHints],
      appliedExceptions: [...input.appliedExceptions],
      violations: input.violations.map((v) => ({ ...v })),
      warnings: input.warnings.map((w) => ({ ...w })),
    };
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
    return entry;
  }

  getAll(): GovernanceAuditEntry[] {
    return this.entries.map((e) => ({ ...e }));
  }

  getByEntity(entityId: string): GovernanceAuditEntry[] {
    return this.entries.filter((e) => e.entityId === entityId).map((e) => ({ ...e }));
  }

  getByDomain(domain: GovernanceDomain): GovernanceAuditEntry[] {
    return this.entries.filter((e) => e.domainHints.includes(domain)).map((e) => ({ ...e }));
  }

  clear(): void {
    this.entries.length = 0;
    this.seq = 0;
  }
}
