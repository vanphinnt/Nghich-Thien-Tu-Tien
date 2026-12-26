// ============================================================================
// INVENTORY MODULE – ITEM QUANTITY & PILL QUALITY MAP (Canonical Owner)
// Synced strictly to inventory quantities on PlayerState.pillQualityMap.
// Moved from src/modules/crafting/pillQuality.ts so inventory never imports
// from crafting (strict unidirectional DAG: crafting -> inventory -> items).
// ============================================================================

import { ITEM_QUALITY_ORDER } from '../../data/phase4Data';
import type { ItemQuality, PlayerState } from '../../types/game';

export function getItemQty(player: PlayerState, itemId: string): number {
  return player.inventory.find((x) => x.itemId === itemId)?.qty ?? 0;
}

export function addPillQuality(
  player: PlayerState,
  itemId: string,
  quality: ItemQuality,
  qty: number
): PlayerState {
  if (qty <= 0) return player;
  const invQty = getItemQty(player, itemId);
  if (invQty <= 0) return player;
  const currentMap = { ...(player.pillQualityMap ?? {}) };
  const entry: Partial<Record<ItemQuality, number>> = { ...(currentMap[itemId] ?? {}) };
  const existingSum = ITEM_QUALITY_ORDER.reduce((sum, q) => sum + (entry[q] ?? 0), 0);
  const room = Math.max(0, invQty - existingSum);
  const addQty = Math.min(room, Math.floor(qty));
  if (addQty <= 0) return player;
  entry[quality] = (entry[quality] ?? 0) + addQty;
  currentMap[itemId] = entry;
  return { ...player, pillQualityMap: currentMap };
}

export function getPillQualityBreakdown(
  player: PlayerState,
  itemId: string
): Array<{ quality: ItemQuality; qty: number }> {
  const totalInv = getItemQty(player, itemId);
  if (totalInv <= 0) return [];
  const entry = player.pillQualityMap?.[itemId] ?? {};
  const mapped: Partial<Record<ItemQuality, number>> = {};
  let mappedSum = 0;
  for (const q of ITEM_QUALITY_ORDER) {
    const count = Math.max(0, Math.floor(entry[q] ?? 0));
    const capped = Math.min(count, Math.max(0, totalInv - mappedSum));
    if (capped > 0) {
      mapped[q] = capped;
      mappedSum += capped;
    }
  }
  const unmapped = Math.max(0, totalInv - mappedSum);
  if (unmapped > 0) {
    mapped.trung_pham = (mapped.trung_pham ?? 0) + unmapped;
  }
  return ITEM_QUALITY_ORDER.map((q) => ({ quality: q, qty: mapped[q] ?? 0 })).filter(
    (x) => x.qty > 0
  );
}

export function consumePillQuality(
  player: PlayerState,
  itemId: string,
  preferred?: ItemQuality
): { player: PlayerState; quality: ItemQuality } {
  const breakdown = getPillQualityBreakdown(player, itemId);
  if (breakdown.length === 0) {
    return { player, quality: 'trung_pham' };
  }
  let chosen: ItemQuality = breakdown[breakdown.length - 1].quality;
  if (preferred && breakdown.some((b) => b.quality === preferred)) {
    chosen = preferred;
  }
  const currentMap = { ...(player.pillQualityMap ?? {}) };
  const entry: Partial<Record<ItemQuality, number>> = { ...(currentMap[itemId] ?? {}) };
  if ((entry[chosen] ?? 0) > 0) {
    entry[chosen] = Math.max(0, (entry[chosen] ?? 0) - 1);
    if (entry[chosen] === 0) delete entry[chosen];
  }
  if (Object.keys(entry).length === 0) {
    delete currentMap[itemId];
  } else {
    currentMap[itemId] = entry;
  }
  return {
    player: { ...player, pillQualityMap: currentMap },
    quality: chosen,
  };
}

export function prunePillQualityToInventory(player: PlayerState): PlayerState {
  if (!player.pillQualityMap) return player;
  const nextMap: Record<string, Partial<Record<ItemQuality, number>>> = {};
  for (const [itemId, entry] of Object.entries(player.pillQualityMap)) {
    const invQty = getItemQty(player, itemId);
    if (invQty <= 0 || !entry) continue;
    let remaining = invQty;
    const pruned: Partial<Record<ItemQuality, number>> = {};
    for (let i = ITEM_QUALITY_ORDER.length - 1; i >= 0; i -= 1) {
      const q = ITEM_QUALITY_ORDER[i];
      const count = Math.max(0, Math.floor(entry[q] ?? 0));
      if (count > 0 && remaining > 0) {
        const take = Math.min(count, remaining);
        pruned[q] = take;
        remaining -= take;
      }
    }
    if (Object.keys(pruned).length > 0) {
      nextMap[itemId] = pruned;
    }
  }
  return { ...player, pillQualityMap: nextMap };
}
