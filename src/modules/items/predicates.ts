// ============================================================================
// ITEMS MODULE – PURE PREDICATES (Leaf contract, zero engine/governance deps)
// Single source of truth consumed by both domain engines and Governance rules.
// ============================================================================

import type { HeritageVolumeKey } from '../../data/stage13/sectHeritageData';
import type { EquipSlot, ItemDef } from '../../types/game';

export function isQuestLockedItem(item: Pick<ItemDef, 'isQuestItem' | 'id'>): boolean {
  return Boolean(item.isQuestItem);
}

export function isUntradableItem(
  item: Pick<ItemDef, 'tradable' | 'sellOnly' | 'isFoundationTreasure'>
): boolean {
  return Boolean(item.sellOnly || item.tradable === false || item.isFoundationTreasure);
}

export function canEquipItemInSlot(item: ItemDef, slot: EquipSlot): boolean {
  if (!item.equipSlot) return false;
  if (item.equipSlot === slot) return true;
  if (
    (item.acceptDualRing || item.equipSlot === 'ring_left' || item.equipSlot === 'ring_right') &&
    (slot === 'ring_left' || slot === 'ring_right')
  ) {
    return true;
  }
  return false;
}

export function detectHeritageVolumeFromManual(
  manualItem: ItemDef | undefined,
  baseTechId: string
): HeritageVolumeKey | null {
  if (!manualItem) return null;
  if (
    manualItem.consumable?.teachTechniqueId &&
    manualItem.consumable.teachTechniqueId !== baseTechId
  ) {
    return null;
  }
  const prefix = `sach_${baseTechId}_`;
  if (!manualItem.id.startsWith(prefix)) return null;
  const suffix = manualItem.id.slice(prefix.length);
  if (suffix === 'ha' || suffix === 'trung' || suffix === 'thuong') return suffix;
  return null;
}
