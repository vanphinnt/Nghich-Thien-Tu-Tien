// ============================================================================
// CORE RUNTIME SIM CONTEXT CONTRACT (Type-only leaf, zero runtime deps)
// Shared by simulation orchestration and world time without circular imports.
// ============================================================================

import type {
  EndingId,
  GameSaveData,
  LogEntry,
  NpcState,
  PlayerState,
  QuestState,
  WorldState,
} from '../../types/game';

export interface SimContext {
  player: PlayerState;
  world: WorldState;
  npcs: NpcState[];
  quests: QuestState[];
  logs: LogEntry[];
  gameOverReason: string | null;
  endingType: 'death' | 'lifespan' | 'ascension' | null;
  endingId?: EndingId | null;
  endingSummary?: GameSaveData['endingSummary'];
}
