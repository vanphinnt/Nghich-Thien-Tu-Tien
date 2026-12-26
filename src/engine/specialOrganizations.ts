// ============================================================================
// THREE CROSS-WORLD SPECIAL ORGANIZATIONS & CONFLICT OF INTEREST ENGINE
// - Thiên Ảnh Các: real alive NPC assassination contracts, escort/hit hiring,
//   deterministic resolution, markNpcDead succession & counter-bounty.
// - Vạn Tri Các: world-state-derived intelligence with confidence tiers,
//   source attribution, timestamps, expiry & zero omniscient spoilers.
// - Vạn Bảo Thương Minh: finite war/supply-reactive guild market (bypassing
//   ordinary city ceilings), caravan escort missions & secret auction access.
// - Conflict of Interest Engine: real penalties for cross-faction betrayal,
//   exposed hits against allied sects, or conflicting sect memberships.
//
// Determinism rule: ALL randomness inside tickSpecialOrganizationsDay uses
// ONLY nextWorldRandom(world).
// ============================================================================

import { ALL_ITEMS, ITEM_MAP, LOCATION_MAP, REALMS, SECT_MAP } from '../data/gameData';
import { SECRET_REALM_MAP } from '../data/phase4Data';
import {
  SPECIAL_ORGANIZATIONS,
  SPECIAL_ORG_MAP,
  VAN_BAO_COMMON_GOOD_IDS,
} from '../data/specialOrganizationsData';
import { isItemSectExclusive } from '../data/wcbr/worldCultivationBalanceData';
import type {
  AssassinationContract,
  CaravanMissionState,
  ContinentId,
  ContinentSectMembershipState,
  DynamicGuildGood,
  EscortHireRecord,
  LogEntry,
  NpcState,
  OrgIntelItem,
  OrganizationConflictRecord,
  PlayerState,
  SpecialOrgId,
  SpecialOrgMembershipState,
  SpecialOrgWorldState,
  WorldState,
} from '../types/game';
import { appendItemProvenance } from './itemMetadata';
import {
  ensureSimRngOnWorld,
  markNpcDead,
  nextWorldRandom,
  recordWorldEvent,
} from './worldSimulation';
import { governPlayerItemCommit, governSupplyPoolCandidate } from './governance/runtimeHook';
import { governEconomyTransaction } from './governance/runtimeHookV12';
import type { SupplyContext } from './governance/supply/supplyContext';

export interface OrgActionContext {
  player: PlayerState;
  world: WorldState;
  npcs: NpcState[];
  logs: LogEntry[];
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function pushOrgLog(
  logs: LogEntry[],
  day: number,
  category: LogEntry['category'],
  text: string
): LogEntry[] {
  return [
    { id: `log_org_${day}_${logs.length}_${text.length}`, day, category, text },
    ...logs,
  ].slice(0, 180);
}

function resolveContinentId(locId?: string): ContinentId {
  const cont = (locId ? LOCATION_MAP[locId]?.continentId : undefined) ?? 'chau_dong_lam';
  return cont as ContinentId;
}

function addInventoryQty(
  player: PlayerState,
  itemId: string,
  qty: number,
  sourceLabel: string,
  day: number,
  locationName?: string,
  supplyContext?: Partial<SupplyContext>
): PlayerState {
  const itemDef = ITEM_MAP[itemId] ?? ALL_ITEMS.find((i) => i.id === itemId);
  const commit = () => {
    const existing = player.inventory.find((i) => i.itemId === itemId);
    const nextInv = existing
      ? player.inventory.map((i) => (i.itemId === itemId ? { ...i, qty: i.qty + qty } : i))
      : [...player.inventory, { itemId, qty }];
    return { ...player, inventory: nextInv };
  };
  if (!itemDef) {
    return appendItemProvenance(commit(), itemId, qty, {
      sourceType: 'shop',
      sourceLabel,
      locationName,
      day,
    });
  }
  const outcome = governPlayerItemCommit(
    player,
    itemDef,
    qty,
    {
      sourceType: 'shop',
      sourceLabel,
      locationName,
      day,
    },
    supplyContext,
    commit,
    { flowId: 'merchant_guild_buy' }
  );
  return outcome.state;
}

// ---------------------------------------------------------------------------
// 1. MULTI-CONTINENT SECT MEMBERSHIP HELPERS (1 SECT PER CONTINENT)
// ---------------------------------------------------------------------------

export function getContinentSectMemberships(
  player: PlayerState
): Record<string, ContinentSectMembershipState> {
  const out: Record<string, ContinentSectMembershipState> = {
    ...(player.sectMembershipsByContinent ?? {}),
  };
  if (player.sectId && SECT_MAP[player.sectId]) {
    const sect = SECT_MAP[player.sectId];
    const contId = (sect.continentId ?? resolveContinentId(sect.headquartersLocationId || sect.locationId)) as ContinentId;
    if (!out[contId] || out[contId].sectId === player.sectId) {
      out[contId] = {
        continentId: contId,
        sectId: player.sectId,
        joinedDay: out[contId]?.joinedDay ?? player.sectJoinedDay ?? 1,
        rank: player.sectRank ?? out[contId]?.rank ?? 0,
        contrib: player.sectContrib ?? out[contId]?.contrib ?? 0,
        resourceDebt: player.sectResourceDebt ?? out[contId]?.resourceDebt ?? 0,
      };
    }
  }
  return out;
}

export function getSectMembershipInContinent(
  player: PlayerState,
  continentId: string
): ContinentSectMembershipState | null {
  const map = getContinentSectMemberships(player);
  return map[continentId] ?? null;
}

export function syncLegacySectFieldsFromMap(
  player: PlayerState,
  map: Record<string, ContinentSectMembershipState>,
  preferredContinentId?: string
): PlayerState {
  const values = Object.values(map).filter((m) => m && m.sectId && SECT_MAP[m.sectId]);
  const cleanMap: Record<string, ContinentSectMembershipState> = {};
  for (const m of values) {
    cleanMap[m.continentId] = m;
  }
  if (values.length === 0) {
    return {
      ...player,
      sectId: null,
      sectRank: 0,
      sectContrib: 0,
      sectJoinedDay: null,
      sectResourceDebt: 0,
      sectMembershipsByContinent: {},
    };
  }
  const active =
    (preferredContinentId && cleanMap[preferredContinentId]) ||
    values.find((m) => m.sectId === player.sectId) ||
    values.sort((a, b) => b.joinedDay - a.joinedDay)[0];
  return {
    ...player,
    sectId: active.sectId,
    sectRank: active.rank,
    sectContrib: active.contrib,
    sectJoinedDay: active.joinedDay,
    sectResourceDebt: active.resourceDebt ?? 0,
    sectMembershipsByContinent: cleanMap,
  };
}

export function switchActiveContinentSect(
  player: PlayerState,
  continentId: string
): { player: PlayerState; ok: boolean; message: string } {
  const map = getContinentSectMemberships(player);
  const target = map[continentId];
  if (!target || !SECT_MAP[target.sectId]) {
    return { player, ok: false, message: 'Ngươi chưa gia nhập tông môn nào tại châu vực này.' };
  }
  const next = syncLegacySectFieldsFromMap(player, map, continentId);
  return {
    player: next,
    ok: true,
    message: `Đã chuyển trọng tâm quản lý sang ${SECT_MAP[target.sectId].name}.`,
  };
}

// ---------------------------------------------------------------------------
// 2. CONFLICT OF INTEREST ENGINE
// ---------------------------------------------------------------------------

export function getPlayerSectIds(player: PlayerState): string[] {
  const map = getContinentSectMemberships(player);
  return Array.from(new Set(Object.values(map).map((m) => m.sectId).filter((id) => Boolean(SECT_MAP[id]))));
}

export function evaluateOrgConflictPenalty(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  params: {
    sourceOrgId: string;
    targetFactionId: string;
    kind: OrganizationConflictRecord['kind'];
    severity: OrganizationConflictRecord['severity'];
    summary: string;
    relationDelta: number;
    contribLoss?: number;
    bountyAdded?: number;
    suspendedDays?: number;
    expelIfSameSect?: boolean;
  }
): { player: PlayerState; world: WorldState; logs: LogEntry[]; record: OrganizationConflictRecord } {
  const joinedSectIds = getPlayerSectIds(player);
  const isMemberOfTarget = joinedSectIds.includes(params.targetFactionId);
  const nextRelations = { ...(player.factionRelations ?? {}) };
  nextRelations[params.targetFactionId] = clamp(
    (nextRelations[params.targetFactionId] ?? 0) + params.relationDelta,
    -100,
    100
  );

  let contribLoss = params.contribLoss ?? 0;
  let bountyAdded = params.bountyAdded ?? 0;
  let expelledSectId: string | undefined;
  let sectMap = getContinentSectMemberships(player);
  let nextBanned = [...(player.bannedFromSects ?? [])];
  let nextLeaveHistory = [...(player.sectLeaveHistory ?? [])];

  if (isMemberOfTarget) {
    const targetSect = SECT_MAP[params.targetFactionId];
    const contId = (targetSect?.continentId ?? resolveContinentId(targetSect?.locationId)) as ContinentId;
    const mem = sectMap[contId];
    if (mem) {
      if (params.expelIfSameSect || params.severity === 'severe') {
        contribLoss = Math.max(contribLoss, mem.contrib);
        expelledSectId = mem.sectId;
        delete sectMap[contId];
        if (!nextBanned.includes(mem.sectId)) nextBanned.push(mem.sectId);
        nextLeaveHistory = [
          {
            sectId: mem.sectId,
            sectName: targetSect?.name ?? mem.sectId,
            day: world.day,
            reason: 'expel' as const,
            rank: mem.rank,
            penaltySummary: `Xung đột lợi ích (${params.summary})`,
          },
          ...nextLeaveHistory,
        ].slice(0, 30);
        bountyAdded = Math.max(bountyAdded, 250 + (mem.rank + 1) * 160);
      } else {
        const deducted = Math.min(mem.contrib, Math.max(25, contribLoss));
        contribLoss = deducted;
        sectMap[contId] = { ...mem, contrib: mem.contrib - deducted };
      }
    }
  }

  const nextSpecialMemberships = { ...(player.specialOrgMemberships ?? {}) };
  const sourceOrgId = params.sourceOrgId as SpecialOrgId;
  if (params.suspendedDays && params.suspendedDays > 0 && nextSpecialMemberships[sourceOrgId]) {
    nextSpecialMemberships[sourceOrgId] = {
      ...nextSpecialMemberships[sourceOrgId]!,
      suspendedUntilDay: world.day + params.suspendedDays,
    };
  }

  const record: OrganizationConflictRecord = {
    id: `conf_${world.day}_${params.sourceOrgId}_${params.targetFactionId}_${(player.conflictPenalties?.length ?? 0) + 1}`,
    day: world.day,
    sourceOrgId: params.sourceOrgId,
    targetFactionId: params.targetFactionId,
    kind: params.kind,
    severity: params.severity,
    summary: params.summary,
    relationDelta: params.relationDelta,
    contribLoss,
    bountyAdded,
    suspendedDays: params.suspendedDays,
    expelledSectId,
  };

  let nextPlayer: PlayerState = syncLegacySectFieldsFromMap(
    {
      ...player,
      factionRelations: nextRelations,
      sectWantedBounty: (player.sectWantedBounty ?? 0) + bountyAdded,
      bannedFromSects: nextBanned,
      sectLeaveHistory: nextLeaveHistory,
      specialOrgMemberships: nextSpecialMemberships,
      conflictPenalties: [record, ...(player.conflictPenalties ?? [])].slice(0, 40),
    },
    sectMap
  );

  const curOrgState = ensureSpecialOrgWorldState(world, []);
  let nextWorld: WorldState = {
    ...world,
    specialOrganizations: {
      ...curOrgState,
      conflictLog: [record, ...curOrgState.conflictLog].slice(0, 60),
    },
  };

  let nextLogs = pushOrgLog(
    logs,
    world.day,
    'tong_mon',
    `Xung đột lợi ích: ${params.summary}${expelledSectId ? ` (Bị trục xuất khỏi ${SECT_MAP[expelledSectId]?.name ?? expelledSectId}!)` : ''}${bountyAdded > 0 ? ` (+${bountyAdded} LT truy nã)` : ''}`
  );

  if (params.severity !== 'minor') {
    const evtRes = recordWorldEvent(
      nextWorld,
      nextLogs,
      {
        id: `evt_${record.id}`,
        kind: 'player_cot_moc',
        title: expelledSectId ? 'Đệ tử phản đồ bị trục xuất' : 'Bê bối xung đột thế lực',
        summary: params.summary,
        startDay: world.day,
        locationId: world.locationId,
        status: 'resolved',
        affectedFactionIds: [params.targetFactionId],
        outcome: expelledSectId ? 'Trục xuất & truy nã' : `Hảo cảm ${params.relationDelta}`,
      },
      'tong_mon'
    );
    nextWorld = evtRes.world;
    nextLogs = evtRes.logs;
  }

  return { player: nextPlayer, world: nextWorld, logs: nextLogs, record };
}

// ---------------------------------------------------------------------------
// 3. STATE GENERATORS (DETERMINISTIC VIA nextWorldRandom)
// ---------------------------------------------------------------------------

function isContinentAtWar(world: WorldState, continentId: ContinentId): boolean {
  const wars = Object.values(world.wars ?? {}).filter((w) => w.status === 'active');
  if (wars.length === 0) return false;
  for (const w of wars) {
    const facA = SECT_MAP[w.attackerId];
    const facB = SECT_MAP[w.defenderId];
    if (facA?.continentId === continentId || facB?.continentId === continentId) {
      return true;
    }
  }
  return false;
}

export function generateAssassinationContracts(
  world: WorldState,
  npcs: NpcState[],
  existing: AssassinationContract[] = []
): AssassinationContract[] {
  const aliveOpen = existing.filter((c) => c.status === 'accepted' || (c.status === 'open' && c.expiryDay > world.day));
  if (aliveOpen.filter((c) => c.status === 'open').length >= 4) return aliveOpen;

  const working = ensureSimRngOnWorld({ ...world });
  const usedTargets = new Set(aliveOpen.map((c) => c.targetNpcId));
  const candidates = npcs.filter((n) => n.alive && !usedTargets.has(n.id));
  const out = [...aliveOpen];

  const issuers = ['Tán tu ẩn danh', 'Trưởng lão đối địch', 'Huyết Trái Khế Ước', 'Hắc Thị Chủ Nhân'];
  const needed = Math.max(0, 5 - out.filter((c) => c.status === 'open').length);

  for (let i = 0; i < needed && candidates.length > 0; i++) {
    const pickIdx = Math.floor(nextWorldRandom(working) * candidates.length);
    const target = candidates.splice(pickIdx, 1)[0];
    const contId = resolveContinentId(target.locationId);
    const difficulty: AssassinationContract['difficulty'] =
      target.realmIndex >= 5 ? 'tuyet_mat' : target.realmIndex >= 3 ? 'thuong' : target.realmIndex >= 2 ? 'trung' : 'ha';
    const minOrgRank = difficulty === 'tuyet_mat' ? 3 : difficulty === 'thuong' ? 2 : difficulty === 'trung' ? 1 : 0;
    const guardStrength = Math.round(35 + target.realmIndex * 28 + (target.factionId ? 20 : 0) + target.stage * 2);
    const rewardStones = Math.round(160 + target.realmIndex * 210 + (target.factionId ? 120 : 0));
    const rewardContrib = Math.round(30 + target.realmIndex * 22);
    out.push({
      id: `tac_${working.day}_${target.id}_${Math.floor(nextWorldRandom(working) * 9999)}`,
      targetNpcId: target.id,
      targetName: target.name,
      targetRealmIndex: target.realmIndex,
      targetLocationId: target.locationId,
      targetContinentId: contId,
      targetFactionId: target.factionId,
      issuerName: issuers[Math.floor(nextWorldRandom(working) * issuers.length)],
      difficulty,
      minOrgRank,
      rewardStones,
      rewardContrib,
      guardStrength,
      successChanceBase: clamp(68 - target.realmIndex * 6, 28, 72),
      createdDay: working.day,
      expiryDay: working.day + 45,
      status: 'open',
    });
  }
  world.simRngState = working.simRngState;
  return out;
}

export function refreshVanTriIntelCatalog(
  world: WorldState,
  npcs: NpcState[],
  existing: OrgIntelItem[] = []
): OrgIntelItem[] {
  const fresh: OrgIntelItem[] = existing.filter((it) => it.purchased || it.expiryDay > world.day);
  const existingKeys = new Set(fresh.map((it) => it.id));

  const pushIntel = (item: OrgIntelItem) => {
    if (!existingKeys.has(item.id)) {
      existingKeys.add(item.id);
      fresh.push(item);
    }
  };

  // 1. Live active wars (verified/corroborated from real world.wars)
  const activeWars = Object.values(world.wars ?? {}).filter((w) => w.status === 'active');
  for (const w of activeWars.slice(0, 2)) {
    const aName = world.factions?.[w.attackerId]?.name ?? SECT_MAP[w.attackerId]?.name ?? w.attackerId;
    const dName = world.factions?.[w.defenderId]?.name ?? SECT_MAP[w.defenderId]?.name ?? w.defenderId;
    pushIntel({
      id: `intel_war_${w.id}`,
      category: 'faction_war',
      title: `Biến động chiến sự: ${aName} vs ${dName}`,
      summary: `Chiến sự nổ ra từ ngày ${w.startDay}. Đang giao tranh trực diện — giá đan dược và vật tư chiến tranh tại châu vực liên quan tăng mạnh.`,
      sourceLabel: 'Chiến báo Vạn Tri Các',
      confidenceTier: 'verified',
      confidencePct: 95,
      createdDay: world.day,
      expiryDay: world.day + 30,
      continentId: (SECT_MAP[w.attackerId]?.continentId ?? 'chau_dong_lam') as ContinentId,
      targetFactionId: w.attackerId,
      minOrgRank: 0,
      priceStones: 45,
    });
  }

  // 2. Real NPC whereabouts (alive NPCs only, strictly no spoiler of hidden drops/future RNG)
  const aliveHighNpcs = npcs.filter((n) => n.alive).slice(0, 3);
  for (const npc of aliveHighNpcs) {
    const locName = LOCATION_MAP[npc.locationId]?.name ?? npc.locationId;
    const contId = resolveContinentId(npc.locationId);
    const tier: OrgIntelItem['confidenceTier'] =
      npc.seclusionDaysLeft && npc.seclusionDaysLeft > 0 ? 'corroborated' : 'verified';
    pushIntel({
      id: `intel_npc_${npc.id}_d${Math.floor(world.day / 15)}`,
      category: 'npc_whereabouts',
      title: `Tung tích ${npc.name}`,
      summary: `Hiện ghi nhận ${npc.name} (${REALMS[npc.realmIndex]?.shortName ?? 'Tu sĩ'}) đang dừng chân tại ${locName}${npc.seclusionDaysLeft && npc.seclusionDaysLeft > 0 ? ' (nghi đang bế quan).' : '.'}`,
      sourceLabel: tier === 'verified' ? 'Điệp báo nhân mạch' : 'Tin đồn phường thị',
      confidenceTier: tier,
      confidencePct: tier === 'verified' ? 92 : 70,
      createdDay: world.day,
      expiryDay: world.day + 20,
      continentId: contId,
      locationId: npc.locationId,
      targetNpcId: npc.id,
      minOrgRank: npc.realmIndex >= 4 ? 2 : 0,
      priceStones: 30 + npc.realmIndex * 22,
    });
  }

  // 3. Active open secret realms (only factual current state)
  const openRealms = Object.values(world.secretRealms ?? {}).filter((r) => r.openDaysLeft > 0);
  for (const sr of openRealms.slice(0, 2)) {
    const def = SECRET_REALM_MAP[sr.realmId];
    const locId = def?.locationId ?? 'bi_canh';
    const srName = def?.name ?? sr.realmId;
    const locName = LOCATION_MAP[locId]?.name ?? locId;
    pushIntel({
      id: `intel_sr_${sr.realmId}_o${sr.openDaysLeft > 0 ? 'open' : 'c'}`,
      category: 'secret_realm',
      title: `Dị tượng bí cảnh: ${srName}`,
      summary: `${srName} hiện đang mở cửa tại ${locName}, dự kiến còn duy trì ${sr.openDaysLeft} ngày trước khi phong ấn khép lại.`,
      sourceLabel: 'Quan thiên giám Vạn Tri',
      confidenceTier: 'verified',
      confidencePct: 90,
      createdDay: world.day,
      expiryDay: world.day + Math.max(5, sr.openDaysLeft),
      continentId: resolveContinentId(locId),
      locationId: locId,
      minOrgRank: 1,
      priceStones: 75,
    });
  }

  // 4. Ongoing public world events (if any)
  const liveEvt = (world.worldEvents ?? []).find((e) => e.status === 'active');
  if (liveEvt) {
    pushIntel({
      id: `intel_evt_${liveEvt.id}`,
      category: 'world_event',
      title: `Tin nóng: ${liveEvt.title}`,
      summary: liveEvt.summary,
      sourceLabel: 'Thương hành báo tín',
      confidenceTier: 'rumor',
      confidencePct: 68,
      createdDay: world.day,
      expiryDay: world.day + 25,
      locationId: liveEvt.locationId,
      minOrgRank: 0,
      priceStones: 35,
    });
  }

  return fresh.slice(0, 14);
}

export function getIntelEffectivePrice(intel: OrgIntelItem, worldDay: number, discountPct = 0): number {
  const lifespan = Math.max(1, intel.expiryDay - intel.createdDay);
  const age = Math.max(0, worldDay - intel.createdDay);
  const freshnessFactor = clamp(1 - (age / lifespan) * 0.45, 0.55, 1.0);
  return Math.max(10, Math.round(intel.priceStones * freshnessFactor * (1 - discountPct / 100)));
}

export function refreshVanBaoMarketGoods(world: WorldState, existing: DynamicGuildGood[] = []): DynamicGuildGood[] {
  const byId = new Map(existing.map((g) => [g.itemId, g]));
  const out: DynamicGuildGood[] = [];

  for (const spec of VAN_BAO_COMMON_GOOD_IDS) {
    const item = ITEM_MAP[spec.itemId] ?? ALL_ITEMS.find((i) => i.id === spec.itemId);
    if (!item || isItemSectExclusive(item)) continue;
    const evalOutcome = governSupplyPoolCandidate(
      item,
      {
        sourceType: 'merchant_guild',
        sourceId: 'van_bao_thuong_minh',
        continentId: spec.continentOriginId,
        isSecretStock: spec.isSecretStock,
        minOrgRank: spec.minOrgRank,
        worldDay: world.day,
        domains: ['common', 'items', 'shops'],
      },
      { flowId: 'merchant_guild_refresh' }
    );
    if (!evalOutcome.accepted) continue;
    const prev = byId.get(spec.itemId);
    const warShock = isContinentAtWar(world, spec.continentOriginId);
    const maxQty = Math.max(1, warShock ? Math.max(1, spec.baseQty - 1) : spec.baseQty);
    const supplyTag: DynamicGuildGood['supplyTag'] = warShock
      ? 'chien_su_tang_gia'
      : spec.isSecretStock
        ? 'khan_hiem'
        : maxQty >= 4
          ? 'du_da'
          : 'binh_thuong';
    const priceMult =
      supplyTag === 'chien_su_tang_gia'
        ? 1.28
        : supplyTag === 'khan_hiem'
          ? 1.15
          : supplyTag === 'du_da'
            ? 0.96
            : 1.04;
    const dynamicPrice = Math.max(15, Math.round(item.price * priceMult));
    const shouldRestock = !prev || world.day - (world.specialOrganizations?.lastRefreshDay ?? 0) >= 15;
    out.push({
      itemId: spec.itemId,
      qty: shouldRestock ? maxQty : clamp(prev.qty, 0, maxQty),
      maxQty,
      basePrice: item.price,
      dynamicPrice,
      supplyTag,
      minOrgRank: spec.minOrgRank,
      isSecretStock: spec.isSecretStock,
      continentOriginId: spec.continentOriginId,
    });
  }
  return out;
}

export function generateCaravanMissions(world: WorldState, existing: CaravanMissionState[] = []): CaravanMissionState[] {
  const keep = existing.filter((m) => m.status === 'in_transit' || m.status === 'open');
  if (keep.filter((m) => m.status === 'open').length >= 3) return keep;

  const routes: Array<{
    from: string;
    to: string;
    fromCont: ContinentId;
    toCont: ContinentId;
    cargo: string;
    value: number;
    days: number;
    baseRisk: number;
    minRank: number;
  }> = [
    {
      from: 'pham_nhan_thanh',
      to: 'loc_bh_tuyet_ngan_thanh',
      fromCont: 'chau_dong_lam',
      toCont: 'chau_bac_huyen',
      cargo: 'Hàng dược liệu Đông Lâm',
      value: 420,
      days: 12,
      baseRisk: 18,
      minRank: 0,
    },
    {
      from: 'loc_bh_tuyet_ngan_thanh',
      to: 'loc_nv_xich_viem_do_thanh',
      fromCont: 'chau_bac_huyen',
      toCont: 'chau_nam_viem',
      cargo: 'Băng ngọc trấn nhiệt',
      value: 680,
      days: 14,
      baseRisk: 26,
      minRank: 1,
    },
    {
      from: 'loc_nv_xich_viem_do_thanh',
      to: 'loc_tk_kiem_tong',
      fromCont: 'chau_nam_viem',
      toCont: 'chau_tay_kim',
      cargo: 'Xích tinh luyện khí',
      value: 920,
      days: 16,
      baseRisk: 32,
      minRank: 2,
    },
    {
      from: 'loc_tk_kiem_tong',
      to: 'loc_th_thuong_hai_de_cang',
      fromCont: 'chau_tay_kim',
      toCont: 'chau_thuong_hai',
      cargo: 'Lô kiếm phôi thượng cổ',
      value: 1400,
      days: 18,
      baseRisk: 38,
      minRank: 3,
    },
  ];

  const out = [...keep];
  for (let i = 0; i < routes.length && out.filter((m) => m.status === 'open').length < 3; i++) {
    const r = routes[i];
    if (out.some((m) => m.fromLocationId === r.from && m.toLocationId === r.to && m.status === 'open')) {
      continue;
    }
    const warBonus = isContinentAtWar(world, r.fromCont) || isContinentAtWar(world, r.toCont) ? 14 : 0;
    out.push({
      id: `car_${world.day}_${i}`,
      fromLocationId: r.from,
      toLocationId: r.to,
      fromContinentId: r.fromCont,
      toContinentId: r.toCont,
      cargoName: r.cargo,
      cargoValueStones: r.value,
      rewardStones: Math.round(r.value * 0.42 + warBonus * 8),
      rewardContrib: 35 + r.minRank * 20,
      minOrgRank: r.minRank,
      riskPct: clamp(r.baseRisk + warBonus, 10, 68),
      durationDays: r.days,
      status: 'open',
    });
  }
  return out;
}

export function ensureSpecialOrgWorldState(
  world: WorldState,
  npcs: NpcState[]
): SpecialOrgWorldState {
  const existing = world.specialOrganizations;
  if (existing && existing.lastRefreshDay > 0) {
    return existing;
  }
  return {
    assassinationContracts: generateAssassinationContracts(world, npcs, existing?.assassinationContracts ?? []),
    npcHiredActions: existing?.npcHiredActions ?? [],
    intelCatalog: refreshVanTriIntelCatalog(world, npcs, existing?.intelCatalog ?? []),
    merchantGoods: refreshVanBaoMarketGoods(world, existing?.merchantGoods ?? []),
    caravanMissions: generateCaravanMissions(world, existing?.caravanMissions ?? []),
    conflictLog: existing?.conflictLog ?? [],
    secretAuctionActiveUntilDay: existing?.secretAuctionActiveUntilDay,
    lastRefreshDay: world.day || 1,
  };
}

// ---------------------------------------------------------------------------
// 4. MEMBERSHIP & RANK ACTIONS
// ---------------------------------------------------------------------------

export function canJoinSpecialOrg(
  player: PlayerState,
  world: WorldState,
  orgId: SpecialOrgId
): { ok: boolean; reason?: string; atBranch: boolean } {
  const org = SPECIAL_ORG_MAP[orgId];
  if (!org) return { ok: false, reason: 'Tổ chức không tồn tại.', atBranch: false };
  const existing = player.specialOrgMemberships?.[orgId];
  if (existing?.banned) return { ok: false, reason: `Ngươi đã bị ${org.name} khai trừ vĩnh viễn.`, atBranch: false };
  if (existing) return { ok: false, reason: `Ngươi đã là thành viên của ${org.name}.`, atBranch: true };
  const atBranch = org.branches.some((b) => b.locationId === world.locationId);
  if (!atBranch) {
    const first = org.branches.find((b) => b.continentId === resolveContinentId(world.locationId)) ?? org.branches[0];
    return {
      ok: false,
      atBranch: false,
      reason: `Hãy tới phân đà ${first.branchName} để ghi danh gia nhập ${org.name}.`,
    };
  }
  if (player.realmIndex < org.minJoinRealm) {
    const reqName = REALMS[org.minJoinRealm]?.name ?? `Cảnh giới ${org.minJoinRealm}`;
    return { ok: false, atBranch: true, reason: `Cần tối thiểu ${reqName} để gia nhập ${org.name}.` };
  }
  if (player.spiritStones < org.entryCostStones) {
    return { ok: false, atBranch: true, reason: `Cần ${org.entryCostStones} linh thạch nộp phí bảo lãnh nhập hội.` };
  }
  return { ok: true, atBranch: true };
}

export function joinSpecialOrg(
  ctx: OrgActionContext,
  orgId: SpecialOrgId
): { ctx: OrgActionContext; ok: boolean; message: string } {
  const check = canJoinSpecialOrg(ctx.player, ctx.world, orgId);
  if (!check.ok) return { ctx, ok: false, message: check.reason ?? 'Không thể gia nhập.' };
  const org = SPECIAL_ORG_MAP[orgId];
  const membership: SpecialOrgMembershipState = {
    orgId,
    joinedDay: ctx.world.day,
    rank: 0,
    contribution: 15,
    reputation: 10,
    completedMissions: 0,
  };
  let nextPlayer: PlayerState = {
    ...ctx.player,
    spiritStones: Math.max(0, ctx.player.spiritStones - org.entryCostStones),
    specialOrgMemberships: {
      ...(ctx.player.specialOrgMemberships ?? {}),
      [orgId]: membership,
    },
  };
  let nextWorld: WorldState = {
    ...ctx.world,
    specialOrganizations: ensureSpecialOrgWorldState(ctx.world, ctx.npcs),
  };
  let nextLogs = pushOrgLog(
    ctx.logs,
    ctx.world.day,
    'tong_mon',
    `Gia nhập ${org.name} với danh hiệu ${org.ranks[0].title} (-${org.entryCostStones} LT).`
  );

  // Check if joining Thiên Ảnh Các conflicts with a righteous sect the player currently belongs to
  if (orgId === 'thien_anh_cac') {
    const righteousSectId = getPlayerSectIds(nextPlayer).find((sid) => SECT_MAP[sid]?.alignment === 'Chính đạo');
    if (righteousSectId) {
      const conf = evaluateOrgConflictPenalty(nextPlayer, nextWorld, nextLogs, {
        sourceOrgId: orgId,
        targetFactionId: righteousSectId,
        kind: 'sect_conflict',
        severity: 'minor',
        summary: `Bái nhập ${org.name} khi vẫn mang thân phận đệ tử ${SECT_MAP[righteousSectId]?.name ?? righteousSectId}; nếu bại lộ ám sát sẽ bị trọng phạt.`,
        relationDelta: -6,
        contribLoss: 15,
      });
      nextPlayer = conf.player;
      nextWorld = conf.world;
      nextLogs = conf.logs;
    }
  }

  return {
    ctx: { ...ctx, player: nextPlayer, world: nextWorld, logs: nextLogs },
    ok: true,
    message: `Đã gia nhập ${org.name} (${org.ranks[0].title}).`,
  };
}

export function leaveSpecialOrg(
  ctx: OrgActionContext,
  orgId: SpecialOrgId
): { ctx: OrgActionContext; ok: boolean; message: string } {
  const org = SPECIAL_ORG_MAP[orgId];
  const mem = ctx.player.specialOrgMemberships?.[orgId];
  if (!org || !mem) return { ctx, ok: false, message: 'Ngươi chưa gia nhập tổ chức này.' };
  const nextMembers = { ...(ctx.player.specialOrgMemberships ?? {}) };
  delete nextMembers[orgId];

  let nextWorld = ctx.world;
  if (ctx.world.specialOrganizations) {
    const curOrgState = ctx.world.specialOrganizations;
    if (orgId === 'thien_anh_cac') {
      const nextContracts = curOrgState.assassinationContracts.map((c) =>
        c.status === 'accepted' && c.assignedMode === 'player'
          ? { ...c, status: 'expired' as const, outcomeNote: 'Hủy khế ước do rời khỏi Thiên Ảnh Các.' }
          : c
      );
      nextWorld = { ...ctx.world, specialOrganizations: { ...curOrgState, assassinationContracts: nextContracts } };
    } else if (orgId === 'van_bao_thuong_minh') {
      const nextCaravans = curOrgState.caravanMissions.map((m) =>
        m.status === 'in_transit'
          ? { ...m, status: 'raided' as const, outcomeNote: 'Hủy hộ tống do rời khỏi Vạn Bảo Thương Minh.' }
          : m
      );
      nextWorld = { ...ctx.world, specialOrganizations: { ...curOrgState, caravanMissions: nextCaravans } };
    }
  }

  const nextLogs = pushOrgLog(ctx.logs, ctx.world.day, 'tong_mon', `Rời khỏi ${org.name}. Toàn bộ cống hiến tổ chức bị hủy.`);
  return {
    ctx: { ...ctx, player: { ...ctx.player, specialOrgMemberships: nextMembers }, world: nextWorld, logs: nextLogs },
    ok: true,
    message: `Đã rời khỏi ${org.name}.`,
  };
}

export function promoteSpecialOrgRank(
  ctx: OrgActionContext,
  orgId: SpecialOrgId
): { ctx: OrgActionContext; ok: boolean; message: string } {
  const org = SPECIAL_ORG_MAP[orgId];
  const mem = ctx.player.specialOrgMemberships?.[orgId];
  if (!org || !mem) return { ctx, ok: false, message: 'Ngươi chưa gia nhập tổ chức này.' };
  if (mem.suspendedUntilDay && mem.suspendedUntilDay > ctx.world.day) {
    return { ctx, ok: false, message: `Đang bị đình chỉ quyền hạn đến ngày ${mem.suspendedUntilDay}.` };
  }
  const nextDef = org.ranks[mem.rank + 1];
  if (!nextDef) return { ctx, ok: false, message: `Ngươi đã đạt địa vị cao nhất tại ${org.name}.` };
  if (ctx.player.realmIndex < nextDef.minRealm) {
    return { ctx, ok: false, message: `Cần đạt cảnh giới ${REALMS[nextDef.minRealm]?.name ?? nextDef.minRealm}.` };
  }
  if (mem.contribution < nextDef.minContrib) {
    return { ctx, ok: false, message: `Cần ${nextDef.minContrib} cống hiến ${org.shortName} (hiện có ${mem.contribution}).` };
  }
  const nextMembers = {
    ...(ctx.player.specialOrgMemberships ?? {}),
    [orgId]: { ...mem, rank: nextDef.rank },
  };
  const msg = `Thăng cấp tại ${org.name} lên ${nextDef.title}!`;
  return {
    ctx: { ...ctx, player: { ...ctx.player, specialOrgMemberships: nextMembers }, logs: pushOrgLog(ctx.logs, ctx.world.day, 'tong_mon', msg) },
    ok: true,
    message: msg,
  };
}

// ---------------------------------------------------------------------------
// 5. THIÊN ẢNH CÁC ACTIONS
// ---------------------------------------------------------------------------

export function acceptAssassinationContract(
  ctx: OrgActionContext,
  contractId: string
): { ctx: OrgActionContext; ok: boolean; message: string } {
  const mem = ctx.player.specialOrgMemberships?.thien_anh_cac;
  if (!mem) return { ctx, ok: false, message: 'Cần gia nhập Thiên Ảnh Các để nhận khế ước ám sát.' };
  if (mem.suspendedUntilDay && mem.suspendedUntilDay > ctx.world.day) {
    return { ctx, ok: false, message: `Quyền nhận khế ước đang bị đình chỉ đến ngày ${mem.suspendedUntilDay}.` };
  }
  const orgState = ensureSpecialOrgWorldState(ctx.world, ctx.npcs);
  const contract = orgState.assassinationContracts.find((c) => c.id === contractId);
  if (!contract || contract.status !== 'open') {
    return { ctx, ok: false, message: 'Khế ước không tồn tại hoặc đã khép lại.' };
  }
  const target = ctx.npcs.find((n) => n.id === contract.targetNpcId && n.alive);
  if (!target) {
    const expiredContracts = orgState.assassinationContracts.map((c) =>
      c.id === contractId ? { ...c, status: 'expired' as const, outcomeNote: 'Mục tiêu đã vẫn lạc hoặc biến mất.' } : c
    );
    return {
      ctx: { ...ctx, world: { ...ctx.world, specialOrganizations: { ...orgState, assassinationContracts: expiredContracts } } },
      ok: false,
      message: 'Mục tiêu đã vẫn lạc hoặc không còn tồn tại; khế ước tự động hủy bỏ.',
    };
  }
  if (contract.expiryDay <= ctx.world.day) {
    return { ctx, ok: false, message: 'Khế ước này đã hết hạn.' };
  }
  if (mem.rank < contract.minOrgRank) {
    return { ctx, ok: false, message: `Cần chức vị ${SPECIAL_ORG_MAP.thien_anh_cac.ranks[contract.minOrgRank].title} trở lên.` };
  }
  const nextContracts = orgState.assassinationContracts.map((c) =>
    c.id === contractId ? { ...c, status: 'accepted' as const, assignedMode: 'player' as const } : c
  );
  const msg = `Đã nhận khế ước ám sát ${contract.targetName} (Thưởng ${contract.rewardStones} LT, +${contract.rewardContrib} CH).`;
  return {
    ctx: {
      ...ctx,
      world: { ...ctx.world, specialOrganizations: { ...orgState, assassinationContracts: nextContracts } },
      logs: pushOrgLog(ctx.logs, ctx.world.day, 'tong_mon', msg),
    },
    ok: true,
    message: msg,
  };
}

export function executeAssassinationAttempt(
  ctx: OrgActionContext,
  contractId: string
): { ctx: OrgActionContext; ok: boolean; succeeded: boolean; message: string } {
  const mem = ctx.player.specialOrgMemberships?.thien_anh_cac;
  if (!mem) return { ctx, ok: false, succeeded: false, message: 'Cần gia nhập Thiên Ảnh Các.' };
  const orgState = ensureSpecialOrgWorldState(ctx.world, ctx.npcs);
  const contract = orgState.assassinationContracts.find((c) => c.id === contractId);
  if (!contract || contract.status !== 'accepted') {
    return { ctx, ok: false, succeeded: false, message: 'Hãy nhận khế ước trước khi hành động.' };
  }

  let nextWorld = ensureSimRngOnWorld({ ...ctx.world, specialOrganizations: orgState });
  let nextNpcs = ctx.npcs.map((n) => ({ ...n, memories: [...n.memories] }));
  let nextPlayer = { ...ctx.player };
  let nextLogs = ctx.logs;

  const targetIdx = nextNpcs.findIndex((n) => n.id === contract.targetNpcId);
  const target = targetIdx >= 0 ? nextNpcs[targetIdx] : null;
  if (!target || !target.alive) {
    const nextContracts = orgState.assassinationContracts.map((c) =>
      c.id === contractId ? { ...c, status: 'expired' as const, outcomeNote: 'Mục tiêu đã vẫn lạc trước đó.' } : c
    );
    return {
      ctx: { ...ctx, world: { ...nextWorld, specialOrganizations: { ...orgState, assassinationContracts: nextContracts } } },
      ok: true,
      succeeded: false,
      message: 'Mục tiêu đã vẫn lạc trước khi ra tay; khế ước hủy bỏ.',
    };
  }

  const playerPower = 40 + nextPlayer.realmIndex * 35 + nextPlayer.stage * 3 + mem.rank * 12;
  const chance = clamp(
    contract.successChanceBase + Math.round((playerPower - contract.guardStrength) * 0.45),
    15,
    92
  );
  const roll = nextWorldRandom(nextWorld) * 100;
  const succeeded = roll <= chance;

  if (succeeded) {
    const deadRes = markNpcDead(
      target,
      nextWorld,
      nextLogs,
      'Bị sát thủ Thiên Ảnh Các ám sát',
      `Ám sát chấn động: ${target.name} vẫn lạc`
    );
    nextWorld = deadRes.world;
    nextLogs = deadRes.logs;

    nextPlayer = {
      ...nextPlayer,
      spiritStones: nextPlayer.spiritStones + contract.rewardStones,
      karma: nextPlayer.karma - 22,
      specialOrgMemberships: {
        ...(nextPlayer.specialOrgMemberships ?? {}),
        thien_anh_cac: {
          ...mem,
          contribution: mem.contribution + contract.rewardContrib,
          completedMissions: mem.completedMissions + 1,
          reputation: mem.reputation + 15,
          lastMissionDay: nextWorld.day,
        },
      },
    };

    const nextContracts = (nextWorld.specialOrganizations?.assassinationContracts ?? orgState.assassinationContracts).map((c) =>
      c.id === contractId
        ? { ...c, status: 'completed' as const, outcomeNote: `Thành công ngày ${nextWorld.day} (tỷ lệ ${chance}%).` }
        : c
    );
    nextWorld = {
      ...nextWorld,
      specialOrganizations: {
        ...ensureSpecialOrgWorldState(nextWorld, nextNpcs),
        assassinationContracts: nextContracts,
      },
    };

    // Exposure risk if target belongs to a faction (higher if same sect!)
    const exposed = nextWorldRandom(nextWorld) * 100 < (target.factionId ? 28 : 10);
    if (exposed && target.factionId) {
      const conf = evaluateOrgConflictPenalty(nextPlayer, nextWorld, nextLogs, {
        sourceOrgId: 'thien_anh_cac',
        targetFactionId: target.factionId,
        kind: 'assassin_exposed',
        severity: getPlayerSectIds(nextPlayer).includes(target.factionId) ? 'severe' : 'major',
        summary: `Bị lộ dấu vết khi ám sát ${target.name} thuộc ${SECT_MAP[target.factionId]?.name ?? target.factionId}.`,
        relationDelta: -45,
        bountyAdded: 220 + target.realmIndex * 90,
        expelIfSameSect: true,
      });
      nextPlayer = conf.player;
      nextWorld = conf.world;
      nextLogs = conf.logs;
    }

    const msg = `Ám sát thành công ${target.name}! Nhận ${contract.rewardStones} LT & +${contract.rewardContrib} CH Thiên Ảnh.`;
    return { ctx: { player: nextPlayer, world: nextWorld, npcs: nextNpcs, logs: nextLogs }, ok: true, succeeded: true, message: msg };
  }

  // Failed attempt: counter-bounty, injury, faction relation drop
  const nextHp = Math.max(1, Math.round(nextPlayer.stats.hp * 0.72));
  nextPlayer = {
    ...nextPlayer,
    stats: { ...nextPlayer.stats, hp: nextHp },
    injuryLevel: Math.min(3, nextPlayer.injuryLevel + 1),
    sectWantedBounty: (nextPlayer.sectWantedBounty ?? 0) + 120 + target.realmIndex * 50,
  };
  nextNpcs[targetIdx] = {
    ...target,
    relation: clamp(target.relation - 35, -100, 100),
    memories: [{ day: nextWorld.day, text: `Bị kẻ hành thích tập kích hụt.` }, ...target.memories].slice(0, 8),
  };

  const nextContracts = orgState.assassinationContracts.map((c) =>
    c.id === contractId
      ? { ...c, status: 'countered' as const, outcomeNote: `Thất bại ngày ${nextWorld.day} (tỷ lệ ${chance}%), bị phát lệnh phản truy nã.` }
      : c
  );
  nextWorld = {
    ...nextWorld,
    specialOrganizations: {
      ...orgState,
      assassinationContracts: nextContracts,
    },
  };
  if (target.factionId) {
    const conf = evaluateOrgConflictPenalty(nextPlayer, nextWorld, nextLogs, {
      sourceOrgId: 'thien_anh_cac',
      targetFactionId: target.factionId,
      kind: 'bounty_placed',
      severity: 'major',
      summary: `Hành thích hụt ${target.name} tại ${LOCATION_MAP[target.locationId]?.name ?? target.locationId}, bị phát lệnh truy nã.`,
      relationDelta: -30,
      bountyAdded: 180,
      suspendedDays: 12,
      expelIfSameSect: true,
    });
    nextPlayer = conf.player;
    nextWorld = conf.world;
    nextLogs = conf.logs;
  } else {
    nextLogs = pushOrgLog(nextLogs, nextWorld.day, 'tong_mon', `Ám sát ${target.name} thất bại! Bị thương nhẹ & tăng tiền truy nã.`);
  }

  return {
    ctx: { player: nextPlayer, world: nextWorld, npcs: nextNpcs, logs: nextLogs },
    ok: true,
    succeeded: false,
    message: `Ám sát ${target.name} thất bại! Bị trọng thương và truy nã ngược.`,
  };
}

export function hireOrgEscortOrHit(
  ctx: OrgActionContext,
  kind: 'bodyguard' | 'assassin_hit',
  targetNpcId?: string
): { ctx: OrgActionContext; ok: boolean; message: string } {
  const mem = ctx.player.specialOrgMemberships?.thien_anh_cac;
  if (!mem) return { ctx, ok: false, message: 'Cần gia nhập Thiên Ảnh Các để thuê ám vệ hoặc đặt ám sát.' };
  if (mem.suspendedUntilDay && mem.suspendedUntilDay > ctx.world.day) {
    return { ctx, ok: false, message: `Quyền giao dịch đang bị đình chỉ đến ngày ${mem.suspendedUntilDay}.` };
  }
  const orgState = ensureSpecialOrgWorldState(ctx.world, ctx.npcs);
  const discPct = SPECIAL_ORG_MAP.thien_anh_cac.ranks[mem.rank]?.discountPct ?? 0;

  if (kind === 'bodyguard') {
    const cost = Math.max(80, Math.round(180 * (1 - discPct / 100)));
    if (ctx.player.spiritStones < cost) return { ctx, ok: false, message: `Cần ${cost} LT để thuê ám vệ hộ pháp 30 ngày.` };
    const rec: EscortHireRecord = {
      id: `hire_bg_${ctx.world.day}_${orgState.npcHiredActions.length + 1}`,
      day: ctx.world.day,
      orgId: 'thien_anh_cac',
      kind: 'bodyguard',
      targetId: 'player',
      targetName: ctx.player.name,
      costStones: cost,
      durationDays: 30,
      expiresDay: ctx.world.day + 30,
      resolved: false,
      outcomeNote: 'Ám vệ đang hộ tống bí mật (30 ngày).',
    };
    const msg = `Thuê thành công ám vệ Thiên Ảnh bảo hộ 30 ngày (-${cost} LT).`;
    return {
      ctx: {
        ...ctx,
        player: { ...ctx.player, spiritStones: ctx.player.spiritStones - cost },
        world: { ...ctx.world, specialOrganizations: { ...orgState, npcHiredActions: [rec, ...orgState.npcHiredActions].slice(0, 30) } },
        logs: pushOrgLog(ctx.logs, ctx.world.day, 'tong_mon', msg),
      },
      ok: true,
      message: msg,
    };
  }

  const target = ctx.npcs.find((n) => n.id === targetNpcId && n.alive);
  if (!target) return { ctx, ok: false, message: 'Mục tiêu không tồn tại hoặc đã vẫn lạc.' };
  const cost = Math.max(200, Math.round((260 + target.realmIndex * 240) * (1 - discPct / 100)));
  if (ctx.player.spiritStones < cost) return { ctx, ok: false, message: `Cần ${cost} LT để thuê sát thủ ám sát ${target.name}.` };

  const rec: EscortHireRecord = {
    id: `hire_hit_${ctx.world.day}_${target.id}`,
    day: ctx.world.day,
    orgId: 'thien_anh_cac',
    kind: 'assassin_hit',
    targetId: target.id,
    targetName: target.name,
    costStones: cost,
    durationDays: 7,
    expiresDay: ctx.world.day + 7,
    resolved: false,
    outcomeNote: `Sát thủ đang áp sát ${target.name}, dự kiến ra tay sau 7 ngày.`,
  };
  const msg = `Đã đặt ám sát ${target.name} (-${cost} LT). Kết quả sẽ được báo về sau 7 ngày.`;
  return {
    ctx: {
      ...ctx,
      player: { ...ctx.player, spiritStones: ctx.player.spiritStones - cost },
      world: { ...ctx.world, specialOrganizations: { ...orgState, npcHiredActions: [rec, ...orgState.npcHiredActions].slice(0, 30) } },
      logs: pushOrgLog(ctx.logs, ctx.world.day, 'tong_mon', msg),
    },
    ok: true,
    message: msg,
  };
}

// ---------------------------------------------------------------------------
// 6. VẠN TRI CÁC ACTIONS
// ---------------------------------------------------------------------------

export function purchaseOrgIntel(
  ctx: OrgActionContext,
  intelId: string
): { ctx: OrgActionContext; ok: boolean; message: string; intel?: OrgIntelItem } {
  const mem = ctx.player.specialOrgMemberships?.van_tri_cac;
  if (!mem) return { ctx, ok: false, message: 'Cần gia nhập Vạn Tri Các để mua tình báo.' };
  if (mem.suspendedUntilDay && mem.suspendedUntilDay > ctx.world.day) {
    return { ctx, ok: false, message: `Quyền mua tin đang bị đình chỉ đến ngày ${mem.suspendedUntilDay}.` };
  }
  const orgState = ensureSpecialOrgWorldState(ctx.world, ctx.npcs);
  const intel = orgState.intelCatalog.find((i) => i.id === intelId);
  if (!intel) return { ctx, ok: false, message: 'Không tìm thấy mẩu tin này.' };
  if (intel.purchased) return { ctx, ok: true, intel, message: 'Ngươi đã sở hữu tin tình báo này.' };
  if (intel.expiryDay <= ctx.world.day) {
    return { ctx, ok: false, message: 'Mẩu tin tình báo này đã hết hạn.' };
  }
  if (mem.rank < intel.minOrgRank) {
    return { ctx, ok: false, message: `Cần cấp ${SPECIAL_ORG_MAP.van_tri_cac.ranks[intel.minOrgRank].title} trở lên.` };
  }
  const discPct = SPECIAL_ORG_MAP.van_tri_cac.ranks[mem.rank]?.discountPct ?? 0;
  const price = getIntelEffectivePrice(intel, ctx.world.day, discPct);
  if (ctx.player.spiritStones < price) {
    return { ctx, ok: false, message: `Cần ${price} LT để mua tin tình báo này.` };
  }
  const updatedIntel: OrgIntelItem = { ...intel, purchased: true };
  const nextCatalog = orgState.intelCatalog.map((i) => (i.id === intelId ? updatedIntel : i));
  const nextPlayer: PlayerState = {
    ...ctx.player,
    spiritStones: ctx.player.spiritStones - price,
    specialOrgMemberships: {
      ...(ctx.player.specialOrgMemberships ?? {}),
      van_tri_cac: {
        ...mem,
        contribution: mem.contribution + 12,
        completedMissions: mem.completedMissions + 1,
      },
    },
  };
  const msg = `Mua tình báo [${intel.title}] (-${price} LT, +12 CH Vạn Tri).`;
  return {
    ctx: {
      ...ctx,
      player: nextPlayer,
      world: { ...ctx.world, specialOrganizations: { ...orgState, intelCatalog: nextCatalog } },
      logs: pushOrgLog(ctx.logs, ctx.world.day, 'the_gioi', msg),
    },
    ok: true,
    intel: updatedIntel,
    message: msg,
  };
}

// ---------------------------------------------------------------------------
// 7. VẠN BẢO THƯƠNG MINH ACTIONS
// ---------------------------------------------------------------------------

export function buySpecialOrgGood(
  ctx: OrgActionContext,
  itemId: string,
  qty = 1
): { ctx: OrgActionContext; ok: boolean; message: string } {
  if (!Number.isInteger(qty) || qty <= 0) return { ctx, ok: false, message: 'Số lượng không hợp lệ.' };
  const mem = ctx.player.specialOrgMemberships?.van_bao_thuong_minh;
  if (!mem) return { ctx, ok: false, message: 'Cần gia nhập Vạn Bảo Thương Minh để giao dịch kho hàng liên châu.' };
  if (mem.suspendedUntilDay && mem.suspendedUntilDay > ctx.world.day) {
    return { ctx, ok: false, message: `Quyền giao dịch đang bị đình chỉ đến ngày ${mem.suspendedUntilDay}.` };
  }
  const orgState = ensureSpecialOrgWorldState(ctx.world, ctx.npcs);
  const good = orgState.merchantGoods.find((g) => g.itemId === itemId);
  if (!good) return { ctx, ok: false, message: 'Vật phẩm hiện không có trong kho Vạn Bảo.' };
  if (!Number.isFinite(good.dynamicPrice) || good.dynamicPrice <= 0) {
    return { ctx, ok: false, message: 'Giá vật phẩm hiện không hợp lệ.' };
  }
  if (mem.rank < good.minOrgRank) {
    return { ctx, ok: false, message: `Cần chức vị ${SPECIAL_ORG_MAP.van_bao_thuong_minh.ranks[good.minOrgRank].title} trở lên.` };
  }
  if (good.qty < qty) return { ctx, ok: false, message: `Kho liên châu chỉ còn ${good.qty} món.` };
  const discPct = SPECIAL_ORG_MAP.van_bao_thuong_minh.ranks[mem.rank]?.discountPct ?? 0;
  const unitPrice = Math.max(10, Math.round(good.dynamicPrice * (1 - discPct / 100)));
  const totalCost = unitPrice * qty;
  if (ctx.player.spiritStones < totalCost) return { ctx, ok: false, message: `Cần ${totalCost} LT.` };

  const item = ITEM_MAP[itemId] ?? ALL_ITEMS.find((i) => i.id === itemId);
  if (!item) return { ctx, ok: false, message: 'Vật phẩm không hợp lệ.' };
  const contribGain = Math.min(35, 8 * qty);
  let rejectReason: string | undefined;
  const txOutcome = governEconomyTransaction({
    currentState: ctx.player,
    transactionType: 'merchant_guild_purchase',
    source: 'van_bao_thuong_minh',
    target: ctx.player.name,
    playerId: ctx.player.name,
    currencyDeltas: [
      { currency: 'spiritStones', before: ctx.player.spiritStones, delta: -totalCost, expectedTotalPrice: totalCost },
      { currency: 'specialOrgContribution', before: mem.contribution, delta: contribGain },
    ],
    outputResources: [{ itemId, qty, sourceType: 'merchant_guild' }],
    worldDay: ctx.world.day,
    locationId: ctx.world.locationId,
    generationReason: `merchant_guild_buy:${itemId}:x${qty}`,
    commit: () => {
      const buyOutcome = governPlayerItemCommit(
        ctx.player,
        item,
        qty,
        {
          sourceType: 'shop',
          sourceLabel: 'Vạn Bảo Thương Minh',
          locationName: LOCATION_MAP[ctx.world.locationId]?.name,
          day: ctx.world.day,
        },
        {
          sourceType: 'merchant_guild',
          sourceId: 'van_bao_thuong_minh',
          locationId: ctx.world.locationId,
          continentId: good.continentOriginId,
          isSecretStock: good.isSecretStock,
          minOrgRank: good.minOrgRank,
          worldDay: ctx.world.day,
          playerRealmIndex: ctx.player.realmIndex,
          domains: ['common', 'items', 'shops'],
        },
        () => {
          const existing = ctx.player.inventory.find((i) => i.itemId === itemId);
          const nextInv = existing
            ? ctx.player.inventory.map((i) => (i.itemId === itemId ? { ...i, qty: i.qty + qty } : i))
            : [...ctx.player.inventory, { itemId, qty }];
          return {
            ...ctx.player,
            spiritStones: ctx.player.spiritStones - totalCost,
            inventory: nextInv,
            specialOrgMemberships: {
              ...(ctx.player.specialOrgMemberships ?? {}),
              van_bao_thuong_minh: {
                ...mem,
                contribution: mem.contribution + contribGain,
              },
            },
          };
        },
        { flowId: 'merchant_guild_buy' }
      );
      if (!buyOutcome.committed) {
        rejectReason =
          buyOutcome.rejectedRecord?.reason ??
          buyOutcome.error ??
          `Thiên Đạo từ chối giao dịch ${item.name} tại Vạn Bảo Thương Minh.`;
        throw new Error(rejectReason);
      }
      return buyOutcome.state;
    },
    verifyPostconditions: (next) => ({
      ok: Number.isFinite(next.spiritStones) && next.spiritStones >= 0,
      reason: 'Số dư linh thạch sau giao dịch Vạn Bảo không hợp lệ.',
    }),
  });
  if (!txOutcome.committed) {
    return {
      ctx,
      ok: false,
      message: rejectReason ?? txOutcome.error ?? `Thiên Đạo từ chối giao dịch ${item.name} tại Vạn Bảo Thương Minh.`,
    };
  }
  const nextPlayer = txOutcome.state;
  const nextGoods = orgState.merchantGoods.map((g) => (g.itemId === itemId ? { ...g, qty: g.qty - qty } : g));
  const msg = `Mua ${item?.name ?? itemId} x${qty} tại Vạn Bảo Thương Minh (-${totalCost} LT, chiết khấu ${discPct}%).`;
  return {
    ctx: {
      ...ctx,
      player: nextPlayer,
      world: { ...ctx.world, specialOrganizations: { ...orgState, merchantGoods: nextGoods } },
      logs: pushOrgLog(ctx.logs, ctx.world.day, 'the_gioi', msg),
    },
    ok: true,
    message: msg,
  };
}

export function acceptCaravanMission(
  ctx: OrgActionContext,
  missionId: string
): { ctx: OrgActionContext; ok: boolean; message: string } {
  const mem = ctx.player.specialOrgMemberships?.van_bao_thuong_minh;
  if (!mem) return { ctx, ok: false, message: 'Cần gia nhập Vạn Bảo Thương Minh.' };
  if (mem.suspendedUntilDay && mem.suspendedUntilDay > ctx.world.day) {
    return { ctx, ok: false, message: `Quyền nhận nhiệm vụ đang bị đình chỉ đến ngày ${mem.suspendedUntilDay}.` };
  }
  const orgState = ensureSpecialOrgWorldState(ctx.world, ctx.npcs);
  const mission = orgState.caravanMissions.find((m) => m.id === missionId);
  if (!mission || mission.status !== 'open') return { ctx, ok: false, message: 'Thương đoàn không khả dụng.' };
  if (mem.rank < mission.minOrgRank) {
    return { ctx, ok: false, message: `Cần chức vị ${SPECIAL_ORG_MAP.van_bao_thuong_minh.ranks[mission.minOrgRank].title} trở lên.` };
  }
  const nextCaravans = orgState.caravanMissions.map((m) =>
    m.id === missionId
      ? {
          ...m,
          status: 'in_transit' as const,
          startDay: ctx.world.day,
          arrivalDay: ctx.world.day + m.durationDays,
        }
      : m
  );
  const msg = `Nhận hộ tống "${mission.cargoName}" (${mission.durationDays} ngày, rủi ro cướp ${mission.riskPct}%).`;
  return {
    ctx: {
      ...ctx,
      world: { ...ctx.world, specialOrganizations: { ...orgState, caravanMissions: nextCaravans } },
      logs: pushOrgLog(ctx.logs, ctx.world.day, 'the_gioi', msg),
    },
    ok: true,
    message: msg,
  };
}

export function openSecretGuildAuction(
  ctx: OrgActionContext
): { ctx: OrgActionContext; ok: boolean; message: string } {
  const mem = ctx.player.specialOrgMemberships?.van_bao_thuong_minh;
  if (!mem || mem.rank < 2) {
    return { ctx, ok: false, message: 'Cần đạt Thương Đoàn Tổng Quản (bậc 2) tại Vạn Bảo Thương Minh để mở mật thất đấu giá.' };
  }
  const orgState = ensureSpecialOrgWorldState(ctx.world, ctx.npcs);
  const msg = 'Vạn Bảo Thương Minh mở mật thất giao dịch kỳ vật liên châu trong 10 ngày!';
  return {
    ctx: {
      ...ctx,
      world: {
        ...ctx.world,
        specialOrganizations: {
          ...orgState,
          secretAuctionActiveUntilDay: ctx.world.day + 10,
        },
      },
      logs: pushOrgLog(ctx.logs, ctx.world.day, 'dau_gia', msg),
    },
    ok: true,
    message: msg,
  };
}

// ---------------------------------------------------------------------------
// 8. DETERMINISTIC DAILY WORLD SIMULATION TICK
// ---------------------------------------------------------------------------

export function tickSpecialOrganizationsDay(
  playerIn: PlayerState,
  worldIn: WorldState,
  npcsIn: NpcState[],
  logsIn: LogEntry[]
): { player: PlayerState; world: WorldState; npcs: NpcState[]; logs: LogEntry[] } {
  let player = playerIn;
  let world = ensureSimRngOnWorld(worldIn);
  if (world === worldIn) world = { ...worldIn };
  let npcs = npcsIn;
  let npcsCloned = false;
  const ensureNpcsCloned = () => {
    if (!npcsCloned) {
      npcs = npcsIn.map((n) => ({ ...n, memories: [...n.memories] }));
      npcsCloned = true;
    }
    return npcs;
  };
  let logs = logsIn;

  const orgState = ensureSpecialOrgWorldState(world, npcs);
  let nextContracts = orgState.assassinationContracts;
  let contractsChanged = false;
  let nextHires = orgState.npcHiredActions;
  let hiresChanged = false;
  let nextCaravans = orgState.caravanMissions;
  let caravansChanged = false;
  let nextGoods = orgState.merchantGoods;
  let nextIntel = orgState.intelCatalog;
  let intelChanged = false;
  let lastRefreshDay = orgState.lastRefreshDay;
  let stateChanged = world.specialOrganizations !== orgState;

  // Expire stale or dead-target assassination contracts daily (only build alive Set if needed)
  let aliveNpcIds: Set<string> | null = null;
  for (let i = 0; i < nextContracts.length; i++) {
    const c = nextContracts[i];
    if (c.status === 'open' && c.expiryDay <= world.day) {
      if (!contractsChanged) {
        nextContracts = [...nextContracts];
        contractsChanged = true;
      }
      nextContracts[i] = { ...c, status: 'expired' as const, outcomeNote: 'Hết hạn khế ước.' };
    } else if (c.status === 'open' || c.status === 'accepted') {
      if (!aliveNpcIds) {
        aliveNpcIds = new Set();
        for (let j = 0; j < npcs.length; j++) {
          if (npcs[j].alive) aliveNpcIds.add(npcs[j].id);
        }
      }
      if (!aliveNpcIds.has(c.targetNpcId)) {
        if (!contractsChanged) {
          nextContracts = [...nextContracts];
          contractsChanged = true;
        }
        nextContracts[i] = { ...c, status: 'expired' as const, outcomeNote: 'Mục tiêu đã vẫn lạc hoặc biến mất.' };
      }
    }
  }

  // Prune expired unpurchased intel items daily only when at least one expired
  for (let i = 0; i < nextIntel.length; i++) {
    const it = nextIntel[i];
    if (!it.purchased && it.expiryDay <= world.day) {
      nextIntel = nextIntel.filter((x) => x.purchased || x.expiryDay > world.day);
      intelChanged = true;
      break;
    }
  }

  // Resolve hired NPC assassin hits deterministically
  for (let i = 0; i < nextHires.length; i++) {
    const h = nextHires[i];
    if (h.resolved || !h.expiresDay || world.day < h.expiresDay) continue;
    if (!hiresChanged) {
      nextHires = [...nextHires];
      hiresChanged = true;
    }
    if (h.kind === 'bodyguard') {
      nextHires[i] = { ...h, resolved: true, outcomeNote: 'Hết hạn hộ vệ ám vệ.' };
      continue;
    }
    const workingNpcs = ensureNpcsCloned();
    const target = workingNpcs.find((n) => n.id === h.targetId);
    if (!target || !target.alive) {
      nextHires[i] = { ...h, resolved: true, outcomeNote: `${h.targetName} đã vẫn lạc từ trước.` };
      continue;
    }
    const hitChance = clamp(72 - target.realmIndex * 7, 25, 78);
    if (nextWorldRandom(world) * 100 <= hitChance) {
      const deadRes = markNpcDead(
        target,
        world,
        logs,
        'Bị sát thủ Thiên Ảnh Các ám sát theo đơn đặt hàng',
        `Sát thủ ám sát ${target.name}`
      );
      world = deadRes.world;
      logs = deadRes.logs;
      nextHires[i] = { ...h, resolved: true, outcomeNote: `Sát thủ đã hạ gục ${target.name} ngày ${world.day}.` };
    } else {
      nextHires[i] = { ...h, resolved: true, outcomeNote: `Sát thủ thất bại trước hộ vệ của ${target.name}.` };
      logs = pushOrgLog(logs, world.day, 'tong_mon', `Đơn ám sát ${target.name} thất bại; Thiên Ảnh Các đóng khế ước.`);
    }
  }

  // Resolve in-transit merchant caravans deterministically
  for (let i = 0; i < nextCaravans.length; i++) {
    const m = nextCaravans[i];
    if (m.status !== 'in_transit' || !m.arrivalDay || world.day < m.arrivalDay) continue;
    if (!caravansChanged) {
      nextCaravans = [...nextCaravans];
      caravansChanged = true;
    }
    const bodyguardBonus = nextHires.some((h) => h.kind === 'bodyguard' && !h.resolved && (h.expiresDay ?? 0) >= world.day) ? 16 : 0;
    const raidChance = Math.max(4, m.riskPct - bodyguardBonus);
    if (nextWorldRandom(world) * 100 < raidChance) {
      nextCaravans[i] = { ...m, status: 'raided', outcomeNote: `Thương đoàn bị tập kích ngày ${world.day}.` };
      logs = pushOrgLog(logs, world.day, 'the_gioi', `Cảnh báo: Thương đoàn "${m.cargoName}" bị đạo tặc tập kích giữa đường!`);
    } else {
      nextCaravans[i] = { ...m, status: 'completed', outcomeNote: `Đến đích an toàn ngày ${world.day}.` };
      const vbMem = player.specialOrgMemberships?.van_bao_thuong_minh;
      if (vbMem) {
        player = {
          ...player,
          spiritStones: player.spiritStones + m.rewardStones,
          specialOrgMemberships: {
            ...(player.specialOrgMemberships ?? {}),
            van_bao_thuong_minh: {
              ...vbMem,
              contribution: vbMem.contribution + m.rewardContrib,
              completedMissions: vbMem.completedMissions + 1,
            },
          },
        };
        logs = pushOrgLog(logs, world.day, 'the_gioi', `Thương đoàn "${m.cargoName}" hoàn tất lộ trình! Nhận ${m.rewardStones} LT.`);
      } else {
        logs = pushOrgLog(logs, world.day, 'the_gioi', `Thương đoàn "${m.cargoName}" đã đến đích (người chơi không còn trong Vạn Bảo Thương Minh).`);
      }
    }
  }

  // Periodic deterministic refresh every 15 world days
  if (world.day - lastRefreshDay >= 15) {
    lastRefreshDay = world.day;
    nextContracts = generateAssassinationContracts(world, npcs, nextContracts);
    nextIntel = refreshVanTriIntelCatalog(world, npcs, nextIntel);
    nextGoods = refreshVanBaoMarketGoods(world, nextGoods);
    nextCaravans = generateCaravanMissions(world, nextCaravans);
    stateChanged = true;
  }

  if (stateChanged || contractsChanged || hiresChanged || intelChanged || caravansChanged) {
    world = {
      ...world,
      specialOrganizations: {
        ...orgState,
        assassinationContracts: nextContracts,
        npcHiredActions: nextHires,
        intelCatalog: nextIntel,
        merchantGoods: nextGoods,
        caravanMissions: nextCaravans,
        lastRefreshDay,
      },
    };
  }

  return { player, world, npcs, logs };
}
