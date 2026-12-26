// ============================================================================
// THIÊN ĐẠO V1.3 – BOSS 4-LAYER GOVERNANCE RULES
// Strictly separates:
//   1. Boss Definition (id, name, realmIndex, validLocationIds)
//   2. Boss Spawn Instance (bossId, currentLocationId, cycleIndex, inCombat, alive)
//   3. Boss Battle Instance (enemyId, spawnCycleIndex, finished, finalized)
//   4. Boss Defeat Record (claimKey, claimedKeys, defeatedCount)
// Prevents stale battle callbacks and double-defeat rewards.
// ============================================================================

import { EntityLifecycleManager } from '../../entities/EntityLifecycleManager';
import type { Boss4LayerCandidate } from '../../entities/entityTypes';
import type { GovernanceContext, GovernanceRule, GovernanceViolation } from '../../types';
import { GOVERNANCE_RULESET_VERSION } from '../../version';

const lifecycle = new EntityLifecycleManager();

function isBoss4Layer(entity: unknown, ctx: GovernanceContext): entity is Boss4LayerCandidate {
  if (!entity || typeof entity !== 'object') return false;
  const r = entity as Record<string, unknown>;
  return (
    r.entityType === 'boss_4layer' ||
    ctx.entityType === 'boss_4layer' ||
    ctx.entityType === 'boss_def' ||
    ctx.entityType === 'boss_spawn'
  );
}

export const BOSS_GOVERNANCE_RULES: readonly GovernanceRule[] = [
  {
    id: 'boss.four_layer_identity',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'bosses',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Tách bạch 4 tầng Boss Definition / Spawn Instance / Battle Instance / Defeat Record và kiểm tra ID duy nhất.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isBoss4Layer(entity, ctx)) return [];
      const violations: GovernanceViolation[] = [];
      const id = entity.bossId ?? entity.definition?.id;
      if (typeof id !== 'string' || id.trim().length === 0) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'boss_4layer',
          entityId: ctx.entityId,
          fieldPath: 'bossId',
          message: 'Boss thiếu định danh bossId.',
        });
      }
      const seenBossIds = ctx.metadata?.seenBossIds as Set<string> | undefined;
      if (seenBossIds && typeof id === 'string' && seenBossIds.has(id)) {
        violations.push({
          ruleId: this.id,
          severity: 'critical',
          entityType: 'boss_4layer',
          entityId: id,
          fieldPath: 'bossId',
          actual: id,
          message: `Phát hiện trùng lặp ID Boss "${id}".`,
        });
      }
      if (entity.definition && (!entity.definition.name || entity.definition.name.trim().length === 0)) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'boss_def',
          entityId: id,
          fieldPath: 'definition.name',
          message: `Boss "${String(id)}" thiếu tên hiển thị.`,
        });
      }
      return violations;
    },
  },
  {
    id: 'boss.spawn_location_and_state',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'bosses',
    severity: 'major',
    kind: 'validity',
    precedence: 'world_location',
    enabled: true,
    description: 'Boss Spawn phải ở địa điểm hợp lệ trong validLocationIds, không giữ inCombat=true khi đã chết.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isBoss4Layer(entity, ctx) || !entity.spawnInstance) return [];
      const violations: GovernanceViolation[] = [];
      const sp = entity.spawnInstance;
      const validLocs = entity.definition?.validLocationIds;
      if (sp.currentLocationId && validLocs && validLocs.length > 0 && !validLocs.includes(sp.currentLocationId)) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'boss_spawn',
          entityId: entity.bossId,
          fieldPath: 'spawnInstance.currentLocationId',
          actual: sp.currentLocationId,
          expected: validLocs,
          message: `Boss lưu động "${entity.bossId}" xuất hiện ngoài danh sách địa điểm hợp lệ (${sp.currentLocationId}).`,
        });
      }
      const knownLocs = ctx.metadata?.knownLocationIds as ReadonlySet<string> | undefined;
      if (sp.currentLocationId && knownLocs && !knownLocs.has(sp.currentLocationId)) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'boss_spawn',
          entityId: entity.bossId,
          fieldPath: 'spawnInstance.currentLocationId',
          actual: sp.currentLocationId,
          message: `Boss "${entity.bossId}" tham chiếu địa điểm không tồn tại "${sp.currentLocationId}".`,
        });
      }
      if (sp.alive === false && sp.inCombat === true) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'boss_spawn',
          entityId: entity.bossId,
          fieldPath: 'spawnInstance.inCombat',
          actual: true,
          expected: false,
          message: `Boss "${entity.bossId}" đã bị hạ nhưng vẫn kẹt trạng thái inCombat=true.`,
        });
      }
      if (
        typeof sp.arrivedDay === 'number' &&
        typeof sp.departDay === 'number' &&
        sp.departDay < sp.arrivedDay
      ) {
        violations.push({
          ruleId: this.id,
          severity: 'major',
          entityType: 'boss_spawn',
          entityId: entity.bossId,
          fieldPath: 'spawnInstance.departDay',
          actual: sp.departDay,
          expected: `>= ${sp.arrivedDay}`,
          message: `Boss "${entity.bossId}" có departDay (${sp.departDay}) nhỏ hơn arrivedDay (${sp.arrivedDay}).`,
        });
      }
      return violations;
    },
  },
  {
    id: 'boss.stale_battle_callback_guard',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'bosses',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Chặn callback trận chiến Boss đã kết toán (finalized=true) hoặc thuộc spawnCycleIndex cũ.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isBoss4Layer(entity, ctx) || entity.operation !== 'settle_battle') return [];
      if (!entity.battleInstance) return [];
      const check = lifecycle.validateBossBattleTransition({
        battleFinished: entity.battleInstance.finished,
        battleFinalized: entity.battleInstance.finalized,
        battleEnemyId: entity.battleInstance.enemyId,
        spawnBossId: entity.bossId,
        spawnCycleIndex: entity.spawnInstance?.cycleIndex,
        battleSpawnCycleIndex: entity.battleInstance.spawnCycleIndex,
      });
      if (!check.ok) {
        return [
          {
            ruleId: this.id,
            severity: 'critical',
            entityType: 'boss_battle',
            entityId: entity.bossId,
            fieldPath: 'battleInstance',
            actual: entity.battleInstance,
            message: check.reason ?? 'Stale boss battle callback rejected.',
          },
        ];
      }
      return [];
    },
  },
  {
    id: 'boss.defeat_idempotency_guard',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'bosses',
    severity: 'critical',
    kind: 'validity',
    precedence: 'hard_invariant',
    isHardInvariant: true,
    enabled: true,
    description: 'Chặn ghi nhận hạ Boss và trả thưởng trùng cho cùng một spawn/encounter key.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isBoss4Layer(entity, ctx) || !entity.defeatRecord) return [];
      const check = lifecycle.validateBossBattleTransition({
        claimKey: entity.defeatRecord.claimKey,
        claimedKeys: entity.defeatRecord.claimedKeys,
      });
      if (!check.ok) {
        return [
          {
            ruleId: this.id,
            severity: 'critical',
            entityType: 'boss_defeat_record',
            entityId: entity.bossId,
            fieldPath: 'defeatRecord.claimKey',
            actual: entity.defeatRecord.claimKey,
            message: check.reason ?? 'Duplicate boss defeat settlement rejected.',
          },
        ];
      }
      return [];
    },
  },
  {
    id: 'boss.tier_and_power_sanity',
    version: GOVERNANCE_RULESET_VERSION,
    domain: 'bosses',
    severity: 'warning',
    kind: 'balance',
    precedence: 'balance_warning',
    enabled: true,
    description: 'Cảnh báo realmIndex Boss nằm ngoài phạm vi chuẩn 0..9.',
    evaluate(entity: unknown, ctx: GovernanceContext): GovernanceViolation[] {
      if (!isBoss4Layer(entity, ctx) || !entity.definition) return [];
      const r = entity.definition.realmIndex;
      if (typeof r === 'number' && (r < 0 || r > 9)) {
        return [
          {
            ruleId: this.id,
            severity: 'warning',
            entityType: 'boss_def',
            entityId: entity.bossId,
            fieldPath: 'definition.realmIndex',
            actual: r,
            expected: '0..9',
            message: `Boss "${entity.bossId}" có realmIndex bất thường (${r}).`,
          },
        ];
      }
      return [];
    },
  },
];
