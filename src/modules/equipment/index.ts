// ============================================================================
// EQUIPMENT MODULE – PUBLIC API & MANIFEST
// ============================================================================

import type { DomainModuleManifest } from '../contracts';
import {
  addExtendedStats,
  clampExtendedStats,
  createEmptyExtendedStats,
  ensurePhase5Defaults,
  getEquipmentInstanceState,
} from './stats';

export {
  addExtendedStats,
  clampExtendedStats,
  createEmptyExtendedStats,
  ensurePhase5Defaults,
  getEquipmentInstanceState,
};

export const equipmentModuleApi = {
  createEmptyExtendedStats,
  addExtendedStats,
  clampExtendedStats,
  ensurePhase5Defaults,
  getEquipmentInstanceState,
} as const;

export const EQUIPMENT_MODULE_MANIFEST: DomainModuleManifest<typeof equipmentModuleApi> = {
  id: 'equipment',
  version: '1.0.0',
  displayName: 'Equipment Slots & Instance Stats Module',
  ownership: [
    'PlayerState.equipped',
    'PlayerState.equipmentState',
    'PlayerState.secondaryTechniqueIds',
    'PlayerState.activeSecretArtId',
  ],
  allowedDependencies: ['items', 'inventory', 'crafting'],
  governanceGates: [
    {
      gateId: 'equipment.slot_and_grade_rules',
      description: 'Validates slot compatibility, enhance/refine caps, and grade upgrades.',
      enforcedBy: 'tiendao_governance',
      domains: ['equipment', 'economy'],
    },
  ],
  api: equipmentModuleApi,
};
