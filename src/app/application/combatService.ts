// ============================================================================
// APPLICATION SERVICE – COMBAT, COMPANIONS & BOSSES
// Decouples UI layer from simulation.ts combat orchestration ports.
// ============================================================================

export {
  autoPlayCompanionTurnAction,
  autoPlayPlayerTurnAction,
  executeComboAction,
  executeCompanionAction,
  executeEnemyTurn,
  executePlayerCombatAction,
  finalizeCombatOutcome,
  initEnemyCombat,
  initNpcCombat,
  recallCompanionAction,
  selectEnemyTargetAction,
  setAutoBattleModeAction,
  setCompanionControlModeAction,
  settleFinishedCombat,
  startNpcCombat,
  startRoamingBossCombatAction,
  startWorldBossCombat,
  summonCompanionAction,
} from '../../engine/simulation';
