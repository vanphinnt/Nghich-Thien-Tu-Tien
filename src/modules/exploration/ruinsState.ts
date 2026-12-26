// ============================================================================
// EXPLORATION MODULE – RUIN PROGRESS STATE (Canonical Owner)
// ============================================================================

import type { PlayerState, RuinProgressState } from "../../types/game";

export function createInitialRuinProgress(): RuinProgressState {
  return {
    solvedRuinIds: [],
    defeatedGuardianRuinIds: [],
    claimedInheritanceIds: [],
    discoveredClues: [],
    explorationCounts: {},
  };
}

export function ensureRuinProgress(player: PlayerState): PlayerState {
  if (player.ruinProgress) return player;
  return { ...player, ruinProgress: createInitialRuinProgress() };
}

