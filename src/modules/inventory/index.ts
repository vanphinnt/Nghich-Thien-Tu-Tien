// ============================================================================
// INVENTORY MODULE – PUBLIC API & MANIFEST
// ============================================================================

import type { DomainModuleManifest } from '../contracts';
import { addItemToBag, getItemQty, hasItemInBag, removeItemFromBag } from './operations';
import {
  addPillQuality,
  consumePillQuality,
  getPillQualityBreakdown,
  prunePillQualityToInventory,
} from './pillQuality';

export {
  addItemToBag,
  addPillQuality,
  consumePillQuality,
  getItemQty,
  getPillQualityBreakdown,
  hasItemInBag,
  prunePillQualityToInventory,
  removeItemFromBag,
};

export const inventoryModuleApi = {
  getItemQty,
  hasItemInBag,
  addItemToBag,
  removeItemFromBag,
  addPillQuality,
  getPillQualityBreakdown,
  consumePillQuality,
  prunePillQualityToInventory,
} as const;

export const INVENTORY_MODULE_MANIFEST: DomainModuleManifest<typeof inventoryModuleApi> = {
  id: 'inventory',
  version: '1.1.0',
  displayName: 'Inventory & Pill Quality Ownership Module',
  ownership: ['PlayerState.inventory', 'PlayerState.pillQualityMap'],
  allowedDependencies: ['items'],
  governanceGates: [
    {
      gateId: 'inventory.governed_item_commit',
      description: 'Routes every bag addition through governPlayerItemCommit before mutation.',
      enforcedBy: 'tiendao_governance',
      domains: ['common', 'items', 'shops', 'rewards'],
    },
  ],
  api: inventoryModuleApi,
};
