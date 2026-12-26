// ============================================================================
// THIÊN ĐẠO V1.0 – EQUIPMENT RULES
// Reuses canEquipItemInSlot, ENHANCE_MAX_LEVEL, REFINE_MAX_LEVEL, and
// CANONICAL_GRADE_CHAIN / getNextGradeStep.
// ============================================================================

import {
  ENHANCE_MAX_LEVEL,
  EQUIP_SLOT_ORDER,
  REFINE_MAX_LEVEL,
} from '../../../../data/equipmentData';
import { getNextGradeStep } from '../../../../data/stage13/equipmentGradeUpgrade';
import { canEquipItemInSlot } from '../../../../modules/items/predicates';
import type { EquipSlot, EquipmentInstanceState, ItemDef } from '../../../../types/game';
import type { ItemGrade } from '../../../../types/item';
import type { GovernanceRule, GovernanceViolation } from '../../types';

const VALID_SLOTS = new Set<string>(EQUIP_SLOT_ORDER);

export interface EquipmentSlotCandidate {
  item: ItemDef;
  slot: EquipSlot;
  instance?: EquipmentInstanceState;
}

export interface DualRingComparisonCandidate {
  ringLeftItemId?: string;
  ringRightItemId?: string;
  ringLeftState?: EquipmentInstanceState;
  ringRightState?: EquipmentInstanceState;
}

export interface EquipmentUpgradeTransitionPayload {
  itemId: string;
  fromGrade: ItemGrade;
  toGrade: ItemGrade;
  before: EquipmentInstanceState;
  after: EquipmentInstanceState;
}

export const equipmentSlotCompatibilityRule: GovernanceRule = {
  id: 'equipment.slot_compatibility',
  version: '1.0.0',
  domain: 'equipment',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 10,
  appliesTo: ['equipment_slot', 'candidate', 'transition'],
  description: 'Trang bị phải lắp đúng slot hợp lệ (hỗ trợ hoán đổi nhẫn kép ring_left / ring_right).',
  enabled: true,
  remediation: 'Trang bị vật phẩm vào đúng ô tương thích theo canEquipItemInSlot.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const cand = entity as Partial<EquipmentSlotCandidate>;
    if (!cand.item || !cand.slot) return [];

    if (!VALID_SLOTS.has(cand.slot) || !canEquipItemInSlot(cand.item, cand.slot)) {
      return [
        {
          ruleId: 'equipment.slot_compatibility',
          severity: 'critical',
          entityType: 'equipment_slot',
          entityId: cand.item.id,
          fieldPath: 'slot',
          actual: cand.slot,
          expected: cand.item.equipSlot,
          message: `Trang bị "${cand.item.id}" (${cand.item.name}) không thể lắp vào ô "${cand.slot}".`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const equipmentInstanceIntegrityRule: GovernanceRule = {
  id: 'equipment.instance_integrity',
  version: '1.0.0',
  domain: 'equipment',
  severity: 'major',
  kind: 'validity',
  precedence: 'progression',
  priority: 20,
  appliesTo: ['equipment_slot', 'item_instance', 'instance'],
  description: 'Giới hạn cường hóa (0..ENHANCE_MAX_LEVEL), tinh luyện (0..REFINE_MAX_LEVEL), và độ bền hợp lệ trên instance.',
  enabled: true,
  remediation: 'Giới hạn lại thông số enhance/refine/durability của instance trang bị.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const env = entity as { item?: ItemDef; instance?: EquipmentInstanceState };
    const inst = env.instance;
    if (!inst) return [];

    const out: GovernanceViolation[] = [];
    if (inst.enhanceLevel < 0 || inst.enhanceLevel > ENHANCE_MAX_LEVEL) {
      out.push({
        ruleId: 'equipment.instance_integrity',
        severity: 'major',
        entityType: 'item_instance',
        entityId: env.item?.id,
        fieldPath: 'enhanceLevel',
        actual: inst.enhanceLevel,
        expected: `0..${ENHANCE_MAX_LEVEL}`,
        message: `Cấp cường hóa ${inst.enhanceLevel} vượt giới hạn 0..${ENHANCE_MAX_LEVEL}.`,
        violationAction: 'block',
      });
    }
    if (inst.refineLevel < 0 || inst.refineLevel > REFINE_MAX_LEVEL) {
      out.push({
        ruleId: 'equipment.instance_integrity',
        severity: 'major',
        entityType: 'item_instance',
        entityId: env.item?.id,
        fieldPath: 'refineLevel',
        actual: inst.refineLevel,
        expected: `0..${REFINE_MAX_LEVEL}`,
        message: `Cấp tinh luyện ${inst.refineLevel} vượt giới hạn 0..${REFINE_MAX_LEVEL}.`,
        violationAction: 'block',
      });
    }
    if (inst.maxDurability <= 0 || inst.durability < 0 || inst.durability > inst.maxDurability) {
      out.push({
        ruleId: 'equipment.instance_integrity',
        severity: 'major',
        entityType: 'item_instance',
        entityId: env.item?.id,
        fieldPath: 'durability',
        actual: { durability: inst.durability, maxDurability: inst.maxDurability },
        expected: '0 <= durability <= maxDurability (> 0)',
        message: `Độ bền instance không hợp lệ (${inst.durability}/${inst.maxDurability}).`,
        violationAction: 'block',
      });
    }
    return out;
  },
};

export const equipmentDualRingIsolationRule: GovernanceRule = {
  id: 'equipment.dual_ring_isolation',
  version: '1.0.0',
  domain: 'equipment',
  severity: 'major',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 25,
  appliesTo: ['dual_ring', 'instance'],
  description: 'Hai nhẫn cùng ID ở ring_left và ring_right phải dùng 2 object instance độc lập, không chia sẻ tham chiếu.',
  enabled: true,
  remediation: 'Clone EquipmentInstanceState riêng cho ring_left và ring_right.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const cand = entity as DualRingComparisonCandidate;
    if (!cand.ringLeftItemId || !cand.ringRightItemId) return [];
    if (cand.ringLeftItemId !== cand.ringRightItemId) return [];
    if (cand.ringLeftState && cand.ringRightState && cand.ringLeftState === cand.ringRightState) {
      return [
        {
          ruleId: 'equipment.dual_ring_isolation',
          severity: 'major',
          entityType: 'dual_ring',
          entityId: cand.ringLeftItemId,
          fieldPath: 'equipmentStates.ring_left === ring_right',
          actual: 'shared object reference',
          expected: 'distinct cloned instances',
          message: `Hai nhẫn giống ID "${cand.ringLeftItemId}" đang chia sẻ cùng object EquipmentInstanceState.`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const equipmentUpgradePreservationRule: GovernanceRule = {
  id: 'equipment.upgrade_preservation',
  version: '1.0.0',
  domain: 'equipment',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 15,
  appliesTo: ['equipment_upgrade', 'transition'],
  description: 'Nâng phẩm trang bị phải tuần tự từng bậc và bảo toàn enhanceLevel, refineLevel, socketedStoneId, hiddenAffixIds.',
  enabled: true,
  remediation: 'Dùng upgradeEquippedItemGradeAction để nâng phẩm từng bậc và giữ nguyên trạng thái khảm/ẩn.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const p = entity as Partial<EquipmentUpgradeTransitionPayload>;
    if (!p.fromGrade || !p.toGrade || !p.before || !p.after) return [];

    const out: GovernanceViolation[] = [];
    const expectedNext = getNextGradeStep(p.fromGrade);
    if (p.toGrade !== expectedNext) {
      out.push({
        ruleId: 'equipment.upgrade_preservation',
        severity: 'critical',
        entityType: 'equipment_upgrade',
        entityId: p.itemId,
        fieldPath: 'toGrade',
        actual: p.toGrade,
        expected: expectedNext,
        message: `Nâng phẩm "${p.itemId}" sai thứ tự: ${p.fromGrade} -> ${p.toGrade} (kỳ vọng ${String(expectedNext)}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    if (p.after.enhanceLevel !== p.before.enhanceLevel) {
      out.push({
        ruleId: 'equipment.upgrade_preservation',
        severity: 'critical',
        entityType: 'equipment_upgrade',
        entityId: p.itemId,
        fieldPath: 'after.enhanceLevel',
        actual: p.after.enhanceLevel,
        expected: p.before.enhanceLevel,
        message: `Nâng phẩm "${p.itemId}" làm mất cấp cường hóa (${p.before.enhanceLevel} -> ${p.after.enhanceLevel}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    if (p.after.refineLevel !== p.before.refineLevel) {
      out.push({
        ruleId: 'equipment.upgrade_preservation',
        severity: 'critical',
        entityType: 'equipment_upgrade',
        entityId: p.itemId,
        fieldPath: 'after.refineLevel',
        actual: p.after.refineLevel,
        expected: p.before.refineLevel,
        message: `Nâng phẩm "${p.itemId}" làm mất cấp tinh luyện (${p.before.refineLevel} -> ${p.after.refineLevel}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    if ((p.after.socketedStoneId ?? null) !== (p.before.socketedStoneId ?? null)) {
      out.push({
        ruleId: 'equipment.upgrade_preservation',
        severity: 'critical',
        entityType: 'equipment_upgrade',
        entityId: p.itemId,
        fieldPath: 'after.socketedStoneId',
        actual: p.after.socketedStoneId,
        expected: p.before.socketedStoneId,
        message: `Nâng phẩm "${p.itemId}" làm mất bảo thạch khảm nạm.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    const beforeAffixes = [...(p.before.hiddenAffixIds ?? [])].sort().join(',');
    const afterAffixes = [...(p.after.hiddenAffixIds ?? [])].sort().join(',');
    if (beforeAffixes !== afterAffixes) {
      out.push({
        ruleId: 'equipment.upgrade_preservation',
        severity: 'critical',
        entityType: 'equipment_upgrade',
        entityId: p.itemId,
        fieldPath: 'after.hiddenAffixIds',
        actual: p.after.hiddenAffixIds,
        expected: p.before.hiddenAffixIds,
        message: `Nâng phẩm "${p.itemId}" làm mất hoặc thay đổi thuộc tính ẩn.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    return out;
  },
};

export const EQUIPMENT_RULES: GovernanceRule[] = [
  equipmentSlotCompatibilityRule,
  equipmentInstanceIntegrityRule,
  equipmentDualRingIsolationRule,
  equipmentUpgradePreservationRule,
];
