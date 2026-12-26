// ============================================================================
// THIÊN ĐẠO V1.2 – APPEND-ONLY ECONOMIC LEDGER
// - Records finalized transaction outcomes ONLY (attempted vs committed vs
//   rejected vs rolled_back).
// - Strictly deduplicates committed transactionId / idempotencyKey retries.
// - Bounded ring buffer keeps memory flat on long simulations.
// - Optional localStorage sidecar persistence with Node.js fallback.
// - NEVER modifies PlayerState or acts as a second gameplay source of truth!
// ============================================================================

import type { EconomyCurrencyType } from '../economy/economyTypes';
import type {
  EconomicLedgerEntry,
  TransactionBalanceReconciliation,
} from './transactionTypes';

export const LEDGER_SIDECAR_STORAGE_KEY = 'nttt_thien_dao_ledger_v1';
export const DEFAULT_MAX_LEDGER_ENTRIES = 1000;

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) return null;
    const ls = globalThis.localStorage;
    if (!ls || typeof ls.getItem !== 'function' || typeof ls.setItem !== 'function') return null;
    return ls;
  } catch {
    return null;
  }
}

export class EconomicLedger {
  private readonly maxEntries: number;
  private entries: EconomicLedgerEntry[] = [];
  private readonly committedKeys = new Set<string>();
  private readonly committedTxIds = new Set<string>();
  private seq = 0;
  private evictedCount = 0;
  private lastEvictedSeq = 0;
  private openingCheckpoint: {
    worldDay?: number;
    seq: number;
    balances: Partial<Record<EconomyCurrencyType, number>>;
  } | null = null;

  constructor(maxEntries = DEFAULT_MAX_LEDGER_ENTRIES) {
    this.maxEntries = Math.max(50, Math.trunc(maxEntries));
  }

  hasCommitted(keyOrTxId: string): boolean {
    return this.committedKeys.has(keyOrTxId) || this.committedTxIds.has(keyOrTxId);
  }

  getCommittedKeySet(): ReadonlySet<string> {
    return this.committedKeys;
  }

  getCommittedTxIdSet(): ReadonlySet<string> {
    return this.committedTxIds;
  }

  nextEventId(prefix = 'evt'): string {
    this.seq += 1;
    return `${prefix}_${this.seq}`;
  }

  /**
   * Appends a finalized ledger entry. Returns null (no duplicate write!) if an
   * entry with the same committed transactionId or idempotencyKey already exists.
   */
  record(entry: Omit<EconomicLedgerEntry, 'eventId' | 'recordedSeq'>): EconomicLedgerEntry | null {
    const dedupKey = entry.idempotencyKey ?? entry.transactionId;
    if (entry.status === 'committed' && (this.committedKeys.has(dedupKey) || this.committedTxIds.has(entry.transactionId))) {
      return null;
    }

    this.seq += 1;
    const stored: EconomicLedgerEntry = {
      ...entry,
      eventId: `ld_${this.seq}`,
      recordedSeq: this.seq,
      currencyDeltas: entry.currencyDeltas.map((d) => ({ ...d })),
      inputResources: entry.inputResources.map((r) => ({ ...r })),
      outputResources: entry.outputResources.map((r) => ({ ...r })),
      expDelta: entry.expDelta ? { ...entry.expDelta } : undefined,
      exceptionRefs: entry.exceptionRefs ? [...entry.exceptionRefs] : undefined,
    };

    if (stored.status === 'committed') {
      this.committedTxIds.add(stored.transactionId);
      if (stored.idempotencyKey) this.committedKeys.add(stored.idempotencyKey);
      else this.committedKeys.add(stored.transactionId);
    }

    this.entries.push(stored);
    if (this.entries.length > this.maxEntries) {
      const dropped = this.entries.shift();
      this.evictedCount += 1;
      if (dropped && dropped.recordedSeq > this.lastEvictedSeq) {
        this.lastEvictedSeq = dropped.recordedSeq;
      }
    }
    return stored;
  }

  getEntries(): EconomicLedgerEntry[] {
    return this.entries.map((e) => ({
      ...e,
      currencyDeltas: e.currencyDeltas.map((d) => ({ ...d })),
      inputResources: e.inputResources.map((r) => ({ ...r })),
      outputResources: e.outputResources.map((r) => ({ ...r })),
      expDelta: e.expDelta ? { ...e.expDelta } : undefined,
      exceptionRefs: e.exceptionRefs ? [...e.exceptionRefs] : undefined,
    }));
  }

  getCommittedEntries(): EconomicLedgerEntry[] {
    return this.getEntries().filter((e) => e.status === 'committed');
  }

  getSize(): number {
    return this.entries.length;
  }

  getCommittedCount(): number {
    return this.committedTxIds.size;
  }

  getEvictedCount(): number {
    return this.evictedCount;
  }

  getLastEvictedSeq(): number {
    return this.lastEvictedSeq;
  }

  /**
   * Records an optional opening balance checkpoint so reconciliation after
   * long sessions can distinguish exact window checks from truncated history.
   * Never mutates PlayerState.
   */
  setOpeningCheckpoint(
    balances: Partial<Record<EconomyCurrencyType, number>>,
    worldDay?: number
  ): void {
    this.openingCheckpoint = {
      worldDay,
      seq: this.seq,
      balances: { ...balances },
    };
  }

  getOpeningCheckpoint(): {
    worldDay?: number;
    seq: number;
    balances: Partial<Record<EconomyCurrencyType, number>>;
  } | null {
    if (!this.openingCheckpoint) return null;
    return {
      worldDay: this.openingCheckpoint.worldDay,
      seq: this.openingCheckpoint.seq,
      balances: { ...this.openingCheckpoint.balances },
    };
  }

  reconcileBalance(
    currency: EconomyCurrencyType,
    initialBalance: number,
    actualBalance: number
  ): TransactionBalanceReconciliation {
    const signedCurrency = currency === 'karma';
    const hasCheckpoint =
      this.openingCheckpoint !== null &&
      typeof this.openingCheckpoint.balances[currency] === 'number';
    const minSeq = hasCheckpoint ? this.openingCheckpoint!.seq : 0;
    const baseInitial = hasCheckpoint
      ? this.openingCheckpoint!.balances[currency]!
      : initialBalance;
    const windowTruncated = hasCheckpoint
      ? this.lastEvictedSeq > this.openingCheckpoint!.seq
      : this.evictedCount > 0;

    let cumulativeCommittedDelta = 0;
    for (const entry of this.entries) {
      if (entry.status !== 'committed') continue;
      if (entry.recordedSeq <= minSeq) continue;
      for (const cd of entry.currencyDeltas) {
        if (cd.currency === currency) {
          cumulativeCommittedDelta += cd.delta;
        }
      }
    }
    const expectedBalance = baseInitial + cumulativeCommittedDelta;
    const discrepancy = actualBalance - expectedBalance;
    const balanced = discrepancy === 0;
    const scope: TransactionBalanceReconciliation['scope'] = windowTruncated
      ? 'window_truncated'
      : hasCheckpoint
        ? 'checkpoint'
        : 'full';

    let confidence: TransactionBalanceReconciliation['confidence'] = 'high';
    let status: TransactionBalanceReconciliation['status'] = 'PASS';
    let reason = '';

    if (!Number.isFinite(actualBalance) || !Number.isFinite(baseInitial)) {
      confidence = 'high';
      status = 'BLOCK';
      reason = `Số dư ${currency} không hợp lệ (initial=${baseInitial}, actual=${actualBalance}).`;
    } else if (!signedCurrency && actualBalance < 0) {
      confidence = 'high';
      status = 'BLOCK';
      reason = `Số dư ${currency} âm (${actualBalance}) — vi phạm hard invariant không âm.`;
    } else if (windowTruncated) {
      confidence = balanced ? 'partial' : 'low';
      status = 'WARN';
      reason = balanced
        ? `Cửa sổ ledger đã cắt bớt ${this.evictedCount} bản ghi cũ; số dư ${currency} trùng khớp nhưng phạm vi đối chiếu không đầy đủ.`
        : `Lệch đối chiếu ${currency} (delta=${discrepancy}) trong khi cửa sổ ledger đã cắt bớt ${this.evictedCount} bản ghi cũ; không tự động sửa số dư.`;
    } else if (!balanced) {
      confidence = 'high';
      status = 'BLOCK';
      reason = `Lệch đối chiếu ${currency}: expected=${expectedBalance}, actual=${actualBalance}, delta=${discrepancy} (không tự động sửa số dư).`;
    } else {
      confidence = 'high';
      status = 'PASS';
      reason = hasCheckpoint
        ? `Đối chiếu ${currency} từ checkpoint khớp tuyệt đối.`
        : `Đối chiếu toàn phần ${currency} khớp tuyệt đối.`;
    }

    return {
      currency,
      initialBalance: baseInitial,
      cumulativeCommittedDelta,
      expectedBalance,
      actualBalance,
      delta: discrepancy,
      discrepancy,
      balanced,
      signedCurrency,
      scope,
      confidence,
      evictedCount: this.evictedCount,
      status,
      reason,
    };
  }

  reconcileAllCurrencies(
    initialBalances: Partial<Record<EconomyCurrencyType, number>>,
    actualBalances: Partial<Record<EconomyCurrencyType, number>>
  ): TransactionBalanceReconciliation[] {
    const keys = new Set<EconomyCurrencyType>([
      ...(Object.keys(initialBalances) as EconomyCurrencyType[]),
      ...(Object.keys(actualBalances) as EconomyCurrencyType[]),
    ]);
    const results: TransactionBalanceReconciliation[] = [];
    for (const currency of keys) {
      const init = initialBalances[currency] ?? 0;
      const actual = actualBalances[currency] ?? 0;
      results.push(this.reconcileBalance(currency, init, actual));
    }
    return results;
  }

  clear(): void {
    this.entries = [];
    this.committedKeys.clear();
    this.committedTxIds.clear();
    this.seq = 0;
    this.evictedCount = 0;
    this.lastEvictedSeq = 0;
    this.openingCheckpoint = null;
  }

  saveSidecarSnapshot(maxSnapshotEntries = 200): boolean {
    const ls = getSafeLocalStorage();
    if (!ls) return false;
    try {
      const payload = {
        version: '1.2.1',
        savedAtIso: new Date().toISOString(),
        evictedCount: this.evictedCount,
        entries: this.entries.slice(-maxSnapshotEntries),
      };
      ls.setItem(LEDGER_SIDECAR_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  loadSidecarSnapshot(): EconomicLedgerEntry[] | null {
    const ls = getSafeLocalStorage();
    if (!ls) return null;
    try {
      const raw = ls.getItem(LEDGER_SIDECAR_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { entries?: EconomicLedgerEntry[] };
      return Array.isArray(parsed?.entries) ? parsed.entries : null;
    } catch {
      return null;
    }
  }
}

let globalRuntimeLedger: EconomicLedger | null = null;

export function getRuntimeEconomicLedger(): EconomicLedger {
  if (!globalRuntimeLedger) {
    globalRuntimeLedger = new EconomicLedger();
  }
  return globalRuntimeLedger;
}

export function resetRuntimeEconomicLedger(): void {
  if (globalRuntimeLedger) {
    globalRuntimeLedger.clear();
  } else {
    globalRuntimeLedger = new EconomicLedger();
  }
}
