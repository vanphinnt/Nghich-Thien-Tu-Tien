// ============================================================================
// THIÊN ĐẠO V1.0 – SHOP & SOURCE CEILING RULES
// Strictly reuses getMaxShopGradeForLocation, getMaxShopRealmForLocation,
// isItemSectExclusive, GRADE_TIER_ORDER, getRequiredRealmForItem,
// and SECT_HERITAGE_BY_TECH_ID.
// ============================================================================

import { LOCATION_MAP, SECT_HERITAGE_BY_TECH_ID, SECT_MAP } from '../../../../data/gameData';
import {
  GRADE_TIER_ORDER,
  getRequiredRealmForItem,
  resolveGradeInfo,
} from '../../../../data/tierSystem';
import { isItemSectExclusive } from '../../../../data/wcbr/worldCultivationBalanceData';
import {
  getContinentProgression,
  getMaxShopGradeForLocation,
  getMaxShopRealmForLocation,
} from '../../../../data/worldProgressionConfig';
import { detectHeritageVolumeFromManual } from '../../../../modules/items/predicates';
import type { ItemDef, LocationDef, SectDef } from '../../../../types/game';
import { getMissingSupplyContextFields, isMerchantGuildSource } from '../../supply/supplyContext';
import {
  checkManualMaxRealmAgainstCeiling,
  evaluateMerchantGuildItemPolicy,
  resolveSectTierRealmCeiling,
} from '../../supply/supplyPolicies';
import type { GovernanceRule, GovernanceViolation } from '../../types';

export interface ShopStockCandidate {
  item: ItemDef;
  location?: LocationDef;
  sect?: SectDef;
  shopItems?: ItemDef[];
}

function asShopCandidate(entity: unknown): ShopStockCandidate | null {
  if (!entity || typeof entity !== 'object') return null;
  const obj = entity as Record<string, unknown>;
  if (obj.item && typeof obj.item === 'object') {
    return obj as unknown as ShopStockCandidate;
  }
  return { item: entity as ItemDef };
}

export const shopOrdinaryNoSectExclusiveRule: GovernanceRule = {
  id: 'shop.ordinary_no_sect_exclusive',
  version: '1.0.0',
  domain: 'shops',
  severity: 'critical',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 10,
  appliesTo: ['shop_stock', 'candidate'],
  description: 'Phường thị thường tuyệt đối không được bày bán vật phẩm/công pháp độc quyền tông môn.',
  enabled: true,
  remediation: 'Loại bỏ vật phẩm isSectExclusive khỏi pool nguồn cung phường thị thường.',
  evaluate(entity, context): GovernanceViolation[] {
    if (context.sourceType !== 'ordinary_shop' && context.sourceType !== 'city_shop') {
      return [];
    }
    const cand = asShopCandidate(entity);
    if (!cand?.item) return [];
    if (isItemSectExclusive(cand.item)) {
      return [
        {
          ruleId: 'shop.ordinary_no_sect_exclusive',
          severity: 'critical',
          entityType: 'shop_stock',
          entityId: cand.item.id,
          fieldPath: 'isSectExclusive',
          actual: true,
          expected: false,
          message: `Phường thị "${context.locationId ?? cand.location?.id ?? 'unknown'}" bày bán vật phẩm độc quyền tông môn "${cand.item.id}".`,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const shopContinentGradeCeilingRule: GovernanceRule = {
  id: 'shop.continent_grade_ceiling',
  version: '1.0.0',
  domain: 'shops',
  severity: 'major',
  kind: 'validity',
  precedence: 'world_location',
  priority: 15,
  appliesTo: ['shop_stock', 'candidate'],
  description: 'Công pháp ở phường thị thường không được vượt trần phẩm giai của đại châu & cấp đô thị.',
  enabled: true,
  remediation: 'Lọc công pháp bằng getMaxShopGradeForLocation(loc) hoặc cấp exception nguồn đặc biệt.',
  evaluate(entity, context): GovernanceViolation[] {
    if (context.sourceType !== 'ordinary_shop' && context.sourceType !== 'city_shop') {
      return [];
    }
    const cand = asShopCandidate(entity);
    const item = cand?.item;
    if (!item || item.category !== 'cong_phap') return [];
    const loc = cand.location ?? (context.locationId ? LOCATION_MAP[context.locationId] : undefined);
    if (!loc) return [];

    const maxGrade = getMaxShopGradeForLocation(loc);
    const itemGrade = resolveGradeInfo(item).tier;
    const maxOrder = GRADE_TIER_ORDER.indexOf(maxGrade);
    const itemOrder = GRADE_TIER_ORDER.indexOf(itemGrade);
    if (itemOrder > maxOrder) {
      return [
        {
          ruleId: 'shop.continent_grade_ceiling',
          severity: 'major',
          entityType: 'shop_stock',
          entityId: item.id,
          fieldPath: 'gradeTier',
          actual: itemGrade,
          expected: `<= ${maxGrade}`,
          message: `Công pháp "${item.id}" (${itemGrade}) vượt trần phẩm giai "${maxGrade}" tại phường thị "${loc.id}".`,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const shopContinentRealmCeilingRule: GovernanceRule = {
  id: 'shop.continent_realm_ceiling',
  version: '1.0.0',
  domain: 'shops',
  severity: 'major',
  kind: 'validity',
  precedence: 'world_location',
  priority: 20,
  appliesTo: ['shop_stock', 'candidate'],
  description: 'Vật phẩm ở phường thị thường không được vượt trần cảnh giới theo đại châu & cấp đô thị.',
  enabled: true,
  remediation: 'Dùng getMaxShopRealmForLocation(loc) khi tạo hàng phường thị thường.',
  evaluate(entity, context): GovernanceViolation[] {
    if (context.sourceType !== 'ordinary_shop' && context.sourceType !== 'city_shop') {
      return [];
    }
    const cand = asShopCandidate(entity);
    const item = cand?.item;
    if (!item) return [];
    const loc = cand.location ?? (context.locationId ? LOCATION_MAP[context.locationId] : undefined);
    if (!loc) return [];

    const maxRealm = getMaxShopRealmForLocation(loc);
    const reqRealm = getRequiredRealmForItem(item);
    if (reqRealm > maxRealm) {
      return [
        {
          ruleId: 'shop.continent_realm_ceiling',
          severity: 'major',
          entityType: 'shop_stock',
          entityId: item.id,
          fieldPath: 'requiredRealm',
          actual: reqRealm,
          expected: `<= ${maxRealm}`,
          message: `Vật phẩm "${item.id}" (cảnh giới ${reqRealm}) vượt trần cảnh giới ${maxRealm} tại phường thị "${loc.id}".`,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const shopSectTreasuryPolicyRule: GovernanceRule = {
  id: 'shop.sect_treasury_policy',
  version: '1.0.0',
  domain: 'shops',
  severity: 'major',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 25,
  appliesTo: ['shop_stock', 'candidate'],
  description: 'Tàng kinh các tông môn chỉ được chứa đồ độc quyền của chính tông môn đó và công pháp Tiên cấp phải <= leaderRealm.',
  enabled: true,
  remediation: 'Loại bỏ bí tịch ngoại phái hoặc Tiên cấp vượt cảnh giới chưởng môn khỏi tàng kinh các.',
  evaluate(entity, context): GovernanceViolation[] {
    if (context.sourceType !== 'sect_treasury' && context.sourceType !== 'sect_shop') {
      return [];
    }
    const cand = asShopCandidate(entity);
    const item = cand?.item;
    if (!item) return [];
    const sect = cand.sect ?? (context.sectId ? SECT_MAP[context.sectId] : undefined);
    if (!sect) return [];

    const out: GovernanceViolation[] = [];
    if (isItemSectExclusive(item) && item.exclusiveSectId !== sect.id) {
      out.push({
        ruleId: 'shop.sect_treasury_policy',
        severity: 'critical',
        entityType: 'shop_stock',
        entityId: item.id,
        fieldPath: 'exclusiveSectId',
        actual: item.exclusiveSectId,
        expected: sect.id,
        message: `Tông môn "${sect.id}" bị rò rỉ vật phẩm độc quyền của tông môn "${item.exclusiveSectId}" (${item.id}).`,
        violationAction: 'block',
      });
    }

    const isTienManual =
      item.category === 'cong_phap' &&
      (item.gradeTier === 'tien' || item.grade === 'tien' || item.rarity === 'Tiên');
    if (isTienManual) {
      if (!isItemSectExclusive(item)) {
        out.push({
          ruleId: 'shop.sect_treasury_policy',
          severity: 'major',
          entityType: 'shop_stock',
          entityId: item.id,
          fieldPath: 'gradeTier',
          actual: 'non-exclusive tien manual',
          expected: 'sect-exclusive own manual only',
          message: `Tông môn "${sect.id}" bày bán công pháp Tiên cấp đại chúng "${item.id}".`,
          violationAction: 'block',
        });
      } else if (sect.leaderRealm !== undefined && getRequiredRealmForItem(item) > sect.leaderRealm) {
        out.push({
          ruleId: 'shop.sect_treasury_policy',
          severity: 'major',
          entityType: 'shop_stock',
          entityId: item.id,
          fieldPath: 'requiredRealm',
          actual: getRequiredRealmForItem(item),
          expected: `<= ${sect.leaderRealm}`,
          message: `Tông môn "${sect.id}" chứa công pháp Tiên cấp "${item.id}" vượt cảnh giới chưởng môn (${sect.leaderRealm}).`,
          violationAction: 'block',
        });
      }
    }

    return out;
  },
};

export const shopHeritageVolumeSeparationRule: GovernanceRule = {
  id: 'shop.heritage_volume_separation',
  version: '1.0.0',
  domain: 'shops',
  severity: 'major',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 30,
  appliesTo: ['shop_stock', 'candidate'],
  description: 'Mỗi quyển công pháp đặc trưng phải được đánh giá riêng và không được bán trọn bộ 3 quyển tại phường thị thường.',
  enabled: true,
  remediation: 'Tách phân phối Hạ/Trung/Thượng quyển theo cấp tông môn và cơ duyên riêng biệt.',
  evaluate(entity, context): GovernanceViolation[] {
    if (context.sourceType !== 'ordinary_shop' && context.sourceType !== 'city_shop') {
      return [];
    }
    const cand = asShopCandidate(entity);
    const item = cand?.item;
    if (!item || item.category !== 'cong_phap' || !item.consumable?.teachTechniqueId) {
      return [];
    }
    const tid = item.consumable.teachTechniqueId;
    if (!SECT_HERITAGE_BY_TECH_ID[tid]) return [];
    const vol = detectHeritageVolumeFromManual(item, tid);
    if (vol) {
      return [
        {
          ruleId: 'shop.heritage_volume_separation',
          severity: 'major',
          entityType: 'shop_stock',
          entityId: item.id,
          fieldPath: 'consumable.teachTechniqueId',
          actual: `${tid} (${vol})`,
          expected: 'not sold in ordinary shop',
          message: `Quyển ${vol} của công pháp đặc trưng "${tid}" (${item.id}) không được phép bán tại phường thị thường.`,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const shopSupplyContextCompleteRule: GovernanceRule = {
  id: 'shop.supply_context_complete',
  version: '1.1.0',
  domain: 'shops',
  severity: 'warning',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 5,
  appliesTo: ['shop_stock', 'candidate'],
  description: 'Mọi nguồn cung phải cung cấp đủ Supply Context bắt buộc; thiếu ngữ cảnh quan trọng (vd: sectTier) sẽ trả WARN/QUARANTINE thay vì mặc định PASS.',
  enabled: true,
  remediation: 'Bổ sung sourceId, locationId/continentId, sectId/sectTier khi gọi Governance cho nguồn cung.',
  evaluate(_entity, context): GovernanceViolation[] {
    const src = context.sourceType;
    if (
      src !== 'ordinary_shop' &&
      src !== 'city_shop' &&
      src !== 'sect_treasury' &&
      src !== 'sect_shop' &&
      src !== 'merchant_guild' &&
      src !== 'van_bao_thuong_minh' &&
      src !== 'inn_shop'
    ) {
      return [];
    }
    const missing = getMissingSupplyContextFields(context);
    if (missing.length === 0) return [];
    const shouldQuarantine = Boolean(context.allowQuarantine);
    return [
      {
        ruleId: 'shop.supply_context_complete',
        severity: shouldQuarantine ? 'major' : 'warning',
        entityType: context.entityType ?? 'shop_stock',
        entityId: context.entityId,
        fieldPath: `context.${missing.join(',context.')}`,
        actual: missing,
        expected: 'complete required supply context',
        message: `Nguồn cung "${src}" (${context.sourceId ?? 'unknown'}) thiếu ngữ cảnh bắt buộc: [${missing.join(', ')}].`,
        kind: shouldQuarantine ? 'validity' : 'balance',
        precedence: 'source_specific',
        violationAction: shouldQuarantine ? 'quarantine' : 'warn',
      },
    ];
  },
};

export const shopManualMaxRealmCeilingRule: GovernanceRule = {
  id: 'shop.manual_max_realm_ceiling',
  version: '1.1.0',
  domain: 'shops',
  severity: 'major',
  kind: 'validity',
  precedence: 'world_location',
  priority: 22,
  appliesTo: ['shop_stock', 'candidate'],
  description: 'Công pháp ở phường thị phải kiểm tra effectiveMaxRealm/maxCultivationRealmIndex theo trần đại châu (không chỉ xét minRealm).',
  enabled: true,
  remediation: 'Loại bỏ bí tịch có effectiveMaxRealm vượt maxShopItemRealm của đại châu khỏi cửa hàng phổ thông.',
  evaluate(entity, context): GovernanceViolation[] {
    if (context.sourceType !== 'ordinary_shop' && context.sourceType !== 'city_shop') {
      return [];
    }
    const cand = asShopCandidate(entity);
    const item = cand?.item;
    if (!item || item.category !== 'cong_phap') return [];
    const loc = cand.location ?? (context.locationId ? LOCATION_MAP[context.locationId] : undefined);
    const contId = context.continentId ?? loc?.continentId;
    if (!contId) return [];

    const contCeiling = getContinentProgression(contId).maxShopItemRealm;
    const check = checkManualMaxRealmAgainstCeiling(item, contCeiling);
    if (!check.ok && check.effectiveMaxRealm !== null) {
      return [
        {
          ruleId: 'shop.manual_max_realm_ceiling',
          severity: 'major',
          entityType: 'shop_stock',
          entityId: item.id,
          fieldPath: 'effectiveMaxRealm',
          actual: {
            minRealm: check.requiredRealm,
            effectiveMaxRealm: check.effectiveMaxRealm,
            volumeKey: check.volumeKey,
          },
          expected: `<= ${contCeiling}`,
          message: `Bí tịch "${item.id}" (minRealm=${check.requiredRealm}, effectiveMaxRealm=${check.effectiveMaxRealm}${check.volumeKey ? `, quyển=${check.volumeKey}` : ''}) vượt trần đại châu "${contId}" (${contCeiling}).`,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const shopSectTierRealmCeilingRule: GovernanceRule = {
  id: 'shop.sect_tier_realm_ceiling',
  version: '1.1.0',
  domain: 'shops',
  severity: 'major',
  kind: 'validity',
  precedence: 'world_location',
  priority: 27,
  appliesTo: ['shop_stock', 'candidate'],
  description: 'Trần hàng hóa đại chúng tại cửa hàng tông môn dựa theo sect.tier thực tế: đại tông (+1), trung tông (0), tiểu tông (-1) so với trần đại châu.',
  enabled: true,
  remediation: 'Giới hạn pool hàng hóa đại chúng theo trần sect.tier thực tế hoặc cấp exception nguồn đặc biệt.',
  evaluate(entity, context): GovernanceViolation[] {
    if (context.sourceType !== 'sect_treasury' && context.sourceType !== 'sect_shop') {
      return [];
    }
    const cand = asShopCandidate(entity);
    const item = cand?.item;
    if (!item) return [];
    // Own sect-exclusive heritage manuals/items follow leaderRealm & heritage volume policy
    if (isItemSectExclusive(item)) return [];

    const sect = cand.sect ?? (context.sectId ? SECT_MAP[context.sectId] : undefined);
    const { effectiveCeiling, continentCeiling, tierDelta } = resolveSectTierRealmCeiling(
      sect,
      context.continentId,
      context.sectTier
    );
    if (effectiveCeiling === null || tierDelta === null) {
      // Missing explicit sect.tier is reported by shop.supply_context_complete — never guess from name!
      return [];
    }

    const reqRealm = getRequiredRealmForItem(item);
    if (reqRealm > effectiveCeiling) {
      return [
        {
          ruleId: 'shop.sect_tier_realm_ceiling',
          severity: 'major',
          entityType: 'shop_stock',
          entityId: item.id,
          fieldPath: 'requiredRealm',
          actual: reqRealm,
          expected: `<= ${effectiveCeiling} (continent=${continentCeiling}, tierDelta=${tierDelta >= 0 ? `+${tierDelta}` : tierDelta})`,
          message: `Tàng Bảo Các "${sect?.id ?? context.sectId}" (tier=${context.sectTier ?? sect?.tier}) chứa "${item.id}" (CG ${reqRealm}) vượt trần tông môn CG ${effectiveCeiling}.`,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const shopMerchantGuildPolicyRule: GovernanceRule = {
  id: 'shop.merchant_guild_policy',
  version: '1.1.0',
  domain: 'shops',
  severity: 'major',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 28,
  appliesTo: ['shop_stock', 'candidate'],
  description: 'Chính sách có giới hạn cho thương hội/thương minh (Vạn Bảo): không bán đồ độc quyền tông môn; hàng thường <= trần đại châu gốc; mật khố cần minOrgRank >= 2 và <= trần +1.',
  enabled: true,
  remediation: 'Giới hạn hàng thương hội theo evaluateMerchantGuildItemPolicy, không bỏ qua trần đại châu không căn cứ.',
  evaluate(entity, context): GovernanceViolation[] {
    if (!isMerchantGuildSource(context.sourceType)) return [];
    const cand = asShopCandidate(entity);
    const item = cand?.item;
    if (!item) return [];
    const evalRes = evaluateMerchantGuildItemPolicy(item, context);
    if (!evalRes.ok) {
      return [
        {
          ruleId: 'shop.merchant_guild_policy',
          severity: evalRes.policyId === 'merchant_guild.no_sect_exclusive' ? 'critical' : 'major',
          entityType: 'shop_stock',
          entityId: item.id,
          fieldPath: evalRes.policyId,
          actual: {
            requiredRealm: evalRes.requiredRealm,
            effectiveMaxRealm: evalRes.effectiveMaxRealm,
            isSecretStock: evalRes.isSecretStock,
          },
          expected: `<= ${evalRes.ceilingRealm}`,
          message: evalRes.reason ?? `Vật phẩm "${item.id}" vi phạm chính sách thương hội.`,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const shopInnPolicyRule: GovernanceRule = {
  id: 'shop.inn_shop_policy',
  version: '1.1.0',
  domain: 'shops',
  severity: 'major',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 29,
  appliesTo: ['shop_stock', 'candidate'],
  description: 'Quán trọ không được bán đồ độc quyền tông môn, trang bị bộ Thượng cấp (setTier=thuong) hoặc vượt trần đại châu.',
  enabled: true,
  remediation: 'Loại bỏ trang bị Thượng cấp / đồ độc quyền tông môn khỏi inn.shopItemIds.',
  evaluate(entity, context): GovernanceViolation[] {
    if (context.sourceType !== 'inn_shop') return [];
    const cand = asShopCandidate(entity);
    const item = cand?.item;
    if (!item) return [];

    const out: GovernanceViolation[] = [];
    if (isItemSectExclusive(item)) {
      out.push({
        ruleId: 'shop.inn_shop_policy',
        severity: 'critical',
        entityType: 'shop_stock',
        entityId: item.id,
        fieldPath: 'isSectExclusive',
        actual: true,
        expected: false,
        message: `Quán trọ "${context.sourceId ?? 'unknown'}" không được bán vật phẩm độc quyền tông môn "${item.id}".`,
        violationAction: 'block',
      });
    }
    if (item.setTier === 'thuong') {
      out.push({
        ruleId: 'shop.inn_shop_policy',
        severity: 'critical',
        entityType: 'shop_stock',
        entityId: item.id,
        fieldPath: 'setTier',
        actual: 'thuong',
        expected: '!= thuong',
        message: `Quán trọ "${context.sourceId ?? 'unknown'}" không được bán trang bị bộ Thượng cấp "${item.id}".`,
        violationAction: 'block',
      });
    }
    const loc = cand.location ?? (context.locationId ? LOCATION_MAP[context.locationId] : undefined);
    const contId = context.continentId ?? loc?.continentId;
    if (contId) {
      const cap = getContinentProgression(contId).maxShopItemRealm;
      const req = getRequiredRealmForItem(item);
      if (req > cap) {
        out.push({
          ruleId: 'shop.inn_shop_policy',
          severity: 'major',
          entityType: 'shop_stock',
          entityId: item.id,
          fieldPath: 'requiredRealm',
          actual: req,
          expected: `<= ${cap}`,
          message: `Quán trọ "${context.sourceId ?? 'unknown'}" bán vật phẩm "${item.id}" (CG ${req}) vượt trần đại châu (${cap}).`,
          violationAction: 'block',
        });
      }
    }
    return out;
  },
};

export const SHOP_RULES: GovernanceRule[] = [
  shopSupplyContextCompleteRule,
  shopOrdinaryNoSectExclusiveRule,
  shopContinentGradeCeilingRule,
  shopContinentRealmCeilingRule,
  shopManualMaxRealmCeilingRule,
  shopSectTreasuryPolicyRule,
  shopSectTierRealmCeilingRule,
  shopMerchantGuildPolicyRule,
  shopInnPolicyRule,
  shopHeritageVolumeSeparationRule,
];
