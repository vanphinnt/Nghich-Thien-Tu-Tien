// ============================================================================
// QUESTS MODULE – PUBLIC API & MANIFEST
// Exposes canonical questCore lifecycle without duplicating business logic.
// ============================================================================

import {
  DEFAULT_DAILY_QUEST_LIMIT,
  acceptQuestCore,
  canAcceptQuest,
  canClaimQuestReward,
  canCompleteQuest,
  canProgressQuest,
  canUnlockQuest,
  checkQuestEligibility,
  claimQuestRewardCore,
  createEmptyQuestStats,
  dispatchQuestEvent,
  ensureQuestSystemState,
  evaluateSingleQuestProgress,
  getQuestBaselineCounter,
  getQuestCategory,
  getQuestCountsByCategory,
  getQuestDef,
  isRetroactiveGoal,
  recalculateAllQuestProgress,
  setMainStoryPausedCore,
  setTrackedQuestCore,
  syncAllQuests,
} from '../../engine/questCore';
import type { DomainModuleManifest } from '../contracts';

export {
  DEFAULT_DAILY_QUEST_LIMIT,
  acceptQuestCore,
  canAcceptQuest,
  canClaimQuestReward,
  canCompleteQuest,
  canProgressQuest,
  canUnlockQuest,
  checkQuestEligibility,
  claimQuestRewardCore,
  createEmptyQuestStats,
  dispatchQuestEvent,
  ensureQuestSystemState,
  evaluateSingleQuestProgress,
  getQuestBaselineCounter,
  getQuestCategory,
  getQuestCountsByCategory,
  getQuestDef,
  isRetroactiveGoal,
  recalculateAllQuestProgress,
  setMainStoryPausedCore,
  setTrackedQuestCore,
  syncAllQuests,
};

export const questsModuleApi = {
  DEFAULT_DAILY_QUEST_LIMIT,
  createEmptyQuestStats,
  ensureQuestSystemState,
  getQuestDef,
  getQuestCategory,
  getQuestBaselineCounter,
  isRetroactiveGoal,
  checkQuestEligibility,
  canUnlockQuest,
  canAcceptQuest,
  canProgressQuest,
  canCompleteQuest,
  canClaimQuestReward,
  syncAllQuests,
  evaluateSingleQuestProgress,
  recalculateAllQuestProgress,
  dispatchQuestEvent,
  acceptQuestCore,
  claimQuestRewardCore,
  setTrackedQuestCore,
  setMainStoryPausedCore,
  getQuestCountsByCategory,
} as const;

export const QUESTS_MODULE_MANIFEST: DomainModuleManifest<typeof questsModuleApi> = {
  id: 'quests',
  version: '1.0.0',
  displayName: 'Quests Lifecycle & Reward Claim Module',
  ownership: ['QuestState[]', 'PlayerState.questStats', 'PlayerState.trackedQuestId'],
  allowedDependencies: ['items', 'inventory'],
  governanceGates: [
    {
      gateId: 'quests.reward_claim_idempotency',
      description: 'Validates quest reward claims and prevents duplicate/replay claims via EconomicLedger.',
      enforcedBy: 'tiendao_governance',
      domains: ['rewards', 'economy', 'entities'],
    },
  ],
  api: questsModuleApi,
};
