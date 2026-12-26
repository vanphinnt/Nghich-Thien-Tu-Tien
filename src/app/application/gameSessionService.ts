// ============================================================================
// APPLICATION SERVICE – GAME SESSION, SOCIAL, SECTS, PETS & EVENTS
// Decouples UI layer from simulation.ts session/social ports.
// ============================================================================

export {
  addCustomBeastSkillAction,
  betrayNpcNarrativeAction,
  breakRomanceAction,
  cancelTimedActivityAction,
  careForBeastAction,
  confessRomanceAction,
  createInitialGame,
  doSectMission,
  executeDialogueChoiceAction,
  formatDate,
  formatFullNumericDate,
  foundFaction,
  interactNpc,
  interactWithFactionAction,
  joinSect,
  leaveSect,
  participateInWarAction,
  promoteSectRank,
  recruitDisciple,
  removeCustomBeastSkillAction,
  resolveEventChoice,
  toggleActiveBeast,
  type CreateCharacterInput,
  type SimContext,
} from '../../engine/simulation';
