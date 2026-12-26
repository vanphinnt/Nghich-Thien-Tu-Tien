// ============================================================================
// CRAFTING MODULE – FURNACES & FORGED EQUIPMENT (Canonical Owner)
// Governs repair/salvage through EconomicLedger transactions.
// Extracted from src/engine/deepCrafting.ts with zero behavior change.
// ============================================================================

import { EQUIP_SLOT_ORDER } from '../../data/equipmentData';
import { ITEM_MAP, SHOP_SELL_MULT } from '../../data/gameData';
import {
  FORGE_FLAW_MP_COST_MULT,
  FORGE_FLAWS,
  FURNACE_MAP,
  FURNACES,
  ITEM_QUALITY_META,
  type FurnaceDef,
} from '../../data/phase4Data';
import { governEconomyTransaction } from '../../engine/governance/runtimeHookV12';
import type {
  CoreStats,
  EquipSlot,
  ForgedEquipmentInstance,
  LogEntry,
  PlayerState,
  SkillDef,
} from '../../types/game';
import { p4Clamp, p4GetItemQty, p4Log } from './primitives';

export function getActiveFurnace(player: PlayerState): FurnaceDef | null {
  if (
    player.ownedFurnaceId &&
    FURNACE_MAP[player.ownedFurnaceId] &&
    p4GetItemQty(player, player.ownedFurnaceId) > 0
  ) {
    return FURNACE_MAP[player.ownedFurnaceId];
  }
  let best: FurnaceDef | null = null;
  for (const f of FURNACES) {
    if (p4GetItemQty(player, f.itemId) > 0) {
      if (!best || f.tier > best.tier) best = f;
    }
  }
  return best;
}

export function selectActiveFurnace(
  player: PlayerState,
  furnaceItemId: string
): { player: PlayerState; ok: boolean; message: string } {
  const def = FURNACE_MAP[furnaceItemId];
  if (!def) return { player, ok: false, message: 'Đan lô không tồn tại.' };
  if (p4GetItemQty(player, furnaceItemId) <= 0) {
    return { player, ok: false, message: `Ngươi chưa sở hữu ${def.name} trong túi đồ.` };
  }
  return {
    player: { ...player, ownedFurnaceId: furnaceItemId },
    ok: true,
    message: `Đã chọn ${def.name} làm lô đỉnh chính để luyện chế.`,
  };
}

export function getEquippedForgedInstances(player: PlayerState): ForgedEquipmentInstance[] {
  const list = player.forgedEquipments ?? [];
  const equippedIds = player.equippedForged ?? {};
  const result: ForgedEquipmentInstance[] = [];
  for (const slot of EQUIP_SLOT_ORDER) {
    if (player.equipped[slot]) continue;
    const uid = equippedIds[slot];
    if (!uid) continue;
    const inst = list.find((f) => f.uid === uid && f.slot === slot);
    if (inst && inst.durability > 0) {
      result.push(inst);
    }
  }
  return result;
}

export function getForgedEquipAggregate(player: PlayerState): {
  statBonus: Partial<CoreStats>;
  tribulationResistPct: number;
  critPct: number;
  qiBonusPct: number;
  armorPenPct: number;
} {
  const statBonus: Partial<CoreStats> = {};
  let tribulationResistPct = 0;
  let critPct = 0;
  let qiBonusPct = 0;
  let armorPenPct = 0;

  for (const inst of getEquippedForgedInstances(player)) {
    for (const [k, v] of Object.entries(inst.statBonus)) {
      const key = k as keyof CoreStats;
      statBonus[key] = (statBonus[key] ?? 0) + (v ?? 0);
    }
    for (const af of inst.affixes) {
      tribulationResistPct += af.tribulationResistPct ?? 0;
      critPct += af.critPct ?? 0;
      qiBonusPct += af.qiBonusPct ?? 0;
      armorPenPct += af.armorPenPct ?? 0;
    }
  }

  return {
    statBonus,
    tribulationResistPct: p4Clamp(tribulationResistPct, 0, 50),
    critPct: p4Clamp(critPct, 0, 35),
    qiBonusPct: p4Clamp(qiBonusPct, 0, 45),
    armorPenPct: p4Clamp(armorPenPct, 0, 35),
  };
}

export function equipForgedInstance(
  player: PlayerState,
  uid: string
): { player: PlayerState; ok: boolean; message: string } {
  const list = player.forgedEquipments ?? [];
  const inst = list.find((x) => x.uid === uid);
  if (!inst) return { player, ok: false, message: 'Không tìm thấy pháp bảo rèn đúc.' };
  if (inst.durability <= 0) {
    return { player, ok: false, message: `${inst.name} đã hư hỏng, cần tu bổ trước khi trang bị.` };
  }
  const nextEquipped = { ...player.equipped };
  delete nextEquipped[inst.slot];
  const nextForged = { ...(player.equippedForged ?? {}), [inst.slot]: inst.uid };
  return {
    player: { ...player, equipped: nextEquipped, equippedForged: nextForged },
    ok: true,
    message: `Đã trang bị ${inst.name} (${ITEM_QUALITY_META[inst.quality].label}).`,
  };
}

export function unequipForgedSlot(player: PlayerState, slot: EquipSlot): PlayerState {
  const nextForged = { ...(player.equippedForged ?? {}) };
  delete nextForged[slot];
  return { ...player, equippedForged: nextForged };
}

export function repairForgedEquipment(
  player: PlayerState,
  day: number,
  logs: LogEntry[],
  uid: string
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const list = player.forgedEquipments ?? [];
  const inst = list.find((x) => x.uid === uid);
  if (!inst) return { player, logs, ok: false, message: 'Không tìm thấy pháp bảo.' };
  if (inst.durability >= inst.maxDurability) {
    return { player, logs, ok: false, message: `${inst.name} vẫn đang hoàn hảo.` };
  }
  const missing = inst.maxDurability - inst.durability;
  const stoneCost = Math.max(
    15,
    Math.round(missing * (inst.tier === 'co_bao' ? 3 : inst.tier === 'phap_bao' ? 2 : 1))
  );
  if (player.spiritStones < stoneCost) {
    return { player, logs, ok: false, message: `Cần ${stoneCost} linh thạch để tu bổ ${inst.name}.` };
  }
  const tx = governEconomyTransaction<PlayerState>({
    currentState: player,
    transactionType: 'equipment_sink',
    source: `repair_forged:${uid}`,
    target: 'player',
    playerId: player.name,
    currencyDeltas: [
      {
        currency: 'spiritStones',
        before: player.spiritStones,
        delta: -stoneCost,
      },
    ],
    inputResources: [],
    outputResources: [],
    worldDay: day,
    generationReason: `repair_forged:${inst.baseItemId}`,
    validatePreconditions: () =>
      player.spiritStones >= stoneCost
        ? { ok: true }
        : { ok: false, reason: `Cần ${stoneCost} linh thạch để tu bổ ${inst.name}.` },
    commit: () => ({
      ...player,
      spiritStones: player.spiritStones - stoneCost,
      forgedEquipments: list.map((x) => (x.uid === uid ? { ...x, durability: x.maxDurability } : x)),
    }),
    verifyPostconditions: (next) => ({
      ok: Number.isFinite(next.spiritStones) && next.spiritStones >= 0,
      reason: 'Số dư linh thạch sau tu bổ không hợp lệ.',
    }),
  });
  if (!tx.committed) {
    return { player, logs, ok: false, message: tx.error ?? `Không thể tu bổ ${inst.name}.` };
  }
  const nextLogs = p4Log(
    logs,
    day,
    'che_tao',
    `Dùng ${stoneCost} linh thạch tu bổ ${inst.name} khôi phục hoàn chỉnh.`
  );
  return { player: tx.state, logs: nextLogs, ok: true, message: `Đã tu bổ ${inst.name}!` };
}

export function getSkillMpCost(player: PlayerState, skill: SkillDef): number {
  const base = Math.max(0, skill.mpCost);
  if (base <= 0) return 0;
  const hasMpFlaw = getEquippedForgedInstances(player).some((inst) => inst.flaw === FORGE_FLAWS[1]);
  return hasMpFlaw ? Math.ceil(base * FORGE_FLAW_MP_COST_MULT) : base;
}

export function degradeEquippedForgedDurability(
  player: PlayerState,
  amount: number
): { player: PlayerState; brokenNames: string[] } {
  const wear = Math.max(0, Math.floor(amount));
  const list = player.forgedEquipments ?? [];
  if (wear <= 0 || list.length === 0) return { player, brokenNames: [] };

  const activeUids = new Set(getEquippedForgedInstances(player).map((i) => i.uid));
  if (activeUids.size === 0) return { player, brokenNames: [] };

  const brokenNames: string[] = [];
  const nextList = list.map((inst) => {
    if (!activeUids.has(inst.uid)) return inst;
    const nextDur = Math.max(0, inst.durability - wear);
    if (inst.durability > 0 && nextDur === 0) {
      brokenNames.push(inst.name);
    }
    return { ...inst, durability: nextDur };
  });

  return {
    player: { ...player, forgedEquipments: nextList },
    brokenNames,
  };
}

export function getForgedSalvageValue(inst: ForgedEquipmentInstance): number {
  const baseDef = ITEM_MAP[inst.baseItemId];
  const basePrice = baseDef?.price ?? 100;
  const qMeta = ITEM_QUALITY_META[inst.quality] ?? ITEM_QUALITY_META.trung_pham;
  const durRatio = inst.maxDurability > 0 ? p4Clamp(inst.durability / inst.maxDurability, 0.2, 1) : 0.2;
  const qualityMult = Math.min(1.4, qMeta.priceMult);
  return Math.max(10, Math.floor(basePrice * SHOP_SELL_MULT * qualityMult * durRatio));
}

export function salvageForgedEquipment(
  player: PlayerState,
  day: number,
  logs: LogEntry[],
  uid: string
): { player: PlayerState; logs: LogEntry[]; ok: boolean; value: number; message: string } {
  const list = player.forgedEquipments ?? [];
  const inst = list.find((x) => x.uid === uid);
  if (!inst) {
    return {
      player,
      logs,
      ok: false,
      value: 0,
      message: 'Không tìm thấy pháp bảo rèn đúc để bán/phân giải.',
    };
  }
  const equippedIds = player.equippedForged ?? {};
  const isEquipped = Object.values(equippedIds).includes(uid);
  if (isEquipped) {
    return {
      player,
      logs,
      ok: false,
      value: 0,
      message: `${inst.name} đang được trang bị, hãy tháo ra trước khi bán/phân giải.`,
    };
  }
  const value = getForgedSalvageValue(inst);
  const tx = governEconomyTransaction<PlayerState>({
    currentState: player,
    transactionType: 'salvage',
    source: `salvage_forged:${uid}`,
    target: 'player',
    playerId: player.name,
    currencyDeltas: [
      {
        currency: 'spiritStones',
        before: player.spiritStones,
        delta: value,
      },
    ],
    inputResources: [{ itemId: inst.baseItemId, qty: 1, sourceType: 'salvage_forged' }],
    outputResources: [],
    worldDay: day,
    generationReason: `salvage_forged:${inst.baseItemId}`,
    validatePreconditions: () => {
      if (isEquipped) {
        return {
          ok: false,
          reason: `${inst.name} đang được trang bị, hãy tháo ra trước khi bán/phân giải.`,
        };
      }
      if (!Number.isFinite(value) || value <= 0) {
        return { ok: false, reason: 'Giá trị phân giải pháp bảo không hợp lệ.' };
      }
      return { ok: true };
    },
    commit: () => ({
      ...player,
      spiritStones: player.spiritStones + value,
      forgedEquipments: list.filter((x) => x.uid !== uid),
    }),
    verifyPostconditions: (next) => ({
      ok:
        Number.isFinite(next.spiritStones) &&
        next.spiritStones >= 0 &&
        !(next.forgedEquipments ?? []).some((x) => x.uid === uid),
      reason: 'Sai lệch trạng thái pháp bảo sau khi phân giải.',
    }),
  });
  if (!tx.committed) {
    return {
      player,
      logs,
      ok: false,
      value: 0,
      message: tx.error ?? `Không thể phân giải ${inst.name}.`,
    };
  }
  const nextLogs = p4Log(
    logs,
    day,
    'che_tao',
    `Phân giải/bán ${inst.name}, thu về ${value} linh thạch.`
  );
  return {
    player: tx.state,
    logs: nextLogs,
    ok: true,
    value,
    message: `Đã bán/phân giải ${inst.name} (+${value} linh thạch).`,
  };
}
