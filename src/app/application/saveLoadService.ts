// ============================================================================
// APPLICATION SERVICE – SAVE / LOAD
// Decouples UI layer from src/engine/storage.ts.
// ============================================================================

export {
  AUTO_SAVE_ID,
  CURRENT_SCHEMA_VERSION,
  MANUAL_SLOT_IDS,
  createAutosaveController,
  deleteGame,
  exportSaveJson,
  listSaveMetas,
  loadGameWithStatus,
  parseImportedSave,
  restoreFromBackup,
  saveGame,
  type AutosaveController,
  type SaveSlotMeta,
} from '../../engine/storage';
