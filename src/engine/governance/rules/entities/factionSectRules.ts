// ============================================================================
// THIÊN ĐẠO V1.3 – FACTION, SECT & NON-SECT ORGANIZATION GOVERNANCE RULES
// Distinguishes Sect vs Faction vs Merchant Guild vs Intel Org vs Special Org.
// Strictly preserves `huyet_nguyet` as a non-sect faction (`isNonSectFaction: true`)
// WITHOUT coercing a `sectTier`.
// ============================================================================

import type { FactionSectCandidate } from '../../entities/entityTypes';
import type { GovernanceContext, GovernanceRule, GovernanceViolation } from '../../types';
import { GOVERNANCE_RULESET_VERSION } from '../../version';

function isFactionSect(entity: unknown, ctx: GovernanceContext): entity is FactionSectCandidate {
  if (!entity || typeof entity !== 'object') return false;
  const r = entity as Record<string, unknown>;
  return (
    r.entityType === 'faction_or_sect' ||
    ctx.entityType === 'faction' ||
    ctx.entityType === 'sect' ||
    ctx.entityType === 'non_sect_org'
  );
}

export const FACTION_SECT_GOVERNANCE_RULES: readonly GovernanceRule[] = [
  {
    id: 'faction.identity_and_kind',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'factions',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Thế lực/Tông môn phải có ID hợp lệ, phân loại rõ Sect/Faction/Guild/Intel/SpecialOrg và bảo toàn huyet_nguyet là thế lực phi tông môn.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isFactionSect(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (typeof entity.id !== 'string' || entity.id.trim().length === 0) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'faction',
          entityId: ctx.entityId,
          fieldPath: 'id',
          message: 'Thế lực/Tông môn thiếu ID định danh.',
        });
      }
      if (typeof entity.name !== 'string' || entity.name.trim().length === 0) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'faction',
          entityId: entity.id,
          fieldPath: 'name',
          message: `Thế lực "${String(entity.id)}" thiếu tên.`,
        });
      }
      if (entity.id === 'huyet_nguyet' && entity.sectTier) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'sect',
          entityId: entity.id,
          fieldPath: 'sectTier',
          actual: entity.sectTier,
          expected: 'undefined (non-sect faction)',
          message: 'Huyết Nguyệt Minh (huyet_nguyet) phải được giữ nguyên là thế lực phi tông môn, không được gán ép sectTier.',
        });
      }
      return violations;
    },
  },
  {
    id: 'faction.destroyed_invariants',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'factions',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Thế lực đã bị tiêu diệt (destroyed=true) không được nắm lãnh thổ, binh lực > 0, hoặc nhận thành viên mới/gây chiến.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isFactionSect(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (entity.destroyed) {
        if ((entity.territories?.length ?? 0) > 0) {
          violations.push({
            ruleId: this.id,
            severity: 'critical',
            entityType: 'faction',
            entityId: entity.id,
            fieldPath: 'territories',
            actual: entity.territories,
            expected: [],
            message: `Thế lực đã diệt vong "${entity.id}" vẫn còn chiếm giữ lãnh thổ.`,
          });
        }
        if ((entity.manpower ?? 0) > 0 || (entity.power ?? 0) > 0) {
          violations.push({
            ruleId: this.id,
            severity: 'major',
            entityType: 'faction',
            entityId: entity.id,
            fieldPath: 'manpower/power',
            actual: { manpower: entity.manpower, power: entity.power },
            expected: 0,
            message: `Thế lực đã diệt vong "${entity.id}" vẫn còn nhân lực/chiến lực dương.`,
          });
        }
        if (
          entity.operation &&
          (entity.operation === 'join' ||
            entity.operation === 'promote' ||
            entity.operation === 'war_declare' ||
            entity.operation === 'territory_change')
        ) {
          violations.push({
            ruleId: this.id,
            severity: 'critical',
            entityType: 'faction',
            entityId: entity.id,
            fieldPath: 'operation',
            actual: entity.operation,
            message: `Thế lực đã diệt vong "${entity.id}" không thể thực hiện thao tác "${entity.operation}".`,
          });
        }
      }
      return violations;
    },
  },
  {
    id: 'faction.territory_and_diplomacy_consistent',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'factions',
    severity: 'major',
    kind: 'validity',
    precedence: 'world_location',
    enabled: true,
    description: 'Kiểm tra lãnh thổ hợp lệ trong bản đồ địa điểm và cấm tự ngoại giao/chiến tranh với chính mình.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isFactionSect(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      const knownLocs = ctx.metadata?.knownLocationIds as ReadonlySet<string> | undefined;
      if (knownLocs) {
        if (entity.locationId && !knownLocs.has(entity.locationId)) {
          violations.push({
            ruleId: this.id,
            severity: 'major',
            entityType: 'faction',
            entityId: entity.id,
            fieldPath: 'locationId',
            actual: entity.locationId,
            message: `Thế lực "${entity.id}" có tổng bộ không tồn tại "${entity.locationId}".`,
          });
        }
        for (const tId of entity.territories ?? []) {
          if (!knownLocs.has(tId)) {
            violations.push({
              ruleId: this.id,
              severity: 'major',
              entityType: 'faction',
              entityId: entity.id,
              fieldPath: `territories`,
              actual: tId,
              message: `Thế lực "${entity.id}" giữ lãnh thổ không tồn tại "${tId}".`,
            });
          }
        }
      }
      if (entity.diplomacy && entity.id in entity.diplomacy) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'faction',
          entityId: entity.id,
          fieldPath: `diplomacy.${entity.id}`,
          message: `Thế lực "${entity.id}" không thể tự đặt quan hệ ngoại giao với chính mình.`,
        });
      }
      return violations;
    },
  },
  {
    id: 'faction.leadership_and_membership_valid',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'factions',
    severity: 'warning',
    kind: 'validity',
    precedence: 'source_specific',
    enabled: true,
    description: 'Kiểm tra tham chiếu leaderNpcId hợp lệ nếu được gắn định danh NPC.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isFactionSect(entity, ctx)) return [];
      const npcAliveMap = ctx.metadata?.npcAliveMap as ReadonlyMap<string, boolean> | undefined;
      if (entity.leaderNpcId && npcAliveMap && npcAliveMap.has(entity.leaderNpcId)) {
        if (npcAliveMap.get(entity.leaderNpcId) === false && !entity.destroyed) {
          return [
            {
              ruleId: this.id,
              severity: 'warning',
              entityType: 'faction',
              entityId: entity.id,
              fieldPath: 'leaderNpcId',
              actual: entity.leaderNpcId,
              message: `Thế lực "${entity.id}" đang trỏ tới thủ lĩnh đã vẫn lạc "${entity.leaderNpcId}".`,
            },
          ];
        }
      }
      return [];
    },
  },
  {
    id: 'faction.power_balance_sanity',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'factions',
    severity: 'warning',
    kind: 'balance',
    precedence: 'balance_warning',
    enabled: true,
    description: 'Cảnh báo tài nguyên âm hoặc cấp tông môn bất thường.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isFactionSect(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (typeof entity.resources === 'number' && entity.resources < 0) {
        violations.push({
          ruleId: this.id,
          severity: 'warning',
          entityType: 'faction',
          entityId: entity.id,
          fieldPath: 'resources',
          actual: entity.resources,
          expected: '>= 0',
          message: `Thế lực "${entity.id}" có tài nguyên âm (${entity.resources}).`,
        });
      }
      if (entity.kind === 'sect' && entity.id !== 'huyet_nguyet' && !entity.isNonSectFaction && !entity.sectTier) {
        violations.push({
          ruleId: this.id,
          severity: 'warning',
          entityType: 'sect',
          entityId: entity.id,
          fieldPath: 'sectTier',
          message: `Tông môn "${entity.id}" thiếu cấp bậc sectTier.`,
        });
      }
      return violations;
    },
  },
];
