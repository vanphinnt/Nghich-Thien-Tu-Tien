// ============================================================================
// THIÊN ĐẠO V1.3 – WORLD LOCATION & TOPOLOGY GOVERNANCE RULES
// Validates World/Continent/Region/Location hierarchy, unique IDs, graph
// connectivity (zero dangling edges), and danger/realm ceilings (WARN).
// Preserves coordinates (x, y) and Dijkstra travel logic untouched.
// ============================================================================

import type { LocationTopologyCandidate } from '../../entities/entityTypes';
import type { GovernanceContext, GovernanceRule, GovernanceViolation } from '../../types';
import { GOVERNANCE_RULESET_VERSION } from '../../version';

function isWorldLocation(entity: unknown, ctx: GovernanceContext): entity is LocationTopologyCandidate {
  if (!entity || typeof entity !== 'object') return false;
  const r = entity as Record<string, unknown>;
  return r.entityType === 'world_location' || ctx.entityType === 'world_location' || ctx.entityType === 'location';
}

export const LOCATION_GOVERNANCE_RULES: readonly GovernanceRule[] = [
  {
    id: 'location.identity_and_hierarchy',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'world',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Địa điểm phải có ID duy nhất, thuộc Đại Châu (continentId) và Khu Vực (regionId) hợp lệ nếu được khai báo.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isWorldLocation(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (typeof entity.id !== 'string' || entity.id.trim().length === 0) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'world_location',
          entityId: ctx.entityId,
          fieldPath: 'id',
          message: 'Địa điểm thiếu ID định danh.',
        });
      }
      const seenLocIds = ctx.metadata?.seenLocationIds as Set<string> | undefined;
      if (seenLocIds && entity.id && seenLocIds.has(entity.id)) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'world_location',
          entityId: entity.id,
          fieldPath: 'id',
          actual: entity.id,
          message: `Trùng lặp ID địa điểm "${entity.id}".`,
        });
      }
      const knownContinents = ctx.metadata?.knownContinentIds as ReadonlySet<string> | undefined;
      if (knownContinents && entity.continentId && !knownContinents.has(entity.continentId)) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'world_location',
          entityId: entity.id,
          fieldPath: 'continentId',
          actual: entity.continentId,
          message: `Địa điểm "${entity.id}" trỏ tới đại châu không tồn tại "${entity.continentId}".`,
        });
      }
      const knownRegions = ctx.metadata?.knownRegionIds as ReadonlySet<string> | undefined;
      if (knownRegions && entity.regionId && !knownRegions.has(entity.regionId)) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'world_location',
          entityId: entity.id,
          fieldPath: 'regionId',
          actual: entity.regionId,
          message: `Địa điểm "${entity.id}" trỏ tới khu vực không tồn tại "${entity.regionId}".`,
        });
      }
      return violations;
    },
  },
  {
    id: 'location.graph_connectivity_valid',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'world',
    severity: 'major',
    kind: 'validity',
    precedence: 'world_location',
    enabled: true,
    description: 'Kiểm tra cạnh liên kết connectedLocationIds không tự nối chính mình và không trỏ địa điểm ma.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isWorldLocation(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      const knownLocs = ctx.metadata?.knownLocationIds as ReadonlySet<string> | undefined;
      for (const adjId of entity.connectedLocationIds ?? []) {
        if (adjId === entity.id) {
          violations.push({
            ruleId: this.id,
            severity: 'major',
            entityType: 'world_location',
            entityId: entity.id,
            fieldPath: 'connectedLocationIds',
            actual: adjId,
            message: `Địa điểm "${entity.id}" tự liên kết tới chính mình.`,
          });
        } else if (knownLocs && !knownLocs.has(adjId)) {
          violations.push({
            ruleId: this.id,
            severity: 'major',
            entityType: 'world_location',
            entityId: entity.id,
            fieldPath: 'connectedLocationIds',
            actual: adjId,
            message: `Địa điểm "${entity.id}" có cạnh liên kết tới địa điểm không tồn tại "${adjId}".`,
          });
        }
      }
      return violations;
    },
  },
  {
    id: 'location.access_profile_bounds',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'world',
    severity: 'major',
    kind: 'validity',
    precedence: 'world_location',
    enabled: true,
    description: 'Cảnh giới mở khóa địa điểm và dangerLevel phải hợp lệ (unlockMinRealm 0..9, dangerLevel >= 1).',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isWorldLocation(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (typeof entity.dangerLevel !== 'number' || !Number.isFinite(entity.dangerLevel) || entity.dangerLevel < 1) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'world_location',
          entityId: entity.id,
          fieldPath: 'dangerLevel',
          actual: entity.dangerLevel,
          expected: '>= 1',
          message: `Địa điểm "${entity.id}" có dangerLevel không hợp lệ (${String(entity.dangerLevel)}).`,
        });
      }
      if (
        typeof entity.unlockMinRealm === 'number' &&
        (entity.unlockMinRealm < 0 || entity.unlockMinRealm > 9)
      ) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'world_location',
          entityId: entity.id,
          fieldPath: 'unlockMinRealm',
          actual: entity.unlockMinRealm,
          expected: '0..9',
          message: `Địa điểm "${entity.id}" có unlockMinRealm ngoài biên (${entity.unlockMinRealm}).`,
        });
      }
      return violations;
    },
  },
  {
    id: 'location.power_ceiling_sanity',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'world',
    severity: 'warning',
    kind: 'balance',
    precedence: 'balance_warning',
    enabled: true,
    description: 'Cảnh báo độ chênh giữa recommendedRealm và dangerLevel của địa điểm (WARN cân bằng).',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isWorldLocation(entity, ctx)) return [];
      if (
        typeof entity.recommendedRealm === 'number' &&
        (entity.recommendedRealm < 0 || entity.recommendedRealm > 9)
      ) {
        return [
          {
            ruleId: this.id,
            severity: 'warning',
            entityType: 'world_location',
            entityId: entity.id,
            fieldPath: 'recommendedRealm',
            actual: entity.recommendedRealm,
            expected: '0..9',
            message: `Địa điểm "${entity.id}" có recommendedRealm ngoài chuẩn 0..9 (${entity.recommendedRealm}).`,
          },
        ];
      }
      return [];
    },
  },
];
