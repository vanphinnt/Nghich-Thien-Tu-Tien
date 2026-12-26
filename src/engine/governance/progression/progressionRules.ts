// ============================================================================
// THIÊN ĐẠO V1.2 – PROGRESSION GOVERNANCE RULES (9 rules)
// Upgrades domain 'cultivation' from scaffold -> implemented.
// Preserves all 10 major realms, 9 sub-realms, Nhân/Địa/Thiên Đạo Cơ,
// Nghịch Thiên, and existing EXP formulas verbatim.
// ============================================================================

import type { GovernanceRule, GovernanceViolation } from '../types';
import type {
  BreakthroughCandidate,
  ExpTransitionCandidate,
  RealmTransitionCandidate,
  TechniqueMasteryCandidate,
} from './progressionTypes';

const MIN_REALM = 0;
const MAX_REALM = 9;
const MIN_STAGE = 1;
const MAX_STAGE = 9;

export const progressionExpDeltaValidRule: GovernanceRule = {
  id: 'progression.exp_delta_valid',
  version: '1.2.0',
  domain: 'cultivation',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 4,
  appliesTo: ['exp_transition', 'transition'],
  description: 'Biến động EXP phải là số hữu hạn (không NaN/Infinity).',
  enabled: true,
  remediation: 'Kiểm tra nguồn tính EXP trước khi cập nhật player.exp.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const c = entity as Partial<ExpTransitionCandidate>;
    if (c.entityType !== 'exp_transition') return [];
    if (!Number.isFinite(c.before) || !Number.isFinite(c.delta) || !Number.isFinite(c.after)) {
      return [
        {
          ruleId: 'progression.exp_delta_valid',
          severity: 'critical',
          entityType: 'exp_transition',
          entityId: c.transactionId ?? 'exp',
          fieldPath: 'exp',
          actual: { before: c.before, delta: c.delta, after: c.after },
          expected: 'finite numbers',
          message: 'Biến động EXP chứa giá trị không hữu hạn (NaN/Infinity).',
          isHardInvariant: true,
          violationAction: 'block',
        },
      ];
    }
    return [];
  },
};

export const progressionExpSourceValidRule: GovernanceRule = {
  id: 'progression.exp_source_valid',
  version: '1.2.0',
  domain: 'cultivation',
  severity: 'major',
  kind: 'validity',
  precedence: 'source_specific',
  priority: 12,
  appliesTo: ['exp_transition', 'transition'],
  description: 'Mọi khoản cộng EXP phải khai báo sourceType và sourceId rõ ràng.',
  enabled: true,
  remediation: 'Khai báo sourceType/sourceId khi cộng EXP từ tu luyện, quest, boss, event.',
  evaluate(entity, context): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const c = entity as Partial<ExpTransitionCandidate>;
    if (c.entityType !== 'exp_transition' || (c.delta ?? 0) <= 0) return [];
    const srcType = c.sourceType ?? context.sourceType;
    const srcId = c.sourceId ?? context.sourceId;
    if (!srcType || !srcId) {
      return [
        {
          ruleId: 'progression.exp_source_valid',
          severity: 'major',
          entityType: 'exp_transition',
          entityId: c.transactionId ?? 'exp',
          fieldPath: 'sourceType/sourceId',
          actual: { sourceType: srcType, sourceId: srcId },
          expected: 'non-empty sourceType and sourceId',
          message: `Cộng ${c.delta} EXP thiếu nguồn phát sinh rõ ràng.`,
          violationAction: context.allowQuarantine ? 'quarantine' : 'block',
        },
      ];
    }
    return [];
  },
};

export const progressionExpBalanceIntegrityRule: GovernanceRule = {
  id: 'progression.exp_balance_integrity',
  version: '1.2.0',
  domain: 'cultivation',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 5,
  appliesTo: ['exp_transition', 'transition'],
  description: 'Kiểm tra cân bằng EXP: before + delta === after, after >= 0 và không cộng lặp cùng khóa.',
  enabled: true,
  remediation: 'Đảm bảo EXP không âm và không replay cùng transactionId.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const c = entity as Partial<ExpTransitionCandidate>;
    if (c.entityType !== 'exp_transition') return [];
    const out: GovernanceViolation[] = [];
    if (typeof c.after === 'number' && Number.isFinite(c.after) && c.after < 0) {
      out.push({
        ruleId: 'progression.exp_balance_integrity',
        severity: 'critical',
        entityType: 'exp_transition',
        entityId: c.transactionId ?? 'exp',
        fieldPath: 'after',
        actual: c.after,
        expected: '>= 0',
        message: `EXP sau cập nhật bị âm (${c.after}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    if (
      typeof c.before === 'number' &&
      typeof c.delta === 'number' &&
      typeof c.after === 'number' &&
      Number.isFinite(c.before) &&
      Number.isFinite(c.delta) &&
      Number.isFinite(c.after) &&
      Math.abs(c.before + c.delta - c.after) > 1e-6
    ) {
      out.push({
        ruleId: 'progression.exp_balance_integrity',
        severity: 'critical',
        entityType: 'exp_transition',
        entityId: c.transactionId ?? 'exp',
        fieldPath: 'after',
        actual: c.after,
        expected: c.before + c.delta,
        message: `Lệch cân bằng EXP: ${c.before} + ${c.delta} !== ${c.after}.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    const key = c.idempotencyKey ?? c.transactionId;
    if (key && c.seenTransactionIds?.has(key)) {
      out.push({
        ruleId: 'progression.exp_balance_integrity',
        severity: 'critical',
        entityType: 'exp_transition',
        entityId: key,
        fieldPath: 'idempotencyKey',
        actual: key,
        expected: 'unique key',
        message: `Chặn cộng EXP trùng lặp cho khóa "${key}".`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    return out;
  },
};

export const progressionExpThresholdConsistencyRule: GovernanceRule = {
  id: 'progression.exp_threshold_consistency',
  version: '1.2.0',
  domain: 'cultivation',
  severity: 'warning',
  kind: 'validity',
  precedence: 'progression',
  priority: 15,
  appliesTo: ['breakthrough_transition', 'transition'],
  description: 'Đột phá yêu cầu expBefore >= expRequired > 0.',
  enabled: true,
  remediation: 'Chặn đột phá khi chưa đạt đủ tu vi bình cảnh.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const c = entity as Partial<BreakthroughCandidate>;
    if (c.entityType !== 'breakthrough_transition') return [];
    if (
      typeof c.expRequired !== 'number' ||
      !Number.isFinite(c.expRequired) ||
      c.expRequired <= 0 ||
      typeof c.expBefore !== 'number' ||
      c.expBefore < c.expRequired
    ) {
      return [
        {
          ruleId: 'progression.exp_threshold_consistency',
          severity: 'warning',
          entityType: 'breakthrough_transition',
          entityId: `r${c.beforeRealm}_s${c.beforeStage}`,
          fieldPath: 'expBefore',
          actual: c.expBefore,
          expected: `>= ${c.expRequired}`,
          message: `Tu vi chưa đạt ngưỡng đột phá (${c.expBefore}/${c.expRequired}).`,
          violationAction: 'warn',
        },
      ];
    }
    return [];
  },
};

export const progressionRealmTransitionValidRule: GovernanceRule = {
  id: 'progression.realm_transition_valid',
  version: '1.2.0',
  domain: 'cultivation',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 3,
  appliesTo: ['realm_transition', 'transition'],
  description: 'Chuyển đổi cảnh giới phải nằm trong 10 đại cảnh giới (0..9) × 9 tiểu cảnh giới (1..9), không nhảy cóc hoặc lùi trái phép.',
  enabled: true,
  remediation: 'Chỉ cho phép tăng từng tiểu/đại cảnh giới hợp lệ.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const c = entity as Partial<RealmTransitionCandidate>;
    if (c.entityType !== 'realm_transition') return [];
    const out: GovernanceViolation[] = [];
    const br = c.beforeRealm ?? -1;
    const bs = c.beforeStage ?? -1;
    const ar = c.afterRealm ?? -1;
    const as = c.afterStage ?? -1;
    if (
      !Number.isInteger(ar) ||
      ar < MIN_REALM ||
      ar > MAX_REALM ||
      !Number.isInteger(as) ||
      as < MIN_STAGE ||
      as > MAX_STAGE
    ) {
      out.push({
        ruleId: 'progression.realm_transition_valid',
        severity: 'critical',
        entityType: 'realm_transition',
        entityId: `r${br}s${bs}_to_r${ar}s${as}`,
        fieldPath: 'afterRealm/afterStage',
        actual: { realm: ar, stage: as },
        expected: 'realm 0..9, stage 1..9',
        message: `Cảnh giới đích không hợp lệ: realm=${ar}, stage=${as}.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
      return out;
    }
    if (ar > br + 1) {
      out.push({
        ruleId: 'progression.realm_transition_valid',
        severity: 'critical',
        entityType: 'realm_transition',
        entityId: `r${br}_to_r${ar}`,
        fieldPath: 'afterRealm',
        actual: ar,
        expected: `<= ${br + 1}`,
        message: `Chặn nhảy đại cảnh giới trái phép: ${br} -> ${ar}.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    } else if (ar < br && !c.allowRegression) {
      out.push({
        ruleId: 'progression.realm_transition_valid',
        severity: 'critical',
        entityType: 'realm_transition',
        entityId: `r${br}_to_r${ar}`,
        fieldPath: 'afterRealm',
        actual: ar,
        expected: `>= ${br}`,
        message: `Chặn lùi đại cảnh giới ngoài cơ chế game: ${br} -> ${ar}.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    } else if (ar === br && as > bs + 1) {
      out.push({
        ruleId: 'progression.realm_transition_valid',
        severity: 'critical',
        entityType: 'realm_transition',
        entityId: `r${br}_s${bs}_to_s${as}`,
        fieldPath: 'afterStage',
        actual: as,
        expected: `<= ${bs + 1}`,
        message: `Chặn nhảy tiểu cảnh giới trái phép: ${bs} -> ${as}.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    } else if (ar === br + 1 && bs < MAX_STAGE) {
      out.push({
        ruleId: 'progression.realm_transition_valid',
        severity: 'critical',
        entityType: 'realm_transition',
        entityId: `r${br}s${bs}_to_r${ar}s${as}`,
        fieldPath: 'beforeStage',
        actual: bs,
        expected: MAX_STAGE,
        message: `Không thể đột phá đại cảnh giới từ tiểu cảnh giới ${bs} (cần ${MAX_STAGE}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    return out;
  },
};

export const progressionBreakthroughRequirementsRule: GovernanceRule = {
  id: 'progression.breakthrough_requirements',
  version: '1.2.0',
  domain: 'cultivation',
  severity: 'major',
  kind: 'validity',
  precedence: 'progression',
  priority: 10,
  appliesTo: ['breakthrough_transition', 'transition'],
  description: 'Xác thực điều kiện đột phá: Đạo Cơ Nhân/Địa/Thiên khi lên Trúc Cơ và giới hạn công pháp.',
  enabled: true,
  remediation: 'Hoàn tất chọn Đạo Cơ và nâng cấp công pháp đạt yêu cầu trước khi đột phá.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const c = entity as Partial<BreakthroughCandidate>;
    if (c.entityType !== 'breakthrough_transition') return [];
    const out: GovernanceViolation[] = [];
    if (c.isMajor && c.beforeRealm === 0 && !c.foundationPath) {
      out.push({
        ruleId: 'progression.breakthrough_requirements',
        severity: 'major',
        entityType: 'breakthrough_transition',
        entityId: 'truc_co_foundation',
        fieldPath: 'foundationPath',
        actual: c.foundationPath ?? null,
        expected: 'nhan | dia | thien',
        message: 'Chưa chọn Đạo Cơ (Nhân/Địa/Thiên) trước khi đột phá Trúc Cơ.',
        violationAction: 'block',
      });
    }
    if (c.isMajor && c.techniqueCapOk === false) {
      out.push({
        ruleId: 'progression.breakthrough_requirements',
        severity: 'major',
        entityType: 'breakthrough_transition',
        entityId: `r${c.targetRealm}_tech_cap`,
        fieldPath: 'techniqueCapOk',
        actual: false,
        expected: true,
        message: c.techniqueCapReason ?? 'Công pháp hiện tại chưa đủ giới hạn cho đại cảnh giới mới.',
        violationAction: 'block',
      });
    }
    return out;
  },
};

export const progressionMaterialRequirementsRule: GovernanceRule = {
  id: 'progression.material_requirements',
  version: '1.2.0',
  domain: 'cultivation',
  severity: 'major',
  kind: 'validity',
  precedence: 'progression',
  priority: 11,
  appliesTo: ['breakthrough_transition', 'transition'],
  description: 'Xác thực đủ linh thạch và vật liệu đột phá (bao gồm bảo vật chỉ rơi từ boss nếu bundle yêu cầu).',
  enabled: true,
  remediation: 'Thu thập đủ nguyên liệu và linh thạch trước khi tiêu hao đột phá.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const c = entity as Partial<BreakthroughCandidate>;
    if (c.entityType !== 'breakthrough_transition' || !c.isMajor) return [];
    const out: GovernanceViolation[] = [];
    if ((c.spiritStonesBefore ?? 0) < (c.spiritStonesRequired ?? 0)) {
      out.push({
        ruleId: 'progression.material_requirements',
        severity: 'major',
        entityType: 'breakthrough_transition',
        entityId: `r${c.targetRealm}_stones`,
        fieldPath: 'spiritStones',
        actual: c.spiritStonesBefore,
        expected: `>= ${c.spiritStonesRequired}`,
        message: `Thiếu linh thạch đột phá (${c.spiritStonesBefore}/${c.spiritStonesRequired}).`,
        violationAction: 'block',
      });
    }
    for (const mat of c.requiredMaterials ?? []) {
      if (mat.owned < mat.qty) {
        out.push({
          ruleId: 'progression.material_requirements',
          severity: 'major',
          entityType: 'breakthrough_transition',
          entityId: mat.itemId,
          fieldPath: `materials.${mat.itemId}`,
          actual: mat.owned,
          expected: `>= ${mat.qty}`,
          message: `Thiếu nguyên liệu đột phá "${mat.itemId}" (${mat.owned}/${mat.qty}).`,
          violationAction: 'block',
        });
      }
    }
    return out;
  },
};

export const progressionBreakthroughStateIntegrityRule: GovernanceRule = {
  id: 'progression.breakthrough_state_integrity',
  version: '1.2.0',
  domain: 'cultivation',
  severity: 'critical',
  kind: 'validity',
  precedence: 'hard_invariant',
  isHardInvariant: true,
  priority: 6,
  appliesTo: ['breakthrough_transition', 'transition'],
  description: 'Đảm bảo đột phá không để lại trạng thái nửa chừng (tiêu hao lỗi, HP NaN, cảnh giới đích sai lệch).',
  enabled: true,
  remediation: 'Rollback giao dịch đột phá nếu kiểm tra hậu điều kiện thất bại.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const c = entity as Partial<BreakthroughCandidate>;
    if (c.entityType !== 'breakthrough_transition') return [];
    const out: GovernanceViolation[] = [];
    if (c.afterHpFinite === false) {
      out.push({
        ruleId: 'progression.breakthrough_state_integrity',
        severity: 'critical',
        entityType: 'breakthrough_transition',
        entityId: `r${c.targetRealm}_hp`,
        fieldPath: 'afterHpFinite',
        actual: false,
        expected: true,
        message: 'Chỉ số sinh mệnh sau đột phá không hữu hạn (NaN/Infinity).',
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    if (
      c.afterRealm !== undefined &&
      (!Number.isInteger(c.afterRealm) || c.afterRealm < MIN_REALM || c.afterRealm > MAX_REALM)
    ) {
      out.push({
        ruleId: 'progression.breakthrough_state_integrity',
        severity: 'critical',
        entityType: 'breakthrough_transition',
        entityId: `r${c.afterRealm}`,
        fieldPath: 'afterRealm',
        actual: c.afterRealm,
        expected: '0..9',
        message: `Cảnh giới sau đột phá không hợp lệ (${c.afterRealm}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    return out;
  },
};

export const progressionTechniqueMasteryIntegrityRule: GovernanceRule = {
  id: 'progression.technique_mastery_integrity',
  version: '1.2.0',
  domain: 'techniques',
  severity: 'major',
  kind: 'validity',
  precedence: 'progression',
  priority: 14,
  appliesTo: ['technique_mastery_transition', 'transition'],
  description: 'Bảo toàn tiến độ lĩnh ngộ khi chuyển quyển Hạ/Trung/Thượng, không XP âm, không cộng lặp và không học vượt cảnh giới.',
  enabled: true,
  remediation: 'Giữ nguyên techniqueComprehension[techId] khi nối tiếp quyển truyền thừa.',
  evaluate(entity): GovernanceViolation[] {
    if (!entity || typeof entity !== 'object') return [];
    const c = entity as Partial<TechniqueMasteryCandidate>;
    if (c.entityType !== 'technique_mastery_transition') return [];
    const out: GovernanceViolation[] = [];
    if (!Number.isFinite(c.beforeXp) || !Number.isFinite(c.deltaXp) || !Number.isFinite(c.afterXp)) {
      out.push({
        ruleId: 'progression.technique_mastery_integrity',
        severity: 'critical',
        entityType: 'technique_mastery_transition',
        entityId: c.techniqueId ?? 'unknown',
        fieldPath: 'xp',
        actual: { beforeXp: c.beforeXp, deltaXp: c.deltaXp, afterXp: c.afterXp },
        expected: 'finite numbers',
        message: `XP lĩnh ngộ công pháp "${c.techniqueId}" không hữu hạn.`,
        isHardInvariant: true,
        violationAction: 'block',
      });
      return out;
    }
    if ((c.afterXp ?? 0) < (c.beforeXp ?? 0)) {
      out.push({
        ruleId: 'progression.technique_mastery_integrity',
        severity: 'critical',
        entityType: 'technique_mastery_transition',
        entityId: c.techniqueId ?? 'unknown',
        fieldPath: 'afterXp',
        actual: c.afterXp,
        expected: `>= ${c.beforeXp}`,
        message: `Tiến độ lĩnh ngộ "${c.techniqueId}" bị mất mát (${c.beforeXp} -> ${c.afterXp}).`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    if (c.grantKey && c.seenGrantKeys?.has(c.grantKey)) {
      out.push({
        ruleId: 'progression.technique_mastery_integrity',
        severity: 'critical',
        entityType: 'technique_mastery_transition',
        entityId: c.grantKey,
        fieldPath: 'grantKey',
        actual: c.grantKey,
        expected: 'unique grant key',
        message: `Chặn cộng lĩnh ngộ trùng lặp cho khóa "${c.grantKey}".`,
        isHardInvariant: true,
        violationAction: 'block',
      });
    }
    if (
      c.playerRealmIndex !== undefined &&
      c.requiredRealmIndex !== undefined &&
      c.playerRealmIndex < c.requiredRealmIndex
    ) {
      out.push({
        ruleId: 'progression.technique_mastery_integrity',
        severity: 'major',
        entityType: 'technique_mastery_transition',
        entityId: c.techniqueId ?? 'unknown',
        fieldPath: 'playerRealmIndex',
        actual: c.playerRealmIndex,
        expected: `>= ${c.requiredRealmIndex}`,
        message: `Học công pháp "${c.techniqueId}" vượt yêu cầu cảnh giới (${c.playerRealmIndex} < ${c.requiredRealmIndex}).`,
        violationAction: 'block',
      });
    }
    return out;
  },
};

export const PROGRESSION_RULES: GovernanceRule[] = [
  progressionRealmTransitionValidRule,
  progressionExpDeltaValidRule,
  progressionExpSourceValidRule,
  progressionExpBalanceIntegrityRule,
  progressionExpThresholdConsistencyRule,
  progressionBreakthroughRequirementsRule,
  progressionMaterialRequirementsRule,
  progressionBreakthroughStateIntegrityRule,
  progressionTechniqueMasteryIntegrityRule,
];
