import { EQUIP_SLOT_META } from '../../data/equipmentData';
import { SECT_HERITAGE_BY_TECH_ID, TECHNIQUE_MAP } from '../../data/gameData';
import type { HeritageVolumeKey } from '../../data/stage13/sectHeritageData';
import type {
  EquipSlot,
  EquipmentInstanceState,
  ItemDef,
  PlayerState,
  SkillDef,
  TechniqueDef,
} from '../../types/game';
import type { LegacyEquippedNotice } from '../../types/item';
import {
  HERITAGE_VOLUME_LABELS,
  canEquipTechnique,
  canLearnTechnique,
  detectHeritageVolumeFromManual,
  getItemRealmRequirement,
} from './itemEligibility';
import { getEffectiveMaxDurability } from './itemStats';
import { normalizeComprehensionEntry } from '../techniqueComprehension';

import { getPerfectedExclusiveSkillBySkillId } from '../../data/perfectedTechniqueData';
import { recordTechniqueMasteryEvent } from '../governance/runtimeHookV12';

export const MAX_SECONDARY_TECHNIQUES = 2;

export function findSkillParentTechnique(
  player: PlayerState,
  skill: SkillDef
): TechniqueDef | undefined {
  if (skill.isPerfectedExclusive || skill.parentTechniqueId || skill.id.startsWith('perf_')) {
    const pid =
      skill.parentTechniqueId ?? getPerfectedExclusiveSkillBySkillId(skill.id)?.techniqueId;
    if (pid && TECHNIQUE_MAP[pid]) {
      return TECHNIQUE_MAP[pid];
    }
  }
  const candidateIds = [
    player.activeTechniqueId,
    ...(player.secondaryTechniqueIds ?? []),
    ...(player.activeSecretArtId ? [player.activeSecretArtId] : []),
    ...(player.knownTechniqueIds ?? []),
  ];
  const seen = new Set<string>();
  for (const tid of candidateIds) {
    if (!tid || seen.has(tid)) continue;
    seen.add(tid);
    const tech = TECHNIQUE_MAP[tid];
    if (tech?.skills.some((s) => s.id === skill.id)) {
      return tech;
    }
  }
  return undefined;
}

export function learnTechniqueManual(
  player: PlayerState,
  techId: string,
  manualItem?: ItemDef
): {
  player: PlayerState;
  ok: boolean;
  message: string;
  autoEquippedSlot?: 'primary' | 'secret_art' | null;
} {
  const tech = TECHNIQUE_MAP[techId];
  if (!tech) {
    return { player, ok: false, message: 'Công pháp bị hỏng hoặc không tồn tại.' };
  }

  const check = canLearnTechnique(player, tech, manualItem);
  if (!check.ok) {
    return { player, ok: false, message: check.reason ?? 'Chưa đủ điều kiện lĩnh ngộ công pháp.' };
  }

  // Stage 13: 3-volume characteristic technique sequential unlock (shared base ID & persistent progress!)
  const heritageProfile = SECT_HERITAGE_BY_TECH_ID[tech.id];
  const volumeKey = heritageProfile ? detectHeritageVolumeFromManual(manualItem, tech.id) : null;
  if (heritageProfile && volumeKey) {
    const ownedVols = [...(player.unlockedTechniqueVolumes?.[tech.id] ?? [])];
    const alreadyKnownBase = player.knownTechniqueIds.includes(tech.id);
    const nextVols: HeritageVolumeKey[] = [...ownedVols, volumeKey];
    const nextKnown = alreadyKnownBase ? player.knownTechniqueIds : [...player.knownTechniqueIds, tech.id];
    // CRITICAL: preserve existing comprehension entry verbatim — NEVER reset progress!
    const preservedComp = player.techniqueComprehension?.[tech.id] ?? normalizeComprehensionEntry({ xp: 0 });
    const nextPlayer: PlayerState = {
      ...player,
      knownTechniqueIds: nextKnown,
      unlockedTechniqueVolumes: {
        ...(player.unlockedTechniqueVolumes ?? {}),
        [tech.id]: nextVols,
      },
      techniqueComprehension: {
        ...(player.techniqueComprehension ?? {}),
        [tech.id]: preservedComp,
      },
    };
    const volDecision = recordTechniqueMasteryEvent({
      techniqueId: tech.id,
      beforeXp: preservedComp.xp,
      deltaXp: 0,
      afterXp: preservedComp.xp,
      beforeVolumes: ownedVols,
      afterVolumes: nextVols,
      playerRealmIndex: player.realmIndex,
      requiredRealmIndex: manualItem ? getItemRealmRequirement(manualItem) : undefined,
      grantKey: `vol:${tech.id}:${volumeKey}`,
    });
    if (!volDecision.accepted) {
      return {
        player,
        ok: false,
        message: volDecision.violations[0]?.message ?? 'Thiên Đạo từ chối lĩnh ngộ quyển công pháp này.',
      };
    }
    const volLabel = HERITAGE_VOLUME_LABELS[volumeKey];
    return {
      player: nextPlayer,
      ok: true,
      message: alreadyKnownBase
        ? `Đã nối tiếp ${volLabel} của ${tech.name} — toàn bộ tiến độ lĩnh ngộ được giữ nguyên!`
        : `Đã lĩnh ngộ ${volLabel} của ${tech.name} (đã khai mở nền tảng 3 quyển)!`,
      autoEquippedSlot: null,
    };
  }

  const knownTechniqueIds = [...player.knownTechniqueIds, tech.id];
  const existingComp = player.techniqueComprehension?.[tech.id];
  let nextPlayer: PlayerState = {
    ...player,
    knownTechniqueIds,
    techniqueComprehension: {
      ...(player.techniqueComprehension ?? {}),
      [tech.id]: existingComp ?? normalizeComprehensionEntry({ xp: 0 }),
    },
  };

  let autoEquippedSlot: 'primary' | 'secret_art' | null = null;
  if (tech.role === 'bi_thuat') {
    if (!nextPlayer.activeSecretArtId && canEquipTechnique(nextPlayer, tech, 'secret_art').ok) {
      nextPlayer = { ...nextPlayer, activeSecretArtId: tech.id };
      autoEquippedSlot = 'secret_art';
    }
  } else if (canEquipTechnique(nextPlayer, tech, 'primary').ok) {
    nextPlayer = { ...nextPlayer, activeTechniqueId: tech.id };
    autoEquippedSlot = 'primary';
  }

  const msg =
    autoEquippedSlot === 'primary'
      ? `Đã lĩnh ngộ và vận chuyển ${tech.name}!`
      : autoEquippedSlot === 'secret_art'
        ? `Đã lĩnh ngộ và kích hoạt bí thuật ${tech.name}!`
        : `Đã lĩnh ngộ công pháp ${tech.name} (có thể chuyển đổi trong mục Tu luyện).`;

  const masteryDecision = recordTechniqueMasteryEvent({
    techniqueId: tech.id,
    beforeXp: existingComp?.xp ?? 0,
    deltaXp: 0,
    afterXp: nextPlayer.techniqueComprehension?.[tech.id]?.xp ?? 0,
    playerRealmIndex: player.realmIndex,
    requiredRealmIndex: manualItem ? getItemRealmRequirement(manualItem) : undefined,
    grantKey: `learn:${tech.id}`,
  });
  if (!masteryDecision.accepted) {
    return {
      player,
      ok: false,
      message: masteryDecision.violations[0]?.message ?? 'Thiên Đạo từ chối lĩnh ngộ công pháp này.',
    };
  }

  return { player: nextPlayer, ok: true, message: msg, autoEquippedSlot };
}

export function equipPrimaryTechnique(
  player: PlayerState,
  techId: string
): { player: PlayerState; ok: boolean; message: string } {
  const tech = TECHNIQUE_MAP[techId];
  if (!tech) {
    return { player, ok: false, message: 'Công pháp không tồn tại.' };
  }
  const check = canEquipTechnique(player, tech, 'primary');
  if (!check.ok) {
    return { player, ok: false, message: check.reason ?? 'Không thể đặt làm chủ tu.' };
  }
  const nextSecondary = (player.secondaryTechniqueIds ?? []).filter((id) => id !== techId);
  return {
    player: {
      ...player,
      activeTechniqueId: techId,
      secondaryTechniqueIds: nextSecondary,
    },
    ok: true,
    message: `Đã vận chuyển ${tech.name} làm công pháp chủ tu.`,
  };
}

export function toggleSecondaryTechniqueSlot(
  player: PlayerState,
  techId: string
): { player: PlayerState; ok: boolean; message: string } {
  const tech = TECHNIQUE_MAP[techId];
  if (!tech) {
    return { player, ok: false, message: 'Công pháp không tồn tại.' };
  }
  const current = [...(player.secondaryTechniqueIds ?? [])];
  if (current.includes(techId)) {
    return {
      player: {
        ...player,
        secondaryTechniqueIds: current.filter((id) => id !== techId),
      },
      ok: true,
      message: `Đã gỡ ${tech.name} khỏi phụ tu.`,
    };
  }

  const check = canEquipTechnique(player, tech, 'secondary');
  if (!check.ok) {
    return { player, ok: false, message: check.reason ?? 'Không thể đặt làm phụ tu.' };
  }

  return {
    player: {
      ...player,
      secondaryTechniqueIds: [...current, techId],
    },
    ok: true,
    message: `Đã đặt ${tech.name} làm công pháp phụ tu.`,
  };
}

export function setSecretArtSlot(
  player: PlayerState,
  techId: string | null
): { player: PlayerState; ok: boolean; message: string } {
  if (!techId) {
    return {
      player: { ...player, activeSecretArtId: null },
      ok: true,
      message: 'Đã gỡ bí thuật.',
    };
  }
  const tech = TECHNIQUE_MAP[techId];
  if (!tech) {
    return { player, ok: false, message: 'Bí thuật không tồn tại.' };
  }
  const check = canEquipTechnique(player, tech, 'secret_art');
  if (!check.ok) {
    return { player, ok: false, message: check.reason ?? 'Không thể kích hoạt bí thuật.' };
  }
  return {
    player: { ...player, activeSecretArtId: techId },
    ok: true,
    message: `Đã kích hoạt bí thuật ${tech.name}!`,
  };
}

export function summarizeLegacyEquipmentNotice(notice: LegacyEquippedNotice): string {
  const slotLabel = EQUIP_SLOT_META[notice.slot]?.label ?? notice.slot;
  return `${notice.itemName} (${slotLabel}) đang vượt điều kiện hiện tại (${notice.reason}) — vẫn được giữ nguyên từ bản lưu cũ cho tới khi tháo ra.`;
}

export function buildEquipmentInstanceDefault(item: ItemDef): EquipmentInstanceState {
  const maxDur = getEffectiveMaxDurability(item);
  return {
    enhanceLevel: 0,
    refineLevel: 0,
    durability: maxDur,
    maxDurability: maxDur,
    socketedStoneId: null,
    appraised: false,
    hiddenAffixIds: [],
  };
}

export function collectLegacyNoticeCandidate(
  player: PlayerState,
  slot: EquipSlot,
  item: ItemDef
): LegacyEquippedNotice | null {
  const reqRealm = getItemRealmRequirement(item);
  if (player.realmIndex >= reqRealm) return null;
  const slotLabel = EQUIP_SLOT_META[slot]?.label ?? slot;
  return {
    slot,
    itemId: item.id,
    itemName: item.name,
    reason: `Cần cảnh giới cấp ${reqRealm} (ô ${slotLabel})`,
    requiredRealm: reqRealm,
    playerRealm: player.realmIndex,
  };
}
