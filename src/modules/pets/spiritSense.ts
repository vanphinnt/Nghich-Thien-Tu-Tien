// ============================================================================
// PETS & CULTIVATOR AURA – SPIRIT SENSE (Canonical Owner)
// ============================================================================

import { computeEffectiveStatsCore } from "../../engine/effectiveStats";
import type { PlayerState, WorldState } from "../../types/game";
import { p4Clamp } from "../crafting/primitives";
import { getActiveExploreBeastBonus } from "./beasts";
import {
  getKarmaAlignment,
  getKarmaRelationBiasForAlignment,
  recordKarma,
} from "./karma";

export {
  getKarmaAlignment,
  getKarmaRelationBiasForAlignment,
  recordKarma,
};

const clamp = p4Clamp;
const computeEffectiveStatsInternal = computeEffectiveStatsCore;

export function getSpiritSenseTier(spiritSense: number): {
  tier: number;
  label: string;
  radiusLi: number;
  hiddenFindChance: number;
  dangerSensePct: number;
  dialogueThresholdLabel: string;
} {
  if (spiritSense < 25) {
    return { tier: 1, label: 'Sơ Giác', radiusLi: 1, hiddenFindChance: 4, dangerSensePct: 12, dialogueThresholdLabel: 'Cần 25 Thần thức để nhìn thấu tâm tư cơ bản' };
  }
  if (spiritSense < 60) {
    return { tier: 2, label: 'Linh Giác', radiusLi: 5, hiddenFindChance: 11, dangerSensePct: 26, dialogueThresholdLabel: 'Đủ cảm ứng sát khí & bí ẩn sơ cấp' };
  }
  if (spiritSense < 130) {
    return { tier: 3, label: 'Khai Thức', radiusLi: 20, hiddenFindChance: 20, dangerSensePct: 42, dialogueThresholdLabel: 'Có thể phát hiện cấm chế và dấu vết tu sĩ' };
  }
  if (spiritSense < 260) {
    return { tier: 4, label: 'Thông Huyền', radiusLi: 60, hiddenFindChance: 30, dangerSensePct: 58, dialogueThresholdLabel: 'Thấu thị khí tức kẻ địch cùng cấp hoặc thấp hơn' };
  }
  return { tier: 5, label: 'Thần Du', radiusLi: 150, hiddenFindChance: 40, dangerSensePct: 72, dialogueThresholdLabel: 'Thần thức bao phủ cả một vùng, nhìn thấu nhiều cơ duyên ẩn' };
}

export function getCombatSpiritSenseEdge(playerSpiritSense: number, enemyRealmIndex: number): {
  advantage: number; // bounded -10..15
  dodgeBonusPct: number; // 0..14
  critBonusPct: number; // 0..14
  weaknessRevealed: boolean;
  summary: string;
} {
  const enemyExpectedSense = 16 + enemyRealmIndex * 32 + enemyRealmIndex * enemyRealmIndex * 18;
  const ratio = playerSpiritSense / Math.max(10, enemyExpectedSense);
  const rawAdv = Math.round((ratio - 1) * 14);
  const advantage = clamp(rawAdv, -10, 15);
  const dodgeBonusPct = advantage > 0 ? clamp(Math.round(advantage * 0.8), 0, 12) : 0;
  const critBonusPct = advantage > 0 ? clamp(Math.round(advantage * 0.85), 0, 12) : 0;
  const weaknessRevealed = playerSpiritSense >= enemyExpectedSense * 0.95;

  let summary = 'Thần thức tương đương, cần thận trọng đối chiêu.';
  if (advantage >= 8) {
    summary = `Thần thức áp chế nhẹ (+${critBonusPct}% bạo kích, +${dodgeBonusPct}% né đòn, đã nhìn thấu sơ hở).`;
  } else if (advantage > 0) {
    summary = `Thần thức chiếm ưu thế nhỏ (+${critBonusPct}% bạo kích, +${dodgeBonusPct}% né đòn).`;
  } else if (advantage <= -6) {
    summary = 'Thần thức yếu hơn đối thủ, khó nắm bắt quỹ đạo công kích.';
  }
  return { advantage, dodgeBonusPct, critBonusPct, weaknessRevealed, summary };
}

export function getExploreSpiritSenseBonus(player: PlayerState, locationDanger: number): {
  dangerWarning: boolean;
  hiddenResourcePct: number;
  ruinTracePct: number;
  beastAssistName: string | null;
} {
  const sense = computeEffectiveStatsInternal(player).spiritSense;
  const exploreBeast = getActiveExploreBeastBonus(player);
  const tierInfo = getSpiritSenseTier(sense);
  const expectedSense = 12 + locationDanger * 28;
  const dangerWarning = sense >= expectedSense * 0.7;
  const hiddenResourcePct = clamp(tierInfo.hiddenFindChance + exploreBeast.exploreBonusPct, 0, 55);
  const ruinTracePct = clamp(Math.round(tierInfo.tier * 4 + exploreBeast.exploreBonusPct * 0.35), 0, 30);
  return {
    dangerWarning,
    hiddenResourcePct,
    ruinTracePct,
    beastAssistName: exploreBeast.beastName,
  };
}

// ---------------------------------------------------------------------------
// 3. KARMA (NHÂN QUẢ)
// ---------------------------------------------------------------------------

