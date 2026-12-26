// ============================================================================
// THIÊN ĐẠO V1.0 – TECHNIQUE & HERITAGE RULES
// Strictly reuses TECHNIQUE_MAP, SECT_HERITAGE_BY_TECH_ID,
// detectHeritageVolumeFromManual, inferMaxCultivationRealmIndex,
// inferTechniqueKind, and inferInheritanceTier.
// ============================================================================

import { SECT_HERITAGE_BY_TECH_ID, TECHNIQUE_MAP } from '../../../../data/gameData';
import {
  inferInheritanceTier,
  inferMaxCultivationRealmIndex,
  inferTechniqueKind,
} from '../../../../data/items/techniqueMetaConfig';
import { detectHeritageVolumeFromManual } from '../../../../modules/items/predicates';
import type { HeritageVolumeKey } from '../../../../data/stage13/sectHeritageData';
import type { ItemDef, TechniqueDef } from '../../../../types/game';
import type { GovernanceRule, GovernanceViolation } from '../../types';

const VOLUME_ORDER: Record<HeritageVolumeKey, number> = {
  ha: 0,
  trung: 1,
  thuong: 2,
};

export interface HeritageLearningTransition {
  techId: string;
  manualItem?: ItemDef;
  unlockedVolumes: HeritageVolumeKey[];
  volumeKey?: HeritageVolumeKey;
}

export const techniqueRealmBoundsRule: GovernanceRule = {
  id: 'technique.realm_bounds',
  version: '1.0.0',
  domain: 'techniques',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 10,
  appliesTo: ['technique'],
  description: 'Đảm bảo minRealm và maxCultivationRealmIndex hợp lệ (0..9) và minRealm <= maxCultivationRealmIndex (không đồng nhất min với max).',
  enabled: true,
  remediation: 'Sửa lại minRealm/maxCultivationRealmIndex của công pháp trong dữ liệu chuẩn.',
  evaluate(entity, context): GovernanceViolation[] {
    const tech = entity as TechniqueDef | null;
    if (!tech || typeof tech !== 'object' || typeof tech.id !== 'string' || 'category' in tech) return [];

    const out: GovernanceViolation[] = [];
    const seenTechIds = context.metadata?.seenTechniqueIds;
    if (seenTechIds instanceof Set && seenTechIds.has(tech.id)) {
      out.push({
        ruleId: 'technique.realm_bounds',
        severity: 'critical',
        entityType: 'technique',
        entityId: tech.id,
        fieldPath: 'id',
        actual: tech.id,
        expected: 'unique technique id',
        message: `Phát hiện ID công pháp trùng lặp: "${tech.id}".`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    const minRealm = tech.minRealm ?? 0;
    const maxRealm = tech.maxCultivationRealmIndex ?? inferMaxCultivationRealmIndex(tech);

    if (typeof minRealm !== 'number' || minRealm < 0 || minRealm > 9) {
      out.push({
        ruleId: 'technique.realm_bounds',
        severity: 'critical',
        entityType: 'technique',
        entityId: tech.id,
        fieldPath: 'minRealm',
        actual: minRealm,
        expected: '0..9',
        message: `Công pháp "${tech.id}" có minRealm ngoài phạm vi 0..9: ${minRealm}.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    if (typeof maxRealm !== 'number' || maxRealm < 0 || maxRealm > 9) {
      out.push({
        ruleId: 'technique.realm_bounds',
        severity: 'critical',
        entityType: 'technique',
        entityId: tech.id,
        fieldPath: 'maxCultivationRealmIndex',
        actual: maxRealm,
        expected: '0..9',
        message: `Công pháp "${tech.id}" có maxCultivationRealmIndex ngoài phạm vi 0..9: ${maxRealm}.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    } else if (minRealm > maxRealm) {
      out.push({
        ruleId: 'technique.realm_bounds',
        severity: 'critical',
        entityType: 'technique',
        entityId: tech.id,
        fieldPath: 'maxCultivationRealmIndex',
        actual: { minRealm, maxRealm },
        expected: 'minRealm <= maxCultivationRealmIndex',
        message: `Công pháp "${tech.id}" có minRealm (${minRealm}) > maxCultivationRealmIndex (${maxRealm}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    return out;
  },
};

export const techniqueManualEffectiveMaxRealmRule: GovernanceRule = {
  id: 'technique.manual_effective_max_realm',
  version: '1.0.0',
  domain: 'techniques',
  severity: 'major',
  kind: 'validity',
  precedence: 'progression',
  priority: 20,
  appliesTo: ['manual', 'item', 'definition'],
  description: 'effectiveMaxRealm của bí tịch phải khớp maxCultivationRealmIndex (hoặc vol.realmTo <= maxCultivationRealmIndex với công pháp 3 quyển).',
  enabled: true,
  remediation: 'Đồng bộ effectiveMaxRealm của bí tịch từ TECHNIQUE_MAP / SECT_HERITAGE_BY_TECH_ID.',
  evaluate(entity): GovernanceViolation[] {
    const item = entity as ItemDef | null;
    if (!item || item.category !== 'cong_phap' || !item.consumable?.teachTechniqueId) {
      return [];
    }
    const tid = item.consumable.teachTechniqueId;
    const tech = TECHNIQUE_MAP[tid];
    if (!tech) {
      return [
        {
          ruleId: 'technique.manual_effective_max_realm',
          severity: 'critical',
          entityType: 'manual',
          entityId: item.id,
          fieldPath: 'consumable.teachTechniqueId',
          actual: tid,
          expected: 'existing technique ID',
          message: `Bí tịch "${item.id}" trỏ đến công pháp không tồn tại "${tid}".`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }

    const techMax = tech.maxCultivationRealmIndex ?? inferMaxCultivationRealmIndex(tech);
    const heritage = SECT_HERITAGE_BY_TECH_ID[tid];
    if (heritage) {
      const volKey = detectHeritageVolumeFromManual(item, tid);
      const volSpec = volKey ? heritage.volumes.find((v) => v.volumeKey === volKey) : undefined;
      if (!volSpec) {
        return [
          {
            ruleId: 'technique.manual_effective_max_realm',
            severity: 'major',
            entityType: 'manual',
            entityId: item.id,
            fieldPath: 'id',
            actual: item.id,
            expected: `sach_${tid}_{ha|trung|thuong}`,
            message: `Bí tịch đặc trưng "${item.id}" không khớp định dạng 3 quyển Hạ/Trung/Thượng của "${tid}".`,
            violationAction: 'block',
          },
        ];
      }
      if (item.effectiveMaxRealm !== volSpec.realmTo || volSpec.realmTo > techMax) {
        return [
          {
            ruleId: 'technique.manual_effective_max_realm',
            severity: 'major',
            entityType: 'manual',
            entityId: item.id,
            fieldPath: 'effectiveMaxRealm',
            actual: item.effectiveMaxRealm,
            expected: volSpec.realmTo,
            message: `Bí tịch "${item.id}" (${volSpec.label}) có effectiveMaxRealm=${item.effectiveMaxRealm}, kỳ vọng ${volSpec.realmTo} (trần nền ${techMax}).`,
            violationAction: 'block',
          },
        ];
      }
      return [];
    }

    if (item.effectiveMaxRealm !== techMax) {
      return [
        {
          ruleId: 'technique.manual_effective_max_realm',
          severity: 'major',
          entityType: 'manual',
          entityId: item.id,
          fieldPath: 'effectiveMaxRealm',
          actual: item.effectiveMaxRealm,
          expected: techMax,
          message: `Bí tịch "${item.id}" có effectiveMaxRealm=${item.effectiveMaxRealm}, lệch so với maxCultivationRealmIndex=${techMax} của "${tid}".`,
          violationAction: 'block',
        },
      ];
    }

    return [];
  },
};

export const techniqueRoleAndInheritanceMetadataRule: GovernanceRule = {
  id: 'technique.role_and_inheritance_metadata',
  version: '1.0.0',
  domain: 'techniques',
  severity: 'major',
  kind: 'validity',
  precedence: 'progression',
  priority: 30,
  appliesTo: ['technique'],
  description: 'Đảm bảo công pháp phân loại vai trò (kind) và cấp truyền thừa (inheritanceTier) hợp lệ, có đủ 3 quyển nếu là đặc trưng tông môn.',
  enabled: true,
  remediation: 'Kiểm tra lại techniqueKind, inheritanceTier và metadata 3 quyển đặc trưng.',
  evaluate(entity): GovernanceViolation[] {
    const tech = entity as TechniqueDef | null;
    if (!tech || typeof tech !== 'object' || typeof tech.id !== 'string' || 'category' in tech) return [];

    const out: GovernanceViolation[] = [];
    const kind = inferTechniqueKind(tech);
    const tier = inferInheritanceTier(tech);
    if (!kind) {
      out.push({
        ruleId: 'technique.role_and_inheritance_metadata',
        severity: 'major',
        entityType: 'technique',
        entityId: tech.id,
        fieldPath: 'techniqueKind',
        actual: tech.techniqueKind,
        expected: 'cultivation | combat | secret_art',
        message: `Công pháp "${tech.id}" thiếu phân loại vai trò hợp lệ.`,
        violationAction: 'block',
      });
    }
    if (!tier) {
      out.push({
        ruleId: 'technique.role_and_inheritance_metadata',
        severity: 'major',
        entityType: 'technique',
        entityId: tech.id,
        fieldPath: 'inheritanceTier',
        actual: tech.inheritanceTier,
        expected: 'valid InheritanceTier',
        message: `Công pháp "${tech.id}" thiếu cấp truyền thừa hợp lệ.`,
        violationAction: 'block',
      });
    }

    const heritage = SECT_HERITAGE_BY_TECH_ID[tech.id];
    if (tech.isCharacteristicHeritage && (!heritage || heritage.volumes.length !== 3)) {
      out.push({
        ruleId: 'technique.role_and_inheritance_metadata',
        severity: 'critical',
        entityType: 'technique',
        entityId: tech.id,
        fieldPath: 'heritageVolumeCount',
        actual: heritage?.volumes.length ?? 0,
        expected: 3,
        message: `Công pháp đặc trưng "${tech.id}" không có đủ 3 quyển Hạ/Trung/Thượng.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }

    return out;
  },
};

export const techniqueHeritageVolumeOrderRule: GovernanceRule = {
  id: 'technique.heritage_volume_order',
  version: '1.0.0',
  domain: 'techniques',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 15,
  appliesTo: ['transition', 'technique_learn'],
  description: 'Học công pháp đặc trưng 3 quyển phải tuần tự Hạ -> Trung -> Thượng; cấm bỏ qua hoặc học trùng quyển.',
  enabled: true,
  remediation: 'Yêu cầu người chơi lĩnh ngộ đúng thứ tự Hạ quyển -> Trung quyển -> Thượng quyển.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const env = entity as { after?: HeritageLearningTransition } & Partial<HeritageLearningTransition>;
    const payload = env.after ?? env;
    if (!payload.techId) return [];

    const heritage = SECT_HERITAGE_BY_TECH_ID[payload.techId];
    if (!heritage) return [];

    const volKey =
      payload.volumeKey ??
      (payload.manualItem ? detectHeritageVolumeFromManual(payload.manualItem, payload.techId) : null);
    if (!volKey) return [];

    const unlocked = Array.isArray(payload.unlockedVolumes) ? payload.unlockedVolumes : [];
    if (unlocked.includes(volKey)) {
      return [
        {
          ruleId: 'technique.heritage_volume_order',
          severity: 'major',
          entityType: 'technique_learn',
          entityId: payload.techId,
          fieldPath: 'unlockedTechniqueVolumes',
          actual: { volumeKey: volKey, unlocked },
          expected: 'not yet unlocked',
          message: `Đã lĩnh ngộ ${volKey} quyển của "${payload.techId}", không thể học trùng.`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }

    const volIdx = VOLUME_ORDER[volKey];
    if (volIdx === 1 && !unlocked.includes('ha')) {
      return [
        {
          ruleId: 'technique.heritage_volume_order',
          severity: 'critical',
          entityType: 'technique_learn',
          entityId: payload.techId,
          fieldPath: 'volumeKey',
          actual: 'trung',
          expected: 'ha first',
          message: `Không thể học Trung quyển của "${payload.techId}" khi chưa lĩnh ngộ Hạ quyển.`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }
    if (volIdx === 2 && (!unlocked.includes('ha') || !unlocked.includes('trung'))) {
      return [
        {
          ruleId: 'technique.heritage_volume_order',
          severity: 'critical',
          entityType: 'technique_learn',
          entityId: payload.techId,
          fieldPath: 'volumeKey',
          actual: 'thuong',
          expected: 'ha and trung first',
          message: `Không thể học Thượng quyển của "${payload.techId}" khi chưa lĩnh ngộ đủ Hạ và Trung quyển.`,
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }

    return [];
  },
};

export const TECHNIQUE_RULES: GovernanceRule[] = [
  techniqueRealmBoundsRule,
  techniqueManualEffectiveMaxRealmRule,
  techniqueRoleAndInheritanceMetadataRule,
  techniqueHeritageVolumeOrderRule,
];
