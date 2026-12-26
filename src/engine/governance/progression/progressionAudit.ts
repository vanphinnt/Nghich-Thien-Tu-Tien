// ============================================================================
// THIÊN ĐẠO V1.2 – STATIC PROGRESSION AUDIT
// Read-only audit across:
//   - 10 major realms (0..9) x 9 sub-realms (1..9)
//   - EXP threshold monotonicity (reusing getUnifiedExpRequired)
//   - All 9 major breakthrough requirement bundles (reusing getBreakthroughRequirementBundle)
//   - All 3-volume sect heritage profiles (Hạ/Trung/Thượng continuity)
// Zero state mutation. Never changes EXP/breakthrough formulas.
// ============================================================================

import { getBreakthroughRequirementBundle } from '../../../data/breakthroughMaterialsData';
import { ITEM_MAP, REALMS, SECT_HERITAGE_BY_TECH_ID } from '../../../data/gameData';
import { getUnifiedExpRequired } from '../../../modules/cultivation/expFormula';
import type { ProgressionAuditSummary } from './progressionTypes';

export function runProgressionAudit(): ProgressionAuditSummary {
  const issues: ProgressionAuditSummary['issues'] = [];
  let passed = 0;
  let warned = 0;
  let blocked = 0;

  // 1. 10 major realms x 9 sub-realms & EXP monotonicity
  let realmsChecked = 0;
  let subRealmsChecked = 0;
  let expThresholdsChecked = 0;
  let prevExp = 0;
  for (let r = 0; r < REALMS.length; r += 1) {
    realmsChecked += 1;
    const realm = REALMS[r];
    if (!realm || typeof realm.name !== 'string') {
      blocked += 1;
      issues.push({
        ruleId: 'progression.realm_transition_valid',
        severity: 'critical',
        entityId: `realm_${r}`,
        message: `Định nghĩa đại cảnh giới ${r} không hợp lệ.`,
      });
      continue;
    }
    for (let s = 1; s <= 9; s += 1) {
      subRealmsChecked += 1;
      expThresholdsChecked += 1;
      const req = getUnifiedExpRequired(r, s);
      if (!Number.isFinite(req) || req <= 0) {
        blocked += 1;
        issues.push({
          ruleId: 'progression.exp_threshold_consistency',
          severity: 'critical',
          entityId: `r${r}_s${s}`,
          message: `Ngưỡng EXP cho r${r}_s${s} không hợp lệ (${req}).`,
        });
      } else if (req < prevExp) {
        warned += 1;
        issues.push({
          ruleId: 'progression.exp_threshold_consistency',
          severity: 'warning',
          entityId: `r${r}_s${s}`,
          message: `Ngưỡng EXP r${r}_s${s} (${req}) thấp hơn bậc trước (${prevExp}).`,
        });
      } else {
        passed += 1;
      }
      prevExp = req;
    }
  }

  // 2. All 9 major breakthrough bundles (target 1..9; target 1 checks nhan/dia/thien)
  let breakthroughBundlesChecked = 0;
  const targets: Array<{ target: number; foundationPath?: 'nhan' | 'dia' | 'thien' }> = [
    { target: 1, foundationPath: 'nhan' },
    { target: 1, foundationPath: 'dia' },
    { target: 1, foundationPath: 'thien' },
    { target: 2 },
    { target: 3 },
    { target: 4 },
    { target: 5 },
    { target: 6 },
    { target: 7 },
    { target: 8 },
    { target: 9 },
  ];
  for (const t of targets) {
    breakthroughBundlesChecked += 1;
    const bundle = getBreakthroughRequirementBundle(t.target, t.foundationPath);
    const label = `bt_r${t.target}${t.foundationPath ? `_${t.foundationPath}` : ''}`;
    if (!bundle) {
      blocked += 1;
      issues.push({
        ruleId: 'progression.material_requirements',
        severity: 'critical',
        entityId: label,
        message: `Thiếu bundle đột phá cho ${label}.`,
      });
      continue;
    }
    let ok = true;
    if (!Number.isInteger(bundle.spiritStones) || bundle.spiritStones < 0) {
      ok = false;
      blocked += 1;
      issues.push({
        ruleId: 'progression.material_requirements',
        severity: 'critical',
        entityId: label,
        message: `Bundle ${label} có spiritStones không hợp lệ (${bundle.spiritStones}).`,
      });
    }
    for (const mat of bundle.materials) {
      if (!ITEM_MAP[mat.itemId] || !Number.isInteger(mat.qty) || mat.qty <= 0) {
        ok = false;
        blocked += 1;
        issues.push({
          ruleId: 'progression.material_requirements',
          severity: 'critical',
          entityId: label,
          message: `Bundle ${label} tham chiếu vật liệu không hợp lệ (${mat.itemId} x${mat.qty}).`,
        });
      }
    }
    if (ok) passed += 1;
  }

  // 3. Heritage 3-volume profiles continuity
  let heritageProfilesChecked = 0;
  for (const [techId, prof] of Object.entries(SECT_HERITAGE_BY_TECH_ID)) {
    heritageProfilesChecked += 1;
    const vols = prof.volumes;
    if (!Array.isArray(vols) || vols.length !== 3) {
      warned += 1;
      issues.push({
        ruleId: 'progression.technique_mastery_integrity',
        severity: 'warning',
        entityId: techId,
        message: `Công pháp đặc trưng "${techId}" không đủ 3 quyển (${vols?.length ?? 0}).`,
      });
    } else if (vols[0].realmTo > vols[1].realmTo || vols[1].realmTo > vols[2].realmTo) {
      blocked += 1;
      issues.push({
        ruleId: 'progression.technique_mastery_integrity',
        severity: 'major',
        entityId: techId,
        message: `Thứ tự cảnh giới 3 quyển của "${techId}" bị đảo ngược.`,
      });
    } else {
      passed += 1;
    }
  }

  return {
    realmsChecked,
    subRealmsChecked,
    expThresholdsChecked,
    breakthroughBundlesChecked,
    heritageProfilesChecked,
    passed,
    warned,
    blocked,
    issues,
  };
}
