// ============================================================================
// THIÊN ĐẠO V1.3 – ENTITY & WORLD GOVERNANCE TYPES
// Unified entity identity, 4-layer Boss contracts, NPC/Faction/Location/Event/Quest
// governance candidates. Zero runtime/data imports.
// ============================================================================

export type GovernedEntityKind =
  | 'npc'
  | 'boss_def'
  | 'boss_spawn'
  | 'boss_battle'
  | 'boss_defeat_record'
  | 'sect'
  | 'faction'
  | 'non_sect_org'
  | 'location'
  | 'world_event'
  | 'quest';

export type FactionClassification =
  | 'sect'
  | 'faction'
  | 'merchant_guild'
  | 'intel_org'
  | 'special_org'
  | 'city'
  | 'clan';

export interface EntityIdentityRecord {
  kind: GovernedEntityKind;
  entityId: string;
  definitionId?: string;
  instanceId?: string;
  scope?: string;
}

export interface Boss4LayerCandidate {
  entityType: 'boss_4layer';
  bossId: string;
  enemyId?: string;
  operation?: 'spawn' | 'start_combat' | 'settle_battle' | 'respawn' | 'audit';
  definition?: {
    id: string;
    name: string;
    realmIndex?: number;
    validLocationIds?: string[];
  };
  spawnInstance?: {
    bossId: string;
    currentLocationId?: string;
    alive?: boolean;
    inCombat?: boolean;
    cycleIndex?: number;
    defeatedCount?: number;
    arrivedDay?: number;
    departDay?: number;
    respawnDay?: number;
  };
  battleInstance?: {
    enemyId?: string;
    spawnCycleIndex?: number;
    spawnKey?: string;
    finished?: boolean;
    finalized?: boolean;
    result?: string;
    turn?: number;
    hitSeq?: number;
  };
  defeatRecord?: {
    claimKey?: string;
    claimedKeys?: ReadonlySet<string> | string[];
    defeatedCount?: number;
    lastDefeatedDay?: number;
  };
}

export interface FactionSectCandidate {
  entityType: 'faction_or_sect';
  id: string;
  name: string;
  kind: FactionClassification;
  isNonSectFaction?: boolean;
  sectTier?: string;
  continentId?: string;
  locationId?: string;
  leaderNpcId?: string;
  leaderName?: string;
  leaderRealm?: number;
  level?: number;
  resources?: number;
  manpower?: number;
  power?: number;
  territories?: string[];
  diplomacy?: Record<string, string>;
  destroyed?: boolean;
  operation?: 'audit' | 'join' | 'promote' | 'war_declare' | 'territory_change' | 'destroy';
}

export interface LocationTopologyCandidate {
  entityType: 'world_location';
  id: string;
  name: string;
  continentId?: string;
  regionId?: string;
  dangerLevel: number;
  recommendedRealm?: number;
  unlockMinRealm?: number;
  x?: number;
  y?: number;
  connectedLocationIds?: string[];
  hasTeleportArray?: boolean;
  isForbiddenZone?: boolean;
}

export interface WorldEventCandidate {
  entityType: 'world_event';
  id: string;
  eventId?: string;
  choiceId?: string;
  title?: string;
  status?: 'active' | 'resolved' | 'expired';
  startDay?: number;
  expiryDay?: number;
  locationId?: string;
  affectedNpcIds?: string[];
  affectedFactionIds?: string[];
  processed?: boolean;
  alreadyClaimed?: boolean;
  operation?: 'audit' | 'trigger' | 'resolve_choice' | 'expire';
}

export interface QuestEntityCandidate {
  entityType: 'quest_entity';
  questId: string;
  status?: 'locked' | 'active' | 'completed' | 'claimed' | 'failed' | 'missed';
  nextStatus?: 'locked' | 'active' | 'completed' | 'claimed' | 'failed' | 'missed';
  progress?: number;
  targetCount?: number;
  minRealm?: number;
  maxRealm?: number;
  playerRealmIndex?: number;
  acceptedDay?: number;
  deadlineDay?: number;
  claimedDay?: number;
  worldDay?: number;
  repeatable?: boolean;
  dailyReset?: boolean;
  claimTxId?: string;
  alreadyClaimed?: boolean;
  targetNpcId?: string;
  targetLocationId?: string;
  targetEnemyId?: string;
  factionId?: string;
  operation?: 'audit' | 'accept' | 'progress' | 'complete' | 'claim' | 'expire';
}

export interface DeceTransitionCandidate {
  entityType: 'dece_transition';
  componentType: string;
  entityId: string;
  fromVersion: string;
  toVersion: string;
  attemptedFieldUpdates?: Array<{
    fieldPath: string;
    source: string;
    existingAuthority?: string;
    fabricated?: boolean;
  }>;
  quarantined?: boolean;
  assetDeleted?: boolean;
}
