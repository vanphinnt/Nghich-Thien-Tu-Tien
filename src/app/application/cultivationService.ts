// ============================================================================
// APPLICATION SERVICE – CULTIVATION, BREAKTHROUGH & SECLUSION
// Decouples UI layer from cultivationSystem.ts and simulation.ts cultivation ports.
// ============================================================================

export { getCultivationProgressSummary } from '../../engine/cultivationSystem';
export {
  activateDefianceAction,
  applyTechniqueTalentModAction,
  attemptBreakthrough,
  cancelSeclusionAction,
  chooseFoundationPathAction,
  claimTechniqueMaterialConditionAction,
  fuseTechniqueAction,
  getBreakthroughButtonState,
  isPlayerInSeclusion,
  performCultivation,
  performHealRest,
  resolveHeartDemonAction,
  SECLUSION_LOCK_MSG,
  selectDaoFortuneAction,
  setActiveSecretArtAction,
  startSeclusionAction,
  stepSeclusionAction,
  switchActiveTechnique,
  toggleSecondaryTechniqueAction,
} from '../../engine/simulation';
