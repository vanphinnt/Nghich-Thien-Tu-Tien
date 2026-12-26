// ============================================================================
// THIÊN ĐẠO V1.3 – WORLD EVENT & QUEST ENTITY GOVERNANCE RULES
// Protects WorldEvent and Quest lifecycle invariants, prevents stale callbacks
// and duplicate rewards, and validates linked entity references.
// ============================================================================

import { EntityLifecycleManager } from '../../entities/EntityLifecycleManager';
import type { QuestEntityCandidate, WorldEventCandidate } from '../../entities/entityTypes';
import type { GovernanceContext, GovernanceRule, GovernanceViolation } from '../../types';
import { GOVERNANCE_RULESET_VERSION } from '../../version';

const lifecycle = new EntityLifecycleManager();

function isEventTarget(entity: unknown, ctx: GovernanceContext): entity is WorldEventCandidate {
  if (!entity || typeof entity !== 'object') return false;
  const r = entity as Record<string, unknown>;
  return r.entityType === 'world_event' || ctx.entityType === 'world_event' || ctx.entityType === 'event';
}

function isQuestTarget(entity: unknown, ctx: GovernanceContext): entity is QuestEntityCandidate {
  if (!entity || typeof entity !== 'object') return false;
  const r = entity as Record<string, unknown>;
  return r.entityType === 'quest_entity' || ctx.entityType === 'quest_entity' || ctx.entityType === 'quest';
}

export const EVENT_QUEST_GOVERNANCE_RULES: readonly GovernanceRule[] = [
  {
    id: 'event.identity_and_definition',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'events',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Sự kiện thế giới phải có ID hợp lệ, startDay >= 1 và trạng thái active/resolved/expired hợp lệ.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isEventTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      const id = entity.id ?? entity.eventId;
      if (typeof id !== 'string' || id.trim().length === 0) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'world_event',
          entityId: ctx.entityId,
          fieldPath: 'id',
          message: 'Sự kiện thiếu ID định danh.',
        });
      }
      if (entity.startDay !== undefined && (!Number.isFinite(entity.startDay) || entity.startDay < 1)) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'world_event',
          entityId: id,
          fieldPath: 'startDay',
          actual: entity.startDay,
          expected: '>= 1',
          message: `Sự kiện "${String(id)}" có startDay không hợp lệ (${String(entity.startDay)}).`,
        });
      }
      if (
        entity.status !== undefined &&
        entity.status !== 'active' &&
        entity.status !== 'resolved' &&
        entity.status !== 'expired'
      ) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'world_event',
          entityId: id,
          fieldPath: 'status',
          actual: entity.status,
          expected: 'active | resolved | expired',
          message: `Sự kiện "${String(id)}" có status không hợp lệ (${String(entity.status)}).`,
        });
      }
      return violations;
    },
  },
  {
    id: 'event.stale_callback_and_duplicate_guard',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'events',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Chặn callback cũ hoặc nhận thưởng lặp lại trên sự kiện đã resolved/expired hoặc đã đóng dấu claimed.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isEventTarget(entity, ctx)) return [];
      const op = entity.operation ?? ctx.operation;
      if (op === 'resolve_choice') {
        if (entity.status === 'expired' || entity.status === 'resolved' || entity.alreadyClaimed) {
          return [
            {
              ruleId: this.id,
              severity: 'critical',
              entityType: 'world_event',
              entityId: entity.id ?? entity.eventId,
              fieldPath: 'status',
              actual: { status: entity.status, alreadyClaimed: entity.alreadyClaimed },
              message: `Sự kiện "${String(entity.id ?? entity.eventId)}" đã kết thúc hoặc đã nhận thưởng; chặn callback lặp.`,
            },
          ];
        }
      }
      return [];
    },
  },
  {
    id: 'event.linked_entities_valid',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'events',
    severity: 'warning',
    kind: 'validity',
    precedence: 'world_location',
    enabled: true,
    description: 'Kiểm tra tham chiếu địa điểm/NPC/thế lực liên quan của sự kiện nếu có lookup map.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isEventTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      const knownLocs = ctx.metadata?.knownLocationIds as ReadonlySet<string> | undefined;
      if (entity.locationId && knownLocs && !knownLocs.has(entity.locationId)) {
        violations.push({
          ruleId: this.id,
          severity: 'warning',
          entityType: 'world_event',
          entityId: entity.id,
          fieldPath: 'locationId',
          actual: entity.locationId,
          message: `Sự kiện "${String(entity.id)}" trỏ tới địa điểm không tồn tại "${entity.locationId}".`,
        });
      }
      return violations;
    },
  },
  {
    id: 'quest.identity_and_owner',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'quests',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Nhiệm vụ phải có questId hợp lệ, tiến độ không âm và trạng thái hợp chuẩn.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isQuestTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (typeof entity.questId !== 'string' || entity.questId.trim().length === 0) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'quest_entity',
          entityId: ctx.entityId,
          fieldPath: 'questId',
          message: 'Nhiệm vụ thiếu questId.',
        });
      }
      if (typeof entity.progress === 'number' && (!Number.isFinite(entity.progress) || entity.progress < 0)) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'quest_entity',
          entityId: entity.questId,
          fieldPath: 'progress',
          actual: entity.progress,
          expected: '>= 0',
          message: `Nhiệm vụ "${entity.questId}" có progress âm (${entity.progress}).`,
        });
      }
      return violations;
    },
  },
  {
    id: 'quest.lifecycle_and_duplicate_claim',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'quests',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Kiểm soát vòng đời Quest, chặn quá hạn và chặn nhận thưởng lặp lại trên nhiệm vụ không lặp lại.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isQuestTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      if (entity.status && entity.nextStatus) {
        const trans = lifecycle.canQuestTransition(
          entity.status,
          entity.nextStatus,
          Boolean(entity.repeatable || entity.dailyReset)
        );
        if (!trans.ok) {
          violations.push({
            ruleId: this.id,
            severity: 'critical',
            entityType: 'quest_entity',
            entityId: entity.questId,
            fieldPath: 'status',
            actual: `${entity.status} -> ${entity.nextStatus}`,
            message: trans.reason ?? 'Chuyển trạng thái nhiệm vụ không hợp lệ.',
          });
        }
      }
      if (
        entity.operation === 'claim' &&
        entity.alreadyClaimed &&
        !entity.repeatable &&
        !entity.dailyReset
      ) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'quest_entity',
          entityId: entity.questId,
          fieldPath: 'claimTxId',
          message: `Nhiệm vụ "${entity.questId}" đã được nhận thưởng trước đó.`,
        });
      }
      if (
        typeof entity.deadlineDay === 'number' &&
        typeof entity.worldDay === 'number' &&
        entity.worldDay > entity.deadlineDay &&
        (entity.operation === 'progress' || entity.operation === 'complete')
      ) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'quest_entity',
          entityId: entity.questId,
          fieldPath: 'deadlineDay',
          actual: entity.worldDay,
          expected: `<= ${entity.deadlineDay}`,
          message: `Nhiệm vụ "${entity.questId}" đã quá hạn vào ngày ${entity.deadlineDay}.`,
        });
      }
      return violations;
    },
  },
  {
    id: 'quest.target_entity_refs',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'quests',
    severity: 'warning',
    kind: 'validity',
    precedence: 'source_specific',
    enabled: true,
    description: 'Kiểm tra tham chiếu địa điểm/NPC/kẻ địch mục tiêu của nhiệm vụ khi có danh mục đối chiếu.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isQuestTarget(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      const knownLocs = ctx.metadata?.knownLocationIds as ReadonlySet<string> | undefined;
      if (entity.targetLocationId && knownLocs && !knownLocs.has(entity.targetLocationId)) {
        violations.push({
          ruleId: this.id,
          severity: 'warning',
          entityType: 'quest_entity',
          entityId: entity.questId,
          fieldPath: 'targetLocationId',
          actual: entity.targetLocationId,
          message: `Nhiệm vụ "${entity.questId}" tham chiếu địa điểm không tồn tại "${entity.targetLocationId}".`,
        });
      }
      return violations;
    },
  },
];
