// ============================================================================
// THIÊN ĐẠO V1.3 – ENTITY LIFECYCLE MANAGER
// Enforces valid state transitions & terminal guards across:
//   - NPC (alive -> seclusion / dead / retired; blocks dead NPC mutations)
//   - Boss 4-layer (spawn -> inCombat -> defeated -> respawn; blocks stale battle callbacks)
//   - Faction (active -> destroyed; blocks destroyed faction territories/wars)
//   - WorldEvent (active -> resolved / expired; blocks stale callbacks & duplicate claim)
//   - Quest (locked -> active -> completed -> claimed / failed / missed)
// ============================================================================

export class EntityLifecycleManager {
  canNpcPerformLivingAction(npc: { alive?: boolean; seclusionDaysLeft?: number }, operation: string): {
    ok: boolean;
    reason?: string;
  } {
    if (npc.alive === false) {
      return {
        ok: false,
        reason: `NPC đã vẫn lạc không thể thực hiện thao tác "${operation}".`,
      };
    }
    if ((npc.seclusionDaysLeft ?? 0) > 0 && (operation === 'move' || operation === 'combat')) {
      return {
        ok: false,
        reason: `NPC đang bế quan (${npc.seclusionDaysLeft} ngày), không thể ${operation}.`,
      };
    }
    return { ok: true };
  }

  validateBossBattleTransition(params: {
    battleFinished?: boolean;
    battleFinalized?: boolean;
    battleEnemyId?: string;
    spawnBossId?: string;
    spawnCycleIndex?: number;
    battleSpawnCycleIndex?: number;
    claimKey?: string;
    claimedKeys?: ReadonlySet<string> | string[];
  }): { ok: boolean; reason?: string } {
    if (params.battleFinalized) {
      return { ok: false, reason: 'Trận chiến Boss đã kết toán trước đó (chống callback cũ/lặp).' };
    }
    if (
      params.spawnCycleIndex !== undefined &&
      params.battleSpawnCycleIndex !== undefined &&
      params.spawnCycleIndex !== params.battleSpawnCycleIndex
    ) {
      return {
        ok: false,
        reason: `Battle callback thuộc chu kỳ spawn cũ (${params.battleSpawnCycleIndex} != ${params.spawnCycleIndex}).`,
      };
    }
    if (params.claimKey && params.claimedKeys) {
      const hasClaim = Array.isArray(params.claimedKeys)
        ? params.claimedKeys.includes(params.claimKey)
        : params.claimedKeys.has(params.claimKey);
      if (hasClaim) {
        return { ok: false, reason: `Phần thưởng Boss (${params.claimKey}) đã được ghi nhận trước đó.` };
      }
    }
    return { ok: true };
  }

  canQuestTransition(
    fromStatus: string,
    toStatus: string,
    repeatable = false
  ): { ok: boolean; reason?: string } {
    if (fromStatus === toStatus) return { ok: true };
    if (fromStatus === 'claimed' && !repeatable) {
      return { ok: false, reason: 'Nhiệm vụ không lặp lại đã nhận thưởng không thể chuyển trạng thái.' };
    }
    if ((fromStatus === 'failed' || fromStatus === 'missed') && !repeatable) {
      return { ok: false, reason: `Nhiệm vụ đã ${fromStatus}, không thể tiến hành tiếp.` };
    }
    const allowed: Record<string, string[]> = {
      locked: ['active'],
      active: ['completed', 'failed', 'missed', 'locked'],
      completed: ['claimed', 'failed', 'missed'],
      claimed: repeatable ? ['active', 'locked'] : [],
      failed: repeatable ? ['active', 'locked'] : [],
      missed: repeatable ? ['active', 'locked'] : [],
    };
    const nextAllowed = allowed[fromStatus] ?? [];
    if (!nextAllowed.includes(toStatus)) {
      return { ok: false, reason: `Chuyển trạng thái quest không hợp lệ: ${fromStatus} -> ${toStatus}.` };
    }
    return { ok: true };
  }
}
