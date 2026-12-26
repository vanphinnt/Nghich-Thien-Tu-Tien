// ============================================================================
// THIÊN ĐẠO V1.3 – NPC GOVERNANCE RULES
// Covers identity, liveness/dead guard, single-location residency, affiliation,
// relationship bounds & cycle guard, and power sanity (WARN).
// ============================================================================

import { EntityLifecycleManager } from '../../entities/EntityLifecycleManager';
import type { GovernanceContext, GovernanceRule, GovernanceViolation } from '../../types';
import { GOVERNANCE_RULESET_VERSION } from '../../version';

const lifecycle = new EntityLifecycleManager();

interface NpcLike {
  id?: string;
  name?: string;
  alive?: boolean;
  realmIndex?: number;
  stage?: number;
  locationId?: string;
  faction?: string;
  factionId?: string;
  spiritStones?: number;
  exp?: number;
  powerScore?: number;
  relation?: number;
  seclusionDaysLeft?: number;
  fatherId?: string;
  motherId?: string;
  operation?: string;
}

function isNpcTarget(entity: unknown, ctx: GovernanceContext): entity is NpcLike {
  if (!entity || typeof entity !== 'object') return false;
  if (ctx.entityType === 'npc' || ctx.entityType === 'npc_transition') return true;
  const r = entity as Record<string, unknown>;
  return typeof r.id === 'string' && typeof r.alive === 'boolean' && typeof r.locationId === 'string';
}

export const NPC_GOVERNANCE_RULES: readonly GovernanceRule[] = [
  {
    id: 'npc.identity_and_fields',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'npcs',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'NPC phải có ID duy nhất hợp lệ, tên không rỗng, trạng thái alive boolean, realmIndex [0..9] và stage [1..9].',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isNpcTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (typeof entity.id !== 'string' || entity.id.trim().length === 0) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'npc',
          entityId: ctx.entityId,
          fieldPath: 'id',
          actual: entity.id,
          expected: 'non-empty unique NPC id',
          message: 'NPC thiếu ID định danh hợp lệ.',
        });
      }
      const seenNpcIds = ctx.metadata?.seenNpcIds as Set<string> | undefined;
      if (seenNpcIds && typeof entity.id === 'string' && seenNpcIds.has(entity.id)) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'id',
          actual: entity.id,
          expected: 'unique NPC id',
          message: `Phát hiện trùng lặp ID NPC "${entity.id}".`,
        });
      }
      if (typeof entity.name !== 'string' || entity.name.trim().length === 0) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'name',
          message: `NPC "${String(entity.id)}" thiếu tên.`,
        });
      }
      if (
        typeof entity.realmIndex !== 'number' ||
        !Number.isInteger(entity.realmIndex) ||
        entity.realmIndex < 0 ||
        entity.realmIndex > 9
      ) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'realmIndex',
          actual: entity.realmIndex,
          expected: 'integer 0..9',
          message: `NPC "${String(entity.id)}" có cảnh giới không hợp lệ (${String(entity.realmIndex)}).`,
        });
      }
      if (
        typeof entity.stage !== 'number' ||
        !Number.isInteger(entity.stage) ||
        entity.stage < 1 ||
        entity.stage > 9
      ) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'stage',
          actual: entity.stage,
          expected: 'integer 1..9',
          message: `NPC "${String(entity.id)}" có tầng tu luyện không hợp lệ (${String(entity.stage)}).`,
        });
      }
      return violations;
    },
  },
  {
    id: 'npc.dead_retired_mutation_guard',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'npcs',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'NPC đã chết (alive=false) hoặc đang bế quan không thể thực hiện hành vi sống trái phép.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isNpcTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      const op = entity.operation ?? ctx.operation;
      if (
        op &&
        op !== 'audit' &&
        op !== 'die' &&
        op !== 'legacy_preserve' &&
        (ctx.targetType === 'transition' || ctx.entityType === 'npc_transition')
      ) {
        const check = lifecycle.canNpcPerformLivingAction(entity, op);
        if (!check.ok) {
          violations.push({
            ruleId: this.id,
            severity: 'critical',
            entityType: 'npc',
            entityId: entity.id,
            fieldPath: 'alive',
            actual: { alive: entity.alive, operation: op },
            expected: 'alive NPC',
            message: check.reason ?? `NPC "${String(entity.id)}" không thể thực hiện "${op}".`,
          });
        }
      }
      if (entity.alive === false && (entity.seclusionDaysLeft ?? 0) > 0) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'seclusionDaysLeft',
          actual: entity.seclusionDaysLeft,
          expected: 0,
          message: `NPC đã chết "${String(entity.id)}" vẫn còn seclusionDaysLeft=${entity.seclusionDaysLeft}.`,
        });
      }
      return violations;
    },
  },
  {
    id: 'npc.location_and_affiliation_valid',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'npcs',
    severity: 'major',
    kind: 'validity',
    precedence: 'world_location',
    enabled: true,
    description: 'NPC phải cư trú tại 1 locationId hợp lệ và không gắn thế lực đã bị diệt vong khi còn sống.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isNpcTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (typeof entity.locationId !== 'string' || entity.locationId.trim().length === 0) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'locationId',
          message: `NPC "${String(entity.id)}" thiếu locationId.`,
        });
      } else {
        const knownLocations = ctx.metadata?.knownLocationIds as ReadonlySet<string> | undefined;
        if (knownLocations && !knownLocations.has(entity.locationId)) {
          violations.push({
            ruleId: this.id,
            severity: 'major',
            entityType: 'npc',
            entityId: entity.id,
            fieldPath: 'locationId',
            actual: entity.locationId,
            expected: 'valid LocationDef id',
            message: `NPC "${String(entity.id)}" đang đứng tại địa điểm không tồn tại "${entity.locationId}".`,
          });
        }
      }

      const destroyedFactions = ctx.metadata?.destroyedFactionIds as ReadonlySet<string> | undefined;
      if (entity.alive && entity.factionId && destroyedFactions?.has(entity.factionId)) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'factionId',
          actual: entity.factionId,
          expected: 'non-destroyed faction',
          message: `NPC "${String(entity.id)}" còn sống nhưng vẫn thuộc thế lực đã diệt vong "${entity.factionId}".`,
        });
      }
      return violations;
    },
  },
  {
    id: 'npc.relationship_bounds_and_cycles',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'npcs',
    severity: 'major',
    kind: 'validity',
    precedence: 'hard_invariant',
    enabled: true,
    description: 'Quan hệ NPC trong [-100, 100] và không có vòng lặp gia phả tự tham chiếu.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isNpcTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (
        typeof entity.relation === 'number' &&
        (!Number.isFinite(entity.relation) || entity.relation < -100 || entity.relation > 100)
      ) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'relation',
          actual: entity.relation,
          expected: '[-100, 100]',
          message: `NPC "${String(entity.id)}" có chỉ số quan hệ ngoài biên (${entity.relation}).`,
        });
      }
      if (entity.id && (entity.fatherId === entity.id || entity.motherId === entity.id)) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'fatherId/motherId',
          message: `NPC "${entity.id}" có gia phả tự tham chiếu chính mình.`,
        });
      }
      return violations;
    },
  },
  {
    id: 'npc.power_and_economy_sanity',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'npcs',
    severity: 'warning',
    kind: 'balance',
    precedence: 'balance_warning',
    enabled: true,
    description: 'Cảnh báo số dư hoặc powerScore bất thường của NPC (WARN cân bằng, không chặn gameplay).',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isNpcTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (typeof entity.spiritStones === 'number' && entity.spiritStones < 0) {
        violations.push({
          ruleId: this.id,
          severity: 'warning',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'spiritStones',
          actual: entity.spiritStones,
          expected: '>= 0',
          message: `NPC "${String(entity.id)}" có linh thạch âm (${entity.spiritStones}).`,
        });
      }
      if (typeof entity.exp === 'number' && entity.exp < 0) {
        violations.push({
          ruleId: this.id,
          severity: 'warning',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'exp',
          actual: entity.exp,
          expected: '>= 0',
          message: `NPC "${String(entity.id)}" có tu vi EXP âm (${entity.exp}).`,
        });
      }
      if (typeof entity.powerScore === 'number' && entity.powerScore < 0) {
        violations.push({
          ruleId: this.id,
          severity: 'warning',
          entityType: 'npc',
          entityId: entity.id,
          fieldPath: 'powerScore',
          actual: entity.powerScore,
          expected: '>= 0',
          message: `NPC "${String(entity.id)}" có powerScore âm (${entity.powerScore}).`,
        });
      }
      return violations;
    },
  },
];
