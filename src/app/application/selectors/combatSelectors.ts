// ============================================================================
// UI SELECTORS – COMBAT, COMPANIONS, ANIMATION & LOOT
// Read-only selector boundary decoupling UI components from internal engines.
// ============================================================================

export {
  adaptCombatStateTransition,
  getDefaultIdlePose,
  isReducedMotionPreferred,
  loadSavedAnimationSpeed,
  resolveActorPoseForPhase,
  saveAnimationSpeed,
  type AnimationSpeedMode,
  type ChoreographyBeat,
  type ChoreographyPhase,
  type CombatActionHint,
  type FloatingDamageCallout,
} from '../../../engine/combatAnimationDirector';

export { computeElementInteraction, getSkillElements } from '../../../engine/combatCore';

export {
  MAX_CUSTOM_BEAST_SKILLS,
  canSummonBeast,
  getBeastLifecycleStatus,
  getBeastSkillById,
  getSummonMpCost,
} from '../../../engine/companionCombat';

export { getEnemyLootPreview } from '../../../engine/monsterLoot';

export {
  computePlayerCombatPower,
  getCombatDerivedStatsAction,
  getFleeChance,
  getSkillLockReason,
} from '../../../engine/simulation';
