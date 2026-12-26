// ============================================================================
// THIÊN ĐẠO V1.3 – DECE SOURCE AUTHORITY & CONFLICT MANAGER
// Enforces field-level authority rules so:
//   - Player-owned upgrades (upgradedGrade, forgedEquipments, ownership) are NEVER downgraded/erased
//   - Immutable definition fields cannot be silently rewritten from stale defaults
//   - Instance-specific state (locationId, hp, alive, claim keys) beats defaults/derived
// ============================================================================

import {
  DECE_AUTHORITY_PRIORITY,
  type DeceAuthoritySource,
  type DeceComponentProfile,
  type DeceFieldSpec,
} from './deceTypes';

export interface AuthorityResolutionDecision {
  fieldPath: string;
  chosenSource: DeceAuthoritySource;
  chosenValue: unknown;
  supersededSource?: DeceAuthoritySource;
  preservedPlayerOverride: boolean;
  note?: string;
}

export function getValueAtPath(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function setValueAtPath(
  obj: Record<string, unknown>,
  path: string,
  value: unknown
): Record<string, unknown> {
  const parts = path.split('.');
  if (parts.length === 1) {
    return { ...obj, [parts[0]]: value };
  }
  const head = parts[0];
  const rest = parts.slice(1).join('.');
  const childRaw = obj[head];
  const child =
    typeof childRaw === 'object' && childRaw !== null && !Array.isArray(childRaw)
      ? (childRaw as Record<string, unknown>)
      : {};
  return {
    ...obj,
    [head]: setValueAtPath(child, rest, value),
  };
}

export class SourceAuthorityManager {
  resolveField(params: {
    spec?: DeceFieldSpec;
    fieldPath: string;
    candidates: Array<{ source: DeceAuthoritySource; value: unknown }>;
    existingValue: unknown;
    existingSource?: DeceAuthoritySource;
  }): AuthorityResolutionDecision {
    const { spec, fieldPath, candidates, existingValue, existingSource } = params;

    // 1. Respect immutable or player_override when existing value is explicitly set
    const effectiveExistingSource: DeceAuthoritySource =
      existingSource ?? spec?.authority ?? 'instance_state';

    if (
      existingValue !== undefined &&
      existingValue !== null &&
      (spec?.immutable || effectiveExistingSource === 'player_override')
    ) {
      return {
        fieldPath,
        chosenSource: effectiveExistingSource,
        chosenValue: existingValue,
        preservedPlayerOverride: effectiveExistingSource === 'player_override',
        note: spec?.immutable ? 'Immutable field preserved.' : 'Player override preserved.',
      };
    }

    // Filter defined candidates
    const valid = candidates.filter((c) => c.value !== undefined && c.value !== null);
    if (existingValue !== undefined && existingValue !== null) {
      valid.push({ source: effectiveExistingSource, value: existingValue });
    }

    if (valid.length === 0) {
      return {
        fieldPath,
        chosenSource: 'default',
        chosenValue: undefined,
        preservedPlayerOverride: false,
      };
    }

    // Pick highest authority priority; tie-break prefers existing value
    valid.sort((a, b) => DECE_AUTHORITY_PRIORITY[b.source] - DECE_AUTHORITY_PRIORITY[a.source]);
    const winner = valid[0];
    const runnerUp = valid.find((c) => c !== winner && c.value !== winner.value);

    return {
      fieldPath,
      chosenSource: winner.source,
      chosenValue: winner.value,
      supersededSource: runnerUp?.source,
      preservedPlayerOverride: winner.source === 'player_override',
      note: runnerUp
        ? `Authority resolved ${winner.source} > ${runnerUp.source} on ${fieldPath}.`
        : undefined,
    };
  }

  /**
   * Checks which top-level keys on `record` are unknown to `profile`
   * so DECE preserves them intact during schema evolution.
   */
  identifyUnknownTopLevelFields(
    record: Record<string, unknown>,
    profile?: DeceComponentProfile
  ): string[] {
    if (!profile) return [];
    const knownRoots = new Set<string>(
      profile.fields.map((f) => f.path.split('.')[0])
    );
    knownRoots.add('__deceVersion');
    const unknown: string[] = [];
    for (const key of Object.keys(record)) {
      if (!knownRoots.has(key)) {
        unknown.push(key);
      }
    }
    return unknown;
  }
}
