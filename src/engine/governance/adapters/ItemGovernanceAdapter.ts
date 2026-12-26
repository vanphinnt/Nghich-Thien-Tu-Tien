// ============================================================================
// THIÊN ĐẠO V1.0 – ITEM & EQUIPMENT GOVERNANCE ADAPTER
// Thin domain facade delegating all decisions to GovernanceService.
// ============================================================================

import type {
  EquipSlot,
  EquipmentInstanceState,
  ItemDef,
} from '../../../types/game';
import type { ItemGrade } from '../../../types/item';
import type { GovernanceService } from '../core/GovernanceService';
import type { GovernanceContext, GovernanceResult } from '../types';

export function validateItemDefinition(
  service: GovernanceService,
  item: ItemDef,
  opts?: { seenItemIds?: Set<string>; worldDay?: number }
): GovernanceResult {
  return service.validateDefinition(item, {
    entityType: 'item',
    entityId: item?.id,
    targetType: 'definition',
    domains: ['common', 'items'],
    worldDay: opts?.worldDay,
    metadata: opts?.seenItemIds ? { seenItemIds: opts.seenItemIds } : undefined,
  });
}

export function evaluateItemCandidate(
  service: GovernanceService,
  item: ItemDef,
  context: GovernanceContext
): GovernanceResult {
  return service.evaluateCandidate(item, {
    ...context,
    entityType: context.entityType ?? 'item',
    entityId: context.entityId ?? item?.id,
    targetType: 'candidate',
    domains: context.domains ?? ['common', 'items'],
  });
}

export function validateEquipmentSlotAndInstance(
  service: GovernanceService,
  item: ItemDef,
  slot: EquipSlot,
  instance?: EquipmentInstanceState,
  context?: GovernanceContext
): GovernanceResult {
  return service.evaluateCandidate(
    { item, slot, instance },
    {
      ...context,
      entityType: 'equipment_slot',
      entityId: item?.id,
      targetType: 'instance',
      domains: ['equipment', 'items'],
      metadata: {
        ...(context?.metadata ?? {}),
        hasProvenance: Boolean(context?.sourceType || context?.metadata?.hasProvenance),
      },
    }
  );
}

export function validateDualRingIsolation(
  service: GovernanceService,
  params: {
    ringLeftItemId?: string;
    ringRightItemId?: string;
    ringLeftState?: EquipmentInstanceState;
    ringRightState?: EquipmentInstanceState;
  },
  context?: GovernanceContext
): GovernanceResult {
  return service.auditEntity(params, {
    ...context,
    entityType: 'dual_ring',
    entityId: params.ringLeftItemId ?? params.ringRightItemId,
    targetType: 'instance',
    domains: ['equipment'],
  });
}

export function authorizeEquipmentGradeUpgrade(
  service: GovernanceService,
  params: {
    itemId: string;
    fromGrade: ItemGrade;
    toGrade: ItemGrade;
    before: EquipmentInstanceState;
    after: EquipmentInstanceState;
  },
  context: GovernanceContext
): GovernanceResult {
  return service.authorizeTransition(params, {
    ...context,
    operation: 'equipment_upgrade',
    entityType: 'equipment_upgrade',
    entityId: params.itemId,
    targetType: 'transition',
    domains: ['equipment'],
  });
}
