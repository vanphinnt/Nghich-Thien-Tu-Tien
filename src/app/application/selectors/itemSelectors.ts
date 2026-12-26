// ============================================================================
// UI SELECTORS – ITEMS, EQUIPMENT, CRAFTING & PILLS
// Read-only selector boundary decoupling UI components from internal engines.
// ============================================================================

export {
  getActiveFurnace,
  getForgedSalvageValue,
  getFormationAggregate,
  getPillQualityBreakdown,
  getSkillMpCost,
} from '../../../engine/deepCrafting';

export {
  canEquipItemInSlot,
  checkItemRequirements,
  computeItemStatBreakdown,
  countEquippedCopies,
  getEquipmentInstanceState,
} from '../../../engine/equipmentFoundation';

export { compareEquipmentCandidates } from '../../../engine/equipmentScoring';

export {
  checkSetBonusBreakRisk,
  getItemSetPopupInfo,
  getOwnedEquipmentSetProgress,
} from '../../../engine/equipmentSetEngine';

export {
  SOURCE_TYPE_LABEL,
  buildItemInspectionData,
  formatProvenanceLine,
} from '../../../engine/itemMetadata';

export {
  HERITAGE_VOLUME_LABELS,
  canCastTechnique,
  canEquipTechnique,
  detectHeritageVolumeFromManual,
  getItemEligibilityReason,
  isQuestLockedItem,
} from '../../../engine/items/itemEligibility';

export {
  getEffectiveItemPrice,
  getItemGradeQualityBadge,
  resolveEffectiveGradeAndQuality,
} from '../../../engine/items/itemStats';

export {
  evaluatePillConsumptionPlan,
  validateCombatItemUsage,
} from '../../../engine/items/itemUsage';

export {
  getPillPrimaryGroup,
  isBreakthroughAidPill,
} from '../../../engine/items/pillToxicity';

export {
  countItem,
  getCraftSuccessRate,
  getEffectiveStats,
  getExtendedStats,
} from '../../../engine/simulation';

export {
  getEquipmentGradeUpgradePreview,
  getSalvagePreview,
} from '../../../engine/synthesisEngine';
