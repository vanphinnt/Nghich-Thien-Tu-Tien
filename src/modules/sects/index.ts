// ============================================================================
// SECTS MODULE – PUBLIC API & MANIFEST
// ============================================================================

import type { DomainModuleManifest } from '../contracts';
import {
  createInitialFactions,
  createInitialLocationResources,
  recomputeFactionPower,
} from './factions';
import { hydrateLivingWorld, registerLivingWorldHydrator } from './hydrationPort';

export {
  createInitialFactions,
  createInitialLocationResources,
  hydrateLivingWorld,
  recomputeFactionPower,
  registerLivingWorldHydrator,
};

export const sectsModuleApi = {
  createInitialLocationResources,
  recomputeFactionPower,
  createInitialFactions,
  hydrateLivingWorld,
  registerLivingWorldHydrator,
} as const;

export const SECTS_MODULE_MANIFEST: DomainModuleManifest<typeof sectsModuleApi> = {
  id: 'sects',
  version: '1.0.0',
  displayName: 'Sects, Factions & Location Resources Module',
  ownership: ['WorldState.factions', 'WorldState.locationResources'],
  allowedDependencies: [],
  governanceGates: [
    {
      gateId: 'faction.lifecycle_integrity',
      description: 'Prevents destroyed factions from recovering territories or power.',
      enforcedBy: 'tiendao_governance',
      domains: ['entities', 'common'],
    },
  ],
  api: sectsModuleApi,
};
