// ============================================================================
// THIÊN ĐẠO V1.2 – STATIC ECONOMY AUDIT
// Read-only audit across ALL_ITEMS prices, SHOP_SELL_MULT arbitrage, RECIPES,
// SYNTHESIS_RECIPES conservation, salvage ratios, and VAN_BAO_COMMON_GOOD_IDS.
// Zero state mutation. Never changes prices or formulas.
// ============================================================================

import { ALL_ITEMS, ITEM_MAP, RECIPES, SHOP_SELL_MULT } from '../../../data/gameData';
import { VAN_BAO_COMMON_GOOD_IDS } from '../../../data/specialOrganizationsData';
import { SALVAGE_STONE_RATIO, SYNTHESIS_RECIPES } from '../../../data/synthesisRecipesData';
import { isQuestLockedItem } from '../../../modules/items/predicates';
import type { EconomyAuditSummary } from './economyTypes';

function computeSalvagePreviewPure(item: (typeof ALL_ITEMS)[number]): { canSalvage: boolean; stones: number } {
  if (item.isSpecialRelic || item.isBreakthroughMaterial || item.isFoundationTreasure || isQuestLockedItem(item)) {
    return { canSalvage: false, stones: 0 };
  }
  if (!item.equipSlot && item.category !== 'phap_bao' && item.category !== 'tran_ban') {
    return { canSalvage: false, stones: 0 };
  }
  return { canSalvage: true, stones: Math.max(1, Math.floor(item.price * SALVAGE_STONE_RATIO)) };
}

export function runEconomyAudit(): EconomyAuditSummary {
  const issues: EconomyAuditSummary['issues'] = [];
  let passed = 0;
  let warned = 0;
  let blocked = 0;

  // 1. Item price integrity & buy/sell arbitrage check
  let itemsPriceChecked = 0;
  let priceAnomalies = 0;
  let arbitrageWarnings = 0;
  for (const item of ALL_ITEMS) {
    itemsPriceChecked += 1;
    if (!Number.isFinite(item.price) || item.price < 0) {
      priceAnomalies += 1;
      blocked += 1;
      issues.push({
        ruleId: 'economy.currency_delta_valid',
        severity: 'critical',
        entityId: item.id,
        message: `Giá vật phẩm "${item.id}" không hợp lệ (${item.price}).`,
      });
      continue;
    }
    if (!Number.isInteger(item.price)) {
      priceAnomalies += 1;
      blocked += 1;
      issues.push({
        ruleId: 'economy.currency_precision_valid',
        severity: 'major',
        entityId: item.id,
        message: `Giá vật phẩm "${item.id}" không phải số nguyên (${item.price}).`,
      });
      continue;
    }
    if (!item.sellOnly && item.price > 0) {
      const sellVal = Math.max(1, Math.floor(item.price * SHOP_SELL_MULT));
      if (sellVal >= item.price && item.price > 1) {
        arbitrageWarnings += 1;
        warned += 1;
        issues.push({
          ruleId: 'economy.buy_sell_arbitrage',
          severity: 'warning',
          entityId: item.id,
          message: `Giá bán lại (${sellVal}) >= giá mua (${item.price}) cho "${item.id}".`,
        });
      } else {
        passed += 1;
      }
    } else {
      passed += 1;
    }
  }

  // 2. Crafting recipes resource conservation check
  let craftingRecipesChecked = 0;
  for (const rec of RECIPES) {
    craftingRecipesChecked += 1;
    let ok = true;
    if (!rec.ingredients || rec.ingredients.length === 0) {
      ok = false;
      blocked += 1;
      issues.push({
        ruleId: 'economy.resource_conservation',
        severity: 'major',
        entityId: rec.id,
        message: `Công thức chế tạo "${rec.id}" không có nguyên liệu đầu vào.`,
      });
    } else {
      for (const ing of rec.ingredients) {
        if (!ITEM_MAP[ing.itemId] || !Number.isInteger(ing.qty) || ing.qty <= 0) {
          ok = false;
          blocked += 1;
          issues.push({
            ruleId: 'economy.resource_delta_valid',
            severity: 'critical',
            entityId: rec.id,
            message: `Công thức "${rec.id}" có nguyên liệu không hợp lệ (${ing.itemId} x${ing.qty}).`,
          });
        }
      }
      if (!ITEM_MAP[rec.outputItemId] || !Number.isInteger(rec.outputQty) || rec.outputQty <= 0) {
        ok = false;
        blocked += 1;
        issues.push({
          ruleId: 'economy.resource_delta_valid',
          severity: 'critical',
          entityId: rec.id,
          message: `Công thức "${rec.id}" có output không hợp lệ (${rec.outputItemId} x${rec.outputQty}).`,
        });
      }
    }
    if (ok) passed += 1;
  }

  // 3. Synthesis recipes conservation & stone cost precision
  let synthesisRecipesChecked = 0;
  for (const rec of SYNTHESIS_RECIPES) {
    synthesisRecipesChecked += 1;
    let ok = true;
    if (!Number.isInteger(rec.stoneCost) || rec.stoneCost < 0) {
      ok = false;
      blocked += 1;
      issues.push({
        ruleId: 'economy.currency_precision_valid',
        severity: 'major',
        entityId: rec.id,
        message: `Hợp thành "${rec.id}" có stoneCost không hợp lệ (${rec.stoneCost}).`,
      });
    }
    if (!rec.inputs || rec.inputs.length === 0) {
      ok = false;
      blocked += 1;
      issues.push({
        ruleId: 'economy.resource_conservation',
        severity: 'major',
        entityId: rec.id,
        message: `Hợp thành "${rec.id}" thiếu inputs.`,
      });
    }
    if (!ITEM_MAP[rec.outputItemId] || !Number.isInteger(rec.outputQty) || rec.outputQty <= 0) {
      ok = false;
      blocked += 1;
      issues.push({
        ruleId: 'economy.resource_delta_valid',
        severity: 'critical',
        entityId: rec.id,
        message: `Hợp thành "${rec.id}" có output không hợp lệ.`,
      });
    }
    if (ok) passed += 1;
  }

  // 4. Salvage anti-exploit check (salvage stones must be < base price for items priced > 1)
  let salvageChecked = 0;
  let salvageAnomalies = 0;
  for (const item of ALL_ITEMS) {
    const pv = computeSalvagePreviewPure(item);
    if (!pv.canSalvage) continue;
    salvageChecked += 1;
    if (item.price > 1 && pv.stones >= item.price) {
      salvageAnomalies += 1;
      warned += 1;
      issues.push({
        ruleId: 'economy.buy_sell_arbitrage',
        severity: 'warning',
        entityId: item.id,
        message: `Phân giải "${item.id}" thu ${pv.stones} LT >= giá gốc ${item.price} LT.`,
      });
    } else {
      passed += 1;
    }
  }

  // 5. Vạn Bảo common goods pricing integrity
  let vanBaoGoodsChecked = 0;
  for (const g of VAN_BAO_COMMON_GOOD_IDS) {
    vanBaoGoodsChecked += 1;
    const it = ITEM_MAP[g.itemId];
    if (!it || !Number.isFinite(it.price) || it.price <= 0) {
      blocked += 1;
      issues.push({
        ruleId: 'economy.currency_delta_valid',
        severity: 'critical',
        entityId: g.itemId,
        message: `Hàng Vạn Bảo "${g.itemId}" thiếu hoặc giá không hợp lệ.`,
      });
    } else {
      passed += 1;
    }
  }

  return {
    itemsPriceChecked,
    priceAnomalies,
    arbitrageWarnings,
    craftingRecipesChecked,
    synthesisRecipesChecked,
    salvageChecked,
    salvageAnomalies,
    vanBaoGoodsChecked,
    passed,
    warned,
    blocked,
    issues,
  };
}
