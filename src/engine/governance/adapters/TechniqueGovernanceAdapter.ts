// ============================================================================
// THIÊN ĐẠO V1.0 – TECHNIQUE & HERITAGE GOVERNANCE ADAPTER
// ============================================================================

import type { HeritageVolumeKey } from '../../../data/stage13/sectHeritageData';
import type { ItemDef, TechniqueDef } from '../../../types/game';
import type { GovernanceService } from '../core/GovernanceService';
import type { GovernanceContext, GovernanceResult } from '../types';

export function validateTechniqueDefinition(
  service: GovernanceService,
  technique: TechniqueDef,
  context?: GovernanceContext
): GovernanceResult {
  return service.validateDefinition(technique, {
    ...context,
    entityType: 'technique',
    entityId: technique?.id,
    targetType: 'definition',
    domains: ['common', 'techniques'],
  });
}

export function validateManualDefinition(
  service: GovernanceService,
  manual: ItemDef,
  context?: GovernanceContext
): GovernanceResult {
  return service.validateDefinition(manual, {
    ...context,
    entityType: 'manual',
    entityId: manual?.id,
    targetType: 'definition',
    domains: ['common', 'techniques'],
  });
}

export function authorizeHeritageVolumeLearning(
  service: GovernanceService,
  params: {
    techId: string;
    manualItem?: ItemDef;
    unlockedVolumes: HeritageVolumeKey[];
    volumeKey?: HeritageVolumeKey;
  },
  context: GovernanceContext
): GovernanceResult {
  return service.authorizeTransition(
    {
      techId: params.techId,
      manualItem: params.manualItem,
      unlockedVolumes: params.unlockedVolumes,
      volumeKey: params.volumeKey,
    },
    {
      ...context,
      operation: 'technique_learn',
      entityType: 'technique_learn',
      entityId: params.techId,
      targetType: 'transition',
      domains: ['techniques'],
    }
  );
}
