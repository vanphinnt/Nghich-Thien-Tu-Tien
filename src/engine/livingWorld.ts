import {
  ALL_ITEMS,
  BEASTS,
  ITEM_MAP,
  ITEMS,
  LOCATIONS,
  REALMS,
  TECHNIQUES,
} from '../data/gameData';
import type {
  AuctionLot,
  AuctionState,
  Disciple,
  DiscipleTask,
  FactionState,
  FactionWarState,
  GameSaveData,
  Gender,
  ItemAcquisitionSource,
  LogEntry,
  NpcState,
  OwnedBeast,
  PlayerState,
  WorldState,
} from '../types/game';
import {
  clampPlayerVitalsCore,
  computeEffectiveStatsCore,
  getBeastEffectiveStats,
} from './effectiveStats';
import { governPlayerItemCommit, governSupplyPoolCandidate } from './governance/runtimeHook';
import { governEconomyTransaction } from './governance/runtimeHookV12';
import type { GovernedFlowId } from './governance/supply/generationPipeline';
import type { SupplyContext } from './governance/supply/supplyContext';
import { appendItemProvenance, consumeItemProvenance } from './itemMetadata';
export { getBeastEffectiveStats };
import {
  applyPlayerSectMonthlyCycle,
  destroyFactionPermanently,
  ensureSimRngOnWorld,
  maybeInitiateRationalWarDay,
  nextWorldRandom,
  recordWorldEvent,
  stepFactionsEconomyDay,
} from './worldSimulation';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function makeUid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function pushLog(
  logs: LogEntry[],
  day: number,
  category: LogEntry['category'],
  text: string
): LogEntry[] {
  return [{ id: makeUid('log'), day, category, text }, ...logs].slice(0, 160);
}

function addItemToInventory(
  player: PlayerState,
  itemId: string,
  qty: number,
  source?: ItemAcquisitionSource,
  supplyContext?: Partial<SupplyContext>,
  flowId?: GovernedFlowId
): PlayerState {
  const itemDef = ITEM_MAP[itemId];
  if (qty <= 0 || !itemDef) return player;
  const commit = () => {
    const idx = player.inventory.findIndex((x) => x.itemId === itemId);
    return idx >= 0
      ? { ...player, inventory: player.inventory.map((x, i) => (i === idx ? { ...x, qty: x.qty + qty } : x)) }
      : { ...player, inventory: [...player.inventory, { itemId, qty }] };
  };
  const outcome = governPlayerItemCommit(
    player,
    itemDef,
    qty,
    source,
    supplyContext,
    commit,
    flowId ? { flowId } : undefined
  );
  return outcome.state;
}

function removeItemFromInventory(player: PlayerState, itemId: string, qty: number): PlayerState {
  const idx = player.inventory.findIndex((x) => x.itemId === itemId);
  if (idx < 0) return player;
  const nextQty = player.inventory[idx].qty - qty;
  const nextPlayer =
    nextQty <= 0
      ? { ...player, inventory: player.inventory.filter((_, i) => i !== idx) }
      : {
          ...player,
          inventory: player.inventory.map((x, i) => (i === idx ? { ...x, qty: nextQty } : x)),
        };
  return consumeItemProvenance(nextPlayer, itemId, qty, Math.max(0, nextQty));
}

function getItemQty(player: PlayerState, itemId: string): number {
  return player.inventory.find((i) => i.itemId === itemId)?.qty ?? 0;
}

function shuffleArray<T>(arr: T[], randFn: () => number = Math.random): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(randFn() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function computeEffectiveStatsInternal(player: PlayerState, world?: WorldState): PlayerState['stats'] {
  return computeEffectiveStatsCore(player, world);
}

function clampVitalsInternal(player: PlayerState, world?: WorldState): PlayerState {
  return clampPlayerVitalsCore(player, world);
}


function runDailyProbability(days: number, pPerDay: number, world?: WorldState): number {
  const safeDays = Math.max(0, Math.floor(days));
  if (safeDays === 0) return 0;
  let hits = 0;
  for (let i = 0; i < safeDays; i += 1) {
    const r = world && world.simRngState !== undefined ? nextWorldRandom(world) : Math.random();
    if (r < pPerDay) hits += 1;
  }
  return hits;
}

// ---------------------------------------------------------------------------
// 1. INITIALIZATION & HYDRATION
// ---------------------------------------------------------------------------

import {
  createInitialFactions,
  createInitialLocationResources,
  recomputeFactionPower,
} from "../modules/sects/factions";
import { registerLivingWorldHydrator } from "../modules/sects/hydrationPort";
import {
  getCombatSpiritSenseEdge,
  getExploreSpiritSenseBonus,
  getKarmaAlignment,
  getKarmaRelationBiasForAlignment,
  getSpiritSenseTier,
  recordKarma,
} from "../modules/pets/spiritSense";
import {
  awardBeastCombatXp,
  careForBeast,
  evolveBeast,
  getActiveExploreBeastBonus,
  getBeastExpRequired,
  getBeastMaxSlots,
  releaseBeast,
} from "../modules/pets/beasts";
import {
  advanceAuction,
  generateAuction,
  getPlayerReservedAuctionStones,
  placeAuctionBid,
  settleAuctionNow,
  startAuctionNow,
} from "../modules/economy/auction";

export {
  advanceAuction,
  awardBeastCombatXp,
  careForBeast,
  createInitialFactions,
  createInitialLocationResources,
  evolveBeast,
  generateAuction,
  getActiveExploreBeastBonus,
  getBeastExpRequired,
  getBeastMaxSlots,
  getCombatSpiritSenseEdge,
  getExploreSpiritSenseBonus,
  getKarmaAlignment,
  getKarmaRelationBiasForAlignment,
  getPlayerReservedAuctionStones,
  getSpiritSenseTier,
  placeAuctionBid,
  recomputeFactionPower,
  recordKarma,
  releaseBeast,
  settleAuctionNow,
  startAuctionNow,
};

export function ensureLivingWorldState(save: GameSaveData): GameSaveData {
  const rawFactions =
    save.world.factions && Object.keys(save.world.factions).length > 0
      ? { ...save.world.factions }
      : createInitialFactions();

  const destroyedSet = new Set<string>(save.world.destroyedFactionIds ?? []);
  for (const [fid, fac] of Object.entries(rawFactions)) {
    if (fac.destroyed || destroyedSet.has(fid)) {
      destroyedSet.add(fid);
      rawFactions[fid] = {
        ...fac,
        destroyed: true,
        territories: [],
        manpower: 0,
        power: 0,
      };
    }
  }

  let player: PlayerState = {
    ...save.player,
    karmaHistory: save.player.karmaHistory ?? [],
    factionRelations: save.player.factionRelations ?? {},
    discipleLogs: save.player.discipleLogs ?? [],
    beasts: save.player.beasts.map((b) => ({
      ...b,
      injury: clamp(b.injury ?? 0, 0, 3),
      role: b.role ?? (BEASTS.find((x) => x.id === b.beastId)?.roleHint ?? 'combat'),
      evolved: b.evolved ?? false,
    })),
    disciples: save.player.disciples.map((d) => ({
      ...d,
      relation: clamp(d.relation ?? 20, -100, 100),
      activeTaskProgress: d.activeTaskProgress ?? 0,
      activeTaskDuration: Math.max(1, d.activeTaskDuration ?? getDiscipleTaskMeta(d.task).durationDays),
      status: d.status ?? 'binh_thuong',
      injuryDays: Math.max(0, d.injuryDays ?? 0),
    })),
  };

  // Idempotent migration of legacy mid-auction player bids to real locked escrow
  let auction = save.world.auction ?? null;
  if (auction && !auction.settled && auction.status !== 'settled') {
    let changed = false;
    const migratedLots = auction.lots.map((lot) => {
      if (!lot.sold && lot.escrowedStones === undefined) {
        changed = true;
        if (lot.highestBidderType === 'player' && lot.highestBidderId === 'player') {
          if (player.spiritStones >= lot.currentBid) {
            player = { ...player, spiritStones: player.spiritStones - lot.currentBid };
            return { ...lot, escrowedStones: lot.currentBid };
          }
          // Player spent stones before escrow migration; do not force negative balance
          return { ...lot, escrowedStones: 0 };
        }
        return { ...lot, escrowedStones: 0 };
      }
      return lot;
    });
    if (changed) {
      auction = { ...auction, lots: migratedLots };
    }
  }

  const world: WorldState = ensureSimRngOnWorld({
    ...save.world,
    factions: rawFactions,
    wars: save.world.wars ?? [],
    auction,
    locationResources: save.world.locationResources ?? createInitialLocationResources(),
    qiVolatility: clamp(save.world.qiVolatility ?? 1, 0.8, 1.35),
    worldEventsHistory: save.world.worldEventsHistory ?? [],
    worldEvents: save.world.worldEvents ?? [],
    processedEventIds: save.world.processedEventIds ?? [],
    locationOccupiedUntilDay: save.world.locationOccupiedUntilDay ?? {},
    claimedWorldOpportunityIds: save.world.claimedWorldOpportunityIds ?? [],
    destroyedFactionIds: Array.from(destroyedSet),
    lastWarDay: save.world.lastWarDay ?? 0,
    auctionRound: save.world.auctionRound ?? 0,
    resourceGrowthCarry: save.world.resourceGrowthCarry ?? {},
    locationResourceCarry: save.world.locationResourceCarry ?? {},
  });

  return {
    ...save,
    player,
    world: syncPlayerFactionIntoWorld(player, world),
  };
}

export function syncPlayerFactionIntoWorld(
  player: PlayerState,
  world: WorldState,
  options?: { initialResources?: number; manpowerDelta?: number }
): WorldState {
  const factions: Record<string, FactionState> = { ...(world.factions ?? createInitialFactions()) };
  if (player.factionName) {
    const prev = factions.player_faction;
    if (prev?.destroyed) {
      return { ...world, factions };
    }
    const disciplesPower = player.disciples.length * 6;
    const baseManpower = 8 + player.disciples.length * 3 + player.factionLevel * 6;
    const nextManpower =
      options?.manpowerDelta !== undefined && prev
        ? Math.max(0, prev.manpower + options.manpowerDelta)
        : prev
          ? Math.min(Math.max(prev.manpower, 0), baseManpower)
          : baseManpower;
    const diplomacy: Record<string, 'ally' | 'neutral' | 'hostile'> = prev?.diplomacy
      ? { ...prev.diplomacy }
      : { thanh_van: 'neutral', lam_gia: 'neutral', huyet_nguyet: 'neutral', u_minh_giao: 'neutral' };
    const nextPlayerFaction = recomputeFactionPower({
      id: 'player_faction',
      name: player.factionName,
      alignment: getKarmaAlignment(player.karma).factionAlignment,
      leaderName: player.name,
      level: Math.max(1, player.factionLevel),
      reputation: Math.max(0, player.factionReputation + Math.floor(player.reputation * 0.4) + disciplesPower),
      resources: prev?.resources ?? options?.initialResources ?? 0,
      manpower: Math.max(0, nextManpower),
      power: 0,
      territories: prev?.territories ?? (player.factionLevel >= 2 ? ['dong_phu'] : []),
      diplomacy,
      description: 'Thế lực do chính đạo hữu khai lập, phát triển cùng đệ tử và tài nguyên tích lũy.',
      isPlayerFaction: true,
    });
    factions.player_faction = nextPlayerFaction;
  }
  return { ...world, factions };
}

// ---------------------------------------------------------------------------
// 2. SPIRIT SENSE (THẦN THỨC)
// ---------------------------------------------------------------------------

export function getDiscipleTaskMeta(task: DiscipleTask): {
  label: string;
  durationDays: number;
  baseSuccessPct: number;
  injuryRiskPct: number;
  rewardDesc: string;
} {
  switch (task) {
    case 'tu_luyen':
      return { label: 'Tu luyện', durationDays: 14, baseSuccessPct: 92, injuryRiskPct: 2, rewardDesc: 'Tăng tiến tu vi & trung thành đệ tử' };
    case 'thu_thap':
      return { label: 'Thu thập thảo dược', durationDays: 10, baseSuccessPct: 80, injuryRiskPct: 12, rewardDesc: 'Linh thảo & ít linh thạch' };
    case 'luyen_dan':
      return { label: 'Luyện đan phụ tá', durationDays: 12, baseSuccessPct: 72, injuryRiskPct: 8, rewardDesc: 'Hồi Xuân Đan / Tụ Khí Đan & kinh nghiệm đan đạo' };
    case 'luyen_khi':
      return { label: 'Luyện khí rèn tạo', durationDays: 15, baseSuccessPct: 70, injuryRiskPct: 10, rewardDesc: 'Khoáng thạch, phù chỉ & kinh nghiệm luyện khí' };
    case 'tuan_tra':
      return { label: 'Tuần tra hộ sơn', durationDays: 12, baseSuccessPct: 78, injuryRiskPct: 16, rewardDesc: 'Danh vọng thế lực, linh thạch & tăng phòng thủ' };
    case 'tham_hiem':
      return { label: 'Thám hiểm bí cảnh', durationDays: 20, baseSuccessPct: 58, injuryRiskPct: 28, rewardDesc: 'Cơ hội mang về yêu đan, linh dược quý & linh thạch lớn' };
    case 'ho_dong_phu':
      return { label: 'Hộ trì Động phủ & Dược viên', durationDays: 10, baseSuccessPct: 88, injuryRiskPct: 6, rewardDesc: 'Tăng an toàn động phủ, dưỡng dược viên & thu hoạch linh thảo' };
  }
}

const DISCIPLE_TALENTS = ['Kiếm tâm sáng tỏ', 'Đan đạo linh khiếu', 'Ngộ tính thượng giai', 'Kiên nhẫn trầm ổn', 'Thân pháp linh hoạt'];
const DISCIPLE_PERSONALITIES = ['Trung thành', 'Cầu tiến', 'Hiếu thắng', 'Cẩn trọng', 'Tự tại'];

export function createDetailedDisciple(
  name: string,
  gender: Gender,
  spiritRoot: string,
  realmIndex: number,
  stage: number
): Disciple {
  const techPool = TECHNIQUES.filter((t) => t.minRealm <= realmIndex);
  const tech = techPool[Math.floor(Math.random() * techPool.length)] ?? TECHNIQUES[0];
  return {
    uid: makeUid('disc'),
    name,
    gender,
    spiritRoot,
    realmIndex,
    stage,
    loyalty: 70 + Math.floor(Math.random() * 16),
    task: 'tu_luyen',
    age: 16 + Math.floor(Math.random() * 10),
    lifespan: 120 + realmIndex * 60,
    talent: DISCIPLE_TALENTS[Math.floor(Math.random() * DISCIPLE_TALENTS.length)],
    personality: DISCIPLE_PERSONALITIES[Math.floor(Math.random() * DISCIPLE_PERSONALITIES.length)],
    techniqueId: tech.id,
    relation: 35,
    activeTaskProgress: 0,
    activeTaskDuration: getDiscipleTaskMeta('tu_luyen').durationDays,
    status: 'binh_thuong',
    injuryDays: 0,
  };
}

export function assignDiscipleTask(
  save: GameSaveData,
  uid: string,
  task: DiscipleTask
): { save: GameSaveData; message: string; ok: boolean } {
  const idx = save.player.disciples.findIndex((d) => d.uid === uid);
  if (idx < 0) return { save, message: 'Không tìm thấy đệ tử.', ok: false };
  const d = save.player.disciples[idx];
  if (d.status === 'bi_thuong' && task !== 'tu_luyen') {
    return { save, message: `${d.name} đang bị thương, chỉ có thể tĩnh dưỡng tu luyện.`, ok: false };
  }
  const meta = getDiscipleTaskMeta(task);
  if (d.task === task) {
    return {
      save,
      message: `${d.name} hiện đang thực hiện "${meta.label}", giữ nguyên tiến độ hiện tại.`,
      ok: true,
    };
  }
  const nextDisciples = save.player.disciples.map((item, i) =>
    i === idx
      ? {
          ...item,
          task,
          activeTaskProgress: 0,
          activeTaskDuration: meta.durationDays,
        }
      : item
  );
  const msg = `Giao nhiệm vụ "${meta.label}" (${meta.durationDays} ngày) cho đệ tử ${d.name}.`;
  return {
    save: {
      ...save,
      player: {
        ...save.player,
        disciples: nextDisciples,
        discipleLogs: [{ day: save.world.day, text: msg }, ...(save.player.discipleLogs ?? [])].slice(0, 40),
      },
      logs: pushLog(save.logs, save.world.day, 'tong_mon', msg),
    },
    message: msg,
    ok: true,
  };
}

export const DISCIPLE_GUIDE_COOLDOWN_DAYS = 15;

export function careDisciple(
  save: GameSaveData,
  uid: string,
  action: 'gift' | 'guide' | 'heal'
): { save: GameSaveData; message: string; ok: boolean } {
  const idx = save.player.disciples.findIndex((d) => d.uid === uid);
  if (idx < 0) return { save, message: 'Không tìm thấy đệ tử.', ok: false };
  const d = save.player.disciples[idx];
  let player = save.player;
  const nextD: Disciple = { ...d };
  let msg = '';

  if (action === 'gift') {
    if (player.spiritStones < 30) {
      return { save, message: 'Cần 30 linh thạch để ban thưởng cho đệ tử.', ok: false };
    }
    player = { ...player, spiritStones: player.spiritStones - 30 };
    nextD.loyalty = clamp(nextD.loyalty + 14, 0, 100);
    nextD.relation = clamp((nextD.relation ?? 20) + 12, -100, 100);
    if (nextD.status === 'bat_man' && nextD.loyalty >= 45) nextD.status = 'binh_thuong';
    msg = `Ban thưởng 30 linh thạch cho ${d.name}: trung thành và thiện cảm tăng mạnh.`;
  } else if (action === 'guide') {
    if (d.status === 'bi_thuong') {
      return { save, message: `${d.name} đang bị thương, cần chữa trị trước khi chỉ điểm tu hành.`, ok: false };
    }
    if (d.realmIndex >= 9 && d.stage >= 9) {
      return { save, message: `${d.name} đã đạt đỉnh phong Đăng Tiên tầng 9, không thể chỉ điểm tăng tầng thêm.`, ok: false };
    }
    if (d.realmIndex > player.realmIndex || (d.realmIndex === player.realmIndex && d.stage >= player.stage)) {
      return { save, message: `Cảnh giới của ${d.name} đã ngang bằng hoặc vượt ngươi, không thể chỉ điểm thêm.`, ok: false };
    }
    if (d.lastGuideDay !== undefined && save.world.day - d.lastGuideDay < DISCIPLE_GUIDE_COOLDOWN_DAYS) {
      const remain = DISCIPLE_GUIDE_COOLDOWN_DAYS - (save.world.day - d.lastGuideDay);
      return { save, message: `${d.name} cần thêm ${remain} ngày để tiêu hóa tâm pháp vừa lĩnh ngộ.`, ok: false };
    }
    if (player.stats.mp < 20) {
      return { save, message: 'Linh lực không đủ để truyền thụ tâm pháp.', ok: false };
    }
    player = { ...player, stats: { ...player.stats, mp: player.stats.mp - 20 } };
    if (nextD.stage < 9) {
      nextD.stage += 1;
    } else if (nextD.realmIndex < 9) {
      nextD.stage = 1;
      nextD.realmIndex += 1;
      nextD.lifespan += 60;
    }
    nextD.lastGuideDay = save.world.day;
    nextD.loyalty = clamp(nextD.loyalty + 8, 0, 100);
    nextD.relation = clamp((nextD.relation ?? 20) + 8, -100, 100);
    msg = `Chỉ điểm tu hành cho ${d.name}: đột phá tới ${REALMS[nextD.realmIndex].shortName} tầng ${nextD.stage}.`;
  } else if (action === 'heal') {
    if ((nextD.injuryDays ?? 0) <= 0 && nextD.status !== 'bi_thuong') {
      return { save, message: `${d.name} không bị thương.`, ok: false };
    }
    if (getItemQty(player, 'hoi_xuan_dan') >= 1) {
      player = removeItemFromInventory(player, 'hoi_xuan_dan', 1);
      nextD.injuryDays = 0;
      nextD.status = nextD.loyalty < 30 ? 'bat_man' : 'binh_thuong';
      nextD.loyalty = clamp(nextD.loyalty + 10, 0, 100);
      msg = `Dùng 1 Hồi Xuân Đan chữa khỏi thương tích cho ${d.name}.`;
    } else if (player.spiritStones >= 35) {
      player = { ...player, spiritStones: player.spiritStones - 35 };
      nextD.injuryDays = 0;
      nextD.status = nextD.loyalty < 30 ? 'bat_man' : 'binh_thuong';
      nextD.loyalty = clamp(nextD.loyalty + 5, 0, 100);
      msg = `Chi 35 linh thạch chữa trị cho ${d.name}.`;
    } else {
      return { save, message: 'Cần 1 Hồi Xuân Đan hoặc 35 linh thạch.', ok: false };
    }
  }

  player = {
    ...player,
    disciples: player.disciples.map((item, i) => (i === idx ? nextD : item)),
    discipleLogs: [{ day: save.world.day, text: msg }, ...(player.discipleLogs ?? [])].slice(0, 40),
  };
  return {
    save: { ...save, player, logs: pushLog(save.logs, save.world.day, 'tong_mon', msg) },
    message: msg,
    ok: true,
  };
}

export function dismissDisciple(
  save: GameSaveData,
  uid: string
): { save: GameSaveData; message: string; ok: boolean } {
  const hydrated = ensureLivingWorldState(save);
  const d = hydrated.player.disciples.find((x) => x.uid === uid);
  if (!d) return { save, message: 'Không tìm thấy đệ tử.', ok: false };
  const msg = `Đã trục xuất đệ tử ${d.name} khỏi môn hạ.`;
  const player: PlayerState = {
    ...hydrated.player,
    disciples: hydrated.player.disciples.filter((x) => x.uid !== uid),
    discipleLogs: [{ day: hydrated.world.day, text: msg }, ...(hydrated.player.discipleLogs ?? [])].slice(0, 40),
  };
  return {
    save: {
      ...hydrated,
      player,
      world: syncPlayerFactionIntoWorld(player, hydrated.world, { manpowerDelta: -3 }),
      logs: pushLog(hydrated.logs, hydrated.world.day, 'tong_mon', msg),
    },
    message: msg,
    ok: true,
  };
}

export function tickDisciples(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  days: number
): { player: PlayerState; logs: LogEntry[] } {
  if (player.disciples.length === 0 || days <= 0) return { player, logs };
  let nextPlayer = { ...player };
  let nextLogs = logs;
  const dLogs = [...(player.discipleLogs ?? [])];
  const survivors: Disciple[] = [];

  for (const raw of player.disciples) {
    const d: Disciple = {
      ...raw,
      age: raw.age + days / 360,
      relation: raw.relation ?? 25,
      activeTaskProgress: raw.activeTaskProgress ?? 0,
      activeTaskDuration: Math.max(1, raw.activeTaskDuration ?? getDiscipleTaskMeta(raw.task).durationDays),
      status: raw.status ?? 'binh_thuong',
      injuryDays: Math.max(0, raw.injuryDays ?? 0),
    };

    const curInjuryDays = d.injuryDays ?? 0;
    if (curInjuryDays > 0) {
      const nextInjuryDays = Math.max(0, curInjuryDays - days);
      d.injuryDays = nextInjuryDays;
      if (nextInjuryDays === 0 && d.status === 'bi_thuong') {
        d.status = d.loyalty < 30 ? 'bat_man' : 'binh_thuong';
      }
    }

    // Check lifespan
    if (d.age >= d.lifespan) {
      const text = `Đệ tử ${d.name} thọ nguyên cạn kiệt, tọa hóa trong tĩnh thất.`;
      dLogs.unshift({ day: world.day, text });
      nextLogs = pushLog(nextLogs, world.day, 'tong_mon', text);
      continue;
    }

    // Progress task cycle only when not severely injured
    if (d.status !== 'bi_thuong') {
      d.activeTaskProgress = (d.activeTaskProgress ?? 0) + days;
      const meta = getDiscipleTaskMeta(d.task);
      const duration = Math.max(1, d.activeTaskDuration ?? meta.durationDays);
      let cycles = 0;

      while (d.activeTaskProgress >= duration && cycles < 100) {
        cycles += 1;
        d.activeTaskProgress -= duration;
        const successRate = clamp(
          meta.baseSuccessPct + d.realmIndex * 4 + (d.loyalty >= 75 ? 6 : -6),
          25,
          96
        );
        const succeeded = Math.random() * 100 < successRate;

        if (succeeded) {
          if (d.task === 'tu_luyen') {
            if (d.realmIndex >= 9 && d.stage >= 9) {
              d.loyalty = clamp(d.loyalty + 2, 0, 100);
              dLogs.unshift({ day: world.day, text: `${d.name} tu vi đã đạt đỉnh phong Đăng Tiên tầng 9, củng cố đạo tâm.` });
            } else if (d.stage < 9) {
              d.stage += 1;
              d.loyalty = clamp(d.loyalty + 2, 0, 100);
              dLogs.unshift({ day: world.day, text: `${d.name} bế quan tinh tiến tới ${REALMS[d.realmIndex].shortName} tầng ${d.stage}.` });
            } else {
              d.stage = 1;
              d.realmIndex = Math.min(9, d.realmIndex + 1);
              d.lifespan += 50;
              d.loyalty = clamp(d.loyalty + 2, 0, 100);
              dLogs.unshift({ day: world.day, text: `${d.name} đột phá đại cảnh giới lên ${REALMS[d.realmIndex].shortName} tầng ${d.stage}!` });
            }
          } else if (d.task === 'thu_thap') {
            const qty = 1 + Math.floor(Math.random() * 2);
            const herb = Math.random() < 0.7 ? 'linh_cuc_thao' : 'thanh_tam_thao';
            nextPlayer = addItemToInventory(
              nextPlayer,
              herb,
              qty,
              {
                sourceType: 'disciple',
                sourceLabel: `Đệ tử ${d.name} thu thập`,
                day: world.day,
              },
              {
                sourceType: 'disciple_task',
                sourceId: d.uid,
                worldDay: world.day,
                generationReason: `disciple_thu_thap:${d.uid}`,
                domains: ['common', 'items'],
              },
              'disciple_task'
            );
            const stones = 10 + d.realmIndex * 8;
            nextPlayer.spiritStones += stones;
            dLogs.unshift({ day: world.day, text: `${d.name} thu thập thành công ${qty} ${ITEMS.find((i) => i.id === herb)?.name ?? herb} và ${stones} linh thạch.` });
          } else if (d.task === 'luyen_dan') {
            // Require & consume real herbs — never spawn free pills
            if (getItemQty(nextPlayer, 'linh_cuc_thao') >= 1) {
              nextPlayer = removeItemFromInventory(nextPlayer, 'linh_cuc_thao', 1);
              nextPlayer = addItemToInventory(
                nextPlayer,
                'hoi_xuan_dan',
                1,
                {
                  sourceType: 'disciple',
                  sourceLabel: `Đệ tử ${d.name} luyện đan`,
                  detail: 'Từ Linh Cúc Thảo',
                  day: world.day,
                },
                {
                  sourceType: 'disciple_task',
                  sourceId: d.uid,
                  worldDay: world.day,
                  generationReason: `disciple_luyen_dan:${d.uid}`,
                  domains: ['common', 'items'],
                },
                'disciple_task'
              );
              nextPlayer.professionExp = {
                ...nextPlayer.professionExp,
                luyen_dan: nextPlayer.professionExp.luyen_dan + 12,
              };
              dLogs.unshift({ day: world.day, text: `${d.name} tiêu hao 1 Linh Cúc Thảo, luyện thành 1 Hồi Xuân Đan.` });
            } else if (getItemQty(nextPlayer, 'thanh_tam_thao') >= 1) {
              nextPlayer = removeItemFromInventory(nextPlayer, 'thanh_tam_thao', 1);
              nextPlayer = addItemToInventory(
                nextPlayer,
                'tu_khi_dan',
                1,
                {
                  sourceType: 'disciple',
                  sourceLabel: `Đệ tử ${d.name} luyện đan`,
                  detail: 'Từ Thanh Tâm Thảo',
                  day: world.day,
                },
                {
                  sourceType: 'disciple_task',
                  sourceId: d.uid,
                  worldDay: world.day,
                  generationReason: `disciple_luyen_dan:${d.uid}`,
                  domains: ['common', 'items'],
                },
                'disciple_task'
              );
              nextPlayer.professionExp = {
                ...nextPlayer.professionExp,
                luyen_dan: nextPlayer.professionExp.luyen_dan + 12,
              };
              dLogs.unshift({ day: world.day, text: `${d.name} tiêu hao 1 Thanh Tâm Thảo, luyện thành 1 Tụ Khí Đan.` });
            } else {
              dLogs.unshift({ day: world.day, text: `${d.name} thiếu linh thảo (Linh Cúc Thảo / Thanh Tâm Thảo), tạm ngưng luyện đan.` });
              break;
            }
          } else if (d.task === 'luyen_khi') {
            // Require & consume real crafting material — never spawn free items
            if (getItemQty(nextPlayer, 'tinh_thiet') >= 1) {
              nextPlayer = removeItemFromInventory(nextPlayer, 'tinh_thiet', 1);
              const out = Math.random() < 0.5 ? 'hoa_dan_phu' : 'kim_cang_phu';
              nextPlayer = addItemToInventory(
                nextPlayer,
                out,
                1,
                {
                  sourceType: 'disciple',
                  sourceLabel: `Đệ tử ${d.name} luyện chế`,
                  detail: 'Từ Huyền Tinh Thiết',
                  day: world.day,
                },
                {
                  sourceType: 'disciple_task',
                  sourceId: d.uid,
                  worldDay: world.day,
                  generationReason: `disciple_luyen_khi:${d.uid}`,
                  domains: ['common', 'items'],
                },
                'disciple_task'
              );
              nextPlayer.professionExp = {
                ...nextPlayer.professionExp,
                luyen_khi: nextPlayer.professionExp.luyen_khi + 12,
              };
              dLogs.unshift({ day: world.day, text: `${d.name} dùng 1 Huyền Tinh Thiết rèn thành 1 ${ITEMS.find((i) => i.id === out)?.name ?? out}.` });
            } else if (getItemQty(nextPlayer, 'phu_chi') >= 1) {
              nextPlayer = removeItemFromInventory(nextPlayer, 'phu_chi', 1);
              const out = Math.random() < 0.5 ? 'don_phu' : 'hoa_dan_phu';
              nextPlayer = addItemToInventory(
                nextPlayer,
                out,
                1,
                {
                  sourceType: 'disciple',
                  sourceLabel: `Đệ tử ${d.name} vẽ phù`,
                  detail: 'Từ Phù Chỉ',
                  day: world.day,
                },
                {
                  sourceType: 'disciple_task',
                  sourceId: d.uid,
                  worldDay: world.day,
                  generationReason: `disciple_ve_phu:${d.uid}`,
                  domains: ['common', 'items'],
                },
                'disciple_task'
              );
              nextPlayer.professionExp = {
                ...nextPlayer.professionExp,
                luyen_khi: nextPlayer.professionExp.luyen_khi + 12,
              };
              dLogs.unshift({ day: world.day, text: `${d.name} dùng 1 Phù Chỉ chế thành 1 ${ITEMS.find((i) => i.id === out)?.name ?? out}.` });
            } else {
              dLogs.unshift({ day: world.day, text: `${d.name} thiếu nguyên liệu (Huyền Tinh Thiết / Phù Chỉ), tạm ngưng rèn tạo.` });
              break;
            }
          } else if (d.task === 'tuan_tra') {
            const repGain = 8 + d.realmIndex * 4;
            const stones = 16 + d.realmIndex * 10;
            nextPlayer.factionReputation += repGain;
            nextPlayer.reputation += Math.floor(repGain * 0.5);
            nextPlayer.spiritStones += stones;
            dLogs.unshift({ day: world.day, text: `${d.name} tuần tra lập công: +${repGain} danh vọng thế lực, +${stones} linh thạch.` });
          } else if (d.task === 'tham_hiem') {
            const stones = 45 + d.realmIndex * 30;
            nextPlayer.spiritStones += stones;
            const rollDrop = Math.random();
            const drop = rollDrop < 0.35 ? 'yeu_dan_1' : rollDrop < 0.7 ? 'xich_linh_chi' : rollDrop < 0.88 ? 'hat_thanh_tam' : 'tran_ky_co_ban';
            nextPlayer = addItemToInventory(
              nextPlayer,
              drop,
              1,
              {
                sourceType: 'disciple',
                sourceLabel: `Đệ tử ${d.name} thám hiểm`,
                day: world.day,
              },
              {
                sourceType: 'disciple_task',
                sourceId: d.uid,
                worldDay: world.day,
                generationReason: `disciple_tham_hiem:${d.uid}`,
                domains: ['common', 'items'],
              },
              'disciple_task'
            );
            dLogs.unshift({ day: world.day, text: `${d.name} thám hiểm trở về, dâng nộp ${ITEMS.find((i) => i.id === drop)?.name ?? drop} và ${stones} linh thạch!` });
          } else if (d.task === 'ho_dong_phu') {
            const stones = 12 + d.realmIndex * 6;
            nextPlayer.spiritStones += stones;
            if (nextPlayer.cave && nextPlayer.cave.status !== 'none') {
              const boostedPlots = nextPlayer.cave.gardenPlots.map((pl) =>
                pl.seedItemId && !pl.ready ? { ...pl, qualityScore: clamp(pl.qualityScore + 4, 0, 100) } : pl
              );
              nextPlayer = {
                ...nextPlayer,
                cave: {
                  ...nextPlayer.cave,
                  safety: clamp(nextPlayer.cave.safety + 2, 0, 100),
                  gardenPlots: boostedPlots,
                },
              };
            }
            const herb = Math.random() < 0.65 ? 'linh_cuc_thao' : 'hat_linh_cuc';
            nextPlayer = addItemToInventory(
              nextPlayer,
              herb,
              1,
              {
                sourceType: 'disciple',
                sourceLabel: `Đệ tử ${d.name} hộ động phủ`,
                day: world.day,
              },
              {
                sourceType: 'disciple_task',
                sourceId: d.uid,
                worldDay: world.day,
                generationReason: `disciple_ho_dong_phu:${d.uid}`,
                domains: ['common', 'items'],
              },
              'disciple_task'
            );
            dLogs.unshift({
              day: world.day,
              text: `${d.name} chăm sóc động phủ & dược viên: +1 ${ITEMS.find((i) => i.id === herb)?.name ?? herb}, +${stones} linh thạch.`,
            });
          }
        } else {
          // Failed cycle
          d.loyalty = clamp(d.loyalty - 5, 0, 100);
          if (Math.random() * 100 < meta.injuryRiskPct) {
            d.status = 'bi_thuong';
            d.injuryDays = 10 + Math.floor(Math.random() * 10);
            const text = `${d.name} thất bại khi ${meta.label.toLowerCase()} và bị thương (${d.injuryDays} ngày tĩnh dưỡng).`;
            dLogs.unshift({ day: world.day, text });
            nextLogs = pushLog(nextLogs, world.day, 'tong_mon', text);
            break;
          } else {
            dLogs.unshift({ day: world.day, text: `${d.name} thực hiện ${meta.label.toLowerCase()} chưa đạt kết quả như ý (-5 trung thành).` });
            if (d.loyalty <= 10) break;
          }
        }
      }
    }

    // Discontent / departure risk scaled per actual day elapsed
    if (d.loyalty < 30) {
      if (d.status !== 'bi_thuong') d.status = 'bat_man';
      if (d.loyalty <= 10 && runDailyProbability(days, 0.03) > 0) {
        const text = `Đệ tử ${d.name} vì bất mãn lâu ngày đã âm thầm rời bỏ môn hạ!`;
        dLogs.unshift({ day: world.day, text });
        nextLogs = pushLog(nextLogs, world.day, 'tong_mon', text);
        continue;
      }
    }

    survivors.push(d);
  }

  return {
    player: {
      ...nextPlayer,
      disciples: survivors,
      discipleLogs: dLogs.slice(0, 40),
    },
    logs: nextLogs,
  };
}

// ---------------------------------------------------------------------------
// 6. FACTIONS & DIPLOMACY (THẾ LỰC)
// ---------------------------------------------------------------------------

export function interactWithFaction(
  save: GameSaveData,
  factionId: string,
  action: 'donate' | 'befriend' | 'provoke' | 'ally' | 'break_ally'
): { save: GameSaveData; message: string; ok: boolean; daysSpent?: number } {
  const hydrated = ensureLivingWorldState(save);
  const factions = { ...(hydrated.world.factions ?? {}) };
  const target = factions[factionId];
  if (!target || target.isPlayerFaction) {
    return { save, message: 'Không tìm thấy thế lực hợp lệ.', ok: false };
  }
  if (target.destroyed) {
    return { save, message: `${target.name} đã diệt vong, không thể ngoại giao hay giao dịch.`, ok: false };
  }

  let player = hydrated.player;
  let world = hydrated.world;
  let logs = hydrated.logs;
  const relations = { ...(player.factionRelations ?? {}) };
  const curRel = relations[factionId] ?? 0;
  let msg = '';
  let daysSpent = 0;

  if (action === 'donate') {
    const cost = 100;
    if (player.spiritStones < cost) {
      return { save, message: `Cần ${cost} linh thạch để quyên góp cho ${target.name}.`, ok: false };
    }
    player = { ...player, spiritStones: player.spiritStones - cost };
    factions[factionId] = recomputeFactionPower({
      ...target,
      resources: target.resources + cost,
      reputation: target.reputation + 15,
    });
    relations[factionId] = clamp(curRel + 16, -100, 100);
    player = { ...player, factionRelations: relations };
    if (player.sectId === factionId) {
      player = { ...player, sectContrib: player.sectContrib + 35 };
    }
    world = { ...world, factions };
    if (target.alignment === 'Chính đạo') {
      const k = recordKarma(player, world, logs, 6, `Hỗ trợ ${target.name}`, factionId);
      player = k.player;
      world = k.world;
      logs = k.logs;
    } else if (target.alignment === 'Ma đạo') {
      const k = recordKarma(player, world, logs, -6, `Tài trợ ${target.name}`, factionId);
      player = k.player;
      world = k.world;
      logs = k.logs;
    }
    const netRelDelta = ((player.factionRelations ?? {})[factionId] ?? 0) - curRel;
    const sign = netRelDelta >= 0 ? `+${netRelDelta}` : `${netRelDelta}`;
    msg = `Quyên góp 100 linh thạch cho ${target.name}: quan hệ ${sign} (gồm cả tác động nhân quả).`;
  } else if (action === 'befriend') {
    const effSense = computeEffectiveStatsInternal(player, world).spiritSense;
    const bias = getKarmaRelationBiasForAlignment(player.karma, target.alignment);
    const delta = 8 + Math.floor(effSense / 45) + bias;
    relations[factionId] = clamp(curRel + delta, -100, 100);
    player = { ...player, factionRelations: relations };
    daysSpent = 3;
    msg = `Giao hảo với ${target.name} trong 3 ngày: quan hệ ${delta >= 0 ? '+' : ''}${delta}.`;
  } else if (action === 'provoke') {
    relations[factionId] = clamp(curRel - 25, -100, 100);
    player = { ...player, factionRelations: relations };
    if (factions.player_faction) {
      factions[factionId] = {
        ...target,
        diplomacy: { ...target.diplomacy, player_faction: 'hostile' },
      };
      factions.player_faction = {
        ...factions.player_faction,
        diplomacy: { ...factions.player_faction.diplomacy, [factionId]: 'hostile' },
      };
    }
    world = { ...world, worldTension: clamp(world.worldTension + 8, 0, 100) };
    daysSpent = 1;
    msg = `Khiêu khích ${target.name}! Quan hệ -25, căng thẳng thế giới tăng lên.`;
  } else if (action === 'ally') {
    if (!player.factionName || !factions.player_faction) {
      return { save, message: 'Bạn cần khai lập thế lực riêng trước khi kết minh.', ok: false };
    }
    if (factions.player_faction.diplomacy[factionId] === 'ally') {
      return { save, message: `${player.factionName} và ${target.name} đã là đồng minh.`, ok: false };
    }
    if (curRel < 45) {
      return { save, message: `Cần quan hệ đạt ít nhất +45 với ${target.name} để kết minh (hiện tại ${curRel}).`, ok: false };
    }
    factions[factionId] = {
      ...target,
      diplomacy: { ...target.diplomacy, player_faction: 'ally' },
    };
    factions.player_faction = {
      ...factions.player_faction,
      diplomacy: { ...factions.player_faction.diplomacy, [factionId]: 'ally' },
    };
    msg = `${player.factionName} và ${target.name} chính thức kết thành đồng minh!`;
  } else if (action === 'break_ally') {
    if (!player.factionName || !factions.player_faction) {
      return { save, message: 'Bạn chưa khai lập thế lực riêng.', ok: false };
    }
    if (factions.player_faction.diplomacy[factionId] !== 'ally') {
      return { save, message: `Hiện chưa kết minh với ${target.name}.`, ok: false };
    }
    factions[factionId] = {
      ...target,
      diplomacy: { ...target.diplomacy, player_faction: 'neutral' },
    };
    factions.player_faction = {
      ...factions.player_faction,
      diplomacy: { ...factions.player_faction.diplomacy, [factionId]: 'neutral' },
    };
    relations[factionId] = clamp(curRel - 30, -100, 100);
    player = { ...player, factionRelations: relations };
    world = { ...world, factions };
    const k = recordKarma(player, world, logs, -5, `Hủy liên minh với ${target.name}`, factionId);
    player = k.player;
    world = k.world;
    logs = k.logs;
    msg = `Đã chính thức hủy liên minh với ${target.name} (quan hệ giảm mạnh).`;
  }

  world = syncPlayerFactionIntoWorld(player, { ...world, factions });
  logs = pushLog(logs, world.day, 'tong_mon', msg);
  return { save: { ...hydrated, player, world, logs }, message: msg, ok: true, daysSpent: daysSpent > 0 ? daysSpent : undefined };
}

export function upgradePlayerFaction(
  save: GameSaveData
): { save: GameSaveData; message: string; ok: boolean } {
  const hydrated = ensureLivingWorldState(save);
  const player = hydrated.player;
  if (!player.factionName) {
    return { save, message: 'Bạn chưa khai lập thế lực.', ok: false };
  }
  if (player.factionLevel >= 5) {
    return { save, message: 'Thế lực đã đạt cấp tối đa (Cấp 5).', ok: false };
  }
  const reqStones = 350 * player.factionLevel;
  const reqRep = 120 * player.factionLevel;
  if (player.spiritStones < reqStones) {
    return { save, message: `Cần ${reqStones} linh thạch để nâng cấp thế lực.`, ok: false };
  }
  if (player.factionReputation < reqRep) {
    return { save, message: `Cần ${reqRep} danh vọng thế lực để nâng cấp.`, ok: false };
  }
  const nextPlayer: PlayerState = {
    ...player,
    spiritStones: player.spiritStones - reqStones,
    factionLevel: player.factionLevel + 1,
    reputation: player.reputation + 80,
  };
  const nextWorld = syncPlayerFactionIntoWorld(nextPlayer, hydrated.world, { manpowerDelta: 6 });
  const msg = `${player.factionName} thăng cấp lên Cấp ${nextPlayer.factionLevel}! Uy danh vang khắp Đông Vực.`;
  return {
    save: {
      ...hydrated,
      player: nextPlayer,
      world: nextWorld,
      logs: pushLog(hydrated.logs, nextWorld.day, 'tong_mon', msg),
    },
    message: msg,
    ok: true,
  };
}

// ---------------------------------------------------------------------------
// 7. AUCTION HOUSE (ĐẤU GIÁ HỘI)
// ---------------------------------------------------------------------------


export function declareFactionWar(
  save: GameSaveData,
  attackerId: string,
  defenderId: string,
  cause: string
): { save: GameSaveData; message: string; ok: boolean } {
  const hydrated = ensureLivingWorldState(save);
  const factions = { ...(hydrated.world.factions ?? {}) };
  const attacker = factions[attackerId];
  const defender = factions[defenderId];
  if (!attacker || !defender || attackerId === defenderId) {
    return { save: hydrated, message: 'Cặp thế lực khai chiến không hợp lệ.', ok: false };
  }
  if (attacker.destroyed || defender.destroyed) {
    return { save: hydrated, message: 'Không thể khai chiến với thế lực đã diệt vong.', ok: false };
  }
  if (attacker.diplomacy[defenderId] === 'ally' || defender.diplomacy[attackerId] === 'ally') {
    return {
      save: hydrated,
      message: `Không thể tuyên chiến khi đang là đồng minh với ${defender.name}. Hãy hủy liên minh trước.`,
      ok: false,
    };
  }
  const wars = hydrated.world.wars ?? [];
  const exists = wars.some(
    (w) =>
      (w.status === 'preparing' || w.status === 'active') &&
      ((w.attackerId === attackerId && w.defenderId === defenderId) ||
        (w.attackerId === defenderId && w.defenderId === attackerId))
  );
  if (exists) {
    return { save: hydrated, message: 'Hai thế lực này đang trong tình trạng chiến tranh.', ok: false };
  }
  const targetLocationId = defender.territories[0] ?? 'u_minh_lam';
  const war: FactionWarState = {
    id: makeUid('war'),
    attackerId,
    defenderId,
    cause,
    targetLocationId,
    status: 'preparing',
    startDay: hydrated.world.day,
    warScore: 0,
    attackerCasualties: 0,
    defenderCasualties: 0,
  };
  factions[attackerId] = { ...attacker, diplomacy: { ...attacker.diplomacy, [defenderId]: 'hostile' } };
  factions[defenderId] = { ...defender, diplomacy: { ...defender.diplomacy, [attackerId]: 'hostile' } };
  const msg = `Bùng nổ xung đột! ${attacker.name} tuyên chiến với ${defender.name} vì "${cause}".`;
  return {
    save: {
      ...hydrated,
      world: {
        ...hydrated.world,
        factions,
        wars: [war, ...wars].slice(0, 20),
        sectWarActive: true,
        worldTension: clamp(hydrated.world.worldTension + 16, 0, 100),
        lastWarDay: hydrated.world.day,
      },
      logs: pushLog(hydrated.logs, hydrated.world.day, 'chien_tranh', msg),
    },
    message: msg,
    ok: true,
  };
}

export const WAR_MEDIATE_COST = 100;
export const WAR_MEDIATE_COOLDOWN_DAYS = 15;

export function participateInWar(
  save: GameSaveData,
  warId: string,
  sideFactionId: string,
  mode: 'skirmish' | 'supply' | 'mediate',
  effectiveStats?: PlayerState['stats']
): { save: GameSaveData; message: string; ok: boolean; daysSpent?: number } {
  const hydrated = ensureLivingWorldState(save);
  const wars = [...(hydrated.world.wars ?? [])];
  const warIdx = wars.findIndex((w) => w.id === warId);
  if (warIdx < 0) return { save: hydrated, message: 'Không tìm thấy cuộc chiến này.', ok: false };
  const war = { ...wars[warIdx] };
  if (war.status === 'ended' || war.status === 'truce') {
    return { save: hydrated, message: 'Cuộc chiến này đã khép lại.', ok: false };
  }
  if (war.status !== 'active') {
    return {
      save: hydrated,
      message: 'Chiến tranh đang trong giai đoạn dàn trận, chưa thể giao tranh, chi viện hay hòa giải.',
      ok: false,
    };
  }
  const factions = { ...(hydrated.world.factions ?? {}) };
  const isAttacker = sideFactionId === war.attackerId;
  if (!isAttacker && sideFactionId !== war.defenderId && mode !== 'mediate') {
    return { save: hydrated, message: 'Phe tham gia không hợp lệ.', ok: false };
  }

  let player = hydrated.player;
  let world = hydrated.world;
  let logs = hydrated.logs;
  const eff = effectiveStats ?? computeEffectiveStatsInternal(player, world);
  let msg = '';
  let daysSpent = 0;

  if (mode === 'supply') {
    const enemyOfPlayerFaction =
      player.factionName &&
      ((war.attackerId === 'player_faction' && sideFactionId === war.defenderId) ||
        (war.defenderId === 'player_faction' && sideFactionId === war.attackerId));
    if (enemyOfPlayerFaction) {
      return { save: hydrated, message: 'Không thể chi viện cho phe đang giao chiến trực tiếp với thế lực của ngươi.', ok: false };
    }
    const relWithSide = (player.factionRelations ?? {})[sideFactionId] ?? 0;
    if (sideFactionId !== 'player_faction' && relWithSide <= -50) {
      return { save: hydrated, message: 'Quan hệ quá thù địch, đối phương từ chối nhận chi viện từ ngươi.', ok: false };
    }
    if (player.spiritStones < 80) {
      return { save: hydrated, message: 'Cần 80 linh thạch để chi viện quân lương.', ok: false };
    }
    player = { ...player, spiritStones: player.spiritStones - 80, reputation: player.reputation + 18 };
    const fac = factions[sideFactionId];
    if (fac) {
      factions[sideFactionId] = recomputeFactionPower({ ...fac, resources: fac.resources + 80 });
    }
    war.warScore = clamp(war.warScore + (isAttacker ? 14 : -14), -100, 100);
    const relations = { ...(player.factionRelations ?? {}) };
    if (sideFactionId !== 'player_faction') {
      relations[sideFactionId] = clamp((relations[sideFactionId] ?? 0) + 14, -100, 100);
      player = { ...player, factionRelations: relations };
    }
    daysSpent = 1;
    msg = `Chi viện 80 linh thạch cho ${fac?.name ?? sideFactionId}: chuyển biến cục diện (+14 thế chiến).`;
  } else if (mode === 'skirmish') {
    const enemyFac = factions[isAttacker ? war.defenderId : war.attackerId];
    const powerScore = eff.atk * 2 + eff.def + player.realmIndex * 90;
    const foeScore = (enemyFac?.power ?? 800) * 0.25 + 160;
    const win = powerScore * (0.8 + Math.random() * 0.45) >= foeScore;
    daysSpent = 4;
    if (win) {
      const rewardStones = 60 + player.realmIndex * 40;
      player = { ...player, spiritStones: player.spiritStones + rewardStones, reputation: player.reputation + 28, wins: player.wins + 1 };
      if (player.sectId === sideFactionId) {
        player = { ...player, sectContrib: player.sectContrib + 60 };
      }
      war.warScore = clamp(war.warScore + (isAttacker ? 22 : -22), -100, 100);
      if (isAttacker) war.defenderCasualties += 5;
      else war.attackerCasualties += 5;
      msg = `Đại thắng tiền tuyến cho ${factions[sideFactionId]?.name}! +${rewardStones} linh thạch, +28 danh vọng.`;
    } else {
      const dmg = Math.max(20, Math.round(eff.maxHp * 0.28));
      player = clampVitalsInternal({
        ...player,
        injuryLevel: clamp(player.injuryLevel + 1, 0, 3),
        stats: { ...player.stats, hp: Math.max(1, Math.min(eff.maxHp, player.stats.hp) - dmg) },
      }, world);
      war.warScore = clamp(war.warScore + (isAttacker ? -8 : 8), -100, 100);
      msg = `Giao chiến bất lợi, bạn buộc phải rút lui (-${dmg} Sinh mệnh, trọng thương tăng).`;
    }
    if (sideFactionId !== 'player_faction') {
      const relations = { ...(player.factionRelations ?? {}) };
      relations[sideFactionId] = clamp((relations[sideFactionId] ?? 0) + (win ? 18 : 6), -100, 100);
      player = { ...player, factionRelations: relations };
    }
  } else if (mode === 'mediate') {
    if (player.reputation < 120 && eff.spiritSense < 60) {
      return { save: hydrated, message: 'Cần danh vọng >= 120 hoặc Thần thức hiệu lực >= 60 để đứng ra hòa giải hai tông.', ok: false };
    }
    if (war.lastMediateDay !== undefined && world.day - war.lastMediateDay < WAR_MEDIATE_COOLDOWN_DAYS) {
      const remain = WAR_MEDIATE_COOLDOWN_DAYS - (world.day - war.lastMediateDay);
      return { save: hydrated, message: `Vừa điều đình gần đây, cần chờ ${remain} ngày mới có thể hòa giải lại.`, ok: false };
    }
    if (player.spiritStones < WAR_MEDIATE_COST) {
      return { save: hydrated, message: `Cần ${WAR_MEDIATE_COST} linh thạch làm lễ vật điều đình hai phe.`, ok: false };
    }
    player = { ...player, spiritStones: player.spiritStones - WAR_MEDIATE_COST };
    war.lastMediateDay = world.day;
    daysSpent = 3;

    const successChance = clamp(
      35 + Math.floor(player.reputation / 10) + Math.floor(eff.spiritSense / 8) - Math.floor(world.worldTension / 4),
      25,
      85
    );
    const succeeded = Math.random() * 100 < successChance;

    if (succeeded) {
      war.status = 'truce';
      war.endDay = world.day;
      war.summary = `Hòa giải thành công nhờ uy tín của ${player.name} (tỷ lệ ${successChance}%).`;
      const atkFac = factions[war.attackerId];
      const defFac = factions[war.defenderId];
      if (atkFac) {
        factions[war.attackerId] = { ...atkFac, diplomacy: { ...atkFac.diplomacy, [war.defenderId]: 'neutral' } };
      }
      if (defFac) {
        factions[war.defenderId] = { ...defFac, diplomacy: { ...defFac.diplomacy, [war.attackerId]: 'neutral' } };
      }
      const relations = { ...(player.factionRelations ?? {}) };
      if (war.attackerId !== 'player_faction') relations[war.attackerId] = clamp((relations[war.attackerId] ?? 0) + 8, -100, 100);
      if (war.defenderId !== 'player_faction') relations[war.defenderId] = clamp((relations[war.defenderId] ?? 0) + 8, -100, 100);
      player = { ...player, factionRelations: relations };
      world = { ...world, factions, worldTension: clamp(world.worldTension - 10, 0, 100) };
      const k = recordKarma(
        player,
        world,
        logs,
        10,
        `Hòa giải chiến tranh ${atkFac?.name ?? ''} - ${defFac?.name ?? ''}`
      );
      player = { ...k.player, reputation: k.player.reputation + 25 };
      world = k.world;
      logs = k.logs;
      msg = `Điều đình thành công (tỷ lệ ${successChance}%)! Hai thế lực đình chiến, khôi phục ngoại giao trung lập. Danh vọng +25, Nhân quả +10.`;
    } else {
      msg = `Điều đình chưa thành công (tỷ lệ ${successChance}%), mất ${WAR_MEDIATE_COST} LT lễ vật. Có thể thử lại sau ${WAR_MEDIATE_COOLDOWN_DAYS} ngày.`;
    }
  }

  wars[warIdx] = war;
  const activeCount = wars.filter((w) => w.status === 'preparing' || w.status === 'active').length;
  world = {
    ...world,
    factions,
    wars,
    sectWarActive: activeCount > 0,
  };
  logs = pushLog(logs, world.day, 'chien_tranh', msg);
  return { save: { ...hydrated, player, world, logs }, message: msg, ok: true, daysSpent: daysSpent > 0 ? daysSpent : undefined };
}

export function tickFactionWars(
  world: WorldState,
  logs: LogEntry[],
  days: number
): { world: WorldState; logs: LogEntry[] } {
  const wars = [...(world.wars ?? [])];
  if (wars.length === 0 || days <= 0) return { world, logs };
  let workingWorld: WorldState = {
    ...world,
    factions: { ...(world.factions ?? {}) },
    wars,
  };
  let nextLogs = logs;

  for (let i = 0; i < wars.length; i += 1) {
    const w = { ...wars[i] };
    if (w.status === 'ended' || w.status === 'truce') continue;
    const factions = workingWorld.factions!;
    const atk = factions[w.attackerId];
    const def = factions[w.defenderId];
    if (!atk || !def || atk.destroyed || def.destroyed) {
      w.status = 'ended';
      w.endDay = workingWorld.day;
      w.summary = w.summary || 'Một bên tham chiến đã diệt vong, chiến tranh chấm dứt.';
      wars[i] = w;
      continue;
    }

    const prepEndDay = w.startDay + 10;
    const prevDay = workingWorld.day - days;
    let activeDays = 0;

    if (w.status === 'preparing') {
      if (workingWorld.day >= prepEndDay) {
        w.status = 'active';
        nextLogs = pushLog(nextLogs, workingWorld.day, 'chien_tranh', `Chiến tranh giữa ${atk.name} và ${def.name} chính thức bùng nổ!`);
        activeDays = Math.min(days, Math.max(0, workingWorld.day - prepEndDay));
      }
    } else if (w.status === 'active') {
      activeDays = Math.min(days, Math.max(0, workingWorld.day - Math.max(prevDay, prepEndDay)));
    }

    if (w.status === 'active' && activeDays > 0) {
      // Step active days chronologically so 10x1d === 1x10d identically with seeded PRNG
      for (let d = 0; d < activeDays; d += 1) {
        const curAtk = factions[w.attackerId];
        const curDef = factions[w.defenderId];
        if (!curAtk || !curDef || curAtk.destroyed || curDef.destroyed) break;

        const atkEffPower = curAtk.power * (curAtk.resources <= 0 ? 0.65 : 1) + Math.min(curAtk.manpower * 6, 400);
        const defEffPower = curDef.power * (curDef.resources <= 0 ? 0.65 : 1) + Math.min(curDef.manpower * 6, 400);
        const powerDelta = atkEffPower - defEffPower;

        const rand = workingWorld.simRngState !== undefined ? nextWorldRandom(workingWorld) : Math.random();
        const noise = (rand - 0.5) * 1.4;
        const dailyScoreRate = clamp(powerDelta / 240, -1.8, 1.8) + noise;
        const rawScore = (w.scoreCarry ?? 0) + dailyScoreRate;
        const stepSwing = Math.trunc(rawScore);
        w.scoreCarry = Number((rawScore - stepSwing).toFixed(4));
        w.warScore = clamp(w.warScore + stepSwing, -100, 100);

        const prevActiveIdx = Math.max(0, Math.max(prevDay, prepEndDay) - prepEndDay) + d;
        const currActiveIdx = prevActiveIdx + 1;
        const atkCasRate = 0.25 + (powerDelta < 0 ? 0.12 : 0);
        const defCasRate = 0.25 + (powerDelta >= 0 ? 0.12 : 0);
        const casA = Math.max(0, Math.floor(currActiveIdx * atkCasRate) - Math.floor(prevActiveIdx * atkCasRate));
        const casD = Math.max(0, Math.floor(currActiveIdx * defCasRate) - Math.floor(prevActiveIdx * defCasRate));
        w.casualtyCarry = Number((currActiveIdx * 0.25 - Math.floor(currActiveIdx * 0.25)).toFixed(4));
        w.attackerCasualties += casA;
        w.defenderCasualties += casD;

        const nextAtkMan = Math.max(0, curAtk.manpower - casA);
        const nextDefMan = Math.max(0, curDef.manpower - casD);
        factions[w.attackerId] = recomputeFactionPower({ ...curAtk, manpower: nextAtkMan });
        factions[w.defenderId] = recomputeFactionPower({ ...curDef, manpower: nextDefMan });

        const warCollapsed = nextAtkMan <= 0 || nextDefMan <= 0;
        if (Math.abs(w.warScore) >= 85 || workingWorld.day - w.startDay >= 140 || warCollapsed) {
          const atkWon = warCollapsed ? nextDefMan <= 0 : w.warScore >= 0;
          let winner: FactionState = { ...factions[atkWon ? w.attackerId : w.defenderId] };
          let loser: FactionState = { ...factions[atkWon ? w.defenderId : w.attackerId] };
          w.status = 'ended';
          w.endDay = workingWorld.day;
          w.winnerId = winner.id;

          const locName = LOCATIONS.find((l) => l.id === w.targetLocationId)?.name ?? w.targetLocationId;
          const decisiveCapture =
            atkWon &&
            loser.territories.includes(w.targetLocationId) &&
            (loser.territories.length > 1 || Math.abs(w.warScore) >= 85 || loser.manpower <= 15);

          if (decisiveCapture) {
            loser = { ...loser, territories: loser.territories.filter((t) => t !== w.targetLocationId) };
            if (!winner.territories.includes(w.targetLocationId)) {
              winner = { ...winner, territories: [...winner.territories, w.targetLocationId] };
            }
            w.summary = `${winner.name} thắng lớn và đoạt quyền kiểm soát ${locName}!`;
          } else {
            w.summary = `${winner.name} đẩy lui đối thủ, giữ vững lãnh thổ sau nhiều ngày giao tranh.`;
          }

          const loot = Math.min(loser.resources, 300);
          factions[winner.id] = recomputeFactionPower({
            ...winner,
            resources: winner.resources + loot,
            reputation: winner.reputation + 40,
            peaceCooldownUntilDay: workingWorld.day + 45,
          });
          factions[loser.id] = recomputeFactionPower({
            ...loser,
            resources: Math.max(0, loser.resources - loot),
            peaceCooldownUntilDay: workingWorld.day + 45,
          });

          nextLogs = pushLog(nextLogs, workingWorld.day, 'chien_tranh', `Kết thúc chiến tranh: ${w.summary}`);
          const evtRes = recordWorldEvent(
            { ...workingWorld, factions, wars },
            nextLogs,
            {
              id: `evt_war_end_${w.id}`,
              kind: 'chien_tranh_ket_thuc',
              title: `${winner.name} thắng chiến tranh`,
              summary: w.summary,
              startDay: workingWorld.day,
              locationId: w.targetLocationId,
              status: 'resolved',
              affectedFactionIds: [winner.id, loser.id],
              outcome: w.summary,
            },
            'chien_tranh'
          );
          workingWorld = evtRes.world;
          nextLogs = evtRes.logs;

          // Permanent faction elimination if loser lost all territories or collapsed completely (non-player factions)
          const updatedLoser = workingWorld.factions![loser.id];
          if (
            updatedLoser &&
            !updatedLoser.isPlayerFaction &&
            (updatedLoser.territories.length === 0 || updatedLoser.manpower <= 0)
          ) {
            const destroyRes = destroyFactionPermanently(
              workingWorld,
              nextLogs,
              updatedLoser.id,
              `${updatedLoser.name} thất thủ hoàn toàn trước ${winner.name} tại ${locName} và bị xóa sổ.`,
              winner.id
            );
            workingWorld = destroyRes.world;
            nextLogs = destroyRes.logs;
          }
          break;
        }
      }
    }
    wars[i] = w;
  }

  const activeCount = wars.filter((w) => w.status === 'preparing' || w.status === 'active').length;
  return {
    world: { ...workingWorld, wars, sectWarActive: activeCount > 0 },
    logs: nextLogs,
  };
}

// ---------------------------------------------------------------------------
// 9. LIVING WORLD TICK (DETERMINISTIC STEP-BY-STEP, NO 360-DAY CAP)
// ---------------------------------------------------------------------------

function tickLivingWorldSingleDay(
  worldIn: WorldState,
  playerIn: PlayerState,
  npcsIn: NpcState[],
  logsIn: LogEntry[]
): { world: WorldState; player: PlayerState; npcs: NpcState[]; logs: LogEntry[] } {
  let world = ensureSimRngOnWorld({
    ...worldIn,
    locationResources: { ...(worldIn.locationResources ?? createInitialLocationResources()) },
    locationResourceCarry: { ...(worldIn.locationResourceCarry ?? {}) },
    locationOccupiedUntilDay: { ...(worldIn.locationOccupiedUntilDay ?? {}) },
  });
  let player = playerIn;
  let npcs = npcsIn;
  let logs = logsIn;

  // 1. Recover location resources strictly by resourceRegenDays (paused when beast-occupied)
  const resMap = world.locationResources!;
  const locCarry = world.locationResourceCarry!;
  const occMap = world.locationOccupiedUntilDay!;
  let activeWarLocIds: Set<string> | null = null;
  const warsArr = world.wars;
  if (warsArr && warsArr.length > 0) {
    for (let wi = 0; wi < warsArr.length; wi++) {
      if (warsArr[wi].status === 'active') {
        if (!activeWarLocIds) activeWarLocIds = new Set();
        activeWarLocIds.add(warsArr[wi].targetLocationId);
      }
    }
  }

  for (let li = 0; li < LOCATIONS.length; li++) {
    const loc = LOCATIONS[li];
    const locId = loc.id;
    const cur = resMap[locId] ?? 100;
    const occUntil = occMap[locId] ?? 0;
    const isOccupied = occUntil > 0 && occUntil >= world.day;
    if (isOccupied) {
      locCarry[locId] = 0;
      resMap[locId] = clamp(Number((cur - 1.5).toFixed(2)), 5, 100);
      continue;
    }
    if (cur >= 100) {
      if (locCarry[locId]) locCarry[locId] = 0;
      resMap[locId] = 100;
      continue;
    }
    const regenDays = Math.max(1, loc.resourceRegenDays ?? (4 + loc.dangerLevel * 2));
    const warMult = activeWarLocIds !== null && activeWarLocIds.has(locId) ? 0.5 : 1;
    const dailyRate = (9 / regenDays) * warMult;
    const exact = (locCarry[locId] ?? 0) + dailyRate;
    const gain = Math.floor(exact);
    locCarry[locId] = exact - gain;
    resMap[locId] = clamp(cur + gain, 5, 100);
    if (resMap[locId] >= 100) locCarry[locId] = 0;
  }

  // 2. Smooth seasonal Qi Volatility wave
  const wave = Math.sin(world.day / 65) * 0.16;
  world.qiVolatility = clamp(Number((1 + wave).toFixed(2)), 0.82, 1.32);

  // 3. Autonomous faction economy, attrition, growth & permanent elimination
  const facRes = stepFactionsEconomyDay(world, logs);
  world = facRes.world;
  logs = facRes.logs;

  // 4. Periodic player sect monthly stipend (if sect not destroyed)
  const sectRes = applyPlayerSectMonthlyCycle(player, world, logs);
  player = sectRes.player;
  world = sectRes.world;
  logs = sectRes.logs;

  // 5. Auction House lifecycle (no double settlement; expired uncollected auctions auto-settle safely after 7-day grace)
  if (world.auction && world.auction.status === 'open') {
    const aucRes = advanceAuction(world, player, npcs, logs, 1);
    world = aucRes.world;
    player = aucRes.player;
    npcs = aucRes.npcs;
    logs = aucRes.logs;
  } else if (world.auction && world.auction.status === 'ended' && !world.auction.settled) {
    if (world.day >= world.auction.endDay + 7) {
      const autoSettled = settleAuctionNow({
        version: 5,
        schemaVersion: 5,
        saveId: 'autosave',
        label: 'auto',
        savedAt: '',
        player,
        world,
        npcs,
        quests: [],
        logs,
        gameOverReason: null,
        endingType: null,
      });
      player = autoSettled.save.player;
      world = autoSettled.save.world;
      npcs = autoSettled.save.npcs;
      logs = autoSettled.save.logs;
    }
  } else if (!world.auction || world.auction.status === 'settled') {
    const nextCd = Math.max(0, world.auctionDaysLeft - 1);
    world = { ...world, auctionDaysLeft: nextCd };
    if (nextCd === 0) {
      const auc = generateAuction(world);
      const msg = `Phường Thị mở màn Đấu Giá Hội kỳ ${auc.round} (${auc.lots.length} bảo vật hiếm)!`;
      logs = pushLog(logs, world.day, 'dau_gia', msg);
      world = {
        ...world,
        auction: auc,
        auctionRound: auc.round,
        auctionDaysLeft: 15,
        worldEventsHistory: [
          { day: world.day, title: `Đấu Giá Hội kỳ ${auc.round}`, summary: msg },
          ...(world.worldEventsHistory ?? []),
        ].slice(0, 30),
      };
    }
  }

  // 6. Advance ongoing Sect Wars
  const warRes = tickFactionWars(world, logs, 1);
  world = warRes.world;
  logs = warRes.logs;

  // 7. Rational autonomous war initiation
  const initWarRes = maybeInitiateRationalWarDay(world, logs);
  world = initWarRes.world;
  logs = initWarRes.logs;

  return { world, player, npcs, logs };
}

export function tickLivingWorld(
  world: WorldState,
  player: PlayerState,
  npcs: NpcState[],
  logs: LogEntry[],
  days: number
): { world: WorldState; player: PlayerState; npcs: NpcState[]; logs: LogEntry[] } {
  const safeDays = Math.max(0, Math.floor(days));
  if (safeDays <= 0) return { world, player, npcs, logs };

  if (safeDays === 1) {
    return tickLivingWorldSingleDay(world, player, npcs, logs);
  }

  // Rewind starting day so multi-day direct calls simulate chronologically day by day
  const startDay = world.day - safeDays;
  let curWorld: WorldState = ensureSimRngOnWorld({ ...world, day: Math.max(1, startDay) });
  let curPlayer = player;
  let curNpcs = npcs;
  let curLogs = logs;

  for (let d = 1; d <= safeDays; d += 1) {
    curWorld = { ...curWorld, day: Math.max(1, startDay + d) };
    const step = tickLivingWorldSingleDay(curWorld, curPlayer, curNpcs, curLogs);
    curWorld = step.world;
    curPlayer = step.player;
    curNpcs = step.npcs;
    curLogs = step.logs;
  }

  return { world: { ...curWorld, day: world.day }, player: curPlayer, npcs: curNpcs, logs: curLogs };
}

// Register canonical LivingWorld hydration port for decoupled modules (economy/auction)
registerLivingWorldHydrator(ensureLivingWorldState);
