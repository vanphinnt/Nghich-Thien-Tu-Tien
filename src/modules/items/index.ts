// ============================================================================
// ITEMS MODULE – PUBLIC API & MANIFEST
// ============================================================================

import type { DomainModuleManifest } from '../contracts';
import {
  canEquipItemInSlot,
  detectHeritageVolumeFromManual,
  isQuestLockedItem,
  isUntradableItem,
} from './predicates';
import {
  MAX_PROVENANCE_ENTRIES_PER_ITEM,
  appendItemProvenance,
  consumeItemProvenance,
  normalizeProvenanceEntry,
} from './provenance';

export {
  MAX_PROVENANCE_ENTRIES_PER_ITEM,
  appendItemProvenance,
  canEquipItemInSlot,
  consumeItemProvenance,
  detectHeritageVolumeFromManual,
  isQuestLockedItem,
  isUntradableItem,
  normalizeProvenanceEntry,
};

export const itemsModuleApi = {
  isQuestLockedItem,
  isUntradableItem,
  canEquipItemInSlot,
  detectHeritageVolumeFromManual,
  appendItemProvenance,
  consumeItemProvenance,
  normalizeProvenanceEntry,
  MAX_PROVENANCE_ENTRIES_PER_ITEM,
} as const;

export const ITEMS_MODULE_MANIFEST: DomainModuleManifest<typeof itemsModuleApi> = {
  id: 'items',
  version: '1.1.0',
  displayName: 'Items, Eligibility & Provenance Module',
  ownership: ['ItemDef', 'PlayerState.itemProvenance'],
  allowedDependencies: [],
  governanceGates: [
    {
      gateId: 'items.commit_provenance',
      description: 'Validates candidate items and attaches provenance before committing to inventory.',
      enforcedBy: 'tiendao_governance',
      domains: ['common', 'items', 'shops', 'rewards'],
    },
  ],
  api: itemsModuleApi,
};
