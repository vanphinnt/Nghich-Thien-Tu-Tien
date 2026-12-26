// ============================================================================
// ITEMS MODULE – PROVENANCE TRACKING (Leaf contract, zero engine/gov deps)
// Schema v5 backward-compatible provenance ledger on PlayerState.itemProvenance.
// ============================================================================

import type {
  ItemAcquisitionSource,
  ItemProvenanceEntry,
  PlayerState,
} from '../../types/game';

export const MAX_PROVENANCE_ENTRIES_PER_ITEM = 20;

export function normalizeProvenanceEntry(entry: ItemProvenanceEntry): ItemProvenanceEntry {
  return {
    sourceType: entry.sourceType,
    sourceLabel: entry.sourceLabel,
    detail: entry.detail ? entry.detail.trim() : undefined,
    locationName: entry.locationName ? entry.locationName.trim() : undefined,
    day:
      typeof entry.day === 'number' && Number.isFinite(entry.day)
        ? Math.max(1, Math.floor(entry.day))
        : undefined,
    qty: Math.max(1, Math.floor(entry.qty || 1)),
  };
}

function sameSourceMeta(a: ItemProvenanceEntry, b: ItemAcquisitionSource): boolean {
  return (
    a.sourceType === b.sourceType &&
    a.sourceLabel === b.sourceLabel &&
    (a.detail ?? '') === (b.detail ?? '') &&
    (a.locationName ?? '') === (b.locationName ?? '') &&
    (a.day ?? -1) === (b.day ?? -1)
  );
}

export function appendItemProvenance(
  player: PlayerState,
  itemId: string,
  qty: number,
  source?: ItemAcquisitionSource
): PlayerState {
  if (!source || qty <= 0) return player;
  const cleanQty = Math.max(1, Math.floor(qty));
  const currentMap = player.itemProvenance ?? {};
  const existing = (currentMap[itemId] ?? []).map(normalizeProvenanceEntry);

  const matchIdx = existing.findIndex((e) => sameSourceMeta(e, source));
  let updated: ItemProvenanceEntry[];
  if (matchIdx >= 0) {
    updated = existing.map((e, i) => (i === matchIdx ? { ...e, qty: e.qty + cleanQty } : e));
  } else {
    const appended = normalizeProvenanceEntry({ ...source, qty: cleanQty });
    updated = [...existing, appended];
    if (updated.length > MAX_PROVENANCE_ENTRIES_PER_ITEM) {
      updated = updated.slice(updated.length - MAX_PROVENANCE_ENTRIES_PER_ITEM);
    }
  }

  return {
    ...player,
    itemProvenance: {
      ...currentMap,
      [itemId]: updated,
    },
  };
}

export function consumeItemProvenance(
  player: PlayerState,
  itemId: string,
  qty: number,
  remainingQtyAfter?: number
): PlayerState {
  const currentMap = player.itemProvenance;
  if (!currentMap || !currentMap[itemId]) return player;

  if (typeof remainingQtyAfter === 'number' && remainingQtyAfter <= 0) {
    const rest = { ...currentMap };
    delete rest[itemId];
    return {
      ...player,
      itemProvenance: Object.keys(rest).length > 0 ? rest : undefined,
    };
  }

  let toRemove = Math.max(0, Math.floor(qty));
  const nextList: ItemProvenanceEntry[] = [];
  for (const entry of currentMap[itemId]) {
    if (toRemove <= 0) {
      nextList.push(normalizeProvenanceEntry(entry));
      continue;
    }
    if (entry.qty <= toRemove) {
      toRemove -= entry.qty;
    } else {
      nextList.push(normalizeProvenanceEntry({ ...entry, qty: entry.qty - toRemove }));
      toRemove = 0;
    }
  }

  let finalEntries = nextList;
  if (typeof remainingQtyAfter === 'number') {
    const targetCap = Math.max(0, Math.floor(remainingQtyAfter));
    let sum = finalEntries.reduce((acc, e) => acc + e.qty, 0);
    while (sum > targetCap && finalEntries.length > 0) {
      const excess = sum - targetCap;
      const head = finalEntries[0];
      if (head.qty <= excess) {
        sum -= head.qty;
        finalEntries = finalEntries.slice(1);
      } else {
        finalEntries = [{ ...head, qty: head.qty - excess }, ...finalEntries.slice(1)];
        sum -= excess;
      }
    }
  }

  const nextMap = { ...currentMap };
  if (finalEntries.length === 0) {
    delete nextMap[itemId];
  } else {
    nextMap[itemId] = finalEntries;
  }

  return {
    ...player,
    itemProvenance: Object.keys(nextMap).length > 0 ? nextMap : undefined,
  };
}
