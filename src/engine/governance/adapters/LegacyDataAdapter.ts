// ============================================================================
// THIÊN ĐẠO V1.0 – LEGACY DATA ADAPTER (SAVE SCHEMA V5 COMPATIBILITY)
// Guarantees backward compatibility:
//   - Distinguishes legacy_ownership vs new_generation vs new_supply
//   - Never deletes, clones, or mutates player assets
//   - Tags pre-governance save v5 assets with read-only provenance records
//   - Never auto-admits legacy/non-compliant items into new shop supply
// ============================================================================

import { ITEM_MAP, TECHNIQUE_MAP } from '../../../data/gameData';
import type { EquipSlot, EquipmentInstanceState, ItemDef, PlayerState } from '../../../types/game';
import type { GovernanceService } from '../core/GovernanceService';
import type { GovernanceResult, GovernanceViolation } from '../types';

export type OwnershipClassification =
  | 'legacy_ownership'
  | 'new_generation'
  | 'new_supply';

export interface LegacyAssetAuditReport {
  classification: OwnershipClassification;
  totalChecked: number;
  preservedCount: number;
  warnings: GovernanceViolation[];
  results: GovernanceResult[];
}

export function classifyOwnership(opts: {
  sourceType?: string;
  isLegacyAsset?: boolean;
  isShopSupply?: boolean;
}): OwnershipClassification {
  if (opts.isLegacyAsset || opts.sourceType === 'legacy_save_v5') {
    return 'legacy_ownership';
  }
  if (opts.isShopSupply || opts.sourceType === 'ordinary_shop' || opts.sourceType === 'city_shop' || opts.sourceType === 'sect_treasury') {
    return 'new_supply';
  }
  return 'new_generation';
}

export function canEnterNewSupply(classification: OwnershipClassification): boolean {
  return classification === 'new_supply';
}

/**
 * Audits a v5 PlayerState's existing inventory, equipped gear, dual-ring state,
 * and learned techniques in read-only mode. Tags missing provenance out-of-band
 * in ProvenanceService as `legacy_ownership` without touching the PlayerState.
 */
export function auditLegacyPlayerAssets(
  service: GovernanceService,
  player: PlayerState,
  worldDay?: number
): LegacyAssetAuditReport {
  const warnings: GovernanceViolation[] = [];
  const results: GovernanceResult[] = [];
  let totalChecked = 0;
  let preservedCount = 0;

  // 1. Inventory items (read-only)
  for (const inv of player.inventory ?? []) {
    totalChecked += 1;
    const def: ItemDef | undefined = ITEM_MAP[inv.itemId];
    if (!def) {
      warnings.push({
        ruleId: 'legacy.unknown_item_id',
        severity: 'warning',
        entityType: 'legacy_asset',
        entityId: inv.itemId,
        fieldPath: 'player.inventory',
        actual: inv.itemId,
        expected: 'existing ItemDef id',
        message: `Vật phẩm legacy "${inv.itemId}" trong túi đồ không còn trong danh mục hiện tại (bảo toàn read-only, không xóa).`,
        kind: 'balance',
        precedence: 'presentation_warning',
        violationAction: 'warn',
      });
      continue;
    }

    if (!service.provenance.has(inv.itemId, 'player_inventory')) {
      service.provenance.markLegacyOwnership(inv.itemId, {
        instanceKey: 'player_inventory',
        worldDay,
        note: `Preserved from save v5 inventory (qty=${inv.qty})`,
      });
    }

    const res = service.auditEntity(def, {
      entityType: 'item',
      entityId: def.id,
      targetType: 'legacy_asset',
      domains: ['items'],
      isLegacyAsset: true,
      sourceType: 'legacy_save_v5',
      sourceId: player.name,
      worldDay,
      metadata: { hasProvenance: true },
    });
    results.push(res);
    warnings.push(...res.warnings);
    preservedCount += 1;
  }

  // 2. Equipped slots & instance states (read-only)
  const equippedEntries = Object.entries(player.equipped ?? {}) as Array<[EquipSlot, string | undefined]>;
  const states = (player.equipmentStates ?? {}) as Partial<Record<EquipSlot, EquipmentInstanceState>>;
  for (const [slot, itemId] of equippedEntries) {
    if (!itemId) continue;
    totalChecked += 1;
    const def = ITEM_MAP[itemId];
    if (!def) {
      warnings.push({
        ruleId: 'legacy.unknown_equipped_id',
        severity: 'warning',
        entityType: 'legacy_asset',
        entityId: itemId,
        fieldPath: `player.equipped.${slot}`,
        actual: itemId,
        expected: 'existing ItemDef id',
        message: `Trang bị legacy "${itemId}" ở ô "${slot}" không còn trong danh mục (bảo toàn read-only).`,
        kind: 'balance',
        precedence: 'presentation_warning',
        violationAction: 'warn',
      });
      continue;
    }

    const inst = states[slot];
    if (!service.provenance.has(itemId, `equipped_${slot}`)) {
      service.provenance.markLegacyOwnership(itemId, {
        instanceKey: `equipped_${slot}`,
        worldDay,
        note: `Preserved from save v5 equipped slot ${slot}`,
      });
    }

    const res = service.auditEntity(
      { item: def, slot, instance: inst },
      {
        entityType: 'equipment_slot',
        entityId: itemId,
        targetType: 'legacy_asset',
        domains: ['equipment', 'items'],
        isLegacyAsset: true,
        sourceType: 'legacy_save_v5',
        sourceId: player.name,
        worldDay,
        metadata: { hasProvenance: true },
      }
    );
    results.push(res);
    warnings.push(...res.warnings);
    // Keep non-blocking warnings even if a legacy asset deviates from new rules
    for (const v of res.violations) {
      warnings.push({
        ...v,
        severity: 'warning',
        violationAction: 'warn',
        message: `[Legacy v5 bảo toàn] ${v.message}`,
      });
    }
    preservedCount += 1;
  }

  // 3. Dual-ring reference isolation check
  const ringLeftId = player.equipped?.ring_left;
  const ringRightId = player.equipped?.ring_right;
  if (ringLeftId && ringRightId && ringLeftId === ringRightId) {
    totalChecked += 1;
    const res = service.auditEntity(
      {
        ringLeftItemId: ringLeftId,
        ringRightItemId: ringRightId,
        ringLeftState: states.ring_left,
        ringRightState: states.ring_right,
      },
      {
        entityType: 'dual_ring',
        entityId: ringLeftId,
        targetType: 'legacy_asset',
        domains: ['equipment'],
        isLegacyAsset: true,
        sourceType: 'legacy_save_v5',
        sourceId: player.name,
        worldDay,
      }
    );
    results.push(res);
    warnings.push(...res.warnings);
    for (const v of res.violations) {
      warnings.push({
        ...v,
        severity: 'warning',
        violationAction: 'warn',
        message: `[Legacy v5 bảo toàn] ${v.message}`,
      });
    }
    preservedCount += 1;
  }

  // 4. Known techniques (read-only)
  for (const techId of player.knownTechniqueIds ?? []) {
    totalChecked += 1;
    const tech = TECHNIQUE_MAP[techId];
    if (!tech) {
      warnings.push({
        ruleId: 'legacy.unknown_technique_id',
        severity: 'warning',
        entityType: 'legacy_asset',
        entityId: techId,
        fieldPath: 'player.knownTechniqueIds',
        actual: techId,
        expected: 'existing TechniqueDef id',
        message: `Công pháp legacy "${techId}" không còn trong danh mục (bảo toàn read-only).`,
        kind: 'balance',
        precedence: 'presentation_warning',
        violationAction: 'warn',
      });
      continue;
    }

    if (!service.provenance.has(techId, 'known_technique')) {
      service.provenance.markLegacyOwnership(techId, {
        instanceKey: 'known_technique',
        worldDay,
        note: 'Preserved from save v5 knownTechniqueIds',
      });
    }
    preservedCount += 1;
  }

  return {
    classification: 'legacy_ownership',
    totalChecked,
    preservedCount,
    warnings,
    results,
  };
}
