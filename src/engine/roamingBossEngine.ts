// ============================================================================
// COMPATIBILITY FACADE – ROAMING BOSS ENGINE
// Canonical implementation lives in src/modules/boss/index.ts.
// Preserved for backward compatibility with existing tests & external callers.
// ============================================================================

export {
  advanceRoamingBosses,
  bossModuleApi,
  ensureRoamingBossDefaults,
  getAllRoamingBossStatuses,
  getRoamingBossesAtLocation,
  resolveRoamingBossDefeat,
  setRoamingBossInCombat,
} from '../modules/boss';
