// ============================================================================
// PETS MODULE – PUBLIC API & MANIFEST
// ============================================================================

import type { DomainModuleManifest } from '../contracts';
import {
  awardBeastCombatXp,
  careForBeast,
  evolveBeast,
  getActiveExploreBeastBonus,
  getBeastExpRequired,
  getBeastMaxSlots,
  releaseBeast,
} from './beasts';
import {
  getKarmaAlignment,
  getKarmaRelationBiasForAlignment,
  recordKarma,
} from './karma';
import {
  getCombatSpiritSenseEdge,
  getExploreSpiritSenseBonus,
  getSpiritSenseTier,
} from './spiritSense';

export {
  awardBeastCombatXp,
  careForBeast,
  evolveBeast,
  getActiveExploreBeastBonus,
  getBeastExpRequired,
  getBeastMaxSlots,
  getCombatSpiritSenseEdge,
  getExploreSpiritSenseBonus,
  getKarmaAlignment,
  getKarmaRelationBiasForAlignment,
  getSpiritSenseTier,
  recordKarma,
  releaseBeast,
};

export const petsModuleApi = {
  getBeastMaxSlots,
  getBeastExpRequired,
  getActiveExploreBeastBonus,
  awardBeastCombatXp,
  careForBeast,
  evolveBeast,
  releaseBeast,
  getSpiritSenseTier,
  getCombatSpiritSenseEdge,
  getExploreSpiritSenseBonus,
  getKarmaAlignment,
  getKarmaRelationBiasForAlignment,
  recordKarma,
} as const;

export const PETS_MODULE_MANIFEST: DomainModuleManifest<typeof petsModuleApi> = {
  id: 'pets',
  version: '1.0.0',
  displayName: 'Spirit Beasts, Spirit Sense & Karma Module',
  ownership: [
    'PlayerState.beasts',
    'PlayerState.karma',
    'PlayerState.karmaHistory',
    'PlayerState.factionRelations',
  ],
  allowedDependencies: ['inventory', 'crafting', 'sects'],
  governanceGates: [
    {
      gateId: 'pets.item_consumption_safety',
      description: 'Ensures beast care/evolution consumes owned bag items cleanly without duplicating state.',
      enforcedBy: 'tiendao_governance',
      domains: ['items'],
    },
  ],
  api: petsModuleApi,
};
