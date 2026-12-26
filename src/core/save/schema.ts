// ============================================================================
// CORE SAVE SCHEMA CONSTANTS (Zero domain/engine dependencies)
// Preserves Save Schema v5 invariant across all engines & storage layers.
// ============================================================================

export const CURRENT_SCHEMA_VERSION = 5;
export const AUTO_SAVE_ID = 'autosave';
export const MANUAL_SLOT_IDS: readonly string[] = ['slot_1', 'slot_2', 'slot_3'];
