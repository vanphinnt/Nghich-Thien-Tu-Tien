// ============================================================================
// PETS MODULE – SPIRIT BEAST LIFECYCLE (Canonical Owner)
// Extracted verbatim from src/engine/livingWorld.ts with zero behavior change.
// ============================================================================

import { BEASTS, ITEMS, REALMS } from "../../data/gameData";
import { clampPlayerVitalsCore, computeEffectiveStatsCore, getBeastEffectiveStats } from "../../engine/effectiveStats";
import type { GameSaveData, LogEntry, OwnedBeast, PlayerState, WorldState } from "../../types/game";
import { p4Clamp, p4GetItemQty, p4Log } from "../crafting/primitives";
import { removeItemFromBag } from "../inventory/operations";
import { recordKarma } from "./karma";

const clamp = p4Clamp;
const pushLog = p4Log;
const getItemQty = p4GetItemQty;
const removeItemFromInventory = removeItemFromBag;
const computeEffectiveStatsInternal = computeEffectiveStatsCore;
const clampVitalsInternal = clampPlayerVitalsCore;

export function getBeastMaxSlots(realmIndex: number): number {
  return clamp(2 + Math.floor(realmIndex / 2), 2, 6);
}

export function getBeastExpRequired(level: number): number {
  return Math.round(60 + level * level * 22);
}

export function getActiveExploreBeastBonus(player: PlayerState): {
  exploreBonusPct: number;
  beastName: string | null;
} {
  const active = player.beasts.find((b) => b.active);
  if (!active) return { exploreBonusPct: 0, beastName: null };
  const def = BEASTS.find((b) => b.id === active.beastId);
  if (!def) return { exploreBonusPct: 0, beastName: null };
  const role = active.role ?? def.roleHint ?? 'combat';
  const eff = getBeastEffectiveStats(active);
  return {
    exploreBonusPct: role === 'explore' ? eff.exploreBonusPct : Math.round(eff.exploreBonusPct * 0.45),
    beastName: active.nickname || def.name,
  };
}

export function awardBeastCombatXp(
  player: PlayerState,
  enemyRealmIndex: number,
  xpAmount: number,
  day: number,
  logs: LogEntry[],
  options?: { isSpar?: boolean }
): { player: PlayerState; logs: LogEntry[] } {
  const activeIdx = player.beasts.findIndex((b) => b.active);
  if (activeIdx < 0) return { player, logs };
  const b = player.beasts[activeIdx];
  const def = BEASTS.find((x) => x.id === b.beastId);
  if (!def) return { player, logs };
  if ((b.injury ?? 0) >= 3) return { player, logs };

  const isSpar = Boolean(options?.isSpar);
  // Prevent infinite spar XP farming on the same game day
  if (isSpar && b.lastSparXpDay === day) {
    return { player, logs };
  }
  if (b.level >= 20) {
    return { player, logs };
  }

  const scaledXp = isSpar ? Math.max(5, Math.round(xpAmount * 0.25)) : Math.max(10, xpAmount);
  let level = b.level;
  let exp = b.exp + scaledXp;
  let leveledUp = false;
  while (level < 20 && exp >= getBeastExpRequired(level)) {
    exp -= getBeastExpRequired(level);
    level += 1;
    leveledUp = true;
  }
  if (level >= 20) exp = 0;

  let injury = b.injury ?? 0;
  let injuryNote = '';
  const bRealm = b.realmIndex ?? def.realmIndex;
  if (!isSpar && (b.role ?? 'combat') === 'combat' && enemyRealmIndex > bRealm && Math.random() < 0.25) {
    injury = clamp(injury + 1, 0, 3);
    injuryNote = ` ${def.name} chịu thương tích nhẹ (mức ${injury}/3).`;
  }

  const loyalty = isSpar ? b.loyalty : clamp(b.loyalty + (leveledUp ? 3 : 1), 0, 100);
  const nextBeasts = player.beasts.map((x, idx) =>
    idx === activeIdx
      ? {
          ...x,
          level,
          exp,
          loyalty,
          injury,
          ...(isSpar ? { lastSparXpDay: day } : {}),
        }
      : x
  );
  let nextLogs = logs;
  if (leveledUp) {
    nextLogs = pushLog(
      nextLogs,
      day,
      'linh_thu',
      `Linh thú ${b.nickname || def.name} thăng cấp lên Lv.${level}!${injuryNote}`
    );
  } else if (injuryNote) {
    nextLogs = pushLog(nextLogs, day, 'linh_thu', injuryNote.trim());
  }
  return { player: { ...player, beasts: nextBeasts }, logs: nextLogs };
}

export function careForBeast(
  save: GameSaveData,
  uid: string,
  action: 'feed_herb' | 'feed_core' | 'train' | 'heal' | 'toggle_role'
): { save: GameSaveData; message: string; ok: boolean; daysSpent?: number } {
  const idx = save.player.beasts.findIndex((b) => b.uid === uid);
  if (idx < 0) return { save, message: 'Không tìm thấy linh thú.', ok: false };
  const beast = save.player.beasts[idx];
  const def = BEASTS.find((x) => x.id === beast.beastId);
  if (!def) return { save, message: 'Dữ liệu linh thú không hợp lệ.', ok: false };
  const displayName = beast.nickname || def.name;

  let player = save.player;
  const world = save.world;
  let logs = save.logs;
  const nextBeast = { ...beast };
  let message = '';
  let daysSpent = 0;

  if (action === 'toggle_role') {
    const cur = beast.role ?? def.roleHint ?? 'combat';
    nextBeast.role = cur === 'combat' ? 'explore' : 'combat';
    message = `${displayName} chuyển sang vai trò ${nextBeast.role === 'combat' ? 'Trợ chiến' : 'Thám hiểm'}.`;
  } else if (action === 'feed_herb') {
    if (nextBeast.level >= 20 && nextBeast.loyalty >= 100) {
      return { save, message: `${displayName} đã đạt cấp tối đa (Lv.20) và trung thành viên mãn.`, ok: false };
    }
    if (nextBeast.level >= 20) {
      return { save, message: `${displayName} đã đạt cấp tối đa (Lv.20), không thể dùng linh thảo để tăng cấp nữa.`, ok: false };
    }
    if (getItemQty(player, 'linh_cuc_thao') < 1) {
      return { save, message: 'Cần 1 Linh Cúc Thảo để cho linh thú ăn.', ok: false };
    }
    player = removeItemFromInventory(player, 'linh_cuc_thao', 1);
    nextBeast.loyalty = clamp(nextBeast.loyalty + 8, 0, 100);
    nextBeast.exp += 35;
    nextBeast.lastCareDay = world.day;
    message = `Cho ${displayName} ăn Linh Cúc Thảo: +8 Trung thành, +35 Kinh nghiệm.`;
  } else if (action === 'feed_core') {
    if (nextBeast.level >= 20) {
      return { save, message: `${displayName} đã đạt cấp tối đa (Lv.20), không thể luyện hóa Yêu Đan để tăng cấp nữa.`, ok: false };
    }
    if (getItemQty(player, 'yeu_dan_1') < 1) {
      return { save, message: 'Cần 1 Yêu Đan Nhất Giai để bồi bổ linh thú.', ok: false };
    }
    player = removeItemFromInventory(player, 'yeu_dan_1', 1);
    nextBeast.loyalty = clamp(nextBeast.loyalty + 10, 0, 100);
    nextBeast.exp += 110;
    nextBeast.lastCareDay = world.day;
    message = `Cho ${displayName} luyện hóa Yêu Đan: +10 Trung thành, +110 Kinh nghiệm.`;
  } else if (action === 'train') {
    if (nextBeast.level >= 20) {
      return { save, message: `${displayName} đã đạt cấp tối đa (Lv.20), không cần huấn luyện tăng cấp nữa.`, ok: false };
    }
    const costStones = 35;
    if (player.spiritStones < costStones) {
      return { save, message: `Cần ${costStones} linh thạch để huấn luyện linh thú.`, ok: false };
    }
    if ((nextBeast.injury ?? 0) >= 2) {
      return { save, message: `${displayName} đang trọng thương, cần chữa trị trước khi huấn luyện.`, ok: false };
    }
    const effSense = computeEffectiveStatsInternal(player, world).spiritSense;
    player = { ...player, spiritStones: player.spiritStones - costStones };
    nextBeast.exp += 90 + Math.floor(effSense * 0.4);
    nextBeast.loyalty = clamp(nextBeast.loyalty + 3, 0, 100);
    nextBeast.lastCareDay = world.day;
    daysSpent = 2;
    message = `Huấn luyện ${displayName} trong 2 ngày (-${costStones} linh thạch): tăng mạnh kinh nghiệm.`;
  } else if (action === 'heal') {
    if ((nextBeast.injury ?? 0) <= 0 && (nextBeast.recoveryDays ?? 0) <= 0) {
      return { save, message: `${displayName} hiện hoàn toàn khỏe mạnh.`, ok: false };
    }
    if (getItemQty(player, 'hoi_xuan_dan') >= 1) {
      player = removeItemFromInventory(player, 'hoi_xuan_dan', 1);
      nextBeast.injury = Math.max(0, (nextBeast.injury ?? 0) - 2);
      nextBeast.recoveryDays = 0;
      nextBeast.hp = undefined;
      nextBeast.mp = undefined;
      nextBeast.loyalty = clamp(nextBeast.loyalty + 6, 0, 100);
      message = `Dùng 1 Hồi Xuân Đan chữa trị cho ${displayName}. Thương tích giảm còn ${nextBeast.injury}/3.`;
    } else if (player.spiritStones >= 40) {
      player = { ...player, spiritStones: player.spiritStones - 40 };
      nextBeast.injury = Math.max(0, (nextBeast.injury ?? 0) - 1);
      nextBeast.recoveryDays = Math.max(0, (nextBeast.recoveryDays ?? 0) - 2);
      if (nextBeast.injury < 3) {
        nextBeast.hp = undefined;
        nextBeast.mp = undefined;
      }
      nextBeast.loyalty = clamp(nextBeast.loyalty + 3, 0, 100);
      message = `Chi 40 linh thạch điều dưỡng cho ${displayName}. Thương tích giảm còn ${nextBeast.injury}/3.`;
    } else {
      return { save, message: 'Cần 1 Hồi Xuân Đan hoặc 40 linh thạch để chữa thương cho linh thú.', ok: false };
    }
  }

  // Handle level up if EXP exceeded (cap strictly at Lv.20)
  while (nextBeast.level < 20 && nextBeast.exp >= getBeastExpRequired(nextBeast.level)) {
    nextBeast.exp -= getBeastExpRequired(nextBeast.level);
    nextBeast.level += 1;
    message += ` Đột phá Lv.${nextBeast.level}!`;
  }
  if (nextBeast.level >= 20) {
    nextBeast.exp = 0;
  }

  player = {
    ...player,
    beasts: player.beasts.map((b, i) => (i === idx ? nextBeast : b)),
  };
  logs = pushLog(logs, world.day, 'linh_thu', message);
  return { save: { ...save, player, world, logs }, message, ok: true, daysSpent: daysSpent > 0 ? daysSpent : undefined };
}

export function evolveBeast(
  save: GameSaveData,
  uid: string
): { save: GameSaveData; message: string; ok: boolean } {
  const idx = save.player.beasts.findIndex((b) => b.uid === uid);
  if (idx < 0) return { save, message: 'Không tìm thấy linh thú.', ok: false };
  const beast = save.player.beasts[idx];
  const def = BEASTS.find((x) => x.id === beast.beastId);
  if (!def || !def.evolveIntoId) {
    return { save, message: 'Linh thú này đã đạt hình thái tiến hóa tối đa.', ok: false };
  }
  const target = BEASTS.find((x) => x.id === def.evolveIntoId);
  if (!target) return { save, message: 'Không tìm thấy huyết mạch tiến hóa.', ok: false };

  const reqLv = def.evolveReqLevel ?? 6;
  const reqRealm = def.evolveReqRealm ?? 1;
  const reqItem = def.evolveReqItemId;
  const reqStones = def.evolveReqStones ?? 300;
  const reqItemName = reqItem ? ITEMS.find((i) => i.id === reqItem)?.name ?? reqItem : '';

  if (beast.level < reqLv) {
    return { save, message: `Cần linh thú đạt cấp ${reqLv} (hiện tại Lv.${beast.level}).`, ok: false };
  }
  if (save.player.realmIndex < reqRealm) {
    return { save, message: `Chủ nhân cần đạt cảnh giới ${REALMS[reqRealm]?.name ?? reqRealm} để khống chế huyết mạch mới.`, ok: false };
  }
  if ((beast.injury ?? 0) > 0) {
    return { save, message: 'Linh thú cần hồi phục hết thương tích trước khi tiến hóa.', ok: false };
  }
  if (save.player.spiritStones < reqStones) {
    return { save, message: `Cần ${reqStones} linh thạch để bày trận tiến hóa.`, ok: false };
  }
  if (reqItem && getItemQty(save.player, reqItem) < 1) {
    return { save, message: `Cần 1 ${reqItemName} làm vật dẫn tiến hóa.`, ok: false };
  }

  let player: PlayerState = {
    ...save.player,
    spiritStones: save.player.spiritStones - reqStones,
  };
  if (reqItem) {
    player = removeItemFromInventory(player, reqItem, 1);
  }
  const nextBeast: OwnedBeast = {
    ...beast,
    beastId: target.id,
    realmIndex: target.realmIndex,
    evolved: true,
    loyalty: clamp(beast.loyalty + 12, 0, 100),
    exp: 0,
  };
  player = {
    ...player,
    beasts: player.beasts.map((b, i) => (i === idx ? nextBeast : b)),
  };
  const msg = `Kỳ tích huyết mạch! ${def.name} đã tiến hóa thành ${target.name} (${target.skillName}).`;
  return {
    save: { ...save, player, logs: pushLog(save.logs, save.world.day, 'linh_thu', msg) },
    message: msg,
    ok: true,
  };
}

export function releaseBeast(
  save: GameSaveData,
  uid: string
): { save: GameSaveData; message: string; ok: boolean } {
  const beast = save.player.beasts.find((b) => b.uid === uid);
  if (!beast) return { save, message: 'Không tìm thấy linh thú.', ok: false };
  const def = BEASTS.find((x) => x.id === beast.beastId);
  const name = beast.nickname || def?.name || 'Linh thú';
  const nextPlayer = clampVitalsInternal({
    ...save.player,
    beasts: save.player.beasts.filter((b) => b.uid !== uid),
  }, save.world);
  const karmaRes = recordKarma(
    nextPlayer,
    save.world,
    save.logs,
    4,
    `Phóng sinh ${name} về thiên nhiên`
  );
  const msg = `Đã phóng sinh ${name}. Nhân quả +4.`;
  return {
    save: {
      ...save,
      player: karmaRes.player,
      world: karmaRes.world,
      logs: pushLog(karmaRes.logs, save.world.day, 'linh_thu', msg),
    },
    message: msg,
    ok: true,
  };
}

// ---------------------------------------------------------------------------
// 5. DISCIPLES (ĐỆ TỬ)
// ---------------------------------------------------------------------------

