// ============================================================================
// THIÊN ĐẠO V1.3.1 – DECE CHANGE JOURNAL & COMPLETED MIGRATION WATERMARK
// Bounded, deduplicated, auditable change journal stored OUTSIDE PlayerState
// (in-memory ring buffer + resilient localStorage sidecar with Node fallback).
// Keeps completedMigrations watermark independent from bounded journal eviction
// so evicting old journal entries NEVER re-runs completed migrations.
// ============================================================================

import {
  DECE_ENGINE_VERSION,
  type DeceComponentType,
  type DeceEnrichmentStrategy,
  type DeceJournalEntry,
  type DeceJournalStatus,
} from './deceTypes';

export const DECE_JOURNAL_SIDECAR_KEY = 'nttt_thien_dao_dece_journal_v1';
export const MAX_DECE_JOURNAL_ENTRIES = 1500;
export const MAX_DECE_SIDECAR_ENTRIES = 300;
export const MAX_DECE_COMPLETED_WATERMARKS = 10000;

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export interface DeceSidecarLoadResult {
  ok: boolean;
  corrupted: boolean;
  entries: DeceJournalEntry[];
  completedMigrations: Record<string, string>;
  error?: string;
}

export interface DeceJournalStateSnapshot {
  entries: DeceJournalEntry[];
  completedMigrations: Array<[string, string]>;
  seq: number;
  evictedCount: number;
}

export class ChangeJournal {
  private entries: DeceJournalEntry[] = [];
  private dedupMap = new Map<string, number>();
  private completedMigrations = new Map<string, string>();
  private seq = 0;
  private evictedCount = 0;
  private readonly maxEntries: number;

  constructor(opts?: { maxEntries?: number }) {
    this.maxEntries = Math.max(1, Math.floor(opts?.maxEntries ?? MAX_DECE_JOURNAL_ENTRIES));
  }

  private static watermarkKey(componentType: DeceComponentType, entityId: string): string {
    return `${componentType}:${entityId}`;
  }

  hasCompletedMigration(
    componentType: DeceComponentType,
    entityId: string,
    targetVersion: string
  ): boolean {
    const key = ChangeJournal.watermarkKey(componentType, entityId);
    return this.completedMigrations.get(key) === targetVersion;
  }

  markCompletedMigration(
    componentType: DeceComponentType,
    entityId: string,
    targetVersion: string
  ): void {
    const key = ChangeJournal.watermarkKey(componentType, entityId);
    if (!this.completedMigrations.has(key) && this.completedMigrations.size >= MAX_DECE_COMPLETED_WATERMARKS) {
      const oldestKey = this.completedMigrations.keys().next().value;
      if (oldestKey) this.completedMigrations.delete(oldestKey);
    }
    this.completedMigrations.set(key, targetVersion);
  }

  getCompletedMigrationCount(): number {
    return this.completedMigrations.size;
  }

  getEvictedCount(): number {
    return this.evictedCount;
  }

  record(params: {
    componentType: DeceComponentType;
    entityId: string;
    fromVersion: string;
    toVersion: string;
    status: DeceJournalStatus;
    executionId?: string;
    strategy?: DeceEnrichmentStrategy;
    changedFields?: string[];
    unknownFieldsPreserved?: string[];
    authorityOverrides?: string[];
    warnings?: string[];
    error?: string;
    worldDay?: number;
  }): DeceJournalEntry {
    if (params.status === 'Verified' || params.status === 'Applied') {
      this.markCompletedMigration(params.componentType, params.entityId, params.toVersion);
    }

    const dedupKey = `${params.componentType}:${params.entityId}:${params.fromVersion}->${params.toVersion}:${params.status}`;
    const existingIdx = this.dedupMap.get(dedupKey);
    if (existingIdx !== undefined && this.entries[existingIdx]) {
      const prev = this.entries[existingIdx];
      const merged: DeceJournalEntry = {
        ...prev,
        executionId: params.executionId ?? prev.executionId,
        changedFields: Array.from(new Set([...prev.changedFields, ...(params.changedFields ?? [])])),
        unknownFieldsPreserved: Array.from(
          new Set([...prev.unknownFieldsPreserved, ...(params.unknownFieldsPreserved ?? [])])
        ),
        authorityOverrides: Array.from(
          new Set([...prev.authorityOverrides, ...(params.authorityOverrides ?? [])])
        ),
        warnings: Array.from(new Set([...prev.warnings, ...(params.warnings ?? [])])),
        error: params.error ?? prev.error,
        worldDay: params.worldDay ?? prev.worldDay,
        recordedAtIso: new Date().toISOString(),
      };
      this.entries[existingIdx] = merged;
      return merged;
    }

    this.seq += 1;
    const entry: DeceJournalEntry = {
      journalId: `decej_${this.seq}_${params.componentType}_${params.entityId}`,
      seq: this.seq,
      dedupKey,
      executionId: params.executionId,
      componentType: params.componentType,
      entityId: params.entityId,
      fromVersion: params.fromVersion,
      toVersion: params.toVersion,
      status: params.status,
      strategy: params.strategy,
      changedFields: [...(params.changedFields ?? [])],
      unknownFieldsPreserved: [...(params.unknownFieldsPreserved ?? [])],
      authorityOverrides: [...(params.authorityOverrides ?? [])],
      warnings: [...(params.warnings ?? [])],
      error: params.error,
      worldDay: params.worldDay,
      deceVersion: DECE_ENGINE_VERSION,
      recordedAtIso: new Date().toISOString(),
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      const dropCount = this.entries.length - this.maxEntries;
      this.evictedCount += dropCount;
      this.entries = this.entries.slice(dropCount);
      this.dedupMap.clear();
      this.entries.forEach((e, i) => this.dedupMap.set(e.dedupKey, i));
    } else {
      this.dedupMap.set(dedupKey, this.entries.length - 1);
    }

    return entry;
  }

  snapshotState(): DeceJournalStateSnapshot {
    return {
      entries: this.entries.map((e) => ({
        ...e,
        changedFields: [...e.changedFields],
        unknownFieldsPreserved: [...e.unknownFieldsPreserved],
        authorityOverrides: [...e.authorityOverrides],
        warnings: [...e.warnings],
      })),
      completedMigrations: Array.from(this.completedMigrations.entries()),
      seq: this.seq,
      evictedCount: this.evictedCount,
    };
  }

  restoreState(snap: DeceJournalStateSnapshot): void {
    this.entries = snap.entries.map((e) => ({
      ...e,
      changedFields: [...e.changedFields],
      unknownFieldsPreserved: [...e.unknownFieldsPreserved],
      authorityOverrides: [...e.authorityOverrides],
      warnings: [...e.warnings],
    }));
    this.dedupMap.clear();
    this.entries.forEach((e, i) => this.dedupMap.set(e.dedupKey, i));
    this.completedMigrations = new Map(snap.completedMigrations);
    this.seq = Math.max(this.seq, snap.seq);
    this.evictedCount = snap.evictedCount;
  }

  rollbackExecution(executionId: string, reason: string, priorWatermarkSnap?: Array<[string, string]>): void {
    if (priorWatermarkSnap) {
      this.completedMigrations = new Map(priorWatermarkSnap);
    }
    for (let i = 0; i < this.entries.length; i += 1) {
      const e = this.entries[i];
      if (e.executionId === executionId && (e.status === 'Verified' || e.status === 'Applied' || e.status === 'Planned')) {
        const rbDedupKey = `${e.componentType}:${e.entityId}:${e.fromVersion}->${e.toVersion}:Rolled back`;
        this.entries[i] = {
          ...e,
          status: 'Rolled back',
          dedupKey: rbDedupKey,
          changedFields: [],
          error: reason,
          recordedAtIso: new Date().toISOString(),
        };
      }
    }
    this.dedupMap.clear();
    this.entries.forEach((e, i) => this.dedupMap.set(e.dedupKey, i));
  }

  getEntries(): DeceJournalEntry[] {
    return [...this.entries];
  }

  getEntriesByExecutionId(executionId: string): DeceJournalEntry[] {
    return this.entries.filter((e) => e.executionId === executionId);
  }

  getSize(): number {
    return this.entries.length;
  }

  getMaxEntries(): number {
    return this.maxEntries;
  }

  summarizeByStatus(): Record<DeceJournalStatus, number> {
    const out: Record<DeceJournalStatus, number> = {
      Planned: 0,
      Applied: 0,
      Verified: 0,
      Skipped: 0,
      Quarantined: 0,
      'Rolled back': 0,
      Failed: 0,
    };
    for (const e of this.entries) {
      out[e.status] += 1;
    }
    return out;
  }

  clear(): void {
    this.entries = [];
    this.dedupMap.clear();
    this.completedMigrations.clear();
    this.evictedCount = 0;
  }

  saveSidecarSnapshot(sidecarKey = DECE_JOURNAL_SIDECAR_KEY): boolean {
    const ls = safeLocalStorage();
    if (!ls) return false;
    try {
      const payload = {
        deceVersion: DECE_ENGINE_VERSION,
        savedAtIso: new Date().toISOString(),
        seq: this.seq,
        evictedCount: this.evictedCount,
        completedMigrations: Object.fromEntries(this.completedMigrations.entries()),
        entries: this.entries.slice(-MAX_DECE_SIDECAR_ENTRIES),
      };
      ls.setItem(sidecarKey, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  loadSidecarDetailed(sidecarKey = DECE_JOURNAL_SIDECAR_KEY): DeceSidecarLoadResult {
    const ls = safeLocalStorage();
    if (!ls) {
      return { ok: true, corrupted: false, entries: [], completedMigrations: {} };
    }
    let raw: string | null = null;
    try {
      raw = ls.getItem(sidecarKey);
    } catch (err) {
      return {
        ok: false,
        corrupted: false,
        entries: [],
        completedMigrations: {},
        error: err instanceof Error ? err.message : 'Unable to read DECE journal sidecar.',
      };
    }
    if (!raw) {
      return { ok: true, corrupted: false, entries: [], completedMigrations: {} };
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {
          ok: false,
          corrupted: true,
          entries: [],
          completedMigrations: {},
          error: 'DECE sidecar payload is not a JSON object.',
        };
      }
      const rec = parsed as Record<string, unknown>;
      if (!Array.isArray(rec.entries)) {
        return {
          ok: false,
          corrupted: true,
          entries: [],
          completedMigrations: {},
          error: 'DECE sidecar payload missing valid entries array.',
        };
      }
      const validEntries = rec.entries.filter((item): item is DeceJournalEntry => {
        if (!item || typeof item !== 'object') return false;
        const e = item as Record<string, unknown>;
        return (
          typeof e.journalId === 'string' &&
          typeof e.componentType === 'string' &&
          typeof e.entityId === 'string' &&
          typeof e.status === 'string'
        );
      });
      const completedMigrations: Record<string, string> = {};
      if (rec.completedMigrations && typeof rec.completedMigrations === 'object' && !Array.isArray(rec.completedMigrations)) {
        for (const [k, v] of Object.entries(rec.completedMigrations as Record<string, unknown>)) {
          if (typeof v === 'string') {
            completedMigrations[k] = v;
          }
        }
      }
      return {
        ok: true,
        corrupted: false,
        entries: validEntries,
        completedMigrations,
      };
    } catch (err) {
      return {
        ok: false,
        corrupted: true,
        entries: [],
        completedMigrations: {},
        error: err instanceof Error ? err.message : 'Corrupted JSON in DECE sidecar.',
      };
    }
  }

  loadSidecarSnapshot(sidecarKey = DECE_JOURNAL_SIDECAR_KEY): DeceJournalEntry[] {
    return this.loadSidecarDetailed(sidecarKey).entries;
  }

  restoreFromSidecar(
    sidecarKey = DECE_JOURNAL_SIDECAR_KEY,
    opts?: { clearOnCorruption?: boolean }
  ): {
    ok: boolean;
    corrupted: boolean;
    restoredEntries: number;
    restoredCompletedCount: number;
    error?: string;
  } {
    const res = this.loadSidecarDetailed(sidecarKey);
    if (!res.ok) {
      if (res.corrupted && opts?.clearOnCorruption) {
        const ls = safeLocalStorage();
        try {
          ls?.removeItem(sidecarKey);
        } catch {
          // ignore
        }
      }
      return {
        ok: false,
        corrupted: res.corrupted,
        restoredEntries: 0,
        restoredCompletedCount: 0,
        error: res.error,
      };
    }

    for (const [k, v] of Object.entries(res.completedMigrations)) {
      this.completedMigrations.set(k, v);
    }

    let restoredEntries = 0;
    for (const e of res.entries) {
      const existingIdx = this.dedupMap.get(e.dedupKey);
      if (existingIdx !== undefined) continue;
      this.entries.push(e);
      if (typeof e.seq === 'number' && e.seq > this.seq) {
        this.seq = e.seq;
      }
      if (this.entries.length > this.maxEntries) {
        const dropCount = this.entries.length - this.maxEntries;
        this.evictedCount += dropCount;
        this.entries = this.entries.slice(dropCount);
        this.dedupMap.clear();
        this.entries.forEach((entry, idx) => this.dedupMap.set(entry.dedupKey, idx));
      } else {
        this.dedupMap.set(e.dedupKey, this.entries.length - 1);
      }
      restoredEntries += 1;
    }

    return {
      ok: true,
      corrupted: false,
      restoredEntries,
      restoredCompletedCount: Object.keys(res.completedMigrations).length,
    };
  }
}
