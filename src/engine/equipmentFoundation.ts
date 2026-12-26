import {
  APPRAISE_COST_BASE,
  ENHANCE_MAX_LEVEL,
  EQUIP_SLOT_META,
  EQUIP_SLOT_ORDER,
  EQUIPMENT_HIDDEN_AFFIXES,
  EQUIPMENT_HIDDEN_AFFIX_MAP,
  QUALITY_9_META,
  REFINE_MAX_LEVEL,
  SOCKETABLE_STONE_MAP,
  SOCKET_COST_STONES,
  UNSOCKET_COST_STONES,
  getEnhanceRule,
  getRefineRule,
} from '../data/equipmentData';
import { ITEM_MAP, REALMS, SPIRIT_ROOT_MAP, TECHNIQUE_MAP } from '../data/gameData';
import type {
  ActivePillBuff,
  CoreStats,
  EquipSlot,
  EquipmentInstanceState,
  ExtendedStats,
  ItemDef,
  LogEntry,
  PlayerState,
  WorldState,
} from '../types/game';
import { canEquipItemInSlot } from '../modules/items/predicates';
import { p4Clamp, p4GetItemQty, p4Log } from '../modules/crafting/primitives';
import { p4AddItem, p4RemoveItem } from './deepCrafting';

export { canEquipItemInSlot };
import { clearLegacyNoticeForSlot } from './items/equipmentManager';
import { canEquipItem } from './items/itemEligibility';
import { governEconomyTransaction } from './governance/runtimeHookV12';
import {
  computeEquipmentBonusesShared,
  computeItemStatBreakdownShared,
  getEffectiveEnhanceCap,
  getEffectiveHiddenAffixChance,
  getEffectiveMaxDurability,
  type UnifiedStatBreakdownRow,
} from './items/itemStats';
import { setSecretArtSlot, toggleSecondaryTechniqueSlot } from './items/techniqueManager';
import { PILL_BACKLASH_CONFIG } from './items/pillToxicity';


import {
  addCoreStats,
  addExtendedStats,
  clampExtendedStats,
  createEmptyExtendedStats,
  ensurePhase5Defaults,
  MAX_SECONDARY_TECHNIQUES,
  getEquipmentInstanceState,
} from "../modules/equipment/stats";

export {
  MAX_SECONDARY_TECHNIQUES,
  addExtendedStats,
  clampExtendedStats,
  createEmptyExtendedStats,
  ensurePhase5Defaults,
  getEquipmentInstanceState,
};

export function checkItemRequirements(
  player: PlayerState,
  item: ItemDef
): { ok: boolean; reasons: string[] } {
  const check = canEquipItem(player, item);
  return { ok: check.ok, reasons: check.reasons };
}

export function countEquippedCopies(player: PlayerState, itemId: string): number {
  let count = 0;
  for (const slot of EQUIP_SLOT_ORDER) {
    if (player.equipped[slot] === itemId) count += 1;
  }
  return count;
}

export function isItemCurrentlyEquipped(player: PlayerState, itemId: string): boolean {
  return countEquippedCopies(player, itemId) > 0;
}

/**
 * Single source of truth for ALL 12 base equipment slots in `player.equipped`.
 * Skips any item with durability <= 0.
 * Forged equipment is handled separately (mutually exclusive per slot).
 */
export function computeEquipmentBonuses(player: PlayerState): {
  stats: Partial<CoreStats>;
  extended: ExtendedStats;
} {
  return computeEquipmentBonusesShared(
    player,
    getEquipmentInstanceState,
    createEmptyExtendedStats
  );
}

export type ItemStatBreakdownRow = UnifiedStatBreakdownRow;

/**
 * Computes exact per-stat breakdown matching computeEquipmentBonuses() 1:1 with zero drift.
 */
export function computeItemStatBreakdown(
  item: ItemDef,
  inst?: EquipmentInstanceState | null
): ItemStatBreakdownRow[] {
  return computeItemStatBreakdownShared(item, inst);
}

export function formatStatBreakdownFormula(row: ItemStatBreakdownRow): string {
  const parts: string[] = [String(row.base)];
  if (row.enhanceBonus !== 0) parts.push(`(${row.enhanceBonus >= 0 ? '+' : ''}${row.enhanceBonus})`);
  if (row.refineBonus !== 0) parts.push(`(${row.refineBonus >= 0 ? '+' : ''}${row.refineBonus})`);
  if (row.gemBonus !== 0) parts.push(`(${row.gemBonus >= 0 ? '+' : ''}${row.gemBonus} ngọc)`);
  if (row.affixBonus !== 0) parts.push(`(${row.affixBonus >= 0 ? '+' : ''}${row.affixBonus} phụ)`);
  if (parts.length === 1) return `${row.base}`;
  return `${parts.join(' ')} = ${row.total}`;
}

export function computeTechniqueBonuses(player: PlayerState): {
  stats: Partial<CoreStats>;
  extended: ExtendedStats;
  cultivationMultBonus: number;
} {
  const stats: Partial<CoreStats> = {};
  const extended = createEmptyExtendedStats();
  let cultivationMultBonus = 0;

  const main = TECHNIQUE_MAP[player.activeTechniqueId];
  const rootElements = new Set(
    player.spiritRoots?.entries.map((e) => e.element) ??
      SPIRIT_ROOT_MAP[player.spiritRootId]?.elements ??
      []
  );
  if (main) {
    addCoreStats(stats, main.passiveStats, 1);
    addExtendedStats(extended, main.passiveExtended);
    // Stage 11.4: Cultivation elemental affinity is computed ONCE in computeTotalTechniqueCultivationBreakdown()
    // Keep combat stat synergy (+12%).
    if (main.element !== 'Vô' && rootElements.has(main.element)) {
      stats.atk = (stats.atk ?? 0) + Math.round(main.atkBonus * 0.12);
      stats.def = (stats.def ?? 0) + Math.round(main.defBonus * 0.12);
      stats.maxMp = (stats.maxMp ?? 0) + Math.round(main.mpBonus * 0.12);
    }
  }

  const secondaries = Array.from(new Set((player.secondaryTechniqueIds ?? []))).slice(0, MAX_SECONDARY_TECHNIQUES);
  for (const id of secondaries) {
    if (id === player.activeTechniqueId) continue;
    const t = TECHNIQUE_MAP[id];
    if (!t) continue;
    const resMult = t.element !== 'Vô' && rootElements.has(t.element) ? 1.08 : 1.0;
    // Secondary techniques contribute 60% of atk/def/mp + non-cultivation combat passives.
    // Qi absorption bonus from secondary cultivation techniques is handled strictly & capped inside computeTotalTechniqueCultivationBreakdown().
    stats.atk = (stats.atk ?? 0) + Math.round(t.atkBonus * 0.6 * resMult);
    stats.def = (stats.def ?? 0) + Math.round(t.defBonus * 0.6 * resMult);
    stats.maxMp = (stats.maxMp ?? 0) + Math.round(t.mpBonus * 0.6 * resMult);
    addCoreStats(stats, t.passiveStats, 1);
    if (t.passiveExtended) {
      const { cultivationPct: _ignoredSecondaryCultPct, ...restExt } = t.passiveExtended;
      addExtendedStats(extended, restExt);
    }
  }

  if (player.activeSecretArtId) {
    const art = TECHNIQUE_MAP[player.activeSecretArtId];
    if (art) {
      stats.atk = (stats.atk ?? 0) + art.atkBonus;
      stats.def = (stats.def ?? 0) + art.defBonus;
      stats.maxMp = (stats.maxMp ?? 0) + art.mpBonus;
      addCoreStats(stats, art.passiveStats, 1);
      if (art.passiveExtended) {
        const { cultivationPct: _ignoredArtCultPct, ...restExt } = art.passiveExtended;
        addExtendedStats(extended, restExt);
      }
    }
  }

  return { stats, extended, cultivationMultBonus };
}

export function computeActivePillBuffBonuses(player: PlayerState): {
  stats: Partial<CoreStats>;
  extended: ExtendedStats;
  cultivationMultBonus: number;
} {
  const stats: Partial<CoreStats> = {};
  const extended = createEmptyExtendedStats();
  let cultivationMultBonus = 0;

  for (const b of player.activePillBuffs ?? []) {
    if (b.daysLeft <= 0) continue;
    addCoreStats(stats, b.statBonus, 1);
    addExtendedStats(extended, b.extendedBonus);
    cultivationMultBonus += b.cultivationMultBonus ?? 0;
  }

  return { stats, extended, cultivationMultBonus };
}

export function equipItemToSlot(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  itemId: string,
  requestedSlot?: EquipSlot
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string; slot?: EquipSlot } {
  const item = ITEM_MAP[itemId];
  if (!item || !item.equipSlot) {
    return { player, logs, ok: false, message: 'Vật phẩm này không phải trang bị.' };
  }
  if (item.completeness && item.completeness !== 'complete') {
    return { player, logs, ok: false, message: `${item.name} là phôi/mảnh vỡ chưa hoàn chỉnh, không thể trang bị.` };
  }
  const ownedQty = p4GetItemQty(player, itemId);
  const alreadyEquippedCount = countEquippedCopies(player, itemId);
  if (ownedQty <= 0) {
    return { player, logs, ok: false, message: 'Ngươi không có trang bị này trong túi.' };
  }

  const slot: EquipSlot = requestedSlot ?? item.equipSlot;
  if (!canEquipItemInSlot(item, slot)) {
    return {
      player,
      logs,
      ok: false,
      message: `${item.name} không thể trang bị vào ô ${EQUIP_SLOT_META[slot].label}.`,
    };
  }

  // Prevent equipping the exact same single ring copy into both ring_left and ring_right
  if (player.equipped[slot] !== itemId && alreadyEquippedCount >= ownedQty) {
    return {
      player,
      logs,
      ok: false,
      message: `Ngươi chỉ có ${ownedQty} ${item.name} và đã trang bị hết.`,
    };
  }

  const req = canEquipItem(player, item, { slot });
  if (!req.ok) {
    return { player, logs, ok: false, message: `Chưa đủ điều kiện: ${req.reason ?? req.reasons.join(', ')}.` };
  }

  const p0 = clearLegacyNoticeForSlot(ensurePhase5Defaults(player), slot);
  const nextEquipped: Partial<Record<EquipSlot, string>> = { ...p0.equipped, [slot]: itemId };

  // Mutually exclusive with forged instance on the same slot
  const nextForged = { ...(p0.equippedForged ?? {}) };
  if (nextForged[slot]) {
    delete nextForged[slot];
  }

  // Preserve or create clean equipment state for this slot
  const nextStates = { ...(p0.equipmentStates ?? {}) };
  const prevState = nextStates[slot];
  if (!prevState || p0.equipped[slot] !== itemId) {
    const maxDur = getEffectiveMaxDurability(item);
    nextStates[slot] = {
      enhanceLevel: 0,
      refineLevel: 0,
      durability: maxDur,
      maxDurability: maxDur,
      socketedStoneId: null,
      appraised: false,
      hiddenAffixIds: [],
    };
  }

  const nextPlayer: PlayerState = {
    ...p0,
    equipped: nextEquipped,
    equippedForged: nextForged,
    equipmentStates: nextStates,
  };
  const nextLogs = p4Log(logs, world.day, 'tu_luyen', `Trang bị ${item.name} vào ô ${EQUIP_SLOT_META[slot].label}.`);
  return {
    player: nextPlayer,
    logs: nextLogs,
    ok: true,
    message: `Đã trang bị ${item.name} (${EQUIP_SLOT_META[slot].label}).`,
    slot,
  };
}

export function unequipItemFromSlot(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  slot: EquipSlot
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const p0 = ensurePhase5Defaults(player);
  const itemId = p0.equipped[slot];
  if (!itemId) {
    return { player, logs, ok: false, message: 'Ô trang bị đang trống.' };
  }
  const item = ITEM_MAP[itemId];
  const inst = p0.equipmentStates?.[slot];

  let nextPlayer: PlayerState = clearLegacyNoticeForSlot({ ...p0 }, slot);
  // Return socketed spirit stone cleanly to inventory so player never loses paid resources
  if (inst?.socketedStoneId) {
    nextPlayer = p4AddItem(
      nextPlayer,
      inst.socketedStoneId,
      1,
      {
        sourceType: 'craft',
        sourceLabel: `Tháo khảm từ ${slot}`,
        day: world.day,
      },
      {
        sourceType: 'equipment_unsocket',
        sourceId: inst.socketedStoneId,
        locationId: world.locationId,
        worldDay: world.day,
        generationReason: `equipment_unequip_unsocket:${slot}`,
        domains: ['common', 'items'],
      },
      'equipment_unsocket'
    );
  }
  const nextEquipped = { ...nextPlayer.equipped };
  delete nextEquipped[slot];
  const nextStates = { ...(nextPlayer.equipmentStates ?? {}) };
  delete nextStates[slot];
  nextPlayer.equipped = nextEquipped;
  nextPlayer.equipmentStates = nextStates;

  const stoneNote = inst?.socketedStoneId ? ' (đã tháo linh thạch về túi)' : '';
  const nextLogs = p4Log(logs, world.day, 'tu_luyen', `Tháo ${item?.name ?? itemId} khỏi ô ${EQUIP_SLOT_META[slot].label}${stoneNote}.`);
  return {
    player: nextPlayer,
    logs: nextLogs,
    ok: true,
    message: `Đã tháo ${item?.name ?? itemId}${stoneNote}.`,
  };
}

export function enhanceEquippedSlot(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  slot: EquipSlot
): { player: PlayerState; logs: LogEntry[]; ok: boolean; success: boolean; message: string } {
  const p0 = ensurePhase5Defaults(player);
  const itemId = p0.equipped[slot];
  if (!itemId) return { player, logs, ok: false, success: false, message: 'Ô trang bị đang trống.' };
  const item = ITEM_MAP[itemId];
  if (!item) return { player, logs, ok: false, success: false, message: 'Trang bị không hợp lệ.' };

  const inst = { ...getEquipmentInstanceState(p0, slot, itemId) };
  const qCap = getEffectiveEnhanceCap(item, ENHANCE_MAX_LEVEL);
  if (inst.enhanceLevel >= qCap) {
    return {
      player,
      logs,
      ok: false,
      success: false,
      message: `${item.name} đã đạt giới hạn cường hóa (+${qCap}).`,
    };
  }
  const rule = getEnhanceRule(inst.enhanceLevel + 1);
  if (p0.spiritStones < rule.stoneCost) {
    return {
      player,
      logs,
      ok: false,
      success: false,
      message: `Cần ${rule.stoneCost} linh thạch để cường hóa +${inst.enhanceLevel + 1}.`,
    };
  }

  const tx = governEconomyTransaction<PlayerState>({
    currentState: p0,
    transactionType: 'equipment_sink',
    source: `equip_enhance:${slot}:${itemId}`,
    target: 'player',
    playerId: p0.name,
    currencyDeltas: [
      {
        currency: 'spiritStones',
        before: p0.spiritStones,
        delta: -rule.stoneCost,
      },
    ],
    inputResources: [],
    outputResources: [],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `equip_enhance:${slot}:to_${inst.enhanceLevel + 1}`,
    validatePreconditions: () =>
      p0.spiritStones >= rule.stoneCost
        ? { ok: true }
        : { ok: false, reason: `Cần ${rule.stoneCost} linh thạch để cường hóa +${inst.enhanceLevel + 1}.` },
    commit: () => {
      const success = Math.random() * 100 < rule.successPct;
      const nextInst = { ...inst };
      if (success) {
        nextInst.enhanceLevel += 1;
      } else {
        nextInst.durability = Math.max(1, nextInst.durability - 6);
        if (rule.riskDowngrade && nextInst.enhanceLevel > 0) {
          nextInst.enhanceLevel -= 1;
        }
      }
      return {
        ...p0,
        spiritStones: p0.spiritStones - rule.stoneCost,
        equipmentStates: { ...(p0.equipmentStates ?? {}), [slot]: nextInst },
      };
    },
    verifyPostconditions: (next) => ({
      ok: Number.isFinite(next.spiritStones) && next.spiritStones >= 0,
      reason: 'Số dư linh thạch sau cường hóa không hợp lệ.',
    }),
  });
  if (!tx.committed) {
    return {
      player,
      logs,
      ok: false,
      success: false,
      message: tx.error ?? `Không thể cường hóa ${item.name}.`,
    };
  }
  const afterInst = tx.state.equipmentStates?.[slot] ?? inst;
  const success = afterInst.enhanceLevel > inst.enhanceLevel;
  const message = success
    ? `Cường hóa thành công ${item.name} lên +${afterInst.enhanceLevel}!`
    : afterInst.enhanceLevel < inst.enhanceLevel
      ? `Cường hóa thất bại! ${item.name} tụt xuống +${afterInst.enhanceLevel} (-6 độ bền).`
      : `Cường hóa thất bại! ${item.name} giữ nguyên +${afterInst.enhanceLevel} (-6 độ bền).`;
  const nextLogs = p4Log(logs, world.day, 'che_tao', message);
  return { player: tx.state, logs: nextLogs, ok: true, success, message };
}

export function refineEquippedSlot(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  slot: EquipSlot
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const p0 = ensurePhase5Defaults(player);
  const itemId = p0.equipped[slot];
  if (!itemId) return { player, logs, ok: false, message: 'Ô trang bị đang trống.' };
  const item = ITEM_MAP[itemId];
  if (!item) return { player, logs, ok: false, message: 'Trang bị không hợp lệ.' };

  const inst = { ...getEquipmentInstanceState(p0, slot, itemId) };
  if (inst.refineLevel >= REFINE_MAX_LEVEL) {
    return { player, logs, ok: false, message: `${item.name} đã tinh luyện tối đa (+${REFINE_MAX_LEVEL}).` };
  }
  const rule = getRefineRule(inst.refineLevel + 1);
  if (p0.spiritStones < rule.stoneCost) {
    return { player, logs, ok: false, message: `Cần ${rule.stoneCost} linh thạch để tinh luyện.` };
  }
  const oreId = p4GetItemQty(p0, 'huyen_tinh_thiet') >= rule.oreCost ? 'huyen_tinh_thiet' : 'tinh_thiet';
  if (p4GetItemQty(p0, oreId) < rule.oreCost) {
    return {
      player,
      logs,
      ok: false,
      message: `Cần ${rule.oreCost}x ${ITEM_MAP[oreId]?.name ?? oreId} để tinh luyện.`,
    };
  }

  const tx = governEconomyTransaction<PlayerState>({
    currentState: p0,
    transactionType: 'equipment_sink',
    source: `equip_refine:${slot}:${itemId}`,
    target: 'player',
    playerId: p0.name,
    currencyDeltas: [
      {
        currency: 'spiritStones',
        before: p0.spiritStones,
        delta: -rule.stoneCost,
      },
    ],
    inputResources: [{ itemId: oreId, qty: rule.oreCost, sourceType: 'equip_refine' }],
    outputResources: [],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `equip_refine:${slot}:to_${inst.refineLevel + 1}`,
    validatePreconditions: () => {
      if (p0.spiritStones < rule.stoneCost) {
        return { ok: false, reason: `Cần ${rule.stoneCost} linh thạch để tinh luyện.` };
      }
      if (p4GetItemQty(p0, oreId) < rule.oreCost) {
        return { ok: false, reason: `Cần ${rule.oreCost}x ${ITEM_MAP[oreId]?.name ?? oreId} để tinh luyện.` };
      }
      return { ok: true };
    },
    commit: () => {
      let nextPlayer = p4RemoveItem(p0, oreId, rule.oreCost);
      const nextInst = {
        ...inst,
        refineLevel: inst.refineLevel + 1,
        maxDurability: inst.maxDurability + 12,
        durability: Math.min(inst.maxDurability + 12, inst.durability + 12),
      };
      return {
        ...nextPlayer,
        spiritStones: nextPlayer.spiritStones - rule.stoneCost,
        equipmentStates: { ...(nextPlayer.equipmentStates ?? {}), [slot]: nextInst },
      };
    },
    verifyPostconditions: (next) => ({
      ok: Number.isFinite(next.spiritStones) && next.spiritStones >= 0,
      reason: 'Số dư linh thạch sau tinh luyện không hợp lệ.',
    }),
  });
  if (!tx.committed) {
    return { player, logs, ok: false, message: tx.error ?? `Không thể tinh luyện ${item.name}.` };
  }
  const afterRefine = tx.state.equipmentStates?.[slot]?.refineLevel ?? inst.refineLevel + 1;
  const msg = `Tinh luyện thành công ${item.name} bậc ${afterRefine}/${REFINE_MAX_LEVEL}!`;
  return { player: tx.state, logs: p4Log(logs, world.day, 'che_tao', msg), ok: true, message: msg };
}

export function socketStoneIntoSlot(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  slot: EquipSlot,
  stoneItemId: string
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const p0 = ensurePhase5Defaults(player);
  const itemId = p0.equipped[slot];
  if (!itemId) return { player, logs, ok: false, message: 'Ô trang bị đang trống.' };
  const item = ITEM_MAP[itemId];
  const stone = SOCKETABLE_STONE_MAP[stoneItemId];
  if (!item || !stone) return { player, logs, ok: false, message: 'Linh thạch khảm không hợp lệ.' };
  if (p4GetItemQty(p0, stoneItemId) <= 0) {
    return { player, logs, ok: false, message: `Không có ${stone.name} trong túi.` };
  }
  const inst = { ...getEquipmentInstanceState(p0, slot, itemId) };
  if (inst.socketedStoneId) {
    return { player, logs, ok: false, message: 'Trang bị đã khảm linh thạch. Hãy tháo trước khi khảm viên mới.' };
  }
  if (p0.spiritStones < SOCKET_COST_STONES) {
    return { player, logs, ok: false, message: `Cần ${SOCKET_COST_STONES} linh thạch làm phí khảm.` };
  }

  const tx = governEconomyTransaction<PlayerState>({
    currentState: p0,
    transactionType: 'equipment_sink',
    source: `equip_socket:${slot}:${stoneItemId}`,
    target: 'player',
    playerId: p0.name,
    currencyDeltas: [
      {
        currency: 'spiritStones',
        before: p0.spiritStones,
        delta: -SOCKET_COST_STONES,
      },
    ],
    inputResources: [{ itemId: stoneItemId, qty: 1, sourceType: 'equip_socket' }],
    outputResources: [],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `equip_socket:${slot}:${stoneItemId}`,
    validatePreconditions: () => {
      if (p4GetItemQty(p0, stoneItemId) <= 0) {
        return { ok: false, reason: `Không có ${stone.name} trong túi.` };
      }
      if (p0.spiritStones < SOCKET_COST_STONES) {
        return { ok: false, reason: `Cần ${SOCKET_COST_STONES} linh thạch làm phí khảm.` };
      }
      return { ok: true };
    },
    commit: () => {
      let nextPlayer = p4RemoveItem(p0, stoneItemId, 1);
      return {
        ...nextPlayer,
        spiritStones: nextPlayer.spiritStones - SOCKET_COST_STONES,
        equipmentStates: {
          ...(nextPlayer.equipmentStates ?? {}),
          [slot]: { ...inst, socketedStoneId: stoneItemId },
        },
      };
    },
    verifyPostconditions: (next) => ({
      ok:
        Number.isFinite(next.spiritStones) &&
        next.spiritStones >= 0 &&
        next.equipmentStates?.[slot]?.socketedStoneId === stoneItemId,
      reason: 'Trạng thái khảm ngọc không hợp lệ.',
    }),
  });
  if (!tx.committed) {
    return { player, logs, ok: false, message: tx.error ?? `Không thể khảm ${stone.name}.` };
  }

  const msg = `Đã khảm ${stone.name} vào ${item.name}!`;
  return { player: tx.state, logs: p4Log(logs, world.day, 'che_tao', msg), ok: true, message: msg };
}

export function unsocketStoneFromSlot(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  slot: EquipSlot
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const p0 = ensurePhase5Defaults(player);
  const itemId = p0.equipped[slot];
  if (!itemId) return { player, logs, ok: false, message: 'Ô trang bị đang trống.' };
  const inst = { ...getEquipmentInstanceState(p0, slot, itemId) };
  if (!inst.socketedStoneId) {
    return { player, logs, ok: false, message: 'Trang bị chưa khảm linh thạch.' };
  }
  if (p0.spiritStones < UNSOCKET_COST_STONES) {
    return { player, logs, ok: false, message: `Cần ${UNSOCKET_COST_STONES} linh thạch để tháo ngọc khảm.` };
  }

  const stoneId = inst.socketedStoneId;
  const stoneName = ITEM_MAP[stoneId]?.name ?? stoneId;
  const tx = governEconomyTransaction<PlayerState>({
    currentState: p0,
    transactionType: 'equipment_sink',
    source: `equip_unsocket:${slot}:${stoneId}`,
    target: 'player',
    playerId: p0.name,
    currencyDeltas: [
      {
        currency: 'spiritStones',
        before: p0.spiritStones,
        delta: -UNSOCKET_COST_STONES,
      },
    ],
    inputResources: [],
    outputResources: [{ itemId: stoneId, qty: 1, sourceType: 'equipment_unsocket' }],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `equipment_unsocket:${slot}`,
    validatePreconditions: () =>
      p0.spiritStones >= UNSOCKET_COST_STONES
        ? { ok: true }
        : { ok: false, reason: `Cần ${UNSOCKET_COST_STONES} linh thạch để tháo ngọc khảm.` },
    commit: () => {
      let nextPlayer = p4AddItem(
        p0,
        stoneId,
        1,
        {
          sourceType: 'craft',
          sourceLabel: `Tháo ngọc khảm từ ${slot}`,
          day: world.day,
        },
        {
          sourceType: 'equipment_unsocket',
          sourceId: stoneId,
          locationId: world.locationId,
          worldDay: world.day,
          generationReason: `equipment_unsocket:${slot}`,
          domains: ['common', 'items'],
        },
        'equipment_unsocket'
      );
      return {
        ...nextPlayer,
        spiritStones: nextPlayer.spiritStones - UNSOCKET_COST_STONES,
        equipmentStates: {
          ...(nextPlayer.equipmentStates ?? {}),
          [slot]: { ...inst, socketedStoneId: null },
        },
      };
    },
    verifyPostconditions: (next) => ({
      ok:
        Number.isFinite(next.spiritStones) &&
        next.spiritStones >= 0 &&
        next.equipmentStates?.[slot]?.socketedStoneId === null,
      reason: 'Trạng thái tháo ngọc không hợp lệ.',
    }),
  });
  if (!tx.committed) {
    return { player, logs, ok: false, message: tx.error ?? `Không thể tháo ${stoneName}.` };
  }

  const msg = `Đã tháo ${stoneName} về túi trữ vật.`;
  return { player: tx.state, logs: p4Log(logs, world.day, 'che_tao', msg), ok: true, message: msg };
}

export function appraiseEquippedSlot(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  slot: EquipSlot
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const p0 = ensurePhase5Defaults(player);
  const itemId = p0.equipped[slot];
  if (!itemId) return { player, logs, ok: false, message: 'Ô trang bị đang trống.' };
  const item = ITEM_MAP[itemId];
  if (!item) return { player, logs, ok: false, message: 'Trang bị không hợp lệ.' };

  const inst = { ...getEquipmentInstanceState(p0, slot, itemId) };
  if (inst.appraised) {
    return { player, logs, ok: false, message: `${item.name} đã được giám định rồi.` };
  }
  const cost = APPRAISE_COST_BASE + (item.minRealm ?? 0) * 20;
  if (p0.spiritStones < cost) {
    return { player, logs, ok: false, message: `Cần ${cost} linh thạch để giám định thuộc tính ẩn.` };
  }

  // Deterministic pseudo-random based on itemId + slot + world.day + wins
  const seedStr = `${itemId}:${slot}:${world.day}:${p0.wins}`;
  let hash = 0;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  const affixChance = getEffectiveHiddenAffixChance(item);
  const count = (item.minRealm ?? 0) >= 3 || affixChance >= 0.45 ? 2 : 1;
  const picked: string[] = [];
  for (let k = 0; k < count; k += 1) {
    const idx = (hash + k * 7) % EQUIPMENT_HIDDEN_AFFIXES.length;
    const affId = EQUIPMENT_HIDDEN_AFFIXES[idx].id;
    if (!picked.includes(affId)) picked.push(affId);
  }

  const tx = governEconomyTransaction<PlayerState>({
    currentState: p0,
    transactionType: 'equipment_sink',
    source: `equip_appraise:${slot}:${itemId}`,
    target: 'player',
    playerId: p0.name,
    currencyDeltas: [
      {
        currency: 'spiritStones',
        before: p0.spiritStones,
        delta: -cost,
      },
    ],
    inputResources: [],
    outputResources: [],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `equip_appraise:${slot}:${itemId}`,
    validatePreconditions: () =>
      p0.spiritStones >= cost
        ? { ok: true }
        : { ok: false, reason: `Cần ${cost} linh thạch để giám định thuộc tính ẩn.` },
    commit: () => ({
      ...p0,
      spiritStones: p0.spiritStones - cost,
      equipmentStates: {
        ...(p0.equipmentStates ?? {}),
        [slot]: { ...inst, appraised: true, hiddenAffixIds: picked },
      },
    }),
    verifyPostconditions: (next) => ({
      ok: Number.isFinite(next.spiritStones) && next.spiritStones >= 0,
      reason: 'Số dư linh thạch sau giám định không hợp lệ.',
    }),
  });
  if (!tx.committed) {
    return { player, logs, ok: false, message: tx.error ?? `Không thể giám định ${item.name}.` };
  }
  const labels = picked.map((id) => EQUIPMENT_HIDDEN_AFFIX_MAP[id]?.name ?? id).join(', ');
  const msg = `Giám định thành công ${item.name}: khai mở thuộc tính ẩn [${labels}]!`;
  return { player: tx.state, logs: p4Log(logs, world.day, 'che_tao', msg), ok: true, message: msg };
}

export function repairEquippedSlot(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  slot: EquipSlot
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const p0 = ensurePhase5Defaults(player);
  const itemId = p0.equipped[slot];
  if (!itemId) return { player, logs, ok: false, message: 'Ô trang bị đang trống.' };
  const item = ITEM_MAP[itemId];
  const inst = { ...getEquipmentInstanceState(p0, slot, itemId) };
  if (inst.durability >= inst.maxDurability) {
    return { player, logs, ok: false, message: 'Trang bị còn nguyên vẹn.' };
  }
  const missing = inst.maxDurability - inst.durability;
  const cost = Math.max(5, Math.ceil(missing * 0.45));
  if (p0.spiritStones < cost) {
    return { player, logs, ok: false, message: `Cần ${cost} linh thạch để sửa chữa.` };
  }
  const tx = governEconomyTransaction<PlayerState>({
    currentState: p0,
    transactionType: 'equipment_sink',
    source: `equip_repair:${slot}:${itemId}`,
    target: 'player',
    playerId: p0.name,
    currencyDeltas: [
      {
        currency: 'spiritStones',
        before: p0.spiritStones,
        delta: -cost,
      },
    ],
    inputResources: [],
    outputResources: [],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `equip_repair:${slot}:${itemId}`,
    validatePreconditions: () =>
      p0.spiritStones >= cost
        ? { ok: true }
        : { ok: false, reason: `Cần ${cost} linh thạch để sửa chữa.` },
    commit: () => ({
      ...p0,
      spiritStones: p0.spiritStones - cost,
      equipmentStates: {
        ...(p0.equipmentStates ?? {}),
        [slot]: { ...inst, durability: inst.maxDurability },
      },
    }),
    verifyPostconditions: (next) => ({
      ok: Number.isFinite(next.spiritStones) && next.spiritStones >= 0,
      reason: 'Số dư linh thạch sau sửa chữa không hợp lệ.',
    }),
  });
  if (!tx.committed) {
    return { player, logs, ok: false, message: tx.error ?? 'Không thể sửa chữa trang bị.' };
  }
  const msg = `Đã sửa chữa hoàn toàn ${item?.name ?? itemId} (-${cost} LT).`;
  return { player: tx.state, logs: p4Log(logs, world.day, 'che_tao', msg), ok: true, message: msg };
}

// =========================================================================
// TECHNIQUE SLOTS (1 Chủ tu + max 2 Phụ tu + 1 Bí thuật)
// =========================================================================

export function toggleSecondaryTechnique(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  techId: string
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const p0 = ensurePhase5Defaults(player);
  const res = toggleSecondaryTechniqueSlot(p0, techId);
  if (!res.ok) {
    return { player, logs, ok: false, message: res.message };
  }
  return {
    player: res.player,
    logs: p4Log(logs, world.day, 'tu_luyen', res.message),
    ok: true,
    message: res.message,
  };
}

export function setActiveSecretArt(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  techId: string | null
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const p0 = ensurePhase5Defaults(player);
  const res = setSecretArtSlot(p0, techId);
  if (!res.ok) {
    return { player, logs, ok: false, message: res.message };
  }
  const logText = techId ? res.message : 'Đã thu hồi bí thuật kích hoạt.';
  return {
    player: res.player,
    logs: p4Log(logs, world.day, 'tu_luyen', logText),
    ok: true,
    message: res.message,
  };
}

// =========================================================================
// PHASE 5 PILLS: COOLDOWNS, DURATION, NON-STACKING STACK GROUPS
// =========================================================================

export function tickActivePillBuffs(player: PlayerState, days: number): PlayerState {
  const safeDays = Math.max(1, Math.round(days));
  const buffs = player.activePillBuffs;
  const cds = player.pillCooldowns;
  const curSlowDays = player.overRealmPillSlowdownDays ?? 0;
  if ((!buffs || buffs.length === 0) && (!cds || Object.keys(cds).length === 0) && curSlowDays <= 0) {
    return player;
  }

  const nextBuffs: ActivePillBuff[] = (buffs ?? [])
    .map((b) => ({ ...b, daysLeft: b.daysLeft - safeDays }))
    .filter((b) => b.daysLeft > 0);

  const nextCds: Record<string, number> = {};
  for (const [k, v] of Object.entries(cds ?? {})) {
    const left = v - safeDays;
    if (left > 0) nextCds[k] = left;
  }

  const nextSlowDays = Math.max(0, curSlowDays - safeDays);
  const nextSlowPct = nextSlowDays > 0 ? (player.overRealmPillSlowdownPct ?? 0) : 0;

  return {
    ...player,
    activePillBuffs: nextBuffs,
    pillCooldowns: nextCds,
    overRealmPillSlowdownDays: nextSlowDays,
    overRealmPillSlowdownPct: nextSlowPct,
  };
}

export function applyPhase5PillMeta(
  player: PlayerState,
  item: ItemDef,
  effMult: number
): { player: PlayerState; ok: boolean; notes: string[]; error?: string } {
  const meta = item.pillMeta;
  if (!meta) return { player, ok: true, notes: [] };
  // Stage 11.4: Breakthrough aid pills have no cooldown / toxin / side effects.
  if (meta.primaryGroup === 'breakthrough' || meta.group === 'dot_pha') {
    return { player, ok: true, notes: [] };
  }

  const p0 = ensurePhase5Defaults(player);
  const cdKey = meta.stackGroup ?? item.id;
  const remainCd = p0.pillCooldowns?.[cdKey] ?? 0;
  if (remainCd > 0) {
    return {
      player,
      ok: false,
      notes: [],
      error: `Dược lực nhóm "${cdKey}" chưa tan hết (cần chờ thêm ${remainCd} ngày).`,
    };
  }

  const notes: string[] = [];
  let nextPlayer = { ...p0, stats: { ...p0.stats } };

  if (meta.detoxAmount && meta.detoxAmount > 0) {
    const dec = Math.round(meta.detoxAmount * effMult);
    nextPlayer.pillToxin = p4Clamp((nextPlayer.pillToxin ?? 0) - dec, 0, 100);
    notes.push(`giải ${dec} đan độc`);
  }
  if (meta.comprehensionPerm && meta.comprehensionPerm > 0) {
    nextPlayer.stats.comprehension += meta.comprehensionPerm;
    notes.push(`+${meta.comprehensionPerm} ngộ tính vĩnh viễn`);
  }
  if (meta.beastExpGain && meta.beastExpGain > 0) {
    const activeBeastIdx = nextPlayer.beasts.findIndex((b) => b.active);
    if (activeBeastIdx < 0) {
      return {
        player,
        ok: false,
        notes: [],
        error: 'Cần có linh thú đang xuất chiến để dùng đan dược này.',
      };
    }
    const nextBeasts = [...nextPlayer.beasts];
    const target = { ...nextBeasts[activeBeastIdx] };
    target.exp += Math.round(meta.beastExpGain * effMult);
    if (meta.beastHeal && ((target.injury ?? 0) > 0 || (target.recoveryDays ?? 0) > 0)) {
      target.injury = Math.max(0, (target.injury ?? 0) - meta.beastHeal);
      target.recoveryDays = Math.max(0, (target.recoveryDays ?? 0) - meta.beastHeal * 2);
      if (target.injury < 3 && (target.hp ?? 1) <= 0) {
        target.hp = undefined; // Re-initialize from full stats on next combat
      }
      notes.push('chữa thương linh thú');
    }
    nextBeasts[activeBeastIdx] = target;
    nextPlayer.beasts = nextBeasts;
    notes.push(`+${Math.round(meta.beastExpGain * effMult)} EXP linh thú`);
  }

  // Non-stacking timed buff (replaces previous buff in same stackGroup instead of stacking infinitely)
  if (meta.durationDays && meta.durationDays > 0) {
    const stackGroup = meta.stackGroup ?? item.id;
    const buffStats: Partial<CoreStats> = {};
    if (meta.buffStats) addCoreStats(buffStats, meta.buffStats, effMult);
    if (meta.rootBoneTemp) buffStats.rootBone = (buffStats.rootBone ?? 0) + Math.round(meta.rootBoneTemp * effMult);

    const extendedBonus: ExtendedStats = {};
    if (meta.buffExtended) addExtendedStats(extendedBonus, meta.buffExtended);
    if (meta.tribulationResistPct) {
      extendedBonus.tribulationResistPct = (extendedBonus.tribulationResistPct ?? 0) + meta.tribulationResistPct;
    }

    const filtered = (nextPlayer.activePillBuffs ?? []).filter((b) => b.stackGroup !== stackGroup);
    filtered.push({
      id: `pb_${item.id}`,
      itemId: item.id,
      name: item.name,
      stackGroup,
      daysLeft: meta.durationDays,
      statBonus: Object.keys(buffStats).length > 0 ? buffStats : undefined,
      extendedBonus: Object.keys(extendedBonus).length > 0 ? extendedBonus : undefined,
      cultivationMultBonus: meta.cultivationMultBonus,
    });
    nextPlayer.activePillBuffs = filtered;
    notes.push(`duy trì ${meta.durationDays} ngày`);
  }

  if (meta.cooldownDays && meta.cooldownDays > 0) {
    nextPlayer.pillCooldowns = { ...(nextPlayer.pillCooldowns ?? {}), [cdKey]: meta.cooldownDays };
  }

  return { player: nextPlayer, ok: true, notes };
}
