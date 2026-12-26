// ============================================================================
// THIÊN ĐẠO V1.2 – REWARD GOVERNANCE TYPES
// Complements V1.1 rules/rewards/rewardRules.ts without duplicating rule IDs.
// ============================================================================

export type RewardSourceKind =
  | 'quest'
  | 'story_quest'
  | 'boss_drop'
  | 'roaming_boss'
  | 'event_reward'
  | 'secret_realm'
  | 'ancient_ruin'
  | 'exploration'
  | 'sect_reward'
  | 'achievement'
  | 'special_org'
  | 'combat_drop';

export interface RewardSettlementCandidate {
  entityType: 'reward_settlement';
  sourceType: RewardSourceKind;
  sourceId: string;
  generationReason?: string;
  claimKey?: string;
  claimedKeys?: ReadonlySet<string>;
  playerRealmIndex?: number;
  difficulty?: number | string;
  locationId?: string;
  spiritStones?: number;
  sectContrib?: number;
  reputation?: number;
  exp?: number;
  items?: Array<{ itemId: string; qty: number }>;
  policyVersion?: string;
}

export interface RewardAuditSummary {
  questsChecked: number;
  bossesChecked: number;
  roamingBossesChecked: number;
  passed: number;
  warned: number;
  blocked: number;
  issues: Array<{
    ruleId: string;
    severity: 'warning' | 'major' | 'critical';
    entityId: string;
    message: string;
  }>;
}
