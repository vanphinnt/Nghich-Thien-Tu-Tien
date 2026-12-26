// ============================================================================
// THIÊN ĐẠO V1.1 – PROVENANCE PERSISTENCE BRIDGE (SCHEMA V5 COMPATIBLE)
// - Persists per-item acquisition provenance inside optional PlayerState.itemProvenance
//   (no CURRENT_SCHEMA_VERSION bump, zero required save v5 field changes).
// - Optionally snapshots recent governance audit/rejected entries to browser
//   localStorage under a dedicated sidecar key when available, falling back
//   transparently to in-memory storage in headless/Node environments.
// ============================================================================

import type { ItemAcquisitionSource, ItemAcquisitionSourceType, PlayerState } from '../../../types/game';
import { appendItemProvenance } from '../../../modules/items/provenance';
import type { GovernanceAuditEntry, GovernanceProvenance } from '../types';

export const GOVERNANCE_SIDECAR_STORAGE_KEY = 'nttt_thien_dao_audit_sidecar_v1';
export const MAX_SIDECAR_AUDIT_ENTRIES = 200;

export interface PersistenceCapabilities {
  saveSchemaVersion: 5;
  playerItemProvenancePersistedInV5: boolean;
  sidecarStorageAvailable: boolean;
  sidecarStorageKey: string;
  fullAuditLogPersisted: boolean;
  modeNote: string;
}

export interface GovernanceAuditSidecarSnapshot {
  version: '1.1.0';
  savedAtIso: string;
  rulesetVersion: string;
  recentAuditEntries: GovernanceAuditEntry[];
  rejectedCandidates: Array<{
    entityId: string;
    sourceType: string;
    sourceId?: string;
    status: string;
    worldDay?: number;
    reason: string;
  }>;
  provenanceSummary: {
    totalRecords: number;
    newGenerationCount: number;
    newSupplyCount: number;
    legacyOwnershipCount: number;
    withExceptionCount: number;
  };
}

function mapToV5SourceType(sourceType: string): ItemAcquisitionSourceType {
  switch (sourceType) {
    case 'ordinary_shop':
    case 'city_shop':
    case 'inn_shop':
    case 'merchant_guild':
    case 'van_bao_thuong_minh':
      return 'shop';
    case 'sect_treasury':
    case 'sect_shop':
      return 'sect_shop';
    case 'npc_trade':
    case 'npc_inventory':
      return 'npc_trade';
    case 'quest_reward':
    case 'story_quest':
      return 'quest';
    case 'boss_drop':
    case 'roaming_boss':
      return 'loot_boss';
    case 'random_drop':
    case 'combat_drop':
      return 'loot_enemy';
    case 'secret_realm':
      return 'secret_realm';
    case 'ancient_ruin':
    case 'independent_inheritance':
      return 'ruin';
    case 'auction':
      return 'auction';
    case 'crafting':
    case 'synthesis':
      return 'craft';
    case 'cave_garden':
      return 'gather';
    case 'disciple_task':
      return 'disciple';
    case 'rare_event':
    case 'narrative_dialogue':
      return 'event';
    case 'starter_origin':
    case 'starter_grant':
      return 'initial';
    default:
      return 'event';
  }
}

export function toV5ItemAcquisitionSource(
  provenance: Pick<GovernanceProvenance, 'sourceType' | 'sourceId' | 'worldDay' | 'locationId' | 'exceptionIds' | 'policyIds'>,
  fallbackLabel?: string
): ItemAcquisitionSource {
  const excNote =
    provenance.exceptionIds && provenance.exceptionIds.length > 0
      ? ` [EX:${provenance.exceptionIds.join(',')}]`
      : '';
  return {
    sourceType: mapToV5SourceType(provenance.sourceType),
    sourceLabel: fallbackLabel ?? `${provenance.sourceType}${provenance.sourceId ? `:${provenance.sourceId}` : ''}`,
    detail: `[TD:${provenance.policyIds.length}p]${excNote}`,
    locationName: provenance.locationId,
    day: provenance.worldDay,
  };
}

export function attachV5ItemProvenance(
  player: PlayerState,
  itemId: string,
  qty: number,
  provenance: GovernanceProvenance,
  existingSource?: ItemAcquisitionSource
): PlayerState {
  if (qty <= 0) return player;
  const source: ItemAcquisitionSource = existingSource
    ? {
        ...existingSource,
        detail: [
          existingSource.detail,
          provenance.exceptionIds?.length ? `EX:${provenance.exceptionIds.join(',')}` : '',
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
      }
    : toV5ItemAcquisitionSource(provenance);
  return appendItemProvenance(player, itemId, qty, source);
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) return null;
    const ls = globalThis.localStorage;
    if (!ls || typeof ls.getItem !== 'function' || typeof ls.setItem !== 'function') return null;
    return ls;
  } catch {
    return null;
  }
}

export function getPersistenceCapabilities(): PersistenceCapabilities {
  const hasLs = getSafeLocalStorage() !== null;
  return {
    saveSchemaVersion: 5,
    playerItemProvenancePersistedInV5: true,
    sidecarStorageAvailable: hasLs,
    sidecarStorageKey: GOVERNANCE_SIDECAR_STORAGE_KEY,
    fullAuditLogPersisted: hasLs,
    modeNote: hasLs
      ? 'Item provenance lưu trong player.itemProvenance (save v5); audit log rút gọn lưu ở sidecar localStorage riêng.'
      : 'Item provenance lưu trong player.itemProvenance (save v5); audit log & full ledger lưu in-memory trong môi trường không có localStorage.',
  };
}

export function saveGovernanceAuditSnapshot(snapshot: GovernanceAuditSidecarSnapshot): boolean {
  const ls = getSafeLocalStorage();
  if (!ls) return false;
  try {
    const compact: GovernanceAuditSidecarSnapshot = {
      ...snapshot,
      recentAuditEntries: snapshot.recentAuditEntries.slice(-MAX_SIDECAR_AUDIT_ENTRIES),
      rejectedCandidates: snapshot.rejectedCandidates.slice(-MAX_SIDECAR_AUDIT_ENTRIES),
    };
    ls.setItem(GOVERNANCE_SIDECAR_STORAGE_KEY, JSON.stringify(compact));
    return true;
  } catch {
    return false;
  }
}

export function loadGovernanceAuditSnapshot(): GovernanceAuditSidecarSnapshot | null {
  const ls = getSafeLocalStorage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(GOVERNANCE_SIDECAR_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GovernanceAuditSidecarSnapshot;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.recentAuditEntries)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
