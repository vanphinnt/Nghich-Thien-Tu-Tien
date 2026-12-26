// ============================================================================
// APPLICATION SERVICE – ECONOMY, LIVING WORLD, SPECIAL ORGS, CRAFTING & EQUIPMENT
// Decouples UI layer from livingWorld.ts, specialOrganizations.ts,
// synthesisEngine.ts, and simulation.ts economy/inventory/crafting ports.
// ============================================================================

export {
  assignDiscipleTask,
  careDisciple,
  declareFactionWar,
  dismissDisciple,
  ensureLivingWorldState,
  evolveBeast,
  placeAuctionBid,
  releaseBeast,
  settleAuctionNow,
  startAuctionNow,
  upgradePlayerFaction,
} from '../../engine/livingWorld';

export {
  acceptAssassinationContract,
  acceptCaravanMission,
  buySpecialOrgGood,
  executeAssassinationAttempt,
  hireOrgEscortOrHit,
  joinSpecialOrg,
  leaveSpecialOrg,
  openSecretGuildAuction,
  promoteSpecialOrgRank,
  purchaseOrgIntel,
  switchActiveContinentSect,
} from '../../engine/specialOrganizations';

export { upgradeEquippedItemGradeAction } from '../../engine/synthesisEngine';

export {
  appraiseEquippedSlotAction,
  autoEquipAllStrongestFromInventory,
  buyFromInnShopAction,
  buyFromNpc,
  buyItem,
  buySectItem,
  craftRecipe,
  deployFormationWrapperAction,
  dismantleFormationWrapperAction,
  enhanceEquippedSlotAction,
  equipForgedAction,
  equipItemToSlotAction,
  maintainFormationWrapperAction,
  refineEquippedSlotAction,
  repairEquippedSlotAction,
  repairForgedAction,
  salvageForgedAction,
  salvageInventoryItemSimAction,
  selectFurnaceAction,
  sellItem,
  socketStoneAction,
  synthesizeRecipeAction,
  toggleAutoEquipStrongestAction,
  tryAutoEquipItem,
  unequipForgedAction,
  unequipItemFromSlotAction,
  unsocketStoneAction,
  useInventoryItem,
} from '../../engine/simulation';
