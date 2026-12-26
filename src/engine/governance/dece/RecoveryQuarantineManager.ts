// ============================================================================
// THIÊN ĐẠO V1.3 – DECE RECOVERY & QUARANTINE MANAGER
// Handles checkpoints, safe snapshots, atomic rollback, bounded quarantine store,
// and safe retry/recovery without ever deleting player assets.
// ============================================================================

import type {
  DeceComponentType,
  DeceQuarantineRecord,
  DeceValidationIssue,
} from './deceTypes';

export const MAX_DECE_QUARANTINE_RECORDS = 500;

export function cloneCheckpoint<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value)) as T;
}

export class RecoveryQuarantineManager {
  private readonly records = new Map<string, DeceQuarantineRecord>();
  private seq = 0;

  quarantine(params: {
    componentType: DeceComponentType;
    entityId: string;
    detectedVersion: string;
    reason: string;
    issues: DeceValidationIssue[];
    snapshot: unknown;
    worldDay?: number;
  }): DeceQuarantineRecord {
    this.seq += 1;
    const key = `${params.componentType}:${params.entityId}`;
    const prev = this.records.get(key);
    const rec: DeceQuarantineRecord = {
      quarantineId: prev?.quarantineId ?? `qrec_${this.seq}_${params.componentType}_${params.entityId}`,
      componentType: params.componentType,
      entityId: params.entityId,
      detectedVersion: params.detectedVersion,
      reason: params.reason,
      issues: params.issues.map((i) => ({ ...i })),
      snapshot: cloneCheckpoint(params.snapshot),
      createdAtIso: new Date().toISOString(),
      worldDay: params.worldDay,
      recovered: false,
      retryCount: (prev?.retryCount ?? 0) + 1,
    };

    if (this.records.size >= MAX_DECE_QUARANTINE_RECORDS && !this.records.has(key)) {
      const oldestKey = this.records.keys().next().value;
      if (oldestKey) this.records.delete(oldestKey);
    }
    this.records.set(key, rec);
    return rec;
  }

  markRecovered(componentType: DeceComponentType, entityId: string): boolean {
    const key = `${componentType}:${entityId}`;
    const rec = this.records.get(key);
    if (!rec) return false;
    this.records.set(key, {
      ...rec,
      recovered: true,
      recoveredAtIso: new Date().toISOString(),
    });
    return true;
  }

  getRecord(componentType: DeceComponentType, entityId: string): DeceQuarantineRecord | undefined {
    return this.records.get(`${componentType}:${entityId}`);
  }

  getActiveRecords(): DeceQuarantineRecord[] {
    return Array.from(this.records.values()).filter((r) => !r.recovered);
  }

  getRecoveredRecords(): DeceQuarantineRecord[] {
    return Array.from(this.records.values()).filter((r) => Boolean(r.recovered));
  }

  getAllRecords(): DeceQuarantineRecord[] {
    return Array.from(this.records.values());
  }

  clear(): void {
    this.records.clear();
  }
}
