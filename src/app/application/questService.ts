// ============================================================================
// APPLICATION SERVICE – QUESTS & MAIN STORY
// Decouples UI layer from questActionResolver.ts and simulation.ts quest ports.
// ============================================================================

export {
  checkQuestEligibility,
  getQuestCategory,
  getQuestCountsByCategory,
} from '../../engine/questCore';
export { resolveQuestAction } from '../../engine/questActionResolver';
export {
  acceptQuestAction,
  claimQuestReward,
  setTrackedQuestAction,
  toggleMainStoryPausedAction,
  triggerEndingAction,
} from '../../engine/simulation';
