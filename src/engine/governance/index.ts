// ============================================================================
// THIÊN ĐẠO V1.0 – BARREL EXPORT & DEFAULT SINGLETON
// World Rule & Governance System for Nghịch Thiên Tu Tiên.
// Default mode: 'audit' (non-breaking for legacy save v5 & existing engines).
// ============================================================================

export * from './version';
export * from './constants';
export * from './types';

export * from './registry/RuleMetadata';
export * from './registry/RuleRegistry';
export * from './registry/registerDefaultRules';

export * from './core/GovernanceContext';
export * from './core/GovernanceDecisionEngine';
export * from './core/GovernancePipeline';
export * from './core/GovernanceService';
export * from './core/GovernanceTransaction';

export * from './provenance/ProvenanceTypes';
export * from './provenance/ProvenanceService';
export * from './provenance/ProvenancePersistence';

export * from './exceptions/ExceptionTypes';
export * from './exceptions/ExceptionManager';

export * from './audit/GovernanceAudit';
export * from './audit/AuditReport';
export * from './audit/Reconciliation';
export * from './audit/WorldAudit';

export * from './supply/sourceInventory';
export * from './supply/supplyContext';
export * from './supply/supplyPolicies';
export * from './supply/generationPipeline';
export * from './runtimeHook';
export * from './runtimeHookV12';
export * from './runtimeHookV13';

export * from './dece/deceTypes';
export * from './dece/CompatibilityRegistry';
export * from './dece/SourceAuthorityManager';
export * from './dece/SchemaEvolutionManager';
export * from './dece/DataEnrichmentEngine';
export * from './dece/DataReconciliationEngine';
export * from './dece/CompatibilityValidator';
export * from './dece/RecoveryQuarantineManager';
export * from './dece/ChangeJournal';
export * from './dece/deceCache';
export * from './dece/DecePipeline';
export * from './dece/profiles/registerBuiltinProfiles';

export * from './entities/entityTypes';
export * from './entities/EntityIdentityManager';
export * from './entities/EntityLifecycleManager';

export * from './economy/economyTypes';
export * from './economy/currencyRules';
export * from './economy/resourceRules';
export * from './economy/economyAdapters';
export * from './economy/economyAudit';

export * from './transactions/transactionTypes';
export * from './transactions/transactionLedger';
export * from './transactions/transactionRules';
export * from './transactions/transactionPipeline';
export * from './transactions/transactionAdapters';

export * from './rewards/rewardTypes';
export * from './rewards/rewardRulesV12';
export * from './rewards/rewardAudit';

export * from './progression/progressionTypes';
export * from './progression/progressionRules';
export * from './progression/progressionAdapters';
export * from './progression/progressionAudit';

export * from './exploitDetection/exploitTypes';
export * from './exploitDetection/exploitDetectors';
export * from './exploitDetection/exploitScanner';

export * from './audit/v12CoverageInventory';
export * from './audit/v13EntityCoverageInventory';
export * from './audit/entityAuditV13';

export * from './rules/domainBoundaries';
export * from './rules/common/commonRules';
export * from './rules/items/itemRules';
export * from './rules/techniques/techniqueRules';
export * from './rules/equipment/equipmentRules';
export * from './rules/shops/shopRules';
export * from './rules/economy/economyRules';
export * from './rules/rewards/rewardRules';
export * from './rules/entities/npcRules';
export * from './rules/entities/bossRules';
export * from './rules/entities/factionSectRules';
export * from './rules/entities/locationRules';
export * from './rules/entities/eventQuestRules';
export * from './rules/dece/deceRules';

export * from './adapters/LegacyDataAdapter';
export * from './adapters/ItemGovernanceAdapter';
export * from './adapters/TechniqueGovernanceAdapter';
export * from './adapters/ShopGovernanceAdapter';

import {
  type GovernanceService,
  type GovernanceServiceOptions,
} from './core/GovernanceService';
import {
  createGovernanceServiceWithDefaultRules,
  getSharedGovernanceService,
} from './serviceProvider';

export * from './serviceProvider';

export function createDefaultGovernanceService(
  opts?: Omit<GovernanceServiceOptions, 'registry'>
): GovernanceService {
  return createGovernanceServiceWithDefaultRules(opts);
}

export * from './registry/policyCatalog';
export * from './sessionLifecycle';

export function getGovernanceService(): GovernanceService {
  return getSharedGovernanceService();
}
