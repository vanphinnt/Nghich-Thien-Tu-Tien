// ============================================================================
// ECONOMY MODULE – AUCTION HOUSE (Canonical Owner)
// Routes all pool filtering, bids, escrow & settlements through Thiên Đạo Governance.
// Extracted verbatim from src/engine/livingWorld.ts with zero behavior change.
// ============================================================================

import { ALL_ITEMS, ITEM_MAP, ITEMS } from "../../data/gameData";
import { governPlayerItemCommit, governSupplyPoolCandidate } from "../../engine/governance/runtimeHook";
import { governEconomyTransaction } from "../../engine/governance/runtimeHookV12";
import { nextWorldRandom, recordWorldEvent } from "../../engine/worldSimulation";
import type { AuctionLot, AuctionState, FactionState, GameSaveData, LogEntry, NpcState, PlayerState, WorldState } from "../../types/game";
import { p4Log } from "../crafting/primitives";
import { addItemToBag } from "../inventory/operations";
import { recomputeFactionPower } from "../sects/factions";
import { hydrateLivingWorld } from "../sects/hydrationPort";

const pushLog = p4Log;
const addItemToInventory = addItemToBag;
const ensureLivingWorldState = hydrateLivingWorld;

function shuffleArray<T>(arr: T[], randFn: () => number = Math.random): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(randFn() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function refundAuctionBidder(
  lot: AuctionLot,
  player: PlayerState,
  npcs: NpcState[],
  factions: Record<string, FactionState>,
  day: number,
  logs: LogEntry[],
  reasonLabel: string
): { player: PlayerState; npcs: NpcState[]; factions: Record<string, FactionState>; logs: LogEntry[] } {
  const escrow = Math.max(0, Math.floor(lot.escrowedStones ?? 0));
  if (escrow <= 0 || !lot.highestBidderType) {
    return { player, npcs, factions, logs };
  }
  let nextPlayer = player;
  let nextNpcs = npcs;
  let nextFactions = factions;
  let nextLogs = logs;

  if (lot.highestBidderType === 'player' && lot.highestBidderId === 'player') {
    nextPlayer = { ...player, spiritStones: player.spiritStones + escrow };
    const itemName = ITEMS.find((i) => i.id === lot.itemId)?.name ?? lot.itemId;
    nextLogs = pushLog(nextLogs, day, 'dau_gia', `${reasonLabel}: hoàn lại ${escrow} linh thạch cọc cho ${itemName}.`);
  } else if (lot.highestBidderType === 'npc' && lot.highestBidderId) {
    const idx = npcs.findIndex((n) => n.id === lot.highestBidderId);
    if (idx >= 0) {
      nextNpcs = npcs.map((n, i) => (i === idx ? { ...n, spiritStones: n.spiritStones + escrow } : n));
    }
  } else if (lot.highestBidderType === 'faction' && lot.highestBidderId) {
    const fac = factions[lot.highestBidderId];
    if (fac) {
      nextFactions = {
        ...factions,
        [fac.id]: recomputeFactionPower({ ...fac, resources: fac.resources + escrow }),
      };
    }
  }

  return { player: nextPlayer, npcs: nextNpcs, factions: nextFactions, logs: nextLogs };
}

const AUCTION_POOL_IDS = [
  'truc_co_dan',
  'ket_dan_dan',
  'dien_tho_dan',
  'cuu_chuyen_dan',
  'huyen_thiet_dao',
  'tu_loi_kiem',
  'han_ngoc_giap',
  'chu_tuoc_ao',
  'hon_don_chau',
  'sach_chu_tuoc',
  'sach_cuu_tieu',
  'sach_hon_don_quyet',
  'sach_tx_dia_kim_1',
  'sach_tx_dia_thuy_2',
  'sach_tx_dia_hoa_2',
  'sach_tx_thien_loi_1',
  'sach_tx_thien_bang_2',
  'sach_tx_thien_vo_1',
  'sach_tx_thanh_kim_1',
  'sach_tx_thanh_vo_1',
  'yeu_dan_2',
  'yeu_dan_3',
  'trung_linh_ho',
  'trung_huyen_quy',
  'trung_kim_dieu',
  'loi_kim',
  'han_ngoc',
];

export function generateAuction(world: WorldState): AuctionState {
  const round = (world.auctionRound ?? 0) + 1;
  const recentSet = new Set(world.recentAuctionItemIds ?? []);
  const allPool = AUCTION_POOL_IDS
    .map((id) => ALL_ITEMS.find((i) => i.id === id))
    .filter((it): it is (typeof ALL_ITEMS)[number] => Boolean(it && !it.isSectExclusive && !it.exclusiveSectId))
    .filter((it) => {
      const outcome = governSupplyPoolCandidate(
        it,
        {
          sourceType: 'auction',
          sourceId: `auc_round_${round}`,
          locationId: 'phuong_thi',
          worldDay: world.day,
          generationReason: `auction_round:${round}`,
          domains: ['common', 'items', 'shops'],
        },
        { flowId: 'auction_generation' }
      );
      return outcome.accepted;
    });
  const cooledPool = allPool.filter((it) => !recentSet.has(it.id));
  const available = cooledPool.length >= 4 ? cooledPool : allPool;
  const randFn = world.simRngState !== undefined ? () => nextWorldRandom(world) : Math.random;
  const shuffled = shuffleArray(available, randFn).slice(0, 4);

  const sellers = [
    'Vạn Bảo Thương Minh',
    'Huyết Nguyệt Minh',
    'Lâm Gia Trang',
    'Tán tu thần bí',
    'Thương Hải Đế Cảng Hành Thương',
  ];
  const lots: AuctionLot[] = shuffled.map((item, idx) => {
    const startPrice = Math.max(40, Math.round(item!.price * 0.72));
    return {
      id: `lot_${round}_${idx}_${item!.id}`,
      itemId: item!.id,
      qty: 1,
      startPrice,
      currentBid: startPrice,
      highestBidderId: null,
      highestBidderName: null,
      highestBidderType: null,
      sold: false,
      sellerName: sellers[(round + idx) % sellers.length],
      escrowedStones: 0,
    };
  });

  return {
    id: `auc_${round}_${world.day}`,
    round,
    locationId: 'phuong_thi',
    status: 'open',
    startDay: world.day,
    endDay: world.day + 15,
    lots,
    bidHistory: [],
    settled: false,
  };
}

export function getPlayerReservedAuctionStones(auction: AuctionState | null | undefined, excludeLotId?: string): number {
  if (!auction || auction.status === 'settled' || auction.settled) return 0;
  return auction.lots.reduce((sum, lot) => {
    if (lot.sold || lot.id === excludeLotId) return sum;
    if (lot.highestBidderType === 'player' && lot.highestBidderId === 'player') {
      return sum + Math.max(0, Math.floor(lot.escrowedStones ?? 0));
    }
    return sum;
  }, 0);
}

export function startAuctionNow(save: GameSaveData): { save: GameSaveData; message: string; ok: boolean } {
  const hydrated = ensureLivingWorldState(save);
  const existing = hydrated.world.auction;
  if (existing && existing.status === 'open') {
    return { save: hydrated, message: 'Đấu giá hội hiện đang diễn ra.', ok: false };
  }
  if (existing && existing.status === 'ended' && !existing.settled) {
    return { save: hydrated, message: 'Vui lòng tất toán phiên đấu giá đã kết thúc trước khi mở kỳ mới.', ok: false };
  }
  const auc = generateAuction(hydrated.world);
  const recentAuctionItemIds = [
    ...auc.lots.map((l) => l.itemId),
    ...(hydrated.world.recentAuctionItemIds ?? []),
  ].slice(0, 12);
  const msg = `Phường Thị mở màn Đấu Giá Hội kỳ ${auc.round} (${auc.lots.length} bảo vật, kéo dài 15 ngày).`;
  return {
    save: {
      ...hydrated,
      world: {
        ...hydrated.world,
        auction: auc,
        auctionRound: auc.round,
        auctionDaysLeft: 15,
        recentAuctionItemIds,
      },
      logs: pushLog(hydrated.logs, hydrated.world.day, 'dau_gia', msg),
    },
    message: msg,
    ok: true,
  };
}

export function placeAuctionBid(
  save: GameSaveData,
  lotId: string,
  amount: number
): { save: GameSaveData; message: string; ok: boolean } {
  const hydrated = ensureLivingWorldState(save);
  const auc = hydrated.world.auction;
  if (!auc || auc.status !== 'open' || auc.settled) {
    return { save: hydrated, message: 'Hiện không có phiên đấu giá nào đang mở.', ok: false };
  }
  const lotIdx = auc.lots.findIndex((l) => l.id === lotId);
  if (lotIdx < 0) return { save: hydrated, message: 'Không tìm thấy vật phẩm đấu giá.', ok: false };
  const lot = auc.lots[lotIdx];
  if (lot.sold) return { save: hydrated, message: 'Vật phẩm này đã kết thúc giao dịch.', ok: false };

  // Block player from outbidding themselves
  if (lot.highestBidderType === 'player' && lot.highestBidderId === 'player') {
    return { save: hydrated, message: 'Ngươi đang là người trả giá cao nhất cho bảo vật này.', ok: false };
  }

  const minBid = lot.highestBidderId ? lot.currentBid + Math.max(15, Math.round(lot.currentBid * 0.08)) : lot.startPrice;
  if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0) {
    return { save: hydrated, message: 'Giá đấu phải là số nguyên dương hợp lệ.', ok: false };
  }
  const cleanAmount = amount;
  if (cleanAmount < minBid) {
    return { save: hydrated, message: `Giá đặt tối thiểu là ${minBid} linh thạch.`, ok: false };
  }

  // Real escrow: player.spiritStones is already net of deposits locked on other active lots
  if (hydrated.player.spiritStones < cleanAmount) {
    return {
      save: hydrated,
      message: `Linh thạch khả dụng không đủ (hiện có ${hydrated.player.spiritStones} LT, cần ${cleanAmount} LT).`,
      ok: false,
    };
  }

  // Atomically refund previous NPC/faction highest bidder exactly once before locking player's escrow
  const refunded = refundAuctionBidder(
    lot,
    hydrated.player,
    hydrated.npcs,
    { ...(hydrated.world.factions ?? {}) },
    hydrated.world.day,
    hydrated.logs,
    'Bị vượt giá đấu giá'
  );

  const nextPlayer: PlayerState = {
    ...refunded.player,
    spiritStones: refunded.player.spiritStones - cleanAmount,
  };
  const itemName = ITEMS.find((i) => i.id === lot.itemId)?.name ?? lot.itemId;
  const nextLots = auc.lots.map((l, i) =>
    i === lotIdx
      ? {
          ...l,
          currentBid: cleanAmount,
          highestBidderId: 'player',
          highestBidderName: nextPlayer.name,
          highestBidderType: 'player' as const,
          escrowedStones: cleanAmount,
        }
      : l
  );
  const nextHistory = [
    {
      day: hydrated.world.day,
      bidderName: nextPlayer.name,
      bidderType: 'player' as const,
      lotId,
      amount: cleanAmount,
    },
    ...auc.bidHistory,
  ].slice(0, 40);

  const msg = `Bạn đặt giá ${cleanAmount} linh thạch cho ${itemName} (đã giữ cọc ${cleanAmount} LT).`;
  return {
    save: {
      ...hydrated,
      player: nextPlayer,
      npcs: refunded.npcs,
      world: {
        ...hydrated.world,
        factions: refunded.factions,
        auction: { ...auc, lots: nextLots, bidHistory: nextHistory },
      },
      logs: pushLog(refunded.logs, hydrated.world.day, 'dau_gia', msg),
    },
    message: msg,
    ok: true,
  };
}

export function advanceAuction(
  world: WorldState,
  playerIn: PlayerState,
  npcsIn: NpcState[],
  logsIn: LogEntry[],
  days: number
): { world: WorldState; player: PlayerState; npcs: NpcState[]; logs: LogEntry[] } {
  const auc = world.auction;
  if (!auc || auc.status !== 'open' || auc.settled) {
    return { world, player: playerIn, npcs: npcsIn, logs: logsIn };
  }

  const workingWorld: WorldState = { ...world };
  const randFn = () =>
    workingWorld.simRngState !== undefined ? nextWorldRandom(workingWorld) : Math.random();

  let nextPlayer = playerIn;
  let nextNpcs = npcsIn;
  let npcsCloned = false;
  let nextFactions: Record<string, FactionState> = workingWorld.factions ?? {};
  let factionsCloned = false;
  let nextLots = auc.lots;
  let lotsCloned = false;
  let nextHistory = auc.bidHistory;
  let historyCloned = false;
  let nextLogs = logsIn;

  // Competitive bidding scaled by actual active open days in this step (no arbitrary day cap)
  const prevDay = workingWorld.day - Math.max(0, days);
  const activeDays = Math.max(0, Math.min(days, auc.endDay - prevDay));
  const pBidPerDay = 0.09;

  for (let d = 0; d < activeDays; d += 1) {
    const bidDay = prevDay + d + 1;
    for (let i = 0; i < nextLots.length; i += 1) {
      const lot = nextLots[i];
      if (lot.sold || randFn() >= pBidPerDay) continue;
      const item = ITEM_MAP[lot.itemId];
      if (!item) continue;
      const maxWilling = Math.round(item.price * 1.18);
      const nextMin = lot.highestBidderId
        ? lot.currentBid + Math.max(15, Math.round(lot.currentBid * 0.08))
        : lot.startPrice;
      if (nextMin > maxWilling) continue;

      const aliveNpcs = nextNpcs.filter((n) => n.alive && n.spiritStones >= nextMin && n.id !== lot.highestBidderId);
      const eligibleFactions = Object.values(nextFactions).filter(
        (f) => !f.isPlayerFaction && !f.destroyed && f.resources >= nextMin * 2 && f.id !== lot.highestBidderId
      );

      const useNpc = aliveNpcs.length > 0 && (eligibleFactions.length === 0 || randFn() < 0.6);
      if (useNpc) {
        if (!npcsCloned) {
          nextNpcs = nextNpcs.map((n) => ({ ...n }));
          npcsCloned = true;
        }
        if (!factionsCloned) {
          nextFactions = { ...nextFactions };
          factionsCloned = true;
        }
        if (!lotsCloned) {
          nextLots = nextLots.map((l) => ({ ...l }));
          lotsCloned = true;
        }
        if (!historyCloned) {
          nextHistory = [...nextHistory];
          historyCloned = true;
        }
        const curLot = nextLots[i];
        const npc = aliveNpcs[Math.floor(randFn() * aliveNpcs.length)];
        // Refund previous bidder (player/NPC/faction) exactly once before deducting NPC escrow
        const refunded = refundAuctionBidder(curLot, nextPlayer, nextNpcs, nextFactions, bidDay, nextLogs, 'Bị vượt giá đấu giá');
        nextPlayer = refunded.player;
        nextNpcs = refunded.npcs;
        nextFactions = refunded.factions;
        nextLogs = refunded.logs;

        const npcIdx = nextNpcs.findIndex((n) => n.id === npc.id);
        if (npcIdx < 0 || !nextNpcs[npcIdx].alive || nextNpcs[npcIdx].spiritStones < nextMin) continue;
        nextNpcs[npcIdx] = {
          ...nextNpcs[npcIdx],
          spiritStones: nextNpcs[npcIdx].spiritStones - nextMin,
        };
        curLot.currentBid = nextMin;
        curLot.highestBidderId = npc.id;
        curLot.highestBidderName = npc.name;
        curLot.highestBidderType = 'npc';
        curLot.escrowedStones = nextMin;
        nextHistory.unshift({
          day: bidDay,
          bidderName: npc.name,
          bidderType: 'npc',
          lotId: curLot.id,
          amount: nextMin,
        });
      } else if (eligibleFactions.length > 0) {
        if (!npcsCloned) {
          nextNpcs = nextNpcs.map((n) => ({ ...n }));
          npcsCloned = true;
        }
        if (!factionsCloned) {
          nextFactions = { ...nextFactions };
          factionsCloned = true;
        }
        if (!lotsCloned) {
          nextLots = nextLots.map((l) => ({ ...l }));
          lotsCloned = true;
        }
        if (!historyCloned) {
          nextHistory = [...nextHistory];
          historyCloned = true;
        }
        const curLot = nextLots[i];
        const fac = eligibleFactions[Math.floor(randFn() * eligibleFactions.length)];
        const refunded = refundAuctionBidder(curLot, nextPlayer, nextNpcs, nextFactions, bidDay, nextLogs, 'Bị vượt giá đấu giá');
        nextPlayer = refunded.player;
        nextNpcs = refunded.npcs;
        nextFactions = refunded.factions;
        nextLogs = refunded.logs;

        const curFac = nextFactions[fac.id];
        if (!curFac || curFac.destroyed || curFac.resources < nextMin * 2) continue;
        nextFactions[fac.id] = recomputeFactionPower({
          ...curFac,
          resources: curFac.resources - nextMin,
        });
        curLot.currentBid = nextMin;
        curLot.highestBidderId = fac.id;
        curLot.highestBidderName = fac.name;
        curLot.highestBidderType = 'faction';
        curLot.escrowedStones = nextMin;
        nextHistory.unshift({
          day: bidDay,
          bidderName: fac.name,
          bidderType: 'faction',
          lotId: curLot.id,
          amount: nextMin,
        });
      }
    }
  }

  let status: AuctionState['status'] = auc.status;
  if (workingWorld.day >= auc.endDay) {
    status = 'ended';
    nextLogs = pushLog(
      nextLogs,
      workingWorld.day,
      'dau_gia',
      `Đấu Giá Hội kỳ ${auc.round} đã đóng phiên! Hãy tất toán để nhận bảo vật đã trúng thầu.`
    );
  }

  return {
    world: {
      ...workingWorld,
      factions: nextFactions,
      auction: {
        ...auc,
        status,
        lots: nextLots,
        bidHistory: historyCloned ? nextHistory.slice(0, 40) : nextHistory,
      },
      auctionDaysLeft: Math.max(0, auc.endDay - workingWorld.day),
    },
    player: nextPlayer,
    npcs: nextNpcs,
    logs: nextLogs,
  };
}

export function settleAuctionNow(save: GameSaveData): { save: GameSaveData; message: string; ok: boolean } {
  const hydrated = ensureLivingWorldState(save);
  const auc = hydrated.world.auction;
  if (!auc || auc.settled || auc.status === 'settled') {
    return { save: hydrated, message: 'Không có phiên đấu giá nào cần tất toán.', ok: false };
  }
  if (auc.status !== 'ended') {
    return { save: hydrated, message: 'Phiên đấu giá chưa kết thúc, chưa thể tất toán.', ok: false };
  }

  let player = hydrated.player;
  let npcs = hydrated.npcs.map((n) => ({ ...n, memories: [...n.memories] }));
  const factions: Record<string, FactionState> = { ...(hydrated.world.factions ?? {}) };
  let logs = hydrated.logs;
  const wonNames: string[] = [];
  const defaultNames: string[] = [];
  const wonNpcIds: string[] = [];
  const wonFactionIds: string[] = [];
  let totalFinalized = 0;

  const settledLots: AuctionLot[] = auc.lots.map((lot) => {
    if (lot.sold) return lot;
    const escrow = Math.max(0, Math.floor(lot.escrowedStones ?? 0));
    const itemName = ITEMS.find((i) => i.id === lot.itemId)?.name ?? lot.itemId;

    if (lot.highestBidderType === 'player' && lot.highestBidderId === 'player') {
      const remainingOwed = Math.max(0, lot.currentBid - escrow);
      if (player.spiritStones >= remainingOwed) {
        let rejectReason: string | undefined;
        const txOutcome = governEconomyTransaction({
          currentState: player,
          idempotencyKey: `auc_settle:${auc.id}:${lot.id}`,
          transactionType: 'auction_settlement',
          source: auc.id,
          target: player.name,
          playerId: player.name,
          currencyDeltas:
            remainingOwed > 0
              ? [{ currency: 'spiritStones', before: player.spiritStones, delta: -remainingOwed, expectedTotalPrice: remainingOwed }]
              : [],
          outputResources: [{ itemId: lot.itemId, qty: lot.qty, sourceType: 'auction' }],
          worldDay: hydrated.world.day,
          locationId: auc.locationId,
          generationReason: `auction_settlement:${auc.id}:${lot.id}`,
          commit: () => {
            const settleOutcome = governPlayerItemCommit(
              player,
              ITEM_MAP[lot.itemId] ?? ALL_ITEMS.find((i) => i.id === lot.itemId)!,
              lot.qty,
              {
                sourceType: 'auction',
                sourceLabel: `Đấu giá hội kỳ ${auc.round}`,
                detail: `Trúng thầu ${lot.currentBid} LT`,
                day: hydrated.world.day,
              },
              {
                sourceType: 'auction',
                sourceId: auc.id,
                locationId: auc.locationId,
                worldDay: hydrated.world.day,
                playerRealmIndex: player.realmIndex,
                generationReason: `auction_settlement:${auc.id}:${lot.id}`,
                domains: ['common', 'items', 'shops'],
              },
              () => {
                const pWithCost =
                  remainingOwed > 0
                    ? { ...player, spiritStones: player.spiritStones - remainingOwed }
                    : player;
                const idx = pWithCost.inventory.findIndex((x) => x.itemId === lot.itemId);
                const nextInv =
                  idx >= 0
                    ? pWithCost.inventory.map((x, i) => (i === idx ? { ...x, qty: x.qty + lot.qty } : x))
                    : [...pWithCost.inventory, { itemId: lot.itemId, qty: lot.qty }];
                return { ...pWithCost, inventory: nextInv };
              },
              { flowId: 'auction_settlement' }
            );
            if (!settleOutcome.committed) {
              rejectReason = settleOutcome.rejectedRecord?.reason ?? settleOutcome.error ?? 'không hợp lệ';
              throw new Error(rejectReason);
            }
            return settleOutcome.state;
          },
          verifyPostconditions: (next) => ({
            ok: Number.isFinite(next.spiritStones) && next.spiritStones >= 0,
            reason: 'Số dư linh thạch sau tất toán đấu giá không hợp lệ.',
          }),
        });
        if (!txOutcome.committed) {
          if (escrow > 0) {
            player = { ...player, spiritStones: player.spiritStones + escrow };
          }
          logs = pushLog(
            logs,
            hydrated.world.day,
            'dau_gia',
            `Thiên Đạo từ chối tất toán ${itemName}: ${rejectReason ?? txOutcome.error ?? 'không hợp lệ'}. Hoàn ${escrow} LT.`
          );
          return {
            ...lot,
            sold: false,
            escrowedStones: 0,
            highestBidderId: null,
            highestBidderName: null,
            highestBidderType: null,
          };
        }
        player = txOutcome.state;
        totalFinalized += lot.currentBid;
        wonNames.push(itemName);
        return { ...lot, sold: true, escrowedStones: 0 };
      }
      // Explicit default handling: refund partial escrow, do NOT mark lot as sold, clear winner
      if (escrow > 0) {
        player = { ...player, spiritStones: player.spiritStones + escrow };
      }
      defaultNames.push(itemName);
      logs = pushLog(
        logs,
        hydrated.world.day,
        'dau_gia',
        `Không đủ linh thạch tất toán ${itemName} (vỡ cọc): hoàn ${escrow} LT đã giữ, giao dịch hủy và bảo vật không được bán.`
      );
      return {
        ...lot,
        sold: false,
        escrowedStones: 0,
        highestBidderId: null,
        highestBidderName: null,
        highestBidderType: null,
      };
    }

    if (lot.highestBidderType === 'npc' && lot.highestBidderId) {
      const npcIdx = npcs.findIndex((n) => n.id === lot.highestBidderId);
      const remainingOwed = Math.max(0, lot.currentBid - escrow);
      if (npcIdx >= 0 && npcs[npcIdx].alive && npcs[npcIdx].spiritStones >= remainingOwed) {
        npcs[npcIdx] = {
          ...npcs[npcIdx],
          spiritStones: npcs[npcIdx].spiritStones - remainingOwed,
          memories: [
            { day: hydrated.world.day, text: `Trúng thầu ${itemName} (${lot.currentBid} LT) tại Đấu Giá Hội kỳ ${auc.round}.` },
            ...npcs[npcIdx].memories,
          ].slice(0, 8),
        };
        if (!wonNpcIds.includes(npcs[npcIdx].id)) wonNpcIds.push(npcs[npcIdx].id);
        return { ...lot, sold: true, escrowedStones: 0 };
      }
      if (npcIdx >= 0 && escrow > 0) {
        npcs[npcIdx] = { ...npcs[npcIdx], spiritStones: npcs[npcIdx].spiritStones + escrow };
      }
      return {
        ...lot,
        sold: false,
        escrowedStones: 0,
        highestBidderId: null,
        highestBidderName: null,
        highestBidderType: null,
      };
    }

    if (lot.highestBidderType === 'faction' && lot.highestBidderId) {
      const fac = factions[lot.highestBidderId];
      const remainingOwed = Math.max(0, lot.currentBid - escrow);
      if (fac && !fac.destroyed && fac.resources >= remainingOwed) {
        factions[fac.id] = recomputeFactionPower({
          ...fac,
          resources: fac.resources - remainingOwed,
          reputation: fac.reputation + 10,
        });
        if (!wonFactionIds.includes(fac.id)) wonFactionIds.push(fac.id);
        return { ...lot, sold: true, escrowedStones: 0 };
      }
      if (fac && escrow > 0) {
        factions[fac.id] = recomputeFactionPower({ ...fac, resources: fac.resources + escrow });
      }
      return {
        ...lot,
        sold: false,
        escrowedStones: 0,
        highestBidderId: null,
        highestBidderName: null,
        highestBidderType: null,
      };
    }

    return { ...lot, sold: false, escrowedStones: 0 };
  });

  const nextAuction: AuctionState = {
    ...auc,
    status: 'settled',
    settled: true,
    lots: settledLots,
  };

  let msg = '';
  if (wonNames.length > 0) {
    msg = `Tất toán Đấu Giá Hội kỳ ${auc.round}: nhận ${wonNames.join(', ')} (tổng giá trị ${totalFinalized} LT, đã tất toán cọc).`;
  } else if (defaultNames.length > 0) {
    msg = `Tất toán Đấu Giá Hội kỳ ${auc.round}: ${defaultNames.join(', ')} bị hủy do không đủ linh thạch.`;
  } else {
    msg = `Tất toán Đấu Giá Hội kỳ ${auc.round}: không trúng thầu bảo vật nào.`;
  }
  const soldLotsCount = settledLots.filter((l) => l.sold).length;
  const auctionWorldBase: WorldState = {
    ...hydrated.world,
    factions,
    auction: nextAuction,
    auctionDaysLeft: 60,
  };
  const evtRes = recordWorldEvent(
    auctionWorldBase,
    logs,
    {
      id: `evt_auction_end_r${auc.round}_d${hydrated.world.day}`,
      kind: 'dau_gia_ket_thuc',
      title: `Đấu Giá Hội kỳ ${auc.round} hạ màn`,
      summary:
        soldLotsCount > 0
          ? `Có ${soldLotsCount}/${settledLots.length} bảo vật tìm được chủ nhân.${wonNames.length > 0 ? ` Ngươi trúng thầu: ${wonNames.join(', ')}.` : ''}`
          : `Phiên đấu giá kỳ ${auc.round} khép lại không có bảo vật nào chốt giá thành công.`,
      startDay: hydrated.world.day,
      locationId: auc.locationId || 'phuong_thi',
      status: 'resolved',
      affectedNpcIds: wonNpcIds.length > 0 ? wonNpcIds : undefined,
      affectedFactionIds: wonFactionIds.length > 0 ? wonFactionIds : undefined,
      importance: wonNames.length > 0 ? 'major' : 'normal',
    },
    'dau_gia'
  );

  return {
    save: {
      ...hydrated,
      player,
      npcs,
      world: evtRes.world,
      logs: evtRes.logs,
    },
    message: msg,
    ok: true,
  };
}

// ---------------------------------------------------------------------------
// 8. SECT WARS (CHIẾN TRANH TÔNG MÔN)
// ---------------------------------------------------------------------------
