// ============================================================================
// CULTIVATION MODULE – PURE EXP CURVE & REALM BOUNDS (Leaf contract)
// Single source of truth shared by cultivationSystem and Governance audits.
// ============================================================================

import {
  EXP_BASE_ZERO,
  EXP_REALM_RATIO,
  SUB_STAGE_STEP_EXP,
} from '../../data/cultivationOverhaulData';

export const MAX_REALM_INDEX = 9; // 0..9 (Luyện Khí → Đăng Tiên)
export const MIN_STAGE = 1;
export const MAX_STAGE = 9;

function clampInt(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

/**
 * Unified EXP curve: EXP_required = 100 * 1.55^R * [1 + 0.12 * (s - 1)]
 * (where R is 0-based realmIndex so Luyện Khí = 100 * 1.55^0 = 100)
 */
export function getUnifiedExpRequired(realmIndex: number, stage: number): number {
  const rIdx = clampInt(Math.round(realmIndex), 0, MAX_REALM_INDEX);
  const s = clampInt(Math.round(stage), MIN_STAGE, MAX_STAGE);
  return Math.max(
    100,
    Math.round(EXP_BASE_ZERO * Math.pow(EXP_REALM_RATIO, rIdx) * (1 + SUB_STAGE_STEP_EXP * (s - 1)))
  );
}
