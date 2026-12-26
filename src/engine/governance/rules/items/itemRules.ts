// ============================================================================
// THIÊN ĐẠO V1.0 – ITEM RULES
// Strictly reuses existing ItemDef, EQUIP_SLOT_ORDER, GRADE_TIER_ORDER,
// resolveItemGradeAndQuality, and inferEquipmentMaxPotentialGrade.
// ============================================================================

import { EQUIP_SLOT_ORDER } from '../../../../data/equipmentData';
import { GRADE_TIER_ORDER } from '../../../../data/tierSystem';
import { resolveItemGradeAndQuality } from '../../../../data/items/itemRegistry';
import { inferEquipmentMaxPotentialGrade } from '../../../../data/stage13/equipmentGradeUpgrade';
import type { EquipmentInstanceState, ItemCategory, ItemDef } from '../../../../types/game';
import type { GovernanceRule, GovernanceViolation } from '../../types';

const VALID_CATEGORIES = new Set<ItemCategory>([
  'dan_duoc',
  'linh_thao',
  'khoang_thach',
  'phap_bao',
  'cong_phap',
  'yeu_dan',
  'phu_luc',
  'di_vat',
  'hat_giong',
  'dan_lo',
  'tran_ban',
  'linh_thu',
]);

const VALID_SLOTS = new Set<string>(EQUIP_SLOT_ORDER);
const VALID_GRADE_TIERS = new Set<string>(GRADE_TIER_ORDER);

function asItem(entity: unknown): ItemDef | null {
  if (!entity || typeof entity !== 'object') return null;
  const obj = entity as Record<string, unknown>;
  if (obj.item && typeof obj.item === 'object') {
    return obj.item as ItemDef;
  }
  return obj as unknown as ItemDef;
}

export const itemUniqueIdRule: GovernanceRule = {
  id: 'item.unique_id',
  version: '1.0.0',
  domain: 'items',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 10,
  appliesTo: ['item', 'definition', 'candidate'],
  description: 'Vật phẩm phải có ID chuỗi không rỗng và không trùng lặp trong danh mục kiểm tra.',
  enabled: true,
  remediation: 'Đặt ID duy nhất, không để trống cho vật phẩm.',
  evaluate(entity, context): GovernanceViolation[] {
    const item = asItem(entity);
    if (!item || typeof item.id !== 'string' || item.id.trim().length === 0) {
      return [
        {
          ruleId: 'item.unique_id',
          severity: 'critical',
          entityType: 'item',
          entityId: context.entityId,
          fieldPath: 'id',
          actual: item?.id,
          expected: 'non-empty string',
          message: 'Vật phẩm thiếu ID hợp lệ.',
          isHardInvariant: true,
          precedence: 'hard_invariant',
          violationAction: 'block',
        },
      ];
    }

    const seenIds = context.metadata?.seenItemIds;
    if (seenIds instanceof Set && seenIds.has(item.id)) {
      return [
        {
          ruleId: 'item.unique_id',
          severity: 'critical',
          entityType: 'item',
          entityId: item.id,
          fieldPath: 'id',
          actual: item.id,
          expected: 'unique item id',
          message: `Phát hiện ID vật phẩm trùng lặp: "${item.id}".`,
          isHardInvariant: true,
          precedence: 'hard_invariant',
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const itemMetadataValidRule: GovernanceRule = {
  id: 'item.metadata_valid',
  version: '1.0.0',
  domain: 'items',
  severity: 'major',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 20,
  appliesTo: ['item', 'definition', 'candidate'],
  description: 'Kiểm tra tên, category, phẩm giai/phẩm chất, giá không âm và equipSlot hợp lệ của ItemDef.',
  enabled: true,
  remediation: 'Cập nhật lại metadata vật phẩm cho đúng schema chuẩn của itemRegistry.',
  evaluate(entity): GovernanceViolation[] {
    const item = asItem(entity);
    if (!item) return [];
    const out: GovernanceViolation[] = [];

    if (typeof item.name !== 'string' || item.name.trim().length === 0) {
      out.push({
        ruleId: 'item.metadata_valid',
        severity: 'critical',
        entityType: 'item',
        entityId: item.id,
        fieldPath: 'name',
        actual: item.name,
        expected: 'non-empty string',
        message: `Vật phẩm "${item.id}" thiếu tên hiển thị.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    if (!VALID_CATEGORIES.has(item.category)) {
      out.push({
        ruleId: 'item.metadata_valid',
        severity: 'critical',
        entityType: 'item',
        entityId: item.id,
        fieldPath: 'category',
        actual: item.category,
        expected: Array.from(VALID_CATEGORIES),
        message: `Vật phẩm "${item.id}" có category không hợp lệ: "${String(item.category)}".`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    if (typeof item.price !== 'number' || !Number.isFinite(item.price) || item.price < 0) {
      out.push({
        ruleId: 'item.metadata_valid',
        severity: 'major',
        entityType: 'item',
        entityId: item.id,
        fieldPath: 'price',
        actual: item.price,
        expected: '>= 0 finite number',
        message: `Vật phẩm "${item.id}" có giá không hợp lệ: ${String(item.price)}.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    if (item.gradeTier !== undefined && !VALID_GRADE_TIERS.has(item.gradeTier)) {
      out.push({
        ruleId: 'item.metadata_valid',
        severity: 'major',
        entityType: 'item',
        entityId: item.id,
        fieldPath: 'gradeTier',
        actual: item.gradeTier,
        expected: Array.from(VALID_GRADE_TIERS),
        message: `Vật phẩm "${item.id}" có gradeTier không hợp lệ: "${String(item.gradeTier)}".`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    if (item.equipSlot !== undefined && !VALID_SLOTS.has(item.equipSlot)) {
      out.push({
        ruleId: 'item.metadata_valid',
        severity: 'critical',
        entityType: 'item',
        entityId: item.id,
        fieldPath: 'equipSlot',
        actual: item.equipSlot,
        expected: EQUIP_SLOT_ORDER,
        message: `Vật phẩm "${item.id}" có equipSlot không hợp lệ: "${String(item.equipSlot)}".`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    const resolved = resolveItemGradeAndQuality(item);
    if (!resolved.grade || !resolved.quality) {
      out.push({
        ruleId: 'item.metadata_valid',
        severity: 'major',
        entityType: 'item',
        entityId: item.id,
        fieldPath: 'grade/quality',
        actual: resolved,
        expected: 'valid canonical grade and quality',
        message: `Không thể phân giải phẩm giai/phẩm chất chuẩn cho vật phẩm "${item.id}".`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    return out;
  },
};

export const itemTemplateInstanceConsistencyRule: GovernanceRule = {
  id: 'item.template_instance_consistency',
  version: '1.0.0',
  domain: 'items',
  severity: 'major',
  kind: 'validity',
  precedence: 'progression',
  priority: 30,
  appliesTo: ['item_instance', 'instance'],
  description: 'Instance trang bị không được mâu thuẫn với template (upgradedGrade <= maxPotentialGrade, độ bền hợp lệ).',
  enabled: true,
  remediation: 'Đồng bộ lại upgradedGrade/durability của instance theo template gốc.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const env = entity as { item?: ItemDef; instance?: EquipmentInstanceState };
    const item = env.item;
    const inst = env.instance;
    if (!item || !inst) return [];

    const out: GovernanceViolation[] = [];
    const gradeChain = ['pham', 'hoang', 'huyen', 'dia', 'thien', 'tien'];
    if (inst.upgradedGrade) {
      const maxPot = item.maxPotentialGrade ?? inferEquipmentMaxPotentialGrade(item).maxPotentialGrade;
      const upIdx = gradeChain.indexOf(inst.upgradedGrade);
      const maxIdx = gradeChain.indexOf(maxPot);
      const baseIdx = gradeChain.indexOf(item.grade ?? 'pham');
      if (upIdx < 0 || upIdx < baseIdx || upIdx > maxIdx) {
        out.push({
          ruleId: 'item.template_instance_consistency',
          severity: 'major',
          entityType: 'item_instance',
          entityId: item.id,
          fieldPath: 'instance.upgradedGrade',
          actual: inst.upgradedGrade,
          expected: `${item.grade ?? 'pham'}..${maxPot}`,
          message: `Instance "${item.id}" có upgradedGrade "${inst.upgradedGrade}" vượt ngoài giới hạn [${item.grade ?? 'pham'}..${maxPot}].`,
          violationAction: 'block',
        });
      }
    }

    if (
      typeof inst.durability !== 'number' ||
      typeof inst.maxDurability !== 'number' ||
      inst.maxDurability <= 0 ||
      inst.durability < 0 ||
      inst.durability > inst.maxDurability
    ) {
      out.push({
        ruleId: 'item.template_instance_consistency',
        severity: 'major',
        entityType: 'item_instance',
        entityId: item.id,
        fieldPath: 'instance.durability',
        actual: { durability: inst.durability, maxDurability: inst.maxDurability },
        expected: '0 <= durability <= maxDurability (> 0)',
        message: `Instance "${item.id}" có độ bền mâu thuẫn (${inst.durability}/${inst.maxDurability}).`,
        violationAction: 'block',
      });
    }

    return out;
  },
};

export const itemProvenancePresentRule: GovernanceRule = {
  id: 'item.provenance_present',
  version: '1.0.0',
  domain: 'items',
  severity: 'warning',
  kind: 'balance',
  precedence: 'presentation_warning',
  priority: 80,
  appliesTo: ['item', 'candidate', 'item_instance'],
  description: 'Cảnh báo khi vật phẩm mới sinh hoặc instance chưa có thông tin truy nguyên nguồn gốc (legacy được gắn nhãn riêng).',
  enabled: true,
  remediation: 'Ghi nhận provenance qua ProvenanceService khi sinh mới hoặc đánh dấu legacy_ownership cho save v5.',
  evaluate(entity, context): GovernanceViolation[] {
    if (context.targetType === 'definition') return [];
    const item = asItem(entity);
    const hasCtxSource = Boolean(context.sourceType);
    const hasMetaProvenance = Boolean(context.metadata?.hasProvenance);
    if (!hasCtxSource && !hasMetaProvenance) {
      return [
        {
          ruleId: 'item.provenance_present',
          severity: 'warning',
          entityType: context.entityType ?? 'item',
          entityId: item?.id ?? context.entityId,
          fieldPath: 'provenance',
          actual: null,
          expected: 'sourceType or recorded provenance',
          message: context.isLegacyAsset
            ? `Vật phẩm legacy "${item?.id ?? context.entityId}" không có provenance (bảo toàn sở hữu cũ).`
            : `Vật phẩm candidate "${item?.id ?? context.entityId}" thiếu thông tin nguồn gốc provenance.`,
          kind: 'balance',
          precedence: 'presentation_warning',
          violationAction: 'warn',
        },
      ];
    }
    return [];
  },
};

export const itemPriceSanityRule: GovernanceRule = {
  id: 'item.price_sanity',
  version: '1.0.0',
  domain: 'items',
  severity: 'warning',
  kind: 'balance',
  precedence: 'balance_warning',
  priority: 90,
  appliesTo: ['item', 'definition'],
  description: 'Balance warning: phát hiện vật phẩm hoàn chỉnh (non-quest, non-sellOnly) có giá bằng 0.',
  enabled: true,
  remediation: 'Rà soát lại thị giá (Balance warning — không tự động sửa gameplay).',
  evaluate(entity): GovernanceViolation[] {
    const item = asItem(entity);
    if (!item) return [];
    if (item.isQuestItem || item.sellOnly || item.isFoundationTreasure || item.isSectExclusive) {
      return [];
    }
    if (item.price === 0 && (!item.completeness || item.completeness === 'complete')) {
      return [
        {
          ruleId: 'item.price_sanity',
          severity: 'warning',
          entityType: 'item',
          entityId: item.id,
          fieldPath: 'price',
          actual: 0,
          expected: '> 0 for tradable complete items',
          message: `Vật phẩm thường "${item.id}" (${item.name}) đang có thị giá = 0.`,
          kind: 'balance',
          precedence: 'balance_warning',
          violationAction: 'warn',
        },
      ];
    }
    return [];
  },
};

export const ITEM_RULES: GovernanceRule[] = [
  itemUniqueIdRule,
  itemMetadataValidRule,
  itemTemplateInstanceConsistencyRule,
  itemProvenancePresentRule,
  itemPriceSanityRule,
];
