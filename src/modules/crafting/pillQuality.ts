// ============================================================================
// CRAFTING MODULE – PILL QUALITY COMPATIBILITY RE-EXPORT
// Canonical implementation now lives in src/modules/inventory/pillQuality.ts
// to keep module dependencies strictly unidirectional (crafting -> inventory).
// ============================================================================

export {
  addPillQuality,
  consumePillQuality,
  getPillQualityBreakdown,
  prunePillQualityToInventory,
} from '../inventory/pillQuality';
