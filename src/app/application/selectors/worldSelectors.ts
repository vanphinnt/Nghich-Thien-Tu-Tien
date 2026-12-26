// ============================================================================
// UI SELECTORS – WORLD, MAP, CAVE, REALMS, INNS, FACTIONS & NARRATIVE
// Read-only selector boundary decoupling UI components from internal engines.
// ============================================================================

export {
  computeCaveEffectiveStats,
  createDefaultCaveAbode,
  createDefaultSeclusion,
  getActiveGardenPlotCount,
  getBuildingUpgradeCost,
} from '../../../engine/caveAbode';

export {
  buildGenealogyTree,
  type GenealogyTreeNode,
} from '../../../engine/deepLivingWorld';

export {
  INN_RUMOR_COST,
  INN_RUMOR_LABEL,
  getInnAtLocation,
  isRumorExpired,
} from '../../../engine/innEngine';

export {
  DISCIPLE_GUIDE_COOLDOWN_DAYS,
  WAR_MEDIATE_COOLDOWN_DAYS,
  WAR_MEDIATE_COST,
  createInitialFactions,
  getBeastEffectiveStats,
  getBeastExpRequired,
  getBeastMaxSlots,
  getCombatSpiritSenseEdge,
  getDiscipleTaskMeta,
  getExploreSpiritSenseBonus,
  getKarmaAlignment,
  getPlayerReservedAuctionStones,
  getSpiritSenseTier,
} from '../../../engine/livingWorld';

export {
  checkDialogueCondition,
  evaluateEndings,
  getEligibleDialoguesForNpc,
  getNpcRelationshipDimensions,
  rollNarrativeOrigin,
} from '../../../engine/narrativeEngine';

export {
  compareTravelModes,
  getJourneyProgressLabel,
} from '../../../engine/pathfinding';

export {
  createInitialExplorationState,
  createInitialRuinProgress,
  getLocationSecretNodes,
  getSecretRealmEntry,
  getStage12EntryAssessment,
  isSecretRealmDiscovered,
  type LocationInspectMode,
} from '../../../engine/realmsRuins';

export {
  canJoinSect,
  createInitialGame,
  formatDate,
  formatFullNumericDate,
  getLeaveSectPreview,
  getRelationLabel,
  type CreateCharacterInput,
} from '../../../engine/simulation';

export {
  ensureSpecialOrgWorldState,
  getContinentSectMemberships,
  getIntelEffectivePrice,
} from '../../../engine/specialOrganizations';

export {
  canTravelToLocation,
  getBossAvailability,
  getLocationAccessProfile,
  getLocationRequiredRealm,
  getLocationUnlockReason,
} from '../../../engine/worldExpansion';

export {
  IMPORTANCE_LABEL,
  WORLD_EVENT_KIND_LABEL,
  WORLD_HISTORY_CATEGORIES,
  classifyWorldHistoryCategory,
  filterWorldHistoryEvents,
  getOfflineActivitySummary,
  getWorldEventImportance,
  resolveEventContinentId,
  resolveHistoryEntityTargets,
  type WorldHistoryCategory,
} from '../../../engine/worldHistory';
