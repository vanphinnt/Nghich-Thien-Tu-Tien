// ============================================================================
// APPLICATION SERVICE – WORLD TIME
// Decouples UI layer from src/engine/worldTime.ts.
// ============================================================================

export {
  ACTION_GAME_DAYS,
  BASE_DAY_DURATION_MS,
  WORLD_TIME_SPEED_OPTIONS,
  changeWorldTimeSpeed,
  ensureWorldTimeOnContext,
  formatGameActionDuration,
  formatGameActionDurationRange,
  getBlockerMessage,
  normalizeWorldTimeState,
  pauseWorldTime,
  pauseWorldTimeIfNeeded,
  projectWorldTimeDisplay,
  resolveWorldTimeBlocker,
  startWorldTime,
  stepOneGameDay,
  syncWorldTime,
  syncWorldTimeAsync,
} from '../../engine/worldTime';
