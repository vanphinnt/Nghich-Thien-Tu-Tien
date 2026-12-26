// ============================================================================
// INVENTORY MODULE – CANONICAL BAG OPERATIONS (Single Owner)
// Owns PlayerState.inventory mutations through Thiên Đạo Governance gate
// and keeps itemProvenance + pillQualityMap strictly synchronized.
// ============================================================================

import { ITEM_MAP } from '../../data/gameData';
import { governPlayerItemCommit } from '../../engine/governance/runtimeHook';
import type { GovernedFlowId } from '../../engine/governance/supply/generationPipeline';
import type { SupplyContext } from '../../engine/governance/supply/supplyContext';
import type { ItemAcquisitionSource, PlayerState } from '../../types/game';
import { getItemQty, prunePillQualityToInventory } from './pillQuality';
import { consumeItemProvenance } from '../items/provenance';

export { getItemQty };

export function addItemToBag(
  player: PlayerState,
  itemId: string,
  qty: number,
  source?: ItemAcquisitionSource,
  supplyContext?: Partial<SupplyContext>,
  flowId?: GovernedFlowId
): PlayerState {
  const safeQty = Math.floor(qty);
  const itemDef = ITEM_MAP[itemId];
  if (safeQty <= 0 || !itemDef) return player;
  const commit = () => {
    const idx = player.inventory.findIndex((x) => x.itemId === itemId);
    return idx >= 0
      ? {
          ...player,
          inventory: player.inventory.map((x, i) => (i === idx ? { ...x, qty: x.qty + safeQty } : x)),
        }
      : { ...player, inventory: [...player.inventory, { itemId, qty: safeQty }] };
  };
  const outcome = governPlayerItemCommit(
    player,
    itemDef,
    safeQty,
    source,
    supplyContext,
    commit,
    flowId ? { flowId } : undefined
  );
  return outcome.state;
}

export function removeItemFromBag(player: PlayerState, itemId: string, qty: number): PlayerState {
  const safeQty = Math.floor(qty);
  if (safeQty <= 0) return player;
  const idx = player.inventory.findIndex((x) => x.itemId === itemId);
  if (idx < 0) return player;
  const nextQty = player.inventory[idx].qty - safeQty;
  const nextInv =
    nextQty <= 0
      ? player.inventory.filter((_, i) => i !== idx)
      : player.inventory.map((x, i) => (i === idx ? { ...x, qty: nextQty } : x));
  const nextPlayer: PlayerState = consumeItemProvenance(
    { ...player, inventory: nextInv },
    itemId,
    safeQty,
    Math.max(0, nextQty)
  );
  return prunePillQualityToInventory(nextPlayer);
}

export function hasItemInBag(player: PlayerState, itemId: string, minQty = 1): boolean {
  return getItemQty(player, itemId) >= Math.max(1, Math.floor(minQty));
}
