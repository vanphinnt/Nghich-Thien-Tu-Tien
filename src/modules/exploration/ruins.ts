// ============================================================================
// EXPLORATION MODULE – ANCIENT RUINS, PUZZLES & GUARDIANS (Canonical Owner)
// Extracted verbatim from src/engine/realmsRuins.ts with zero behavior change.
// ============================================================================

import { ITEM_MAP, LOCATION_MAP, REALMS, TECHNIQUE_MAP } from "../../data/gameData";
import { ANCIENT_RUINS, ANCIENT_RUIN_MAP } from "../../data/phase4Data";
import { recordWorldEvent } from "../../engine/worldSimulation";
import { grantPlayerExp } from "../../engine/deepCrafting";
import type { CoreStats, LogEntry, PlayerState, RuinProgressState, WorldState } from "../../types/game";
import { p4Clamp, p4GetItemQty, p4Log } from "../crafting/primitives";
import { addItemToBag, removeItemFromBag } from "../inventory/operations";
import { ensureRuinProgress } from "./ruinsState";
import { appendJournalEntry, ensureExplorationState } from "./state";

const p4AddItem = addItemToBag;
const p4RemoveItem = removeItemFromBag;

export function exploreRuinSite(
  playerIn: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  ruinId: string
): { player: PlayerState; logs: LogEntry[]; ok: boolean; message: string } {
  const p0 = ensureRuinProgress(ensureExplorationState(playerIn));
  const ruin = ANCIENT_RUIN_MAP[ruinId];
  if (!ruin) return { player: p0, logs, ok: false, message: 'Di tích không tồn tại.' };
  if (world.locationId !== ruin.locationId) {
    const locName = LOCATION_MAP[ruin.locationId]?.name ?? ruin.locationId;
    return { player: p0, logs, ok: false, message: `Cần di chuyển tới ${locName} để khảo sát ${ruin.name}.` };
  }
  if (p0.realmIndex < ruin.minRealm) {
    return {
      player: p0,
      logs,
      ok: false,
      message: `Cần đạt cảnh giới ${REALMS[ruin.minRealm]?.name ?? ruin.minRealm} để chịu nổi uy áp di tích.`,
    };
  }
  const prog = p0.ruinProgress!;
  if (ruin.clueRequired && !prog.discoveredClues.includes(ruin.clueRequired)) {
    return {
      player: p0,
      logs,
      ok: false,
      message: 'Cửa vào di tích bị ẩn tàng, cần tìm được manh mối từ các di tích cổ khác trước.',
    };
  }

  const count = (prog.explorationCounts[ruinId] ?? 0) + 1;
  const nextProg: RuinProgressState = {
    ...prog,
    explorationCounts: { ...prog.explorationCounts, [ruinId]: count },
  };
  const expSt = p0.explorationState!;
  const nextDiscoveredRuins = expSt.discoveredRuinIds.includes(ruinId)
    ? expSt.discoveredRuinIds
    : [...expSt.discoveredRuinIds, ruinId];
  const nextLogs = p4Log(logs, world.day, 'bi_canh', `Khảo sát ngoại vi ${ruin.name}, phát hiện cơ quan: ${ruin.puzzle.prompt}`);
  return {
    player: {
      ...p0,
      ruinProgress: nextProg,
      explorationState: { ...expSt, discoveredRuinIds: nextDiscoveredRuins },
    },
    logs: nextLogs,
    ok: true,
    message: `Đã dò xét lối vào ${ruin.name}. Hãy giải cơ quan!`,
  };
}

export function attemptRuinPuzzle(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  ruinId: string,
  effStats: CoreStats,
  useAltItem = false
): { player: PlayerState; logs: LogEntry[]; ok: boolean; solved: boolean; message: string } {
  const p0 = ensureRuinProgress(ensureExplorationState(player));
  const ruin = ANCIENT_RUIN_MAP[ruinId];
  if (!ruin) return { player: p0, logs, ok: false, solved: false, message: 'Di tích không tồn tại.' };
  if (world.locationId !== ruin.locationId) {
    const locName = LOCATION_MAP[ruin.locationId]?.name ?? ruin.locationId;
    return { player: p0, logs, ok: false, solved: false, message: `Cần ở ${locName} để giải cơ quan.` };
  }
  const prog = p0.ruinProgress!;
  if (prog.solvedRuinIds.includes(ruinId)) {
    return { player: p0, logs, ok: false, solved: true, message: 'Cơ quan di tích này đã được giải khai trước đó.' };
  }
  if (ruin.clueRequired && !prog.discoveredClues.includes(ruin.clueRequired)) {
    return { player: p0, logs, ok: false, solved: false, message: 'Thiếu manh mối mở đường vào di tích này.' };
  }

  let nextPlayer = p0;
  let solved = false;
  if (useAltItem && ruin.puzzle.altItemId) {
    if (p4GetItemQty(p0, ruin.puzzle.altItemId) < 1) {
      const iName = ITEM_MAP[ruin.puzzle.altItemId]?.name ?? ruin.puzzle.altItemId;
      return { player: p0, logs, ok: false, solved: false, message: `Ngươi không có ${iName}.` };
    }
    nextPlayer = p4RemoveItem(p0, ruin.puzzle.altItemId, 1);
    solved = true;
  } else {
    const statVal = effStats[ruin.puzzle.statCheck];
    solved = statVal >= ruin.puzzle.reqStat;
  }

  if (!solved) {
    const dmg = Math.max(8, Math.round((effStats.maxHp * ruin.puzzle.failDamagePct) / 100));
    nextPlayer = {
      ...nextPlayer,
      stats: { ...nextPlayer.stats, hp: Math.max(1, nextPlayer.stats.hp - dmg) },
    };
    const msg = `Giải cơ quan thất bại (chỉ số hiện tại chưa đạt ${ruin.puzzle.reqStat}), bị cấm chế phản chấn mất ${dmg} HP!`;
    return {
      player: nextPlayer,
      logs: p4Log(logs, world.day, 'bi_canh', `${ruin.name}: ${msg}`),
      ok: true,
      solved: false,
      message: msg,
    };
  }

  const nextProg: RuinProgressState = {
    ...prog,
    solvedRuinIds: [...prog.solvedRuinIds, ruinId],
  };
  const puzzleExp = grantPlayerExp(nextPlayer, 70);
  nextPlayer = {
    ...puzzleExp.player,
    ruinProgress: nextProg,
  };
  const nextLogs = p4Log(logs, world.day, 'bi_canh', `${ruin.name}: ${ruin.puzzle.solveDesc} (+${puzzleExp.gained} tu vi)`);
  return {
    player: nextPlayer,
    logs: nextLogs,
    ok: true,
    solved: true,
    message: `${ruin.puzzle.solveDesc} Tiếp theo hãy khiêu chiến Thủ Hộ Giả!`,
  };
}

export function canChallengeRuinGuardian(
  player: PlayerState,
  world: WorldState,
  ruinId: string
): { ok: boolean; enemyId?: string; message: string } {
  const p0 = ensureRuinProgress(player);
  const ruin = ANCIENT_RUIN_MAP[ruinId];
  if (!ruin) return { ok: false, message: 'Di tích không tồn tại.' };
  if (world.locationId !== ruin.locationId) {
    const locName = LOCATION_MAP[ruin.locationId]?.name ?? ruin.locationId;
    return { ok: false, message: `Cần ở ${locName} để khiêu chiến.` };
  }
  const prog = p0.ruinProgress!;
  if (!prog.solvedRuinIds.includes(ruinId)) {
    return { ok: false, message: 'Cần giải khai cơ quan cổng ngoài trước.' };
  }
  if (prog.defeatedGuardianRuinIds.includes(ruinId)) {
    return { ok: false, message: 'Thủ hộ giả tại di tích này đã bị đánh bại.' };
  }
  return { ok: true, enemyId: ruin.guardianEnemyId, message: 'Bắt đầu khiêu chiến thủ hộ giả di tích!' };
}

export function handleRuinGuardianWin(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  enemyId: string
): { player: PlayerState; logs: LogEntry[] } {
  const p0 = ensureRuinProgress(player);
  const prog = p0.ruinProgress!;
  const matched = ANCIENT_RUINS.find(
    (r) =>
      r.locationId === world.locationId &&
      r.guardianEnemyId === enemyId &&
      prog.solvedRuinIds.includes(r.id) &&
      !prog.defeatedGuardianRuinIds.includes(r.id)
  );
  if (!matched) return { player: p0, logs };
  const nextProg: RuinProgressState = {
    ...prog,
    defeatedGuardianRuinIds: [...prog.defeatedGuardianRuinIds, matched.id],
  };
  return {
    player: { ...p0, ruinProgress: nextProg },
    logs: p4Log(logs, world.day, 'bi_canh', `Đánh bại thủ hộ giả tại ${matched.name}! Có thể lĩnh nhận Truyền Thừa ngay bây giờ.`),
  };
}

export function claimRuinInheritance(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  ruinId: string,
  effStats: CoreStats
): { player: PlayerState; world: WorldState; logs: LogEntry[]; ok: boolean; message: string } {
  const p0 = ensureRuinProgress(ensureExplorationState(player));
  const ruin = ANCIENT_RUIN_MAP[ruinId];
  if (!ruin) return { player: p0, world, logs, ok: false, message: 'Di tích không tồn tại.' };
  const prog = p0.ruinProgress!;
  if (prog.claimedInheritanceIds.includes(ruin.inheritanceId)) {
    return { player: p0, world, logs, ok: false, message: 'Truyền thừa này chỉ có thể lĩnh ngộ một lần duy nhất.' };
  }
  if (!prog.solvedRuinIds.includes(ruinId) || !prog.defeatedGuardianRuinIds.includes(ruinId)) {
    return {
      player: p0,
      world,
      logs,
      ok: false,
      message: 'Phải phá giải cơ quan và đánh bại Thủ Hộ Giả trước khi nhận truyền thừa.',
    };
  }
  if (p0.realmIndex < ruin.inheritanceMinRealm) {
    return {
      player: p0,
      world,
      logs,
      ok: false,
      message: `Truyền thừa đòi hỏi cảnh giới tối thiểu ${REALMS[ruin.inheritanceMinRealm]?.name ?? ruin.inheritanceMinRealm}.`,
    };
  }
  if (effStats.spiritSense < ruin.inheritanceMinSense) {
    return {
      player: p0,
      world,
      logs,
      ok: false,
      message: `Thần thức chưa đủ để tiếp nhận truyền thừa (cần ${ruin.inheritanceMinSense}, hiện ${effStats.spiritSense}).`,
    };
  }
  if (ruin.inheritanceMinKarma !== undefined && p0.karma < ruin.inheritanceMinKarma) {
    return {
      player: p0,
      world,
      logs,
      ok: false,
      message: `Bia truyền thừa bài xích sát khí (cần Nhân quả >= ${ruin.inheritanceMinKarma}).`,
    };
  }

  const inhExp = grantPlayerExp(p0, ruin.rewards.exp);
  let nextPlayer: PlayerState = {
    ...inhExp.player,
    spiritStones: p0.spiritStones + ruin.rewards.spiritStones,
    reputation: p0.reputation + 40 + ruin.dangerTier * 20,
    mindset: p4Clamp((p0.mindset ?? 75) + 6, 0, 100),
  };

  for (const it of ruin.rewards.items) {
    nextPlayer = p4AddItem(
      nextPlayer,
      it.itemId,
      it.qty,
      {
        sourceType: 'ruin',
        sourceLabel: `Di tích ${ruin.name}`,
        detail: ruin.inheritanceTitle,
        locationName: LOCATION_MAP[ruin.locationId]?.name,
        day: world.day,
      },
      {
        sourceType: 'ancient_ruin',
        sourceId: ruin.id,
        locationId: ruin.locationId,
        continentId: LOCATION_MAP[ruin.locationId]?.continentId,
        worldDay: world.day,
        generationReason: `ancient_ruin:${ruin.id}`,
        domains: ['common', 'items', 'rewards'],
      },
      'ancient_ruin_reward'
    );
  }
  if (ruin.rewards.statBonus) {
    const sb = ruin.rewards.statBonus;
    const nextMaxHp = nextPlayer.stats.maxHp + (sb.maxHp ?? 0);
    const nextMaxMp = nextPlayer.stats.maxMp + (sb.maxMp ?? 0);
    nextPlayer = {
      ...nextPlayer,
      stats: {
        ...nextPlayer.stats,
        maxHp: nextMaxHp,
        hp: Math.min(nextMaxHp, nextPlayer.stats.hp),
        maxMp: nextMaxMp,
        mp: Math.min(nextMaxMp, nextPlayer.stats.mp),
        atk: nextPlayer.stats.atk + (sb.atk ?? 0),
        def: nextPlayer.stats.def + (sb.def ?? 0),
        spiritSense: nextPlayer.stats.spiritSense + (sb.spiritSense ?? 0),
        comprehension: nextPlayer.stats.comprehension + (sb.comprehension ?? 0),
      },
    };
  }
  let techText = '';
  if (
    ruin.rewards.teachTechniqueId &&
    TECHNIQUE_MAP[ruin.rewards.teachTechniqueId] &&
    !nextPlayer.knownTechniqueIds.includes(ruin.rewards.teachTechniqueId)
  ) {
    const tech = TECHNIQUE_MAP[ruin.rewards.teachTechniqueId];
    if (nextPlayer.realmIndex >= tech.minRealm) {
      nextPlayer = {
        ...nextPlayer,
        knownTechniqueIds: [...nextPlayer.knownTechniqueIds, tech.id],
      };
      techText = ` Lĩnh ngộ công pháp ${tech.name}!`;
    }
  }

  const nextClues = [...prog.discoveredClues];
  if (ruin.rewards.unlockClueId && !nextClues.includes(ruin.rewards.unlockClueId)) {
    nextClues.push(ruin.rewards.unlockClueId);
  }

  nextPlayer = appendJournalEntry(
    {
      ...nextPlayer,
      ruinProgress: {
        ...prog,
        claimedInheritanceIds: [...prog.claimedInheritanceIds, ruin.inheritanceId],
        discoveredClues: nextClues,
      },
    },
    {
      id: `j_ruin_inh_${ruin.inheritanceId}`,
      day: world.day,
      kind: 'inheritance',
      title: `Di tích truyền thừa: ${ruin.inheritanceTitle}`,
      summary: `Kế thừa tại ${ruin.name} (+${ruin.rewards.exp} tu vi, +${ruin.rewards.spiritStones} LT).${techText}`,
      locationId: ruin.locationId,
    }
  );

  const baseLogs = p4Log(
    logs,
    world.day,
    'bi_canh',
    `Kế thừa thành công ${ruin.inheritanceTitle} tại ${ruin.name}! (+${ruin.rewards.exp} tu vi, +${ruin.rewards.spiritStones} LT).${techText}`
  );
  const baseWorld: WorldState = {
    ...world,
    discoveredRuinBonus: true,
    worldImmortalRumors: [
      { day: world.day, text: `Nghe đồn ${player.name} đã thu được "${ruin.inheritanceTitle}" tại ${ruin.name}!` },
      ...(world.worldImmortalRumors ?? []),
    ].slice(0, 20),
  };

  const evtRes = recordWorldEvent(
    baseWorld,
    baseLogs,
    {
      id: `evt_ruin_inherit_${ruin.inheritanceId}_d${world.day}`,
      kind: 'truyen_thua_doat',
      title: `Kế thừa di tích: ${ruin.inheritanceTitle}`,
      summary: `${player.name} đã vượt qua cấm chế tại ${ruin.name} và đoạt được truyền thừa "${ruin.inheritanceTitle}".${techText}`,
      startDay: world.day,
      locationId: LOCATION_MAP[ruin.locationId] ? ruin.locationId : world.locationId,
      status: 'resolved',
      importance: 'major',
    },
    'bi_canh'
  );

  return {
    player: nextPlayer,
    world: evtRes.world,
    logs: evtRes.logs,
    ok: true,
    message: `Đã nhận truyền thừa ${ruin.inheritanceTitle}!${techText}`,
  };
}

