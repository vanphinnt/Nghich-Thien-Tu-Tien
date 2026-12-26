// ============================================================================
// THIÊN ĐẠO V1.0 – DEFAULT RULE REGISTRATION
// Idempotently registers all V1.0 domain rule packages into a RuleRegistry.
// ============================================================================

import { CURRENCY_RULES } from '../economy/currencyRules';
import { RESOURCE_RULES } from '../economy/resourceRules';
import { PROGRESSION_RULES } from '../progression/progressionRules';
import { REWARD_V12_RULES } from '../rewards/rewardRulesV12';
import { TRANSACTION_RULES } from '../transactions/transactionRules';
import { COMMON_RULES } from '../rules/common/commonRules';
import { DECE_GOVERNANCE_RULES } from '../rules/dece/deceRules';
import { ECONOMY_RULES } from '../rules/economy/economyRules';
import { BOSS_GOVERNANCE_RULES } from '../rules/entities/bossRules';
import { EVENT_QUEST_GOVERNANCE_RULES } from '../rules/entities/eventQuestRules';
import { FACTION_SECT_GOVERNANCE_RULES } from '../rules/entities/factionSectRules';
import { LOCATION_GOVERNANCE_RULES } from '../rules/entities/locationRules';
import { NPC_GOVERNANCE_RULES } from '../rules/entities/npcRules';
import { EQUIPMENT_RULES } from '../rules/equipment/equipmentRules';
import { ITEM_RULES } from '../rules/items/itemRules';
import { REWARD_RULES } from '../rules/rewards/rewardRules';
import { SHOP_RULES } from '../rules/shops/shopRules';
import { TECHNIQUE_RULES } from '../rules/techniques/techniqueRules';
import type { GovernanceRule } from '../types';
import { RuleRegistry } from './RuleRegistry';

export const DEFAULT_GOVERNANCE_RULES: readonly GovernanceRule[] = [
  ...COMMON_RULES,
  ...ITEM_RULES,
  ...TECHNIQUE_RULES,
  ...EQUIPMENT_RULES,
  ...SHOP_RULES,
  ...ECONOMY_RULES,
  ...REWARD_RULES,
  // Thiên Đạo V1.2 (+26 rules -> 54 total)
  ...CURRENCY_RULES,
  ...RESOURCE_RULES,
  ...TRANSACTION_RULES,
  ...REWARD_V12_RULES,
  ...PROGRESSION_RULES,
  // Thiên Đạo V1.3 (+28 rules -> 82 total)
  ...NPC_GOVERNANCE_RULES,
  ...BOSS_GOVERNANCE_RULES,
  ...FACTION_SECT_GOVERNANCE_RULES,
  ...LOCATION_GOVERNANCE_RULES,
  ...EVENT_QUEST_GOVERNANCE_RULES,
  ...DECE_GOVERNANCE_RULES,
];

export function registerDefaultRules(registry: RuleRegistry): RuleRegistry {
  for (const rule of DEFAULT_GOVERNANCE_RULES) {
    if (!registry.get(rule.id)) {
      registry.register(rule);
    }
  }
  return registry;
}

export function createDefaultRuleRegistry(): RuleRegistry {
  const registry = new RuleRegistry();
  registerDefaultRules(registry);
  return registry;
}
