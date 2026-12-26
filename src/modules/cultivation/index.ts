// ============================================================================
// CULTIVATION MODULE – PUBLIC API & MANIFEST
// ============================================================================

import type { DomainModuleManifest } from '../contracts';
import {
  MAX_REALM_INDEX,
  MAX_STAGE,
  MIN_STAGE,
  getUnifiedExpRequired,
} from './expFormula';

export { MAX_REALM_INDEX, MAX_STAGE, MIN_STAGE, getUnifiedExpRequired };

export const cultivationModuleApi = {
  MAX_REALM_INDEX,
  MIN_STAGE,
  MAX_STAGE,
  getUnifiedExpRequired,
} as const;

export const CULTIVATION_MODULE_MANIFEST: DomainModuleManifest<typeof cultivationModuleApi> = {
  id: 'cultivation',
  version: '1.0.0',
  displayName: 'Cultivation & Realm Progression Module',
  ownership: ['PlayerState.realmIndex', 'PlayerState.stage', 'PlayerState.exp', 'PlayerState.bottleneck'],
  allowedDependencies: [],
  governanceGates: [
    {
      gateId: 'progression.realm_transition_valid',
      description: 'Validates realm/stage EXP curve monotonicity and breakthrough prerequisites.',
      enforcedBy: 'tiendao_governance',
      domains: ['progression', 'techniques'],
    },
  ],
  api: cultivationModuleApi,
};
