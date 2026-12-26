// ============================================================================
// UI SELECTORS – CULTIVATION, TECHNIQUES & BREAKTHROUGH
// Read-only selector boundary decoupling UI components from internal engines.
// ============================================================================

export {
  compareTechniques,
  getActivityRemainingDays,
  getBreakthroughBreakdown,
  getCultivationBonusPctFromGearAndTech,
  getEnlightenmentEffects,
  getTechniqueFullInfo,
} from '../../../engine/cultivationRebalance';

export {
  canActivateDefiance,
  checkFoundationPathBreakthroughReadiness,
  getCultivationProgressSummary,
  getDaoFortuneAggregate,
  getMajorRealmRequirementChecklist,
  getRealmSubStageInfo,
  getRegionalCultivationMultiplier,
  getTribulationWavesForTargetRealm,
  rollDeterministicTalentBundle,
  type CultivationProgressSummary,
} from '../../../engine/cultivationSystem';

export {
  getCastablePerfectedExclusiveSkills,
  isPerfectedTechniqueUnlocked,
} from '../../../engine/perfectedTechniques';

export {
  getBreakthroughButtonState,
  getCultivationRateBreakdown,
  getCultivationRatePerDay,
  getExpRequired,
} from '../../../engine/simulation';

export {
  INHERITANCE_TIER_META,
  TECHNIQUE_KIND_LABEL,
  computeTotalTechniqueCultivationBreakdown,
  getActiveTechniqueMaxRealm,
  getLocationAffinityBreakdown,
  getTechniqueCultivationMultiplier,
  getTechniqueEffectiveElements,
  inferInheritanceTier,
  inferLocationEnvironment,
  inferMaxCultivationRealmIndex,
  inferTechniqueKind,
  inferTechniqueSources,
} from '../../../engine/techniqueAffinity';

export {
  COMPREHENSION_LEVEL_META,
  COMPREHENSION_LEVEL_ORDER,
  getDailyComprehensionBudgetStatus,
  getTechniqueComprehensionStatus,
} from '../../../engine/techniqueComprehension';

export {
  listTechniqueFusionStatuses,
  type TechniqueFusionEligibility,
} from '../../../engine/techniqueFusion';

export { getTribulationMitigation } from '../../../engine/tribulationMind';
