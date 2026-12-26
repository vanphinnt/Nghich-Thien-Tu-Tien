import { EQUIP_SLOT_ORDER } from '../data/equipmentData';
import { ITEMS, ITEM_MAP, REALMS, RECIPES, SHOP_SELL_MULT, SPIRIT_ROOT_MAP, TALENT_MAP } from '../data/gameData';
import {
  FORGED_AFFIXES,
  FORGE_FLAW_DURABILITY_MULT,
  FORGE_FLAW_MP_COST_MULT,
  FORGE_FLAWS,
  FORGING_TIER_META,
  FORMATION_DEF_MAP,
  FURNACES,
  FURNACE_MAP,
  ITEM_QUALITY_META,
  ITEM_QUALITY_ORDER,
  MAX_FORGED_EQUIPMENTS,
  type FurnaceDef,
} from '../data/phase4Data';
import type {
  ActiveFormation,
  CoreStats,
  DeployedFormation,
  EquipSlot,
  ForgedAffix,
  ForgedEquipTier,
  ForgedEquipmentInstance,
  FormationScope,
  FormationTypeId,
  ItemAcquisitionSource,
  ItemQuality,
  LogEntry,
  PlayerState,
  RecipeDef,
  SkillDef,
  WorldState,
} from '../types/game';
import { appendItemProvenance, consumeItemProvenance } from '../modules/items/provenance';
import { p4Clamp, p4GetItemQty, p4Log, p4Uid } from '../modules/crafting/primitives';

export { p4Clamp, p4GetItemQty, p4Log, p4Uid };
import { getItemGradeQualityBadge } from './items/itemStats';
import { governPlayerItemCommit } from './governance/runtimeHook';
import { governEconomyTransaction } from './governance/runtimeHookV12';
import type { GovernedFlowId } from './governance/supply/generationPipeline';
import type { SupplyContext } from './governance/supply/supplyContext';
import {
  addPillQuality,
  consumePillQuality,
  getPillQualityBreakdown,
  prunePillQualityToInventory,
} from '../modules/crafting/pillQuality';
import {
  degradeEquippedForgedDurability,
  equipForgedInstance,
  getActiveFurnace,
  getEquippedForgedInstances,
  getForgedEquipAggregate,
  getForgedSalvageValue,
  getSkillMpCost,
  repairForgedEquipment,
  salvageForgedEquipment,
  selectActiveFurnace,
  unequipForgedSlot,
} from '../modules/crafting/furnaceAndForged';

export {
  addPillQuality,
  consumePillQuality,
  degradeEquippedForgedDurability,
  equipForgedInstance,
  getActiveFurnace,
  getEquippedForgedInstances,
  getForgedEquipAggregate,
  getForgedSalvageValue,
  getPillQualityBreakdown,
  getSkillMpCost,
  prunePillQualityToInventory,
  repairForgedEquipment,
  salvageForgedEquipment,
  selectActiveFurnace,
  unequipForgedSlot,
};

import {
  EXP_BASE_ZERO,
  EXP_REALM_RATIO,
  SUB_STAGE_STEP_EXP,
} from '../data/cultivationOverhaulData';

export function getRealmExpRequired(realmIndex: number, stage: number): number {
  const rIdx = Math.min(Math.max(Math.round(realmIndex), 0), REALMS.length - 1);
  const s = Math.min(Math.max(Math.round(stage), 1), 9);
  return Math.max(
    100,
    Math.round(EXP_BASE_ZERO * Math.pow(EXP_REALM_RATIO, rIdx) * (1 + SUB_STAGE_STEP_EXP * (s - 1)))
  );
}

export function grantPlayerExp(
  player: PlayerState,
  amount: number
): { player: PlayerState; gained: number; reachedBottleneck: boolean } {
  const req = getRealmExpRequired(player.realmIndex, player.stage);
  const safeAmt = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  if (safeAmt <= 0) {
    const atCap = player.exp >= req;
    return {
      player: atCap && !player.bottleneck ? { ...player, bottleneck: true } : player,
      gained: 0,
      reachedBottleneck: atCap,
    };
  }
  const baseExp = Math.max(0, player.exp);
  if (baseExp >= req) {
    return {
      player: player.bottleneck ? player : { ...player, bottleneck: true },
      gained: 0,
      reachedBottleneck: true,
    };
  }
  const nextExp = Math.min(req, baseExp + safeAmt);
  const gained = nextExp - baseExp;
  const reachedBottleneck = nextExp >= req;
  return {
    player: {
      ...player,
      exp: nextExp,
      bottleneck: reachedBottleneck ? true : player.bottleneck,
    },
    gained,
    reachedBottleneck,
  };
}
import {
  addItemToBag as p4AddItem,
  removeItemFromBag as p4RemoveItem,
} from "../modules/inventory/operations";
import {
  deployFormationAction,
  deployFormationFromBoardAction,
  dismantleFormationAction,
  getFormationAggregate,
  isPlayerAtCave,
  maintainFormationAction,
  revokeCaveFormations,
  syncLegacyActiveFormation,
  tickDeployedFormations,
} from "../modules/crafting/formations";

export {
  deployFormationAction,
  deployFormationFromBoardAction,
  dismantleFormationAction,
  getFormationAggregate,
  isPlayerAtCave,
  maintainFormationAction,
  p4AddItem,
  p4RemoveItem,
  revokeCaveFormations,
  syncLegacyActiveFormation,
  tickDeployedFormations,
};


// =========================================================================
// ADVANCED ALCHEMY & FORGING EXECUTION
// =========================================================================

function rollItemQuality(qualityScore: number, rng: () => number = Math.random): ItemQuality {
  const roll = qualityScore + (rng() * 28 - 12);
  if (roll >= 92) return 'hoan_my';
  if (roll >= 74) return 'cuc_pham';
  if (roll >= 52) return 'thuong_pham';
  if (roll >= 26) return 'trung_pham';
  return 'ha_pham';
}

function determineForgedTier(recipe: RecipeDef, player: PlayerState, khiPhongLevel: number): ForgedEquipTier {
  const score = recipe.minRealm * 22 + recipe.difficulty * 0.4 + khiPhongLevel * 6 + (player.professionExp.luyen_khi ?? 0) * 0.03;
  if (score >= 95) return 'co_bao';
  if (score >= 68) return 'phap_bao';
  if (score >= 40) return 'linh_khi';
  return 'pham_khi';
}

export function craftAdvancedRecipe(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  recipe: RecipeDef,
  options?: { usePurifiedHerb?: boolean; rng?: () => number }
): {
  player: PlayerState;
  logs: LogEntry[];
  ok: boolean;
  success: boolean;
  message: string;
  forgedItem?: ForgedEquipmentInstance;
  quality?: ItemQuality;
} {
  if (!recipe) {
    return {
      player,
      logs,
      ok: false,
      success: false,
      message: 'Công thức chế tạo không tồn tại.',
    };
  }
  if (player.realmIndex < recipe.minRealm) {
    return {
      player,
      logs,
      ok: false,
      success: false,
      message: 'Cảnh giới chưa đủ để khống chế hỏa hầu công thức này.',
    };
  }
  if (
    recipe.profession === 'luyen_khi' &&
    (player.forgedEquipments?.length ?? 0) >= MAX_FORGED_EQUIPMENTS
  ) {
    return {
      player,
      logs,
      ok: false,
      success: false,
      message: `Kho pháp bảo rèn đúc đã đầy (${MAX_FORGED_EQUIPMENTS}/${MAX_FORGED_EQUIPMENTS}), hãy bán hoặc phân giải bớt trước khi rèn thêm.`,
    };
  }

  for (const ing of recipe.ingredients) {
    if (p4GetItemQty(player, ing.itemId) < ing.qty) {
      const name = ITEM_MAP[ing.itemId]?.name ?? ing.itemId;
      return {
        player,
        logs,
        ok: false,
        success: false,
        message: `Không đủ nguyên liệu (thiếu ${name}).`,
      };
    }
  }

  const usePurified = Boolean(options?.usePurifiedHerb && recipe.profession === 'luyen_dan');
  if (usePurified && p4GetItemQty(player, 'bien_di_linh_hoa') < 1) {
    return {
      player,
      logs,
      ok: false,
      success: false,
      message: 'Không có Tử Ngọc Biến Dị Hoa trong túi đồ.',
    };
  }

  // Prepare input resource list (consumed atomically inside governEconomyTransaction)
  const craftInputs = [
    ...recipe.ingredients.map((ing) => ({ itemId: ing.itemId, qty: ing.qty, sourceType: 'crafting' })),
    ...(usePurified ? [{ itemId: 'bien_di_linh_hoa', qty: 1, sourceType: 'crafting' }] : []),
  ];
  const craftTxType = recipe.profession === 'luyen_dan' ? 'alchemy' : 'crafting';
  const deductInputs = (base: PlayerState): PlayerState => {
    let p = base;
    for (const ing of recipe.ingredients) {
      p = p4RemoveItem(p, ing.itemId, ing.qty);
    }
    if (usePurified) {
      p = p4RemoveItem(p, 'bien_di_linh_hoa', 1);
    }
    return p;
  };
  const validateCraftInputs = (): { ok: boolean; reason?: string } => {
    for (const ing of recipe.ingredients) {
      if (p4GetItemQty(player, ing.itemId) < ing.qty) {
        return { ok: false, reason: `Không đủ nguyên liệu (thiếu ${ITEM_MAP[ing.itemId]?.name ?? ing.itemId}).` };
      }
    }
    if (usePurified && p4GetItemQty(player, 'bien_di_linh_hoa') < 1) {
      return { ok: false, reason: 'Không có Tử Ngọc Biến Dị Hoa trong túi đồ.' };
    }
    return { ok: true };
  };

  const furnace = getActiveFurnace(player);
  const danPhongLv = player.cave?.status !== 'none' ? (player.cave?.buildings.dan_phong?.level ?? 0) : 0;
  const khiPhongLv = player.cave?.status !== 'none' ? (player.cave?.buildings.khi_phong?.level ?? 0) : 0;
  const talent = TALENT_MAP[player.talentId];
  const root = SPIRIT_ROOT_MAP[player.spiritRootId];
  const profExp = player.professionExp[recipe.profession] ?? 0;

  let bonusSuccess = Math.min(28, Math.floor(profExp / 16)) + Math.floor(player.stats.comprehension * 0.45);
  if (recipe.profession === 'luyen_dan') {
    bonusSuccess += (talent?.alchemyBonus ?? 0) + (root?.alchemyBonus ?? 0) + (furnace?.successBonus ?? 0) + danPhongLv * 5;
    if (usePurified) bonusSuccess += 10;
  } else if (recipe.profession === 'luyen_khi') {
    bonusSuccess += (talent?.forgingBonus ?? 0) + (root?.forgingBonus ?? 0) + (furnace ? Math.round(furnace.successBonus * 0.7) : 0) + khiPhongLv * 5;
  } else if (recipe.profession === 'phu_luc') {
    bonusSuccess += talent?.talismanBonus ?? 0;
  } else if (recipe.profession === 'tran_phap') {
    bonusSuccess += talent?.formationBonus ?? 0;
  }
  const rng = options?.rng ?? Math.random;
  const chance = p4Clamp(88 - recipe.difficulty + bonusSuccess + player.stats.luck * 0.2, 22, 98);
  const success = rng() * 100 <= chance;

  if (!success) {
    const failExp = Math.round(recipe.expGain * 0.35);
    const txFail = governEconomyTransaction<PlayerState>({
      currentState: player,
      transactionType: craftTxType,
      source: `craft:${recipe.id}`,
      target: 'player',
      playerId: player.name,
      currencyDeltas: [],
      inputResources: craftInputs,
      outputResources: [],
      worldDay: world.day,
      locationId: world.locationId,
      generationReason: `craft_fail:${recipe.id}`,
      validatePreconditions: validateCraftInputs,
      commit: () => {
        const deducted = deductInputs(player);
        return {
          ...deducted,
          professionExp: {
            ...deducted.professionExp,
            [recipe.profession]: profExp + failExp,
          },
        };
      },
      verifyPostconditions: (next) => ({
        ok: Number.isFinite(next.professionExp[recipe.profession]),
        reason: 'Kinh nghiệm nghề sau luyện chế thất bại không hợp lệ.',
      }),
    });
    if (!txFail.committed) {
      return {
        player,
        logs,
        ok: false,
        success: false,
        message: txFail.error ?? `Không thể luyện chế ${recipe.name}.`,
      };
    }
    const nextLogs = p4Log(logs, world.day, 'che_tao', `Luyện chế ${recipe.name} thất bại, tổn thất nguyên liệu (+${failExp} kinh nghiệm).`);
    return {
      player: txFail.state,
      logs: nextLogs,
      ok: true,
      success: false,
      message: `Luyện chế ${recipe.name} thất bại (tỷ lệ ${Math.round(chance)}%).`,
    };
  }

  const outDef = ITEM_MAP[recipe.outputItemId];
  const baseQualityScore =
    26 +
    Math.min(34, profExp * 0.08) +
    player.stats.comprehension * 0.6 +
    (furnace?.qualityBonus ?? 0) +
    (recipe.profession === 'luyen_dan' ? danPhongLv * 6 : khiPhongLv * 6) +
    (usePurified ? 22 : 0);

  const quality = rollItemQuality(baseQualityScore, rng);
  const qMeta = ITEM_QUALITY_META[quality];

  if (recipe.profession === 'luyen_dan' && outDef) {
    const txAlchemy = governEconomyTransaction<PlayerState>({
      currentState: player,
      transactionType: 'alchemy',
      source: `alchemy:${recipe.id}`,
      target: 'player',
      playerId: player.name,
      currencyDeltas: [],
      inputResources: craftInputs,
      outputResources: [{ itemId: recipe.outputItemId, qty: recipe.outputQty, sourceType: 'crafting' }],
      worldDay: world.day,
      locationId: world.locationId,
      generationReason: `alchemy:${recipe.id}`,
      validatePreconditions: validateCraftInputs,
      commit: () => {
        let nextPlayer = deductInputs(player);
        nextPlayer = p4AddItem(
          nextPlayer,
          recipe.outputItemId,
          recipe.outputQty,
          {
            sourceType: 'craft',
            sourceLabel: `Luyện đan: ${recipe.name}`,
            detail: qMeta.label,
            day: world.day,
          },
          {
            sourceType: 'crafting',
            sourceId: recipe.id,
            locationId: world.locationId,
            worldDay: world.day,
            generationReason: `alchemy:${recipe.id}`,
            domains: ['common', 'items'],
          },
          'crafting'
        );
        nextPlayer = addPillQuality(nextPlayer, recipe.outputItemId, quality, recipe.outputQty);
        return {
          ...nextPlayer,
          alchemyCount: nextPlayer.alchemyCount + 1,
          professionExp: {
            ...nextPlayer.professionExp,
            [recipe.profession]: profExp + recipe.expGain,
          },
        };
      },
      verifyPostconditions: (next) => ({
        ok: Number.isFinite(next.alchemyCount) && next.alchemyCount === player.alchemyCount + 1,
        reason: 'Trạng thái đan dược sau luyện chế không hợp lệ.',
      }),
    });
    if (!txAlchemy.committed) {
      return {
        player,
        logs,
        ok: false,
        success: false,
        message: txAlchemy.error ?? `Thiên Đạo từ chối luyện đan ${recipe.name}.`,
      };
    }
    const badge = getItemGradeQualityBadge(outDef, quality);
    const nextLogs = p4Log(
      logs,
      world.day,
      'che_tao',
      `Luyện đan thành công: ${recipe.outputQty}x ${outDef.name} [${badge}]${furnace ? ` bằng ${furnace.name}` : ''}!`
    );
    return {
      player: txAlchemy.state,
      logs: nextLogs,
      ok: true,
      success: true,
      quality,
      message: `Thành đan ${recipe.outputQty}x ${outDef.name} (${badge})!`,
    };
  }

  if (recipe.profession === 'luyen_khi' && outDef?.equipSlot && outDef.statBonus) {
    const tier = determineForgedTier(recipe, player, khiPhongLv);
    const tMeta = FORGING_TIER_META[tier];
    const totalMult = qMeta.statMult * tMeta.statMult;
    const scaledStats: Partial<CoreStats> = {};
    for (const [k, v] of Object.entries(outDef.statBonus)) {
      if (typeof v === 'number' && v !== 0) {
        scaledStats[k as keyof CoreStats] = Math.max(1, Math.round(v * totalMult));
      }
    }
    const affixPool = [...FORGED_AFFIXES];
    const affixes: ForgedAffix[] = [];
    const targetAffixes = quality === 'ha_pham' ? 0 : tMeta.affixCount + (quality === 'hoan_my' ? 1 : 0);
    while (affixes.length < Math.min(3, targetAffixes) && affixPool.length > 0) {
      const idx = Math.floor(Math.random() * affixPool.length);
      affixes.push(affixPool.splice(idx, 1)[0]);
    }
    const flaw = quality === 'ha_pham' ? FORGE_FLAWS[Math.floor(Math.random() * FORGE_FLAWS.length)] : null;
    const maxDurability = Math.round((80 + khiPhongLv * 12) * (flaw === FORGE_FLAWS[0] ? FORGE_FLAW_DURABILITY_MULT : 1));
    const forged: ForgedEquipmentInstance = {
      uid: p4Uid('eq'),
      baseItemId: outDef.id,
      name: `${outDef.name} · ${tMeta.label}`,
      slot: outDef.equipSlot,
      tier,
      quality,
      rarity: outDef.rarity,
      statBonus: scaledStats,
      affixes,
      flaw,
      durability: maxDurability,
      maxDurability,
      createdDay: world.day,
      provenance: {
        sourceType: 'craft',
        sourceLabel: `Luyện khí: ${recipe.name}`,
        detail: `${tMeta.label} · ${qMeta.label}`,
        day: world.day,
        qty: 1,
      },
    };
    const txForge = governEconomyTransaction<PlayerState>({
      currentState: player,
      transactionType: 'crafting',
      source: `forge:${recipe.id}`,
      target: 'player',
      playerId: player.name,
      currencyDeltas: [],
      inputResources: craftInputs,
      outputResources: [{ itemId: outDef.id, qty: 1, sourceType: 'crafting' }],
      worldDay: world.day,
      locationId: world.locationId,
      generationReason: `forge:${recipe.id}`,
      validatePreconditions: validateCraftInputs,
      commit: () => {
        const deducted = deductInputs(player);
        return {
          ...deducted,
          alchemyCount: deducted.alchemyCount + 1,
          forgedEquipments: [...(deducted.forgedEquipments ?? []), forged],
          professionExp: {
            ...deducted.professionExp,
            [recipe.profession]: profExp + recipe.expGain,
          },
        };
      },
      verifyPostconditions: (next) => ({
        ok: (next.forgedEquipments ?? []).some((x) => x.uid === forged.uid),
        reason: 'Không thể lưu pháp bảo sau khi rèn đúc.',
      }),
    });
    if (!txForge.committed) {
      return {
        player,
        logs,
        ok: false,
        success: false,
        message: txForge.error ?? `Thiên Đạo từ chối rèn đúc ${recipe.name}.`,
      };
    }
    const nextLogs = p4Log(
      logs,
      world.day,
      'che_tao',
      `Rèn đúc thành công ${forged.name} [${qMeta.label}] (${affixes.length} từ tố).`
    );
    return {
      player: txForge.state,
      logs: nextLogs,
      ok: true,
      success: true,
      quality,
      forgedItem: forged,
      message: `Rèn thành công ${forged.name} (${qMeta.label})! Xem trong Túi đồ để trang bị.`,
    };
  }

  // Fallback for tran_phap / phu_luc recipes -> add directly to inventory
  const txFallback = governEconomyTransaction<PlayerState>({
    currentState: player,
    transactionType: 'crafting',
    source: `craft:${recipe.id}`,
    target: 'player',
    playerId: player.name,
    currencyDeltas: [],
    inputResources: craftInputs,
    outputResources: [{ itemId: recipe.outputItemId, qty: recipe.outputQty, sourceType: 'crafting' }],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `craft:${recipe.id}`,
    validatePreconditions: validateCraftInputs,
    commit: () => {
      let nextPlayer = deductInputs(player);
      nextPlayer = p4AddItem(
        nextPlayer,
        recipe.outputItemId,
        recipe.outputQty,
        {
          sourceType: 'craft',
          sourceLabel: `Chế tác: ${recipe.name}`,
          day: world.day,
        },
        {
          sourceType: 'crafting',
          sourceId: recipe.id,
          locationId: world.locationId,
          worldDay: world.day,
          generationReason: `craft:${recipe.id}`,
          domains: ['common', 'items'],
        },
        'crafting'
      );
      return {
        ...nextPlayer,
        alchemyCount: nextPlayer.alchemyCount + 1,
        professionExp: {
          ...nextPlayer.professionExp,
          [recipe.profession]: profExp + recipe.expGain,
        },
      };
    },
    verifyPostconditions: (next) => ({
      ok: Number.isFinite(next.alchemyCount) && next.alchemyCount === player.alchemyCount + 1,
      reason: 'Trạng thái vật phẩm sau chế tác không hợp lệ.',
    }),
  });
  if (!txFallback.committed) {
    return {
      player,
      logs,
      ok: false,
      success: false,
      message: txFallback.error ?? `Thiên Đạo từ chối chế tác ${recipe.name}.`,
    };
  }
  const outName = outDef?.name ?? recipe.name;
  const nextLogs = p4Log(logs, world.day, 'che_tao', `Chế tác thành công ${recipe.outputQty}x ${outName}.`);
  return {
    player: txFallback.state,
    logs: nextLogs,
    ok: true,
    success: true,
    message: `Chế tác thành công ${recipe.outputQty}x ${outName}!`,
  };
}

// Sanity check helper used by storage/UI
export function getAllCraftingRecipes(): RecipeDef[] {
  return RECIPES;
}
export function getAllItemsCatalogSize(): number {
  return ITEMS.length;
}
