// ============================================================================
// EXPLORATION MODULE – DISCOVERY & CLUE STATE (Canonical Owner)
// Extracted verbatim from src/engine/realmsRuins.ts with zero behavior change.
// ============================================================================

import { ANCIENT_RUINS, SECRET_REALMS, SECRET_REALM_MAP } from "../../data/phase4Data";
import { STAGE12_CLUE_MAP, STAGE12_INHERITANCE_MAP } from "../../data/stage12/explorationData";
import type {
  CollectedClueRecord,
  ExplorationJournalEntry,
  LogEntry,
  PlayerExplorationState,
  PlayerState,
  WorldExplorationState,
  WorldState,
} from "../../types/game";
import { p4Log } from "../crafting/primitives";
import { ensureRuinProgress } from "./ruinsState";

export function getDefaultDiscoveredRealmIds(): string[] {
  return SECRET_REALMS.filter((r) => !r.hiddenUntilDiscovered).map((r) => r.id);
}

export function createInitialExplorationState(): PlayerExplorationState {
  return {
    discoveredRealmIds: getDefaultDiscoveredRealmIds(),
    discoveredRuinIds: ANCIENT_RUINS.filter((r) => !r.clueRequired).map((r) => r.id),
    suspectedRegionHints: {},
    collectedClues: {},
    locationSecrets: {},
    triggeredOpportunityIds: [],
    claimedOpportunityIds: [],
    inheritanceChains: {},
    majorChoices: [],
    journalEntries: [],
    processedEventIds: [],
  };
}

export function ensureExplorationState(player: PlayerState): PlayerState {
  const defaults = createInitialExplorationState();
  const cur = player.explorationState;
  const ruinClues = player.ruinProgress?.discoveredClues ?? [];
  const defaultDiscovered = new Set(defaults.discoveredRealmIds);

  if (!cur) {
    const collectedFromRuins: Record<string, CollectedClueRecord> = {};
    for (const cid of ruinClues) {
      const def = STAGE12_CLUE_MAP[cid];
      if (def) {
        collectedFromRuins[cid] = {
          id: def.id,
          title: def.title,
          detail: def.detail,
          targetType: def.targetType,
          targetId: def.targetId,
          regionId: def.regionId,
          locationId: def.locationId,
          sourceLabel: 'Di tích cổ',
          discoveredDay: 1,
        };
        if (def.targetType === 'realm') defaultDiscovered.add(def.targetId);
      }
    }
    return {
      ...player,
      explorationState: {
        ...defaults,
        discoveredRealmIds: Array.from(defaultDiscovered),
        collectedClues: collectedFromRuins,
      },
    };
  }

  const discoveredRealmSet = new Set<string>([
    ...defaults.discoveredRealmIds,
    ...(Array.isArray(cur.discoveredRealmIds) ? cur.discoveredRealmIds : []),
  ]);

  const collectedClues: Record<string, CollectedClueRecord> = {
    ...(cur.collectedClues && typeof cur.collectedClues === 'object' ? cur.collectedClues : {}),
  };
  for (const cid of ruinClues) {
    if (!collectedClues[cid] && STAGE12_CLUE_MAP[cid]) {
      const def = STAGE12_CLUE_MAP[cid];
      collectedClues[cid] = {
        id: def.id,
        title: def.title,
        detail: def.detail,
        targetType: def.targetType,
        targetId: def.targetId,
        regionId: def.regionId,
        locationId: def.locationId,
        sourceLabel: 'Di tích cổ',
        discoveredDay: 1,
      };
      if (def.targetType === 'realm') discoveredRealmSet.add(def.targetId);
    }
  }

  const normalized: PlayerExplorationState = {
    discoveredRealmIds: Array.from(discoveredRealmSet),
    discoveredRuinIds: Array.from(
      new Set([
        ...defaults.discoveredRuinIds,
        ...(Array.isArray(cur.discoveredRuinIds) ? cur.discoveredRuinIds : []),
      ])
    ),
    suspectedRegionHints:
      cur.suspectedRegionHints && typeof cur.suspectedRegionHints === 'object'
        ? { ...cur.suspectedRegionHints }
        : {},
    collectedClues,
    locationSecrets:
      cur.locationSecrets && typeof cur.locationSecrets === 'object' ? { ...cur.locationSecrets } : {},
    triggeredOpportunityIds: Array.isArray(cur.triggeredOpportunityIds)
      ? Array.from(new Set(cur.triggeredOpportunityIds))
      : [],
    claimedOpportunityIds: Array.from(
      new Set([
        ...(Array.isArray(cur.claimedOpportunityIds) ? cur.claimedOpportunityIds : []),
        ...(player.ruinProgress?.claimedInheritanceIds ?? []),
      ])
    ),
    inheritanceChains:
      cur.inheritanceChains && typeof cur.inheritanceChains === 'object' ? { ...cur.inheritanceChains } : {},
    majorChoices: Array.isArray(cur.majorChoices) ? cur.majorChoices.slice(0, 60) : [],
    journalEntries: Array.isArray(cur.journalEntries) ? cur.journalEntries.slice(0, 120) : [],
    processedEventIds: Array.isArray(cur.processedEventIds)
      ? Array.from(new Set(cur.processedEventIds)).slice(-200)
      : [],
  };

  return {
    ...player,
    explorationState: normalized,
  };
}

export function createInitialWorldExplorationState(): WorldExplorationState {
  return {
    npcRealmEvents: {},
    factionRealmContests: {},
    activeRealmAnomalies: {},
  };
}

export function ensureWorldExplorationState(world: WorldState): WorldState {
  const cur = world.explorationWorld;
  if (
    cur &&
    cur.npcRealmEvents &&
    cur.factionRealmContests &&
    cur.activeRealmAnomalies
  ) {
    return world;
  }
  return {
    ...world,
    explorationWorld: {
      npcRealmEvents: cur?.npcRealmEvents ? { ...cur.npcRealmEvents } : {},
      factionRealmContests: cur?.factionRealmContests ? { ...cur.factionRealmContests } : {},
      activeRealmAnomalies: cur?.activeRealmAnomalies ? { ...cur.activeRealmAnomalies } : {},
    },
  };
}

export function appendJournalEntry(
  playerIn: PlayerState,
  entry: ExplorationJournalEntry
): PlayerState {
  const p = ensureExplorationState(playerIn);
  const st = p.explorationState!;
  if (st.journalEntries.some((j) => j.id === entry.id)) {
    return p;
  }
  return {
    ...p,
    explorationState: {
      ...st,
      journalEntries: [entry, ...st.journalEntries].slice(0, 120),
    },
  };
}

export function isSecretRealmDiscovered(
  player: PlayerState,
  world: WorldState,
  realmId: string
): boolean {
  const def = SECRET_REALM_MAP[realmId];
  if (!def) return false;
  if (!def.hiddenUntilDiscovered) return true;
  if (player.explorationState?.discoveredRealmIds?.includes(realmId)) return true;
  if (world.secretRealms?.[realmId]?.discoveredByPlayer) return true;
  return false;
}

export function grantExplorationClue(
  playerIn: PlayerState,
  worldIn: WorldState,
  logsIn: LogEntry[],
  clueId: string,
  sourceLabel: string
): { player: PlayerState; world: WorldState; logs: LogEntry[]; isNew: boolean; unlockedRealmName?: string } {
  const p0 = ensureRuinProgress(ensureExplorationState(playerIn));
  const w0 = ensureWorldExplorationState(worldIn);
  const clue = STAGE12_CLUE_MAP[clueId];
  const st = p0.explorationState!;
  const ruinProg = p0.ruinProgress!;

  const already = Boolean(st.collectedClues[clueId]);
  if (!clue) {
    if (ruinProg.discoveredClues.includes(clueId)) {
      return { player: p0, world: w0, logs: logsIn, isNew: false };
    }
    const nextRuinProg = {
      ...ruinProg,
      discoveredClues: [...ruinProg.discoveredClues, clueId],
    };
    return {
      player: { ...p0, ruinProgress: nextRuinProg },
      world: w0,
      logs: logsIn,
      isNew: true,
    };
  }

  let nextWorld = w0;
  let nextDiscoveredRealms = [...st.discoveredRealmIds];
  let unlockedRealmName: string | undefined;

  if (clue.targetType === 'realm' && SECRET_REALM_MAP[clue.targetId]) {
    if (!nextDiscoveredRealms.includes(clue.targetId)) {
      nextDiscoveredRealms.push(clue.targetId);
      unlockedRealmName = SECRET_REALM_MAP[clue.targetId].name;
    }
    const curEntry = w0.secretRealms?.[clue.targetId];
    if (curEntry && !curEntry.discoveredByPlayer) {
      nextWorld = {
        ...w0,
        secretRealms: {
          ...(w0.secretRealms ?? {}),
          [clue.targetId]: { ...curEntry, discoveredByPlayer: true },
        },
      };
    }
  }

  const nextHints = { ...st.suspectedRegionHints };
  if (clue.regionId) {
    const arr = nextHints[clue.regionId] ?? [];
    if (!arr.includes(clue.hintNote)) {
      nextHints[clue.regionId] = [...arr, clue.hintNote];
    }
  }

  const nextInhChains = { ...st.inheritanceChains };
  if (clue.targetType === 'inheritance' && STAGE12_INHERITANCE_MAP[clue.targetId]) {
    const existing = nextInhChains[clue.targetId];
    if (!existing) {
      nextInhChains[clue.targetId] = {
        inheritanceId: clue.targetId,
        currentStep: 1,
        clueFound: true,
        siteFound: false,
        trialPassed: false,
        meaningUnderstood: false,
        outcome: 'in_progress',
      };
    } else if (!existing.clueFound) {
      nextInhChains[clue.targetId] = { ...existing, clueFound: true };
    }
  }

  const nextClues = {
    ...st.collectedClues,
    [clue.id]: st.collectedClues[clue.id] ?? {
      id: clue.id,
      title: clue.title,
      detail: clue.detail,
      targetType: clue.targetType,
      targetId: clue.targetId,
      regionId: clue.regionId,
      locationId: clue.locationId,
      sourceLabel,
      discoveredDay: w0.day,
    },
  };

  const nextRuinClues = ruinProg.discoveredClues.includes(clue.id)
    ? ruinProg.discoveredClues
    : [...ruinProg.discoveredClues, clue.id];

  let nextPlayer: PlayerState = {
    ...p0,
    ruinProgress: { ...ruinProg, discoveredClues: nextRuinClues },
    explorationState: {
      ...st,
      discoveredRealmIds: nextDiscoveredRealms,
      suspectedRegionHints: nextHints,
      collectedClues: nextClues,
      inheritanceChains: nextInhChains,
    },
  };

  let nextLogs = logsIn;
  if (!already) {
    nextPlayer = appendJournalEntry(nextPlayer, {
      id: `j_clue_${clue.id}`,
      day: w0.day,
      kind: 'clue',
      title: `Manh mối: ${clue.title}`,
      summary: `${clue.detail}${unlockedRealmName ? ` (Đã định vị bí cảnh ${unlockedRealmName})` : ''}`,
      locationId: clue.locationId,
      realmId: clue.targetType === 'realm' ? clue.targetId : undefined,
    });
    nextLogs = p4Log(
      logsIn,
      w0.day,
      'bi_canh',
      `Phát hiện manh mối "${clue.title}" (${sourceLabel}): ${clue.detail}`
    );
  }

  return {
    player: nextPlayer,
    world: nextWorld,
    logs: nextLogs,
    isNew: !already,
    unlockedRealmName,
  };
}

