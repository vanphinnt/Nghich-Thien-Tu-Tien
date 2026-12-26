import { ITEM_MAP } from '../data/gameData';
import { SALVAGE_STONE_RATIO, SYNTHESIS_RECIPE_MAP } from '../data/synthesisRecipesData';
import type { LogEntry, PlayerState, SynthesisHistoryEntry, SynthesisRecipeDef, WorldState } from '../types/game';
import { p4GetItemQty, p4Log, p4RemoveItem } from './deepCrafting';
import { isQuestLockedItem } from './items/itemEligibility';
import { governPlayerItemCommit } from './governance/runtimeHook';
import { governEconomyTransaction } from './governance/runtimeHookV12';
import {
  ITEM_GRADE_LABEL,
  computeItemStatsAtGrade,
  getGradeUpgradeRecipeForItem,
  getNextGradeStep,
  inferEquipmentMaxPotentialGrade,
  type GradeUpgradeStepRecipe,
} from '../data/stage13/equipmentGradeUpgrade';
import type { CoreStats, EquipSlot } from '../types/game';
import type { ItemGrade } from '../types/item';
import { buildEquipmentInstanceDefault } from './items/techniqueManager';

function deterministicPct(seedKey: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedKey.length; i += 1) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100;
}

/**
 * Deterministic Synthesis action — never rerollable by save/load!
 */
export function performSynthesisAction(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  recipeId: string
): {
  player: PlayerState;
  logs: LogEntry[];
  ok: boolean;
  success: boolean;
  daysCost: number;
  message: string;
} {
  const rec: SynthesisRecipeDef | undefined = SYNTHESIS_RECIPE_MAP[recipeId];
  if (!rec) {
    return { player, logs, ok: false, success: false, daysCost: 0, message: 'Công thức hợp thành không tồn tại.' };
  }
  if (player.realmIndex < rec.minRealm) {
    return { player, logs, ok: false, success: false, daysCost: 0, message: 'Chưa đạt cảnh giới yêu cầu để hợp thành.' };
  }
  if (player.spiritStones < rec.stoneCost) {
    return { player, logs, ok: false, success: false, daysCost: 0, message: `Cần ${rec.stoneCost} linh thạch để hợp thành.` };
  }
  for (const inp of rec.inputs) {
    if (p4GetItemQty(player, inp.itemId) < inp.qty) {
      const nm = ITEM_MAP[inp.itemId]?.name ?? inp.itemId;
      return { player, logs, ok: false, success: false, daysCost: 0, message: `Thiếu nguyên liệu: ${nm} (cần ${inp.qty}).` };
    }
  }

  // Deterministic roll keyed by recipeId + history length + profession exp (prevents save/load reroll)
  const profExp = player.professionExp[rec.profession] ?? 0;
  const profBonus = Math.min(14, Math.floor(profExp / 60) * 2);
  const successPct = Math.min(98, rec.baseSuccessPct + profBonus);
  const roll = deterministicPct(`${rec.id}:${(player.synthesisHistory?.length ?? 0)}:${profExp}`);
  const success = roll < successPct;

  const outDef = ITEM_MAP[rec.outputItemId];
  let nextPlayer: PlayerState;
  let message = '';
  if (success && outDef) {
    let rejectReason: string | undefined;
    const txOutcome = governEconomyTransaction({
      currentState: player,
      transactionType: 'synthesis',
      source: rec.id,
      target: player.name,
      playerId: player.name,
      currencyDeltas:
        rec.stoneCost > 0
          ? [{ currency: 'spiritStones', before: player.spiritStones, delta: -rec.stoneCost, expectedTotalPrice: rec.stoneCost }]
          : [],
      inputResources: rec.inputs.map((inp) => ({ itemId: inp.itemId, qty: inp.qty, sourceType: 'synthesis_input' })),
      outputResources: [{ itemId: rec.outputItemId, qty: rec.outputQty, sourceType: 'synthesis' }],
      worldDay: world.day,
      locationId: world.locationId,
      generationReason: `synthesis:${rec.id}:success`,
      commit: () => {
        const synOutcome = governPlayerItemCommit(
          player,
          outDef,
          rec.outputQty,
          {
            sourceType: 'craft',
            sourceLabel: `Hợp thành: ${rec.name}`,
            day: world.day,
          },
          {
            sourceType: 'synthesis',
            sourceId: rec.id,
            locationId: world.locationId,
            worldDay: world.day,
            playerRealmIndex: player.realmIndex,
            generationReason: `synthesis:${rec.id}`,
            domains: ['common', 'items'],
          },
          () => {
            let p: PlayerState = {
              ...player,
              spiritStones: player.spiritStones - rec.stoneCost,
              professionExp: {
                ...player.professionExp,
                [rec.profession]: player.professionExp[rec.profession] + rec.expGain,
              },
              alchemyCount: (player.alchemyCount ?? 0) + 1,
            };
            for (const inp of rec.inputs) {
              p = p4RemoveItem(p, inp.itemId, inp.qty);
            }
            const idx = p.inventory.findIndex((x) => x.itemId === rec.outputItemId);
            const nextInv =
              idx >= 0
                ? p.inventory.map((x, i) => (i === idx ? { ...x, qty: x.qty + rec.outputQty } : x))
                : [...p.inventory, { itemId: rec.outputItemId, qty: rec.outputQty }];
            return { ...p, inventory: nextInv };
          },
          { flowId: 'synthesis' }
        );
        if (!synOutcome.committed) {
          rejectReason =
            synOutcome.rejectedRecord?.reason ??
            synOutcome.error ??
            `Thiên Đạo từ chối hợp thành ${outDef.name}.`;
          throw new Error(rejectReason);
        }
        return synOutcome.state;
      },
      verifyPostconditions: (next) => ({
        ok: Number.isFinite(next.spiritStones) && next.spiritStones >= 0,
        reason: 'Số dư linh thạch sau hợp thành không hợp lệ.',
      }),
    });
    if (!txOutcome.committed) {
      return {
        player,
        logs,
        ok: false,
        success: false,
        daysCost: 0,
        message: rejectReason ?? txOutcome.error ?? `Thiên Đạo từ chối hợp thành ${outDef.name}.`,
      };
    }
    nextPlayer = txOutcome.state;
    message = `Hợp thành thành công: nhận ${rec.outputQty}x ${outDef.name}! (+${rec.expGain} EXP nghề)`;
  } else {
    const refundStones = Math.floor(rec.stoneCost * 0.2);
    const netDelta = refundStones - rec.stoneCost;
    const txFail = governEconomyTransaction({
      currentState: player,
      transactionType: 'synthesis',
      source: rec.id,
      target: player.name,
      playerId: player.name,
      currencyDeltas:
        netDelta !== 0
          ? [{ currency: 'spiritStones', before: player.spiritStones, delta: netDelta }]
          : [],
      inputResources: rec.inputs.map((inp) => ({ itemId: inp.itemId, qty: inp.qty, sourceType: 'synthesis_input' })),
      outputResources: [],
      worldDay: world.day,
      locationId: world.locationId,
      generationReason: `synthesis:${rec.id}:fail_refund`,
      commit: () => {
        let p: PlayerState = {
          ...player,
          spiritStones: player.spiritStones - rec.stoneCost + refundStones,
          professionExp: {
            ...player.professionExp,
            [rec.profession]: player.professionExp[rec.profession] + rec.expGain,
          },
        };
        for (const inp of rec.inputs) {
          p = p4RemoveItem(p, inp.itemId, inp.qty);
        }
        return p;
      },
      verifyPostconditions: (next) => ({
        ok: Number.isFinite(next.spiritStones) && next.spiritStones >= 0,
        reason: 'Số dư linh thạch sau hợp thành thất bại không hợp lệ.',
      }),
    });
    if (!txFail.committed) {
      return {
        player,
        logs,
        ok: false,
        success: false,
        daysCost: 0,
        message: txFail.error ?? 'Không thể thực hiện hợp thành.',
      };
    }
    nextPlayer = txFail.state;
    message = `Hợp thành thất bại (${roll}/${successPct}%). Thu hồi được ${refundStones} LT phế liệu.`;
  }

  const entry: SynthesisHistoryEntry = {
    id: `syn_${rec.id}_d${world.day}_${(player.synthesisHistory?.length ?? 0) + 1}`,
    recipeId: rec.id,
    recipeName: rec.name,
    day: world.day,
    success,
    outputItemId: rec.outputItemId,
    outputQty: success ? rec.outputQty : 0,
    note: message,
  };
  nextPlayer.synthesisHistory = [entry, ...(nextPlayer.synthesisHistory ?? [])].slice(0, 40);

  return {
    player: nextPlayer,
    logs: p4Log(logs, world.day, 'che_tao', message),
    ok: true,
    success,
    daysCost: rec.daysCost,
    message,
  };
}

/**
 * Anti-exploit Salvage: strictly recovers LESS value than base item price (50% spirit stones).
 */
export function getSalvagePreview(itemId: string): { canSalvage: boolean; stones: number; reason?: string } {
  const def = ITEM_MAP[itemId];
  if (!def) return { canSalvage: false, stones: 0, reason: 'Vật phẩm không hợp lệ.' };
  if (def.isSpecialRelic) return { canSalvage: false, stones: 0, reason: 'Di vật đặc biệt không thể phân giải.' };
  if (def.isBreakthroughMaterial || def.isFoundationTreasure) return { canSalvage: false, stones: 0, reason: 'Nguyên liệu đột phá / Đạo Cơ không thể phân giải.' };
  if (isQuestLockedItem(def)) return { canSalvage: false, stones: 0, reason: 'Vật phẩm nhiệm vụ quan trọng không thể phân giải.' };
  if (!def.equipSlot && def.category !== 'phap_bao' && def.category !== 'tran_ban') {
    return { canSalvage: false, stones: 0, reason: 'Chỉ phân giải trang bị, pháp bảo hoặc trận bàn.' };
  }
  const stones = Math.max(1, Math.floor(def.price * SALVAGE_STONE_RATIO));
  return { canSalvage: true, stones };
}

export function salvageInventoryItemAction(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  itemId: string,
  qty = 1
): { player: PlayerState; logs: LogEntry[]; ok: boolean; stonesGained: number; message: string } {
  const preview = getSalvagePreview(itemId);
  if (!preview.canSalvage) {
    return { player, logs, ok: false, stonesGained: 0, message: preview.reason ?? 'Không thể phân giải.' };
  }
  const owned = p4GetItemQty(player, itemId);
  const equippedCopies = Object.values(player.equipped ?? {}).filter((id) => id === itemId).length;
  const spare = owned - equippedCopies;
  const safeQty = Math.max(1, Math.round(qty));
  if (spare < safeQty) {
    return { player, logs, ok: false, stonesGained: 0, message: 'Không đủ số lượng dư (không thể phân giải đồ đang mặc).' };
  }

  const def = ITEM_MAP[itemId];
  const stonesGained = preview.stones * safeQty;
  const tx = governEconomyTransaction<PlayerState>({
    currentState: player,
    transactionType: 'salvage',
    source: `salvage:${itemId}`,
    target: 'player',
    playerId: player.name,
    currencyDeltas: [
      {
        currency: 'spiritStones',
        before: player.spiritStones,
        delta: stonesGained,
      },
    ],
    inputResources: [{ itemId, qty: safeQty, sourceType: 'salvage' }],
    outputResources: [],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `salvage:${itemId}:x${safeQty}`,
    validatePreconditions: () => {
      if (!Number.isInteger(safeQty) || safeQty <= 0) {
        return { ok: false, reason: 'Số lượng phân giải không hợp lệ.' };
      }
      if (spare < safeQty) {
        return { ok: false, reason: 'Không đủ số lượng dư (không thể phân giải đồ đang mặc).' };
      }
      if (!Number.isFinite(stonesGained) || stonesGained <= 0) {
        return { ok: false, reason: 'Giá trị phân giải không hợp lệ.' };
      }
      return { ok: true };
    },
    commit: () => {
      let nextPlayer = p4RemoveItem(player, itemId, safeQty);
      return {
        ...nextPlayer,
        spiritStones: nextPlayer.spiritStones + stonesGained,
      };
    },
    verifyPostconditions: (next) => ({
      ok:
        Number.isFinite(next.spiritStones) &&
        next.spiritStones >= 0 &&
        p4GetItemQty(next, itemId) === owned - safeQty,
      reason: 'Sai lệch số dư hoặc số lượng vật phẩm sau khi phân giải.',
    }),
  });
  if (!tx.committed) {
    return {
      player,
      logs,
      ok: false,
      stonesGained: 0,
      message: tx.error ?? 'Thiên Đạo từ chối phân giải vật phẩm.',
    };
  }
  const msg = `Phân giải ${safeQty}x ${def?.name ?? itemId}, thu hồi ${stonesGained} linh thạch.`;
  return {
    player: tx.state,
    logs: p4Log(logs, world.day, 'che_tao', msg),
    ok: true,
    stonesGained,
    message: msg,
  };
}

export interface EquipmentGradeUpgradePreview {
  canUpgrade: boolean;
  reason?: string;
  itemId: string;
  itemName: string;
  currentGrade: ItemGrade;
  nextGrade: ItemGrade | null;
  maxPotentialGrade: ItemGrade;
  upgradeOriginTag: string;
  recipe: GradeUpgradeStepRecipe | null;
  materialStatuses: Array<{
    itemId: string;
    label: string;
    required: number;
    owned: number;
    sourceHint: string;
    ok: boolean;
  }>;
  stonesOk: boolean;
  realmOk: boolean;
  currentBaseStats: Partial<CoreStats>;
  nextBaseStats: Partial<CoreStats> | null;
}

export function getEquipmentGradeUpgradePreview(
  player: PlayerState,
  slot: EquipSlot
): EquipmentGradeUpgradePreview | null {
  const itemId = player.equipped?.[slot];
  if (!itemId) return null;
  const item = ITEM_MAP[itemId];
  if (!item || item.category !== 'phap_bao' || !item.equipSlot) return null;

  const inst = player.equipmentStates?.[slot];
  const currentGrade: ItemGrade = inst?.upgradedGrade ?? item.grade ?? 'pham';
  const inferred = inferEquipmentMaxPotentialGrade(item);
  const maxPotentialGrade: ItemGrade = item.maxPotentialGrade ?? inferred.maxPotentialGrade;
  const upgradeOriginTag = item.upgradeOriginTag ?? inferred.upgradeOriginTag;
  const nextGrade = getNextGradeStep(currentGrade);
  const recipe = getGradeUpgradeRecipeForItem(item, currentGrade);
  const currentBaseStats = computeItemStatsAtGrade(item, currentGrade);

  if (!nextGrade || !recipe) {
    return {
      canUpgrade: false,
      reason:
        currentGrade === 'tien'
          ? 'Pháp bảo đã đạt đỉnh phong Tiên phẩm.'
          : `Đã chạm trần tiềm năng (${ITEM_GRADE_LABEL[maxPotentialGrade]} phẩm) — không thể nâng tiếp.`,
      itemId,
      itemName: item.name,
      currentGrade,
      nextGrade: null,
      maxPotentialGrade,
      upgradeOriginTag,
      recipe: null,
      materialStatuses: [],
      stonesOk: true,
      realmOk: true,
      currentBaseStats,
      nextBaseStats: null,
    };
  }

  const materialStatuses = recipe.materials.map((m) => {
    const owned = p4GetItemQty(player, m.itemId);
    return {
      itemId: m.itemId,
      label: ITEM_MAP[m.itemId]?.name ?? m.label,
      required: m.qty,
      owned,
      sourceHint: m.sourceHint,
      ok: owned >= m.qty,
    };
  });
  const stonesOk = player.spiritStones >= recipe.spiritStones;
  const realmOk = player.realmIndex >= recipe.requiredRealm;
  const missingMat = materialStatuses.find((m) => !m.ok);

  let canUpgrade = true;
  let reason: string | undefined;
  if (!realmOk) {
    canUpgrade = false;
    reason = `Cần đạt cảnh giới cấp ${recipe.requiredRealm} để dẫn luyện lên ${ITEM_GRADE_LABEL[nextGrade]} phẩm.`;
  } else if (!stonesOk) {
    canUpgrade = false;
    reason = `Cần ${recipe.spiritStones.toLocaleString('vi-VN')} linh thạch.`;
  } else if (missingMat) {
    canUpgrade = false;
    reason = `Thiếu ${missingMat.label} (${missingMat.owned}/${missingMat.required}).`;
  }

  return {
    canUpgrade,
    reason,
    itemId,
    itemName: item.name,
    currentGrade,
    nextGrade: recipe.toGrade,
    maxPotentialGrade,
    upgradeOriginTag,
    recipe,
    materialStatuses,
    stonesOk,
    realmOk,
    currentBaseStats,
    nextBaseStats: computeItemStatsAtGrade(item, recipe.toGrade),
  };
}

export function upgradeEquippedItemGradeAction(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  slot: EquipSlot
): {
  player: PlayerState;
  logs: LogEntry[];
  ok: boolean;
  message: string;
} {
  const preview = getEquipmentGradeUpgradePreview(player, slot);
  if (!preview || !preview.recipe || !preview.nextGrade) {
    return {
      player,
      logs,
      ok: false,
      message: preview?.reason ?? 'Không có trang bị hợp lệ để nâng phẩm.',
    };
  }
  if (!preview.canUpgrade) {
    return {
      player,
      logs,
      ok: false,
      message: preview.reason ?? 'Chưa đủ điều kiện nâng phẩm.',
    };
  }

  const item = ITEM_MAP[preview.itemId];
  const recipe = preview.recipe;
  const nextGrade = preview.nextGrade;
  const existingInst = player.equipmentStates?.[slot] ?? buildEquipmentInstanceDefault(item);
  const tx = governEconomyTransaction<PlayerState>({
    currentState: player,
    transactionType: 'item_conversion',
    source: `grade_upgrade:${preview.itemId}`,
    target: 'player',
    playerId: player.name,
    currencyDeltas: [
      {
        currency: 'spiritStones',
        before: player.spiritStones,
        delta: -recipe.spiritStones,
      },
    ],
    inputResources: recipe.materials.map((m) => ({
      itemId: m.itemId,
      qty: m.qty,
      sourceType: 'grade_upgrade',
    })),
    outputResources: [],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `grade_upgrade:${slot}:${preview.currentGrade}_to_${nextGrade}`,
    validatePreconditions: () => {
      if (player.spiritStones < recipe.spiritStones) {
        return { ok: false, reason: `Cần ${recipe.spiritStones.toLocaleString('vi-VN')} linh thạch.` };
      }
      for (const m of recipe.materials) {
        if (p4GetItemQty(player, m.itemId) < m.qty) {
          return { ok: false, reason: `Thiếu ${ITEM_MAP[m.itemId]?.name ?? m.label}.` };
        }
      }
      return { ok: true };
    },
    commit: () => {
      let nextPlayer: PlayerState = {
        ...player,
        spiritStones: player.spiritStones - recipe.spiritStones,
      };
      for (const m of recipe.materials) {
        nextPlayer = p4RemoveItem(nextPlayer, m.itemId, m.qty);
      }

      // Preserves item ID, origin, sockets, hidden affixes, enhance/refine levels, and set membership!
      const nextInst = {
        ...existingInst,
        upgradedGrade: nextGrade,
        upgradeHistory: [
          ...(existingInst.upgradeHistory ?? []),
          {
            from: preview.currentGrade,
            to: nextGrade,
            day: world.day,
            stones: recipe.spiritStones,
          },
        ],
      };

      return {
        ...nextPlayer,
        equipmentStates: {
          ...(nextPlayer.equipmentStates ?? {}),
          [slot]: nextInst,
        },
      };
    },
    verifyPostconditions: (next) => ({
      ok:
        Number.isFinite(next.spiritStones) &&
        next.spiritStones >= 0 &&
        next.equipmentStates?.[slot]?.upgradedGrade === nextGrade,
      reason: 'Sai lệch trạng thái trang bị sau khi nâng phẩm.',
    }),
  });
  if (!tx.committed) {
    return {
      player,
      logs,
      ok: false,
      message: tx.error ?? 'Thiên Đạo từ chối nâng phẩm trang bị.',
    };
  }

  const msg = `Nâng phẩm thành công: ${preview.itemName} từ ${ITEM_GRADE_LABEL[preview.currentGrade]} → ${ITEM_GRADE_LABEL[nextGrade]} phẩm (giữ nguyên khảm nạm, thuộc tính ẩn & bộ trang bị)!`;
  return {
    player: tx.state,
    logs: p4Log(logs, world.day, 'che_tao', msg),
    ok: true,
    message: msg,
  };
}

