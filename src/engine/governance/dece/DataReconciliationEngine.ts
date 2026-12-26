// ============================================================================
// THIÊN ĐẠO V1.3 – DECE DATA RECONCILIATION ENGINE
// Non-destructively reconciles cross-entity relationships while enforcing
// SourceAuthorityManager priorities (never erases player_override upgrades).
// ============================================================================

import { SourceAuthorityManager } from './SourceAuthorityManager';
import type {
  DeceComponentProfile,
  DeceExecutionContext,
  DeceValidationIssue,
} from './deceTypes';

export interface ReconciliationResult {
  data: Record<string, unknown>;
  changedFields: string[];
  authorityOverrides: string[];
  issues: DeceValidationIssue[];
  notes: string[];
}

export class DataReconciliationEngine {
  constructor(private readonly authority = new SourceAuthorityManager()) {}

  reconcile(
    profile: DeceComponentProfile,
    record: Record<string, unknown>,
    ctx: DeceExecutionContext
  ): ReconciliationResult {
    let working = { ...record };
    const changedFields: string[] = [];
    const authorityOverrides: string[] = [];
    const issues: DeceValidationIssue[] = [];
    const notes: string[] = [];

    const ct = profile.componentType;

    // 1. Equipment Instance <-> Item Def (preserve upgradedGrade!)
    if (ct === 'equipment_instance') {
      const itemId = typeof working.itemId === 'string' ? working.itemId : undefined;
      const itemDef = itemId ? ctx.definitions?.items?.get(itemId) : undefined;
      if (itemDef) {
        // Resolve effective slot from definition if missing on instance, but keep player slot/upgradedGrade
        const slotDec = this.authority.resolveField({
          fieldPath: 'slot',
          existingValue: working.slot,
          existingSource: 'instance_state',
          candidates: [{ source: 'definition', value: itemDef.equipSlot }],
        });
        if (slotDec.chosenValue !== undefined && working.slot === undefined) {
          working.slot = slotDec.chosenValue;
          changedFields.push('slot');
          notes.push('Reconciled missing slot from ItemDef.');
        }

        // Explicitly honor player_override for upgradedGrade (never overwrite back to itemDef.grade!)
        if (working.upgradedGrade !== undefined) {
          const gradeDec = this.authority.resolveField({
            fieldPath: 'upgradedGrade',
            existingValue: working.upgradedGrade,
            existingSource: 'player_override',
            candidates: [{ source: 'definition', value: itemDef.grade }],
          });
          if (gradeDec.preservedPlayerOverride) {
            authorityOverrides.push(`equipment_instance.upgradedGrade preserved (${String(working.upgradedGrade)})`);
          }
        }
      } else if (itemId) {
        issues.push({
          code: 'reconcile.missing_item_def',
          severity: 'warning',
          fieldPath: 'itemId',
          actual: itemId,
          message: `Equipment instance references unknown itemId "${itemId}" (preserved safely).`,
        });
      }
    }

    // 2. NPC <-> Location / Faction
    if (ct === 'npc') {
      if (typeof working.locationId === 'string' && ctx.definitions?.locations) {
        const loc = ctx.definitions.locations.get(working.locationId);
        if (!loc) {
          issues.push({
            code: 'reconcile.npc_unknown_location',
            severity: 'major',
            fieldPath: 'locationId',
            actual: working.locationId,
            message: `NPC "${String(working.id ?? 'unknown')}" references unknown location "${working.locationId}".`,
            quarantineRecommended: true,
          });
        }
      }
      if (typeof working.factionId === 'string' && ctx.definitions?.factions) {
        const fac = ctx.definitions.factions.get(working.factionId);
        if (fac?.destroyed === true && working.alive === true) {
          // Safe reconciliation: sever destroyed faction to Tán tu only if currently assigned to a destroyed faction
          working.factionId = undefined;
          working.faction = 'Tán tu';
          changedFields.push('factionId', 'faction');
          notes.push(`Severed NPC affiliation with destroyed faction "${String(fac.name ?? fac.id)}".`);
        }
      }
    }

    // 3. Boss Spawn <-> Boss Def / Location
    if (ct === 'boss_spawn') {
      const bossId = typeof working.bossId === 'string' ? working.bossId : undefined;
      const bossDef = bossId ? ctx.definitions?.bosses?.get(bossId) : undefined;
      if (bossId && ctx.definitions?.bosses && !bossDef) {
        issues.push({
          code: 'reconcile.missing_boss_def',
          severity: 'major',
          fieldPath: 'bossId',
          actual: bossId,
          message: `Boss spawn references unknown boss definition "${bossId}".`,
          quarantineRecommended: true,
        });
      }
      if (bossDef && Array.isArray(bossDef.validLocationIds) && bossDef.validLocationIds.length > 0) {
        const curLoc = working.currentLocationId;
        if (typeof curLoc !== 'string' || !bossDef.validLocationIds.includes(curLoc)) {
          issues.push({
            code: 'reconcile.boss_spawn_invalid_location',
            severity: 'warning',
            fieldPath: 'currentLocationId',
            actual: curLoc,
            expected: bossDef.validLocationIds,
            message: `Boss spawn "${bossId}" location "${String(curLoc)}" is outside validLocationIds.`,
          });
        }
      }
      if (working.alive === false && working.inCombat === true) {
        working.inCombat = false;
        changedFields.push('inCombat');
        notes.push('Cleared stale inCombat flag on dead boss_spawn.');
      }
    }

    // 4. Boss Battle <-> Spawn Cycle consistency
    if (ct === 'boss_battle') {
      if (working.finished === true && working.finalized === true) {
        // Stale battle callback already settled — preserve finalized=true so rewards cannot duplicate
        notes.push('Boss battle already finalized; duplicate callback settlement prevented.');
      }
    }

    // 4b. Boss Defeat Record <-> Rewards & Spawn idempotency
    if (ct === 'boss_defeat_record') {
      const bossId = typeof working.bossId === 'string' ? working.bossId : undefined;
      if (bossId && ctx.definitions?.bosses && !ctx.definitions.bosses.get(bossId)) {
        issues.push({
          code: 'reconcile.missing_boss_def_for_defeat',
          severity: 'warning',
          fieldPath: 'bossId',
          actual: bossId,
          message: `Boss defeat record references unknown bossId "${bossId}" (defeat history preserved read-only).`,
        });
      }
      const claimKey = typeof working.claimKey === 'string' ? working.claimKey : undefined;
      const existingClaimed = Array.isArray(working.claimedKeys) ? [...(working.claimedKeys as unknown[])] : [];
      if (claimKey && working.rewardsSettled === true && !existingClaimed.includes(claimKey)) {
        existingClaimed.push(claimKey);
        working.claimedKeys = existingClaimed;
        changedFields.push('claimedKeys');
        notes.push('Recorded claimKey into claimedKeys to guarantee idempotency across reloads.');
      }
    }

    // 5. Sect <-> huyet_nguyet non-sect preservation & Territory sync
    if (ct === 'sect') {
      if (working.id === 'huyet_nguyet' && working.isNonSectFaction !== true) {
        working.isNonSectFaction = true;
        changedFields.push('isNonSectFaction');
        notes.push('Preserved huyet_nguyet as non-sect faction (did not coerce sectTier).');
      }
    }

    // 6. Quest <-> Target / Status consistency
    if (ct === 'quest') {
      if (working.status === 'claimed' && working.claimedDay === undefined && typeof ctx.worldDay === 'number') {
        working.claimedDay = ctx.worldDay;
        changedFields.push('claimedDay');
        notes.push('Reconciled missing claimedDay on already-claimed quest.');
      }
    }

    // 7. World Event <-> Processed consistency
    if (ct === 'event') {
      if (working.status === 'resolved' && working.processed === undefined) {
        working.processed = true;
        changedFields.push('processed');
        notes.push('Reconciled processed=true on resolved event.');
      }
    }

    return {
      data: working,
      changedFields,
      authorityOverrides,
      issues,
      notes,
    };
  }
}
