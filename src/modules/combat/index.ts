// ============================================================================
// COMBAT MODULE – PUBLIC API & MANIFEST
// Exposes canonical combatCore rules without duplicating battle math.
// ============================================================================

import {
  advanceTribulationWave,
  applyStatusEffect,
  buildInitialEnemyUnits,
  cleanseStatusEffects,
  computeCombatDerivedStats,
  computeElementInteraction,
  computeSingleElementPair,
  decrementCooldownMap,
  evaluateEnemyAiSkill,
  getSkillElements,
  getSkillLockReason,
  hasAnyAliveEnemy,
  isSkillPhysical,
  processTurnStartStatuses,
  reconcilePrimaryEnemyUnit,
  resolveDefenseAndDamage,
  sanitizeStatusLabel,
  selectAliveEnemyTarget,
  syncPrimaryEnemyFieldsFromUnits,
  updateBossPhase,
} from '../../engine/combatCore';
import type { DomainModuleManifest } from '../contracts';

export {
  advanceTribulationWave,
  applyStatusEffect,
  buildInitialEnemyUnits,
  cleanseStatusEffects,
  computeCombatDerivedStats,
  computeElementInteraction,
  computeSingleElementPair,
  decrementCooldownMap,
  evaluateEnemyAiSkill,
  getSkillElements,
  getSkillLockReason,
  hasAnyAliveEnemy,
  isSkillPhysical,
  processTurnStartStatuses,
  reconcilePrimaryEnemyUnit,
  resolveDefenseAndDamage,
  sanitizeStatusLabel,
  selectAliveEnemyTarget,
  syncPrimaryEnemyFieldsFromUnits,
  updateBossPhase,
};

export const combatModuleApi = {
  isSkillPhysical,
  getSkillElements,
  computeCombatDerivedStats,
  computeSingleElementPair,
  computeElementInteraction,
  applyStatusEffect,
  cleanseStatusEffects,
  processTurnStartStatuses,
  resolveDefenseAndDamage,
  getSkillLockReason,
  buildInitialEnemyUnits,
  reconcilePrimaryEnemyUnit,
  hasAnyAliveEnemy,
  selectAliveEnemyTarget,
  syncPrimaryEnemyFieldsFromUnits,
  updateBossPhase,
  advanceTribulationWave,
  evaluateEnemyAiSkill,
  decrementCooldownMap,
  sanitizeStatusLabel,
} as const;

export const COMBAT_MODULE_MANIFEST: DomainModuleManifest<typeof combatModuleApi> = {
  id: 'combat',
  version: '1.0.0',
  displayName: 'Combat Rules, Elements & AI Module',
  ownership: ['CombatState'],
  allowedDependencies: ['boss', 'equipment'],
  governanceGates: [
    {
      gateId: 'combat.settlement_authority',
      description: 'Defers post-combat rewards and boss defeat mutation to Thiên Đạo approval.',
      enforcedBy: 'tiendao_governance',
      domains: ['rewards', 'entities'],
    },
  ],
  api: combatModuleApi,
};
