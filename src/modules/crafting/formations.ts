// ============================================================================
// CRAFTING MODULE – FORMATIONS (Canonical Owner)
// 8 formation types, anti-stacking, cave-scoped deployment, EconomicLedger tx.
// Extracted verbatim from src/engine/deepCrafting.ts with zero behavior change.
// ============================================================================

import { ITEM_MAP } from "../../data/gameData";
import { FORMATION_DEF_MAP } from "../../data/phase4Data";
import { governEconomyTransaction } from "../../engine/governance/runtimeHookV12";
import type {
  ActiveFormation,
  DeployedFormation,
  FormationScope,
  FormationTypeId,
  LogEntry,
  PlayerState,
  WorldState,
} from "../../types/game";
import { addItemToBag, removeItemFromBag } from "../inventory/operations";
import { p4Clamp, p4GetItemQty, p4Log, p4Uid } from "./primitives";

// =========================================================================
// FORMATIONS (8 Types, Anti-Stacking, Synced Legacy ActiveFormation)
// =========================================================================

export function isPlayerAtCave(player: PlayerState, world?: WorldState): boolean {
  if (!player.cave || player.cave.status === 'none') return false;
  if (player.seclusion?.active) return true;
  if (world) return world.locationId === player.cave.locationId;
  return false;
}

export function getFormationAggregate(
  player: PlayerState,
  worldOrOptions?: WorldState | { atCave?: boolean }
): {
  qiBonus: number;
  breakthroughBonus: number;
  combatAtkPct: number;
  combatDefPct: number;
  tribulationResistPct: number;
  stealthPct: number;
  travelSpeedPct: number;
  caveSafetyBonus: number;
} {
  const atCave =
    worldOrOptions && 'atCave' in worldOrOptions
      ? Boolean(worldOrOptions.atCave)
      : isPlayerAtCave(player, worldOrOptions as WorldState | undefined);

  const list = player.deployedFormations ?? [];
  if (list.length === 0) {
    if (player.activeFormation && player.activeFormation.daysLeft > 0) {
      return {
        qiBonus: player.activeFormation.qiBonus,
        breakthroughBonus: player.activeFormation.breakthroughBonus,
        combatAtkPct: 0,
        combatDefPct: 0,
        tribulationResistPct: Math.min(18, Math.round(player.activeFormation.breakthroughBonus * 0.8)),
        stealthPct: 0,
        travelSpeedPct: 0,
        caveSafetyBonus: 5,
      };
    }
    return {
      qiBonus: 0,
      breakthroughBonus: 0,
      combatAtkPct: 0,
      combatDefPct: 0,
      tribulationResistPct: 0,
      stealthPct: 0,
      travelSpeedPct: 0,
      caveSafetyBonus: 0,
    };
  }

  // Deduplicate by typeId AND enforce formation scope (dong_phu only works at cave / seclusion)
  const seenTypes = new Set<FormationTypeId>();
  let qiBonus = 0;
  let breakthroughBonus = 0;
  let combatAtkPct = 0;
  let combatDefPct = 0;
  let tribulationResistPct = 0;
  let stealthPct = 0;
  let travelSpeedPct = 0;
  let caveSafetyBonus = 0;

  for (const f of list) {
    if (f.daysLeft <= 0 || seenTypes.has(f.typeId)) continue;
    if (f.scope === 'dong_phu' && !atCave) continue;
    seenTypes.add(f.typeId);
    qiBonus += f.qiBonus;
    breakthroughBonus += f.breakthroughBonus;
    combatAtkPct += f.combatAtkPct;
    combatDefPct += f.combatDefPct;
    tribulationResistPct += f.tribulationResistPct;
    stealthPct += f.stealthPct;
    travelSpeedPct += f.travelSpeedPct;
    caveSafetyBonus += f.caveSafetyBonus;
  }

  return {
    qiBonus: p4Clamp(qiBonus, 0, 1.35),
    breakthroughBonus: p4Clamp(breakthroughBonus, 0, 26),
    combatAtkPct: p4Clamp(combatAtkPct, 0, 35),
    combatDefPct: p4Clamp(combatDefPct, 0, 40),
    tribulationResistPct: p4Clamp(tribulationResistPct, 0, 38),
    stealthPct: p4Clamp(stealthPct, 0, 50),
    travelSpeedPct: p4Clamp(travelSpeedPct, 0, 45),
    caveSafetyBonus: p4Clamp(caveSafetyBonus, 0, 40),
  };
}

export function revokeCaveFormations(player: PlayerState): PlayerState {
  const list = player.deployedFormations ?? [];
  const remaining = list.filter((f) => f.scope !== 'dong_phu');
  if (remaining.length === list.length) return player;
  const next: PlayerState = {
    ...player,
    deployedFormations: remaining,
    activeFormation: remaining.length === 0 ? null : player.activeFormation,
  };
  return remaining.length === 0 ? next : syncLegacyActiveFormation(next);
}

export function syncLegacyActiveFormation(player: PlayerState): PlayerState {
  const list = player.deployedFormations ?? [];
  if (list.length === 0) return { ...player, activeFormation: null };
  const agg = getFormationAggregate(player, { atCave: true });
  const top = [...list].sort((a, b) => b.daysLeft - a.daysLeft)[0];
  const mirror: ActiveFormation = {
    itemId: top.typeId === 'ho_son' ? 'ho_kiep_tran' : 'tu_linh_tran',
    name: list.map((x) => x.name).join(' + '),
    qiBonus: Number(agg.qiBonus.toFixed(2)),
    breakthroughBonus: agg.breakthroughBonus,
    daysLeft: top.daysLeft,
  };
  return { ...player, activeFormation: mirror };
}

export function deployFormationAction(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  typeId: FormationTypeId,
  scope: FormationScope
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const def = FORMATION_DEF_MAP[typeId];
  if (!def) return { player, logs, ok: false, message: 'Loại trận pháp không tồn tại.' };
  if (player.realmIndex < def.minRealm) {
    return { player, logs, ok: false, message: `Cảnh giới chưa đủ để điều khiển ${def.name}.` };
  }
  if (!def.allowedScopes.includes(scope)) {
    return { player, logs, ok: false, message: `${def.name} không hỗ trợ phạm vi đã chọn.` };
  }
  if (scope === 'dong_phu' && (!player.cave || player.cave.status === 'none')) {
    return { player, logs, ok: false, message: 'Ngươi cần sở hữu hoặc thuê một Động phủ trước khi bày trận hộ phủ.' };
  }
  const existing = player.deployedFormations ?? [];
  if (existing.some((f) => f.typeId === typeId)) {
    return { player, logs, ok: false, message: `${def.name} đã được bố trí, không thể cộng dồn trùng loại.` };
  }
  if (existing.some((f) => f.scope === scope)) {
    return {
      player,
      logs,
      ok: false,
      message: `Phạm vi ${scope === 'dong_phu' ? 'Động phủ' : 'Hộ thân'} đã có trận pháp đang vận hành. Hãy thu hồi trước khi đổi trận.`,
    };
  }

  // Check ALL required items upfront
  for (const req of def.requiredItems) {
    if (p4GetItemQty(player, req.itemId) < req.qty) {
      const itemName = ITEM_MAP[req.itemId]?.name ?? req.itemId;
      return { player, logs, ok: false, message: `Thiếu nguyên liệu bố trận: cần ${req.qty} ${itemName}.` };
    }
  }

  const tx = governEconomyTransaction<PlayerState>({
    currentState: player,
    transactionType: 'formation_action',
    source: `formation_deploy:${def.id}`,
    target: 'player',
    playerId: player.name,
    currencyDeltas: [],
    inputResources: def.requiredItems.map((r) => ({ itemId: r.itemId, qty: r.qty, sourceType: 'formation_deploy' })),
    outputResources: [],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `formation_deploy:${def.id}:${scope}`,
    validatePreconditions: () => {
      for (const req of def.requiredItems) {
        if (p4GetItemQty(player, req.itemId) < req.qty) {
          return { ok: false, reason: `Thiếu nguyên liệu bố trận: cần ${req.qty} ${ITEM_MAP[req.itemId]?.name ?? req.itemId}.` };
        }
      }
      return { ok: true };
    },
    commit: () => {
      let nextPlayer = player;
      for (const req of def.requiredItems) {
        nextPlayer = removeItemFromBag(nextPlayer, req.itemId, req.qty);
      }

      const profScale = 1 + Math.min(0.25, (player.professionExp.tran_phap ?? 0) * 0.0005);
      const created: DeployedFormation = {
        uid: p4Uid('frm'),
        typeId: def.id,
        name: def.name,
        scope,
        grade: def.grade,
        power: Math.round(def.grade * 100 * profScale),
        daysLeft: def.durationDays,
        maxDays: def.durationDays,
        maintenanceStones: def.maintenanceStones,
        qiBonus: Number((def.qiBonus * profScale).toFixed(2)),
        breakthroughBonus: Math.round(def.breakthroughBonus * profScale),
        combatAtkPct: def.combatAtkPct,
        combatDefPct: def.combatDefPct,
        tribulationResistPct: def.tribulationResistPct,
        stealthPct: def.stealthPct,
        travelSpeedPct: def.travelSpeedPct,
        caveSafetyBonus: def.caveSafetyBonus,
      };

      nextPlayer = {
        ...nextPlayer,
        deployedFormations: [...existing, created],
        professionExp: {
          ...nextPlayer.professionExp,
          tran_phap: nextPlayer.professionExp.tran_phap + 22 + def.grade * 10,
        },
      };
      return syncLegacyActiveFormation(nextPlayer);
    },
    verifyPostconditions: (next) => ({
      ok: (next.deployedFormations ?? []).some((f) => f.typeId === def.id),
      reason: 'Không thể ghi nhận trận pháp mới sau khi bố trí.',
    }),
  });
  if (!tx.committed) {
    return { player, logs, ok: false, message: tx.error ?? `Không thể bố trí ${def.name}.` };
  }

  const scopeLabel = scope === 'dong_phu' ? 'tại Động phủ' : 'Hộ thân';
  const nextLogs = p4Log(logs, world.day, 'che_tao', `Bố trí thành công ${def.name} (${scopeLabel}, duy trì ${def.durationDays} ngày).`);
  return { player: tx.state, logs: nextLogs, ok: true, message: `Đã bố trí ${def.name}!` };
}

export function deployFormationFromBoardAction(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  boardItemId: string,
  scope: FormationScope = 'ho_than'
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const boardToType: Record<string, FormationTypeId> = {
    tu_linh_tran: 'tu_linh',
    ho_kiep_tran: 'ho_son',
  };
  const typeId = boardToType[boardItemId];
  if (!typeId) {
    return { player, logs, ok: false, message: 'Trận bàn này cần bố trí tại giao diện Chế tạo -> Trận pháp.' };
  }
  const def = FORMATION_DEF_MAP[typeId];
  if (!def) return { player, logs, ok: false, message: 'Loại trận pháp không tồn tại.' };
  if (p4GetItemQty(player, boardItemId) <= 0) {
    const itemName = ITEM_MAP[boardItemId]?.name ?? boardItemId;
    return { player, logs, ok: false, message: `Không có ${itemName} trong túi đồ.` };
  }
  if (!def.allowedScopes.includes(scope)) {
    return { player, logs, ok: false, message: `${def.name} không hỗ trợ phạm vi đã chọn.` };
  }
  if (scope === 'dong_phu' && (!player.cave || player.cave.status === 'none')) {
    return { player, logs, ok: false, message: 'Ngươi cần sở hữu hoặc thuê một Động phủ trước khi bày trận hộ phủ.' };
  }
  const existing = player.deployedFormations ?? [];
  if (existing.some((f) => f.typeId === typeId)) {
    return { player, logs, ok: false, message: `${def.name} đã được bố trí, không thể cộng dồn trùng loại.` };
  }
  if (existing.some((f) => f.scope === scope)) {
    return {
      player,
      logs,
      ok: false,
      message: `Phạm vi ${scope === 'dong_phu' ? 'Động phủ' : 'Hộ thân'} đã có trận pháp đang vận hành. Hãy thu hồi trước khi dùng trận bàn.`,
    };
  }
  if (player.realmIndex < def.minRealm) {
    return { player, logs, ok: false, message: `Cảnh giới chưa đủ để kích hoạt ${def.name}.` };
  }

  const tx = governEconomyTransaction<PlayerState>({
    currentState: player,
    transactionType: 'formation_action',
    source: `formation_board:${boardItemId}`,
    target: 'player',
    playerId: player.name,
    currencyDeltas: [],
    inputResources: [{ itemId: boardItemId, qty: 1, sourceType: 'formation_board' }],
    outputResources: [],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `formation_board:${boardItemId}:${scope}`,
    validatePreconditions: () =>
      p4GetItemQty(player, boardItemId) > 0
        ? { ok: true }
        : { ok: false, reason: `Không có ${ITEM_MAP[boardItemId]?.name ?? boardItemId} trong túi đồ.` },
    commit: () => {
      let nextPlayer = removeItemFromBag(player, boardItemId, 1);
      const created: DeployedFormation = {
        uid: p4Uid('frm'),
        typeId: def.id,
        name: def.name,
        scope,
        grade: def.grade,
        power: def.grade * 100,
        daysLeft: def.durationDays,
        maxDays: def.durationDays,
        maintenanceStones: def.maintenanceStones,
        qiBonus: def.qiBonus,
        breakthroughBonus: def.breakthroughBonus,
        combatAtkPct: def.combatAtkPct,
        combatDefPct: def.combatDefPct,
        tribulationResistPct: def.tribulationResistPct,
        stealthPct: def.stealthPct,
        travelSpeedPct: def.travelSpeedPct,
        caveSafetyBonus: def.caveSafetyBonus,
      };
      nextPlayer = {
        ...nextPlayer,
        deployedFormations: [...existing, created],
      };
      return syncLegacyActiveFormation(nextPlayer);
    },
    verifyPostconditions: (next) => ({
      ok: (next.deployedFormations ?? []).some((f) => f.typeId === def.id),
      reason: 'Không thể ghi nhận trận pháp từ trận bàn.',
    }),
  });
  if (!tx.committed) {
    return { player, logs, ok: false, message: tx.error ?? `Không thể kích hoạt ${def.name}.` };
  }

  const scopeLabel = scope === 'dong_phu' ? 'tại Động phủ' : 'Hộ thân';
  const nextLogs = p4Log(logs, world.day, 'che_tao', `Kích hoạt ${def.name} từ trận bàn (${scopeLabel}, duy trì ${def.durationDays} ngày).`);
  return { player: tx.state, logs: nextLogs, ok: true, message: `Đã bố trí ${def.name}!` };
}

export function maintainFormationAction(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  uid: string
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const list = player.deployedFormations ?? [];
  const frm = list.find((f) => f.uid === uid);
  if (!frm) return { player, logs, ok: false, message: 'Không tìm thấy trận pháp.' };
  if (frm.daysLeft >= frm.maxDays) {
    return { player, logs, ok: false, message: `${frm.name} vẫn còn linh lực sung mãn.` };
  }
  if (player.spiritStones < frm.maintenanceStones) {
    return { player, logs, ok: false, message: `Cần ${frm.maintenanceStones} linh thạch để duy trì ${frm.name}.` };
  }
  const tx = governEconomyTransaction<PlayerState>({
    currentState: player,
    transactionType: 'formation_action',
    source: `formation_maintain:${frm.typeId}`,
    target: 'player',
    playerId: player.name,
    currencyDeltas: [
      {
        currency: 'spiritStones',
        before: player.spiritStones,
        delta: -frm.maintenanceStones,
      },
    ],
    inputResources: [],
    outputResources: [],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `formation_maintain:${frm.typeId}`,
    validatePreconditions: () =>
      player.spiritStones >= frm.maintenanceStones
        ? { ok: true }
        : { ok: false, reason: `Cần ${frm.maintenanceStones} linh thạch để duy trì ${frm.name}.` },
    commit: () => {
      let nextPlayer: PlayerState = {
        ...player,
        spiritStones: player.spiritStones - frm.maintenanceStones,
        deployedFormations: list.map((f) => (f.uid === uid ? { ...f, daysLeft: f.maxDays } : f)),
      };
      return syncLegacyActiveFormation(nextPlayer);
    },
    verifyPostconditions: (next) => ({
      ok: Number.isFinite(next.spiritStones) && next.spiritStones >= 0,
      reason: 'Số dư linh thạch sau duy trì trận pháp không hợp lệ.',
    }),
  });
  if (!tx.committed) {
    return { player, logs, ok: false, message: tx.error ?? `Không thể duy trì ${frm.name}.` };
  }
  const nextLogs = p4Log(
    logs,
    world.day,
    'che_tao',
    `Bổ sung ${frm.maintenanceStones} linh thạch duy trì ${frm.name} thêm tới ${frm.maxDays} ngày.`
  );
  return { player: tx.state, logs: nextLogs, ok: true, message: `Đã gia hạn ${frm.name}!` };
}

export function dismantleFormationAction(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  uid: string
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const list = player.deployedFormations ?? [];
  const frm = list.find((f) => f.uid === uid);
  if (!frm) return { player, logs, ok: false, message: 'Không tìm thấy trận pháp.' };
  const willReclaimFlag = frm.daysLeft > Math.floor(frm.maxDays * 0.45);
  const tx = governEconomyTransaction<PlayerState>({
    currentState: player,
    transactionType: 'formation_action',
    source: `formation_dismantle:${frm.typeId}`,
    target: 'player',
    playerId: player.name,
    currencyDeltas: [],
    inputResources: [],
    outputResources: willReclaimFlag ? [{ itemId: 'tran_ky_co_ban', qty: 1, sourceType: 'formation_reclaim' }] : [],
    worldDay: world.day,
    locationId: world.locationId,
    generationReason: `formation_dismantle:${frm.typeId}`,
    commit: () => {
      let nextPlayer: PlayerState = {
        ...player,
        deployedFormations: list.filter((f) => f.uid !== uid),
      };
      if (willReclaimFlag) {
        nextPlayer = addItemToBag(
          nextPlayer,
          'tran_ky_co_ban',
          1,
          {
            sourceType: 'craft',
            sourceLabel: 'Thu hồi trận pháp',
            detail: frm.name,
            day: world.day,
          },
          {
            sourceType: 'crafting',
            sourceId: `reclaim_${frm.uid}`,
            locationId: world.locationId,
            worldDay: world.day,
            generationReason: `formation_reclaim:${frm.name}`,
            domains: ['common', 'items'],
          },
          'crafting'
        );
      }
      if ((nextPlayer.deployedFormations ?? []).length === 0) {
        return { ...nextPlayer, activeFormation: null };
      }
      return syncLegacyActiveFormation(nextPlayer);
    },
    verifyPostconditions: (next) => ({
      ok: !(next.deployedFormations ?? []).some((f) => f.uid === uid),
      reason: 'Không thể thu hồi trận pháp.',
    }),
  });
  if (!tx.committed) {
    return { player, logs, ok: false, message: tx.error ?? `Không thể thu hồi ${frm.name}.` };
  }
  const nextLogs = p4Log(logs, world.day, 'che_tao', `Thu hồi ${frm.name}.`);
  return { player: tx.state, logs: nextLogs, ok: true, message: `Đã thu hồi ${frm.name}.` };
}

export function tickDeployedFormations(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  days: number
): { player: PlayerState; logs: LogEntry[] } {
  const list = player.deployedFormations ?? [];
  if (list.length === 0 || days <= 0) return { player, logs };
  let nextLogs = logs;
  const remaining: DeployedFormation[] = [];
  for (const frm of list) {
    const left = frm.daysLeft - days;
    if (left <= 0) {
      nextLogs = p4Log(nextLogs, world.day, 'che_tao', `${frm.name} đã hao kiệt linh thạch và tự động tan rã.`);
    } else {
      remaining.push({ ...frm, daysLeft: left });
    }
  }
  let nextPlayer: PlayerState = {
    ...player,
    deployedFormations: remaining,
    activeFormation: remaining.length === 0 ? null : player.activeFormation,
  };
  if (remaining.length > 0) {
    nextPlayer = syncLegacyActiveFormation(nextPlayer);
  }
  return { player: nextPlayer, logs: nextLogs };
}

