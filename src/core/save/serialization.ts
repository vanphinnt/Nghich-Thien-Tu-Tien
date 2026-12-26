// ============================================================================
// CORE SAVE SERIALIZATION, ERRORS & VALIDATION (Schema v5 Compatible)
// Extracted verbatim from src/engine/storage.ts with zero behavior change.
// ============================================================================

import { EQUIP_SLOT_ORDER } from "../../data/equipmentData";
import { isValidWorldTimeSpeed } from "../../engine/worldTime";
import type { EquipSlot, GameSaveData } from "../../types/game";
import { CURRENT_SCHEMA_VERSION } from "./schema";

export interface SaveSlotMeta {
  saveId: string;
  label: string;
  savedAt: string;
  playerName: string;
  realmIndex: number;
  stage: number;
  day: number;
  schemaVersion: number;
  hasBackup: boolean;
}

export interface SaveBackupMeta {
  saveId: string;
  savedAt: string;
  reason: string;
  schemaVersion: number;
  playerName?: string;
}

export interface StoredBackupRecord extends SaveBackupMeta {
  raw: unknown;
}

export interface SaveLoadOutcome {
  ok: boolean;
  data?: GameSaveData;
  migrated?: boolean;
  recoveredFromBackup?: boolean;
  hasBackup?: boolean;
  errorCode?: 'NOT_FOUND' | 'INVALID' | 'TOO_NEW' | 'MIGRATION_FAILED';
  message?: string;
}

export class SaveSchemaTooNewError extends Error {
  readonly saveVersion: number;
  readonly currentVersion: number;

  constructor(saveVersion: number, currentVersion = CURRENT_SCHEMA_VERSION) {
    super(
      `Bản lưu thuộc phiên bản dữ liệu mới hơn (v${saveVersion} > v${currentVersion}). Vui lòng cập nhật game trước khi tải để tránh mất dữ liệu.`
    );
    this.name = 'SaveSchemaTooNewError';
    this.saveVersion = saveVersion;
    this.currentVersion = currentVersion;
  }
}

export class SaveValidationError extends Error {
  constructor(message = 'Dữ liệu bản lưu không hợp lệ hoặc bị hỏng.') {
    super(message);
    this.name = 'SaveValidationError';
  }
}

export class SaveMigrationError extends Error {
  constructor(message = 'Không thể nâng cấp định dạng bản lưu cũ.') {
    super(message);
    this.name = 'SaveMigrationError';
  }
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function getRawSchemaVersion(raw: unknown): number {
  if (!isPlainObject(raw)) return 0;
  if (isFiniteNumber(raw.schemaVersion) && raw.schemaVersion > 0) return Math.floor(raw.schemaVersion);
  if (isFiniteNumber(raw.version) && raw.version > 0) return Math.floor(raw.version);
  return 1;
}

/**
 * Validates required structural invariants of a save object without mutating it.
 */
export function validateSaveData(raw: unknown): raw is GameSaveData {
  if (!isPlainObject(raw)) return false;

  const player = raw.player;
  const world = raw.world;
  if (!isPlainObject(player) || !isPlainObject(world)) return false;

  if (typeof player.name !== 'string' || player.name.trim().length === 0) return false;
  if (!isFiniteNumber(player.realmIndex) || player.realmIndex < 0 || player.realmIndex > 9) return false;
  if (!isFiniteNumber(player.stage) || player.stage < 1 || player.stage > 9) return false;
  if (!isFiniteNumber(player.spiritStones) || player.spiritStones < 0) return false;
  if (!Array.isArray(player.inventory)) return false;
  for (const item of player.inventory) {
    if (!isPlainObject(item)) return false;
    if (typeof item.itemId !== 'string' || item.itemId.trim().length === 0) return false;
    if (!isFiniteNumber(item.qty) || !Number.isInteger(item.qty) || item.qty < 0) return false;
  }

  if (player.karma !== undefined && !isFiniteNumber(player.karma)) return false;

  if (player.factionRelations !== undefined) {
    if (!isPlainObject(player.factionRelations)) return false;
    for (const val of Object.values(player.factionRelations)) {
      if (!isFiniteNumber(val)) return false;
    }
  }

  if (player.beasts !== undefined) {
    if (!Array.isArray(player.beasts)) return false;
    for (const b of player.beasts) {
      if (!isPlainObject(b)) return false;
      if (typeof b.uid !== 'string' || b.uid.trim().length === 0) return false;
      if (typeof b.beastId !== 'string' || b.beastId.trim().length === 0) return false;
      if (!isFiniteNumber(b.level) || b.level < 1 || b.level > 20) return false;
      if (!isFiniteNumber(b.exp) || b.exp < 0) return false;
      if (!isFiniteNumber(b.loyalty) || b.loyalty < 0 || b.loyalty > 100) return false;
    }
  }

  if (player.disciples !== undefined) {
    if (!Array.isArray(player.disciples)) return false;
    for (const d of player.disciples) {
      if (!isPlainObject(d)) return false;
      if (typeof d.uid !== 'string' || d.uid.trim().length === 0) return false;
      if (typeof d.name !== 'string' || d.name.trim().length === 0) return false;
      if (!isFiniteNumber(d.realmIndex) || d.realmIndex < 0 || d.realmIndex > 9) return false;
      if (!isFiniteNumber(d.stage) || d.stage < 1 || d.stage > 9) return false;
      if (!isFiniteNumber(d.age) || d.age < 0) return false;
      if (!isFiniteNumber(d.lifespan) || d.lifespan <= 0) return false;
    }
  }

  const stats = player.stats;
  if (!isPlainObject(stats)) return false;
  for (const key of ['hp', 'maxHp', 'mp', 'maxMp', 'atk', 'def', 'spd'] as const) {
    if (!isFiniteNumber(stats[key])) return false;
  }

  if (!isFiniteNumber(world.day) || world.day < 1) return false;
  if (typeof world.locationId !== 'string' || world.locationId.trim().length === 0) return false;

  if (world.wars !== undefined) {
    if (!Array.isArray(world.wars)) return false;
    for (const w of world.wars) {
      if (!isPlainObject(w)) return false;
      if (typeof w.id !== 'string' || typeof w.attackerId !== 'string' || typeof w.defenderId !== 'string') return false;
      if (w.status !== 'preparing' && w.status !== 'active' && w.status !== 'truce' && w.status !== 'ended') {
        return false;
      }
      if (!isFiniteNumber(w.warScore)) return false;
    }
  }

  if (world.auction !== undefined && world.auction !== null) {
    if (!isPlainObject(world.auction)) return false;
    const status = world.auction.status;
    if (status !== 'open' && status !== 'ended' && status !== 'settled') return false;
    if (!Array.isArray(world.auction.lots)) return false;
    for (const lot of world.auction.lots) {
      if (!isPlainObject(lot)) return false;
      if (!isFiniteNumber(lot.startPrice) || lot.startPrice < 0) return false;
      if (!isFiniteNumber(lot.currentBid) || lot.currentBid < 0) return false;
      if (!isFiniteNumber(lot.qty) || !Number.isInteger(lot.qty) || lot.qty < 1) return false;
      if (lot.escrowedStones !== undefined && (!isFiniteNumber(lot.escrowedStones) || lot.escrowedStones < 0)) {
        return false;
      }
    }
  }

  if (!Array.isArray(raw.npcs)) return false;
  for (const npc of raw.npcs) {
    if (!isPlainObject(npc)) return false;
    if (typeof npc.id !== 'string' || typeof npc.name !== 'string' || typeof npc.alive !== 'boolean') {
      return false;
    }
  }

  if (raw.quests !== undefined && !Array.isArray(raw.quests)) return false;
  if (raw.logs !== undefined && !Array.isArray(raw.logs)) return false;

  // Phase 4 invariants
  if (
    player.foundationStability !== undefined &&
    (!isFiniteNumber(player.foundationStability) || player.foundationStability < 0 || player.foundationStability > 100)
  ) {
    return false;
  }
  if (
    player.mindset !== undefined &&
    (!isFiniteNumber(player.mindset) || player.mindset < 0 || player.mindset > 100)
  ) {
    return false;
  }
  if (
    player.pillToxin !== undefined &&
    (!isFiniteNumber(player.pillToxin) || player.pillToxin < 0 || player.pillToxin > 100)
  ) {
    return false;
  }
  if (
    player.weakenedDays !== undefined &&
    (!isFiniteNumber(player.weakenedDays) || player.weakenedDays < 0)
  ) {
    return false;
  }

  if (player.pillQualityMap !== undefined) {
    if (!isPlainObject(player.pillQualityMap)) return false;
    for (const qObj of Object.values(player.pillQualityMap)) {
      if (!isPlainObject(qObj)) return false;
      for (const cnt of Object.values(qObj)) {
        if (cnt !== undefined && (!isFiniteNumber(cnt) || !Number.isInteger(cnt) || cnt < 0)) {
          return false;
        }
      }
    }
  }

  if (player.forgedEquipments !== undefined) {
    if (!Array.isArray(player.forgedEquipments)) return false;
    const seenUids = new Set<string>();
    for (const eq of player.forgedEquipments) {
      if (!isPlainObject(eq)) return false;
      if (typeof eq.uid !== 'string' || eq.uid.trim().length === 0) return false;
      if (seenUids.has(eq.uid)) return false;
      seenUids.add(eq.uid);
      if (!EQUIP_SLOT_ORDER.includes(eq.slot as EquipSlot)) return false;
      if (
        !isFiniteNumber(eq.durability) ||
        !isFiniteNumber(eq.maxDurability) ||
        eq.maxDurability <= 0 ||
        eq.durability < 0 ||
        eq.durability > eq.maxDurability
      ) {
        return false;
      }
    }
  }

  if (player.deployedFormations !== undefined) {
    if (!Array.isArray(player.deployedFormations)) return false;
    const seenFormUids = new Set<string>();
    const seenFormTypes = new Set<string>();
    for (const fm of player.deployedFormations) {
      if (!isPlainObject(fm)) return false;
      if (typeof fm.uid !== 'string' || fm.uid.trim().length === 0 || seenFormUids.has(fm.uid)) return false;
      if (typeof fm.typeId !== 'string' || fm.typeId.trim().length === 0 || seenFormTypes.has(fm.typeId)) return false;
      seenFormUids.add(fm.uid);
      seenFormTypes.add(fm.typeId);
      if (!isFiniteNumber(fm.daysLeft) || fm.daysLeft < 0) return false;
      if (!isFiniteNumber(fm.maxDays) || fm.maxDays <= 0) return false;
    }
  }

  if (player.cave !== undefined) {
    if (!isPlainObject(player.cave)) return false;
    if (player.cave.status !== 'none' && player.cave.status !== 'rented' && player.cave.status !== 'owned') {
      return false;
    }
    if (!isFiniteNumber(player.cave.grade) || player.cave.grade < 0 || player.cave.grade > 5) return false;
    if (!isFiniteNumber(player.cave.arrearsDays) || player.cave.arrearsDays < 0) return false;
    if (player.cave.buildings !== undefined) {
      if (!isPlainObject(player.cave.buildings)) return false;
      for (const b of Object.values(player.cave.buildings)) {
        if (!isPlainObject(b)) return false;
        if (!isFiniteNumber(b.level) || b.level < 0 || b.level > 5) return false;
        if (b.upgradingDaysLeft !== undefined && (!isFiniteNumber(b.upgradingDaysLeft) || b.upgradingDaysLeft < 0)) {
          return false;
        }
      }
    }
    if (player.cave.gardenPlots !== undefined) {
      if (!Array.isArray(player.cave.gardenPlots)) return false;
      for (const plot of player.cave.gardenPlots) {
        if (!isPlainObject(plot)) return false;
        if (!isFiniteNumber(plot.growthDays) || plot.growthDays < 0) return false;
        if (!isFiniteNumber(plot.requiredDays) || plot.requiredDays < 0) return false;
        if (!isFiniteNumber(plot.qualityScore) || plot.qualityScore < 0 || plot.qualityScore > 100) return false;
      }
    }
  }

  if (player.seclusion !== undefined) {
    if (!isPlainObject(player.seclusion)) return false;
    if (typeof player.seclusion.active !== 'boolean') return false;
    if (!isFiniteNumber(player.seclusion.plannedDays) || player.seclusion.plannedDays < 1) return false;
    if (!isFiniteNumber(player.seclusion.elapsedDays) || player.seclusion.elapsedDays < 0) return false;
    if (!isFiniteNumber(player.seclusion.spendStonesPerDay) || player.seclusion.spendStonesPerDay < 0) return false;
    if (!isFiniteNumber(player.seclusion.carryExp) || player.seclusion.carryExp < 0) return false;
  }

  if (player.secretRealmRun !== undefined && player.secretRealmRun !== null) {
    if (!isPlainObject(player.secretRealmRun)) return false;
    if (typeof player.secretRealmRun.realmId !== 'string' || player.secretRealmRun.realmId.trim().length === 0) {
      return false;
    }
    if (
      !isFiniteNumber(player.secretRealmRun.floor) ||
      !isFiniteNumber(player.secretRealmRun.maxFloors) ||
      player.secretRealmRun.floor < 1 ||
      player.secretRealmRun.floor > player.secretRealmRun.maxFloors
    ) {
      return false;
    }
    if (!isFiniteNumber(player.secretRealmRun.stamina) || player.secretRealmRun.stamina < 0) return false;
    if (!isFiniteNumber(player.secretRealmRun.dangerLevel) || player.secretRealmRun.dangerLevel < 0) return false;
    if (!isFiniteNumber(player.secretRealmRun.lootStones) || player.secretRealmRun.lootStones < 0) return false;
    if (!isFiniteNumber(player.secretRealmRun.lootExp) || player.secretRealmRun.lootExp < 0) return false;
  }

  if (player.ruinProgress !== undefined) {
    if (!isPlainObject(player.ruinProgress)) return false;
    if (!Array.isArray(player.ruinProgress.solvedRuinIds)) return false;
    if (!Array.isArray(player.ruinProgress.defeatedGuardianRuinIds)) return false;
    if (!Array.isArray(player.ruinProgress.claimedInheritanceIds)) return false;
    if (!Array.isArray(player.ruinProgress.discoveredClues)) return false;
  }

  if (world.secretRealms !== undefined) {
    if (!isPlainObject(world.secretRealms)) return false;
    for (const sr of Object.values(world.secretRealms)) {
      if (!isPlainObject(sr)) return false;
      if (!isFiniteNumber(sr.openDaysLeft) || sr.openDaysLeft < 0) return false;
      if (!isFiniteNumber(sr.cooldownDaysLeft) || sr.cooldownDaysLeft < 0) return false;
      if (!isFiniteNumber(sr.sessionCount) || sr.sessionCount < 0) return false;
      if (typeof sr.enteredInCurrentSession !== 'boolean') return false;
    }
  }

  if (world.worldTime !== undefined) {
    if (!isPlainObject(world.worldTime)) return false;
    if (typeof world.worldTime.running !== 'boolean') return false;
    if (!isValidWorldTimeSpeed(world.worldTime.speedMultiplier)) return false;
    if (!isFiniteNumber(world.worldTime.lastProcessedAt) || world.worldTime.lastProcessedAt < 0) {
      return false;
    }
    if (
      !isFiniteNumber(world.worldTime.fractionalDayProgress) ||
      world.worldTime.fractionalDayProgress < 0 ||
      world.worldTime.fractionalDayProgress >= 1
    ) {
      return false;
    }
  }

  // Stage 8B optional autonomous world simulation invariants
  if (world.simRngState !== undefined && (!isFiniteNumber(world.simRngState) || world.simRngState < 0)) {
    return false;
  }
  if (world.worldEvents !== undefined) {
    if (!Array.isArray(world.worldEvents)) return false;
    for (const ev of world.worldEvents) {
      if (!isPlainObject(ev)) return false;
      if (typeof ev.id !== 'string' || typeof ev.kind !== 'string' || typeof ev.title !== 'string') {
        return false;
      }
      if (!isFiniteNumber(ev.startDay)) return false;
    }
  }
  if (world.processedEventIds !== undefined) {
    if (!Array.isArray(world.processedEventIds) || world.processedEventIds.some((id) => typeof id !== 'string')) {
      return false;
    }
  }
  if (world.destroyedFactionIds !== undefined) {
    if (!Array.isArray(world.destroyedFactionIds) || world.destroyedFactionIds.some((id) => typeof id !== 'string')) {
      return false;
    }
  }
  if (world.claimedWorldOpportunityIds !== undefined) {
    if (
      !Array.isArray(world.claimedWorldOpportunityIds) ||
      world.claimedWorldOpportunityIds.some((id) => typeof id !== 'string')
    ) {
      return false;
    }
  }
  if (world.locationOccupiedUntilDay !== undefined) {
    if (!isPlainObject(world.locationOccupiedUntilDay)) return false;
    for (const v of Object.values(world.locationOccupiedUntilDay)) {
      if (!isFiniteNumber(v)) return false;
    }
  }
  if (world.lastPlayerSectStipendDay !== undefined && !isFiniteNumber(world.lastPlayerSectStipendDay)) {
    return false;
  }
  if (world.factions !== undefined) {
    if (!isPlainObject(world.factions)) return false;
    for (const fac of Object.values(world.factions)) {
      if (!isPlainObject(fac)) return false;
      if (fac.destroyed !== undefined && typeof fac.destroyed !== 'boolean') return false;
    }
  }

  return true;
}

export function defaultNumber(v: unknown, fallback: number): number {
  return isFiniteNumber(v) ? v : fallback;
}

export function defaultBoolean(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

/**
 * Idempotent backward-compatible migration pipeline.
 * Preserves all items, spirit stones, NPCs, quests, logs, and world position without granting free resources.
 * Throws SaveSchemaTooNewError for future versions and SaveValidationError/SaveMigrationError on invalid data.
 */
export function exportSaveJson(data: GameSaveData): string {
  return JSON.stringify(data, null, 2);
}
