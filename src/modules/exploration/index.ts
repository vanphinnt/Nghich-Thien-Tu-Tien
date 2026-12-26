// ============================================================================
// EXPLORATION MODULE – PUBLIC API & MANIFEST
// ============================================================================

import type { DomainModuleManifest } from '../contracts';
import {
  attemptRuinPuzzle,
  canChallengeRuinGuardian,
  claimRuinInheritance,
  exploreRuinSite,
  handleRuinGuardianWin,
} from './ruins';
import { createInitialRuinProgress, ensureRuinProgress } from './ruinsState';
import {
  appendJournalEntry,
  createInitialExplorationState,
  createInitialWorldExplorationState,
  ensureExplorationState,
  ensureWorldExplorationState,
  getDefaultDiscoveredRealmIds,
  grantExplorationClue,
  isSecretRealmDiscovered,
} from './state';

export {
  appendJournalEntry,
  attemptRuinPuzzle,
  canChallengeRuinGuardian,
  claimRuinInheritance,
  createInitialExplorationState,
  createInitialRuinProgress,
  createInitialWorldExplorationState,
  ensureExplorationState,
  ensureRuinProgress,
  ensureWorldExplorationState,
  exploreRuinSite,
  getDefaultDiscoveredRealmIds,
  grantExplorationClue,
  handleRuinGuardianWin,
  isSecretRealmDiscovered,
};

export const explorationModuleApi = {
  getDefaultDiscoveredRealmIds,
  createInitialExplorationState,
  ensureExplorationState,
  createInitialWorldExplorationState,
  ensureWorldExplorationState,
  isSecretRealmDiscovered,
  grantExplorationClue,
  appendJournalEntry,
  createInitialRuinProgress,
  ensureRuinProgress,
  exploreRuinSite,
  attemptRuinPuzzle,
  canChallengeRuinGuardian,
  handleRuinGuardianWin,
  claimRuinInheritance,
} as const;

export const EXPLORATION_MODULE_MANIFEST: DomainModuleManifest<typeof explorationModuleApi> = {
  id: 'exploration',
  version: '1.0.0',
  displayName: 'Exploration, Clues & Ancient Ruins Module',
  ownership: [
    'PlayerState.exploration',
    'PlayerState.ruinProgress',
    'WorldState.exploration',
  ],
  allowedDependencies: ['inventory', 'crafting'],
  governanceGates: [
    {
      gateId: 'exploration.ruin_inheritance_rewards',
      description: 'Grants discovered items/relics through governed bag mutations.',
      enforcedBy: 'tiendao_governance',
      domains: ['items', 'rewards'],
    },
  ],
  api: explorationModuleApi,
};
