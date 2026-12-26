// ============================================================================
// THIÊN ĐẠO V1.0 – SHOP & SUPPLY GOVERNANCE ADAPTER
// Read-only evaluation over ordinary LOCATIONS shops and SECTS treasuries.
// NEVER mutates getLocationShopItems() or getExpandedSectShopEntries() output.
// ============================================================================

import { ALL_ITEMS, ITEM_MAP } from '../../../data/gameData';
import { INN_DEFS } from '../../../data/roamingBossesAndInnsData';
import {
  getExpandedSectShopEntries,
  getLocationShopItems,
} from '../../../data/shopCatalogData';
import { VAN_BAO_COMMON_GOOD_IDS } from '../../../data/specialOrganizationsData';
import type { InnDef, ItemDef, LocationDef, SectDef } from '../../../types/game';
import type { GovernanceService } from '../core/GovernanceService';
import type { GovernanceResult, GovernanceViolation } from '../types';

export interface ShopAuditOutcome {
  id: string;
  name: string;
  itemCount: number;
  violations: GovernanceViolation[];
  warnings: GovernanceViolation[];
  results: GovernanceResult[];
}

export function evaluateOrdinaryShopItem(
  service: GovernanceService,
  location: LocationDef,
  item: ItemDef,
  worldDay?: number
): GovernanceResult {
  return service.evaluateCandidate(
    { item, location },
    {
      entityType: 'shop_stock',
      entityId: item.id,
      targetType: 'shop_stock',
      domains: ['shops', 'items'],
      sourceType: 'ordinary_shop',
      sourceId: location.id,
      locationId: location.id,
      regionId: location.regionId,
      continentId: location.continentId,
      shopTier: location.urbanTier ?? (location.isMajorCity ? 'dai_thanh' : undefined),
      worldDay,
    }
  );
}

export function evaluateSectTreasuryItem(
  service: GovernanceService,
  sect: SectDef,
  item: ItemDef,
  worldDay?: number
): GovernanceResult {
  return service.evaluateCandidate(
    { item, sect },
    {
      entityType: 'shop_stock',
      entityId: item.id,
      targetType: 'shop_stock',
      domains: ['shops', 'items'],
      sourceType: 'sect_treasury',
      sourceId: sect.id,
      factionId: sect.id,
      sectId: sect.id,
      sectTier: sect.tier,
      regionId: sect.regionId,
      continentId: sect.continentId,
      worldDay,
    }
  );
}

export function evaluateMerchantGuildItem(
  service: GovernanceService,
  item: ItemDef,
  opts: {
    continentOriginId: string;
    isSecretStock?: boolean;
    minOrgRank?: number;
    sourceId?: string;
    worldDay?: number;
  }
): GovernanceResult {
  return service.evaluateCandidate(
    { item },
    {
      entityType: 'shop_stock',
      entityId: item.id,
      targetType: 'shop_stock',
      domains: ['shops', 'items'],
      sourceType: 'merchant_guild',
      sourceId: opts.sourceId ?? 'van_bao_thuong_minh',
      continentId: opts.continentOriginId,
      worldDay: opts.worldDay,
      metadata: {
        isSecretStock: Boolean(opts.isSecretStock),
        minOrgRank: opts.minOrgRank ?? 0,
      },
    }
  );
}

export function evaluateInnShopItem(
  service: GovernanceService,
  inn: InnDef,
  item: ItemDef,
  opts?: { continentId?: string; worldDay?: number }
): GovernanceResult {
  return service.evaluateCandidate(
    { item },
    {
      entityType: 'shop_stock',
      entityId: item.id,
      targetType: 'shop_stock',
      domains: ['shops', 'items'],
      sourceType: 'inn_shop',
      sourceId: inn.id,
      locationId: inn.locationId,
      continentId: opts?.continentId,
      worldDay: opts?.worldDay,
    }
  );
}

export function auditOrdinaryLocationShop(
  service: GovernanceService,
  location: LocationDef,
  itemsPool: ItemDef[] = ALL_ITEMS,
  worldDay?: number
): ShopAuditOutcome {
  const stock = getLocationShopItems(location, itemsPool);
  const violations: GovernanceViolation[] = [];
  const warnings: GovernanceViolation[] = [];
  const results: GovernanceResult[] = [];

  for (const item of stock) {
    const res = evaluateOrdinaryShopItem(service, location, item, worldDay);
    results.push(res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  return {
    id: location.id,
    name: location.name,
    itemCount: stock.length,
    violations,
    warnings,
    results,
  };
}

export function auditSectTreasuryShop(
  service: GovernanceService,
  sect: SectDef,
  itemsPool: ItemDef[] = ALL_ITEMS,
  worldDay?: number
): ShopAuditOutcome {
  const entries = getExpandedSectShopEntries(sect, itemsPool);
  const violations: GovernanceViolation[] = [];
  const warnings: GovernanceViolation[] = [];
  const results: GovernanceResult[] = [];

  for (const entry of entries) {
    const item = ITEM_MAP[entry.itemId];
    if (!item) {
      violations.push({
        ruleId: 'shop.sect_treasury_policy',
        severity: 'major',
        entityType: 'shop_stock',
        entityId: entry.itemId,
        fieldPath: 'shopItems.itemId',
        actual: entry.itemId,
        expected: 'existing ItemDef id',
        message: `Tàng kinh các tông môn "${sect.id}" tham chiếu vật phẩm không tồn tại "${entry.itemId}".`,
        violationAction: 'block',
      });
      continue;
    }
    const res = evaluateSectTreasuryItem(service, sect, item, worldDay);
    results.push(res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  return {
    id: sect.id,
    name: sect.name,
    itemCount: entries.length,
    violations,
    warnings,
    results,
  };
}

export function auditMerchantGuildCatalog(
  service: GovernanceService,
  worldDay?: number
): ShopAuditOutcome {
  const violations: GovernanceViolation[] = [];
  const warnings: GovernanceViolation[] = [];
  const results: GovernanceResult[] = [];

  for (const spec of VAN_BAO_COMMON_GOOD_IDS) {
    const item = ITEM_MAP[spec.itemId];
    if (!item) {
      violations.push({
        ruleId: 'shop.merchant_guild_policy',
        severity: 'critical',
        entityType: 'shop_stock',
        entityId: spec.itemId,
        fieldPath: 'VAN_BAO_COMMON_GOOD_IDS.itemId',
        actual: spec.itemId,
        expected: 'existing ItemDef id',
        message: `Kho Vạn Bảo Thương Minh tham chiếu vật phẩm không tồn tại "${spec.itemId}".`,
        violationAction: 'block',
      });
      continue;
    }
    const res = evaluateMerchantGuildItem(service, item, {
      continentOriginId: spec.continentOriginId,
      isSecretStock: spec.isSecretStock,
      minOrgRank: spec.minOrgRank,
      sourceId: 'van_bao_thuong_minh',
      worldDay,
    });
    results.push(res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  return {
    id: 'van_bao_thuong_minh',
    name: 'Vạn Bảo Thương Minh',
    itemCount: VAN_BAO_COMMON_GOOD_IDS.length,
    violations,
    warnings,
    results,
  };
}

export function auditInnShopCatalog(
  service: GovernanceService,
  inn: InnDef,
  continentId?: string,
  worldDay?: number
): ShopAuditOutcome {
  const violations: GovernanceViolation[] = [];
  const warnings: GovernanceViolation[] = [];
  const results: GovernanceResult[] = [];

  for (const itemId of inn.shopItemIds ?? []) {
    const item = ITEM_MAP[itemId];
    if (!item) {
      violations.push({
        ruleId: 'shop.inn_shop_policy',
        severity: 'major',
        entityType: 'shop_stock',
        entityId: itemId,
        fieldPath: 'inn.shopItemIds',
        actual: itemId,
        expected: 'existing ItemDef id',
        message: `Quán trọ "${inn.id}" tham chiếu vật phẩm không tồn tại "${itemId}".`,
        violationAction: 'block',
      });
      continue;
    }
    const res = evaluateInnShopItem(service, inn, item, { continentId, worldDay });
    results.push(res);
    violations.push(...res.violations);
    warnings.push(...res.warnings);
  }

  return {
    id: inn.id,
    name: inn.name,
    itemCount: (inn.shopItemIds ?? []).length,
    violations,
    warnings,
    results,
  };
}

export function auditAllInnShops(
  service: GovernanceService,
  locationContinentLookup: (locId: string) => string | undefined,
  worldDay?: number
): ShopAuditOutcome[] {
  return INN_DEFS.map((inn) =>
    auditInnShopCatalog(service, inn, locationContinentLookup(inn.locationId), worldDay)
  );
}
