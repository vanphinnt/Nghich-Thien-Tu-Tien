// ============================================================================
// THIÊN ĐẠO V1.0 – ECONOMY BALANCE RULES (WARN ONLY BY DEFAULT)
// Reuses SHOP_SELL_MULT from gameData; never auto-modifies prices.
// ============================================================================

import { SHOP_SELL_MULT } from '../../../../data/gameData';
import type { ItemDef } from '../../../../types/game';
import type { GovernanceRule, GovernanceViolation } from '../../types';

export interface EconomyTradeCandidate {
  buyPrice: number;
  sellPrice: number;
  item?: ItemDef;
}

export const economyBuySellArbitrageRule: GovernanceRule = {
  id: 'economy.buy_sell_arbitrage',
  version: '1.0.0',
  domain: 'economy',
  severity: 'warning',
  kind: 'balance',
  precedence: 'balance_warning',
  priority: 50,
  appliesTo: ['economy_trade', 'candidate'],
  description: 'Cảnh báo mất cân bằng khi giá bán lại >= giá mua (nguy cơ vòng lặp mua-bán sinh lời).',
  enabled: true,
  remediation: 'Kiểm tra hệ số giá bán (SHOP_SELL_MULT) và giảm giá cục bộ.',
  evaluate(entity, context): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const cand = entity as Partial<EconomyTradeCandidate>;
    if (typeof cand.buyPrice === 'number' && typeof cand.sellPrice === 'number') {
      if (cand.buyPrice > 0 && cand.sellPrice >= cand.buyPrice) {
        return [
          {
            ruleId: 'economy.buy_sell_arbitrage',
            severity: 'warning',
            entityType: 'economy_trade',
            entityId: cand.item?.id ?? context.entityId,
            fieldPath: 'sellPrice',
            actual: { buyPrice: cand.buyPrice, sellPrice: cand.sellPrice },
            expected: `sellPrice < buyPrice (default mult ${SHOP_SELL_MULT})`,
            message: `Phát hiện nguy cơ chênh lệch mua-bán: bán (${cand.sellPrice}) >= mua (${cand.buyPrice}).`,
            kind: 'balance',
            precedence: 'balance_warning',
            violationAction: 'warn',
          },
        ];
      }
    }
    return [];
  },
};

export const ECONOMY_RULES: GovernanceRule[] = [economyBuySellArbitrageRule];
