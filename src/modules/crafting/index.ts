// ============================================================================
// CRAFTING MODULE – PUBLIC API & MANIFEST
// ============================================================================

import type { DomainModuleManifest } from '../contracts';
import {
  deployFormationAction,
  deployFormationFromBoardAction,
  dismantleFormationAction,
  getFormationAggregate,
  isPlayerAtCave,
  maintainFormationAction,
  revokeCaveFormations,
  syncLegacyActiveFormation,
  tickDeployedFormations,
} from './formations';
import {
  degradeEquippedForgedDurability,
  equipForgedInstance,
  getActiveFurnace,
  getEquippedForgedInstances,
  getForgedEquipAggregate,
  getForgedSalvageValue,
  getSkillMpCost,
  repairForgedEquipment,
  salvageForgedEquipment,
  selectActiveFurnace,
  unequipForgedSlot,
} from './furnaceAndForged';
import {
  addPillQuality,
  consumePillQuality,
  getPillQualityBreakdown,
  prunePillQualityToInventory,
} from './pillQuality';
import { p4Clamp, p4GetItemQty, p4Log, p4Uid } from './primitives';

export {
  addPillQuality,
  consumePillQuality,
  degradeEquippedForgedDurability,
  deployFormationAction,
  deployFormationFromBoardAction,
  dismantleFormationAction,
  equipForgedInstance,
  getActiveFurnace,
  getEquippedForgedInstances,
  getForgedEquipAggregate,
  getForgedSalvageValue,
  getFormationAggregate,
  getPillQualityBreakdown,
  getSkillMpCost,
  isPlayerAtCave,
  maintainFormationAction,
  p4Clamp,
  p4GetItemQty,
  p4Log,
  p4Uid,
  prunePillQualityToInventory,
  repairForgedEquipment,
  revokeCaveFormations,
  salvageForgedEquipment,
  selectActiveFurnace,
  syncLegacyActiveFormation,
  tickDeployedFormations,
  unequipForgedSlot,
};

export const craftingModuleApi = {
  p4Uid,
  p4Clamp,
  p4Log,
  p4GetItemQty,
  addPillQuality,
  getPillQualityBreakdown,
  consumePillQuality,
  prunePillQualityToInventory,
  getActiveFurnace,
  selectActiveFurnace,
  getEquippedForgedInstances,
  getForgedEquipAggregate,
  equipForgedInstance,
  unequipForgedSlot,
  repairForgedEquipment,
  getSkillMpCost,
  degradeEquippedForgedDurability,
  getForgedSalvageValue,
  salvageForgedEquipment,
  isPlayerAtCave,
  getFormationAggregate,
  revokeCaveFormations,
  syncLegacyActiveFormation,
  deployFormationAction,
  deployFormationFromBoardAction,
  maintainFormationAction,
  dismantleFormationAction,
  tickDeployedFormations,
} as const;

export const CRAFTING_MODULE_MANIFEST: DomainModuleManifest<typeof craftingModuleApi> = {
  id: 'crafting',
  version: '1.2.0',
  displayName: 'Crafting, Formations, Pill Quality, Furnaces & Forged Equipment Module',
  ownership: [
    'PlayerState.forgedEquipments',
    'PlayerState.equippedForged',
    'PlayerState.ownedFurnaceId',
    'PlayerState.deployedFormations',
    'PlayerState.activeFormation',
  ],
  allowedDependencies: ['items', 'inventory'],
  governanceGates: [
    {
      gateId: 'crafting.transaction_integrity',
      description: 'Ensures atomic material consumption and governed item/stone transactions on repair/salvage/formation/craft.',
      enforcedBy: 'tiendao_governance',
      domains: ['economy', 'items', 'rewards'],
    },
  ],
  api: craftingModuleApi,
};
