// ============================================================================
// PETS & CULTIVATOR AURA – KARMA ALIGNMENT (Canonical Leaf Owner)
// ============================================================================

import type { FactionState, LogEntry, PlayerState, WorldState } from "../../types/game";
import { p4Clamp, p4Log } from "../crafting/primitives";
import { createInitialFactions } from "../sects/factions";

const clamp = p4Clamp;
const pushLog = p4Log;

export function getKarmaAlignment(karma: number): {
  label: string;
  factionAlignment: 'Chính đạo' | 'Trung lập' | 'Ma đạo';
  colorClass: string;
  tribulationMod: number; // % chance modifier on major breakthrough
  tribulationNote: string;
} {
  if (karma >= 80) {
    return {
      label: 'Đại Đức Chính Đạo',
      factionAlignment: 'Chính đạo',
      colorClass: 'text-emerald-300',
      tribulationMod: 8,
      tribulationNote: 'Công đức hộ thân (+8% đột phá đại cảnh giới, giảm nhẹ sát khí tâm ma).',
    };
  }
  if (karma >= 25) {
    return {
      label: 'Thiện Tâm Hướng Đạo',
      factionAlignment: 'Chính đạo',
      colorClass: 'text-jade-300',
      tribulationMod: 4,
      tribulationNote: 'Đạo tâm thanh tịnh (+4% đột phá, dễ kết giao chính đạo).',
    };
  }
  if (karma > -25) {
    return {
      label: 'Tự Tại Trung Lập',
      factionAlignment: 'Trung lập',
      colorClass: 'text-amber-200',
      tribulationMod: 0,
      tribulationNote: 'Không vướng thiện ác quá sâu, tự do giao hảo mọi phe.',
    };
  }
  if (karma > -80) {
    return {
      label: 'Sát Nghiệt Nặng Nề',
      factionAlignment: 'Ma đạo',
      colorClass: 'text-orange-300',
      tribulationMod: -5,
      tribulationNote: 'Nhân quả sát khí (-5% đột phá thiên kiếp, ma đạo có thể xem trọng).',
    };
  }
  return {
    label: 'Nghịch Thiên Ma Đầu',
    factionAlignment: 'Ma đạo',
    colorClass: 'text-rose-400',
    tribulationMod: -10,
    tribulationNote: 'Thiên đạo căm ghét (-10% đột phá thiên kiếp), chính đạo coi là tử địch.',
  };
}

export function getKarmaRelationBiasForAlignment(
  karma: number,
  targetAlignment: 'Chính đạo' | 'Trung lập' | 'Ma đạo'
): number {
  if (targetAlignment === 'Chính đạo') {
    if (karma >= 60) return 5;
    if (karma <= -60) return -6;
    if (karma <= -25) return -3;
    return 0;
  }
  if (targetAlignment === 'Ma đạo') {
    if (karma <= -60) return 5;
    if (karma >= 60) return -5;
    return 0;
  }
  return 0; // Trung lập chỉ nhìn lợi ích & quan hệ thực
}

export function recordKarma(
  player: PlayerState,
  world: WorldState,
  logs: LogEntry[],
  delta: number,
  reason: string,
  factionId?: string
): { player: PlayerState; world: WorldState; logs: LogEntry[] } {
  if (delta === 0) return { player, world, logs };
  const nextKarma = clamp(player.karma + delta, -200, 200);
  const history = [
    { day: world.day, delta, reason, factionId },
    ...(player.karmaHistory ?? []),
  ].slice(0, 60);

  const factionRelations: Record<string, number> = { ...(player.factionRelations ?? {}) };
  const factions = world.factions ?? createInitialFactions();
  for (const fac of Object.values(factions)) {
    if (fac.isPlayerFaction) continue;
    let standingShift = 0;
    if (factionId && fac.id === factionId) {
      standingShift = delta < 0 ? Math.round(delta * 1.4) : Math.round(delta * 0.9);
    } else if (fac.alignment === 'Chính đạo') {
      standingShift = Math.round(delta * 0.35);
    } else if (fac.alignment === 'Ma đạo') {
      standingShift = Math.round(-delta * 0.3);
    } else {
      standingShift = 0;
    }
    if (standingShift !== 0) {
      factionRelations[fac.id] = clamp((factionRelations[fac.id] ?? 0) + standingShift, -100, 100);
    }
  }

  const sign = delta > 0 ? `+${delta}` : `${delta}`;
  const nextLogs = pushLog(
    logs,
    world.day,
    'nhan_qua',
    `Nhân quả ${sign}: ${reason} (Hiện tại: ${nextKarma}).`
  );

  return {
    player: { ...player, karma: nextKarma, karmaHistory: history, factionRelations },
    world,
    logs: nextLogs,
  };
}

// ---------------------------------------------------------------------------
// 4. SPIRIT BEASTS (LINH THÚ)
// ---------------------------------------------------------------------------

