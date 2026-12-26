import React, { useEffect } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Lock,
  MapPin,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { LOCATION_MAP, REALMS, SECT_HERITAGE_BY_TECH_ID, TECHNIQUE_MAP } from '../../data/gameData';
import { computeRoleAdjustedTechniqueScore } from '../../data/stage13/techniqueStandard';
import { TECHNIQUE_FUSION_RECIPE_MAP } from '../../data/items/techniqueFusionData';
import { CONDITION_CATEGORY_LABELS } from '../../data/techniqueComprehensionData';
import { resolveGradeInfo } from '../../data/tierSystem';
import { getTechniqueFullInfo } from '../../app/application/selectors/cultivationSelectors';
import { getItemGradeQualityBadge } from '../../app/application/selectors/itemSelectors';
import { canEquipTechnique } from '../../app/application/selectors/itemSelectors';
import {
  INHERITANCE_TIER_META,
  TECHNIQUE_KIND_LABEL,
  getLocationAffinityBreakdown,
  getTechniqueCultivationMultiplier,
  getTechniqueEffectiveElements,
  inferInheritanceTier,
  inferMaxCultivationRealmIndex,
  inferTechniqueKind,
  inferTechniqueSources,
} from '../../app/application/selectors/cultivationSelectors';
import {
  COMPREHENSION_LEVEL_META,
  COMPREHENSION_LEVEL_ORDER,
  getTechniqueComprehensionStatus,
} from '../../app/application/selectors/cultivationSelectors';
import { getPerfectedTechniqueManifestation } from '../../data/perfectedTechniqueData';
import { isPerfectedTechniqueUnlocked } from '../../app/application/selectors/cultivationSelectors';
import type { PlayerState, TechniqueDef, WorldState } from '../../types/game';
import { ComprehensionProgressBar } from './ComprehensionProgressBar';

interface TechniqueDetailModalProps {
  open: boolean;
  technique: TechniqueDef | null;
  player: PlayerState;
  world: WorldState;
  onClose: () => void;
  onSwitchMain?: (techId: string) => void;
  onToggleSecondary?: (techId: string) => void;
  onSetSecretArt?: (techId: string | null) => void;
  onToggleCompare?: (techId: string) => void;
  onClaimConditionMaterial?: (techId: string, conditionId: string) => void;
  isCompared?: boolean;
}

export const TechniqueDetailModal: React.FC<TechniqueDetailModalProps> = ({
  open,
  technique,
  player,
  world,
  onClose,
  onSwitchMain,
  onToggleSecondary,
  onSetSecretArt,
  onToggleCompare,
  onClaimConditionMaterial,
  isCompared = false,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || !technique) return null;

  const t = technique;
  const grade = resolveGradeInfo({ gradeTier: t.gradeTier, rarity: t.rarity });
  const badgeLabel = getItemGradeQualityBadge({
    grade: t.grade,
    quality: t.quality,
    rarity: t.rarity,
    minRealm: t.minRealm,
  });
  const kind = inferTechniqueKind(t);
  const tier = inferInheritanceTier(t);
  const maxRealm = inferMaxCultivationRealmIndex(t);
  const elements = getTechniqueEffectiveElements(t);
  const aff = getTechniqueCultivationMultiplier(player, t);
  const loc = LOCATION_MAP[world.locationId];
  const locAff = loc ? getLocationAffinityBreakdown(loc, t, player) : null;
  const comp = getTechniqueComprehensionStatus(player, t);
  const info = getTechniqueFullInfo(t, player);
  const sources = inferTechniqueSources(t);

  const isMain = player.activeTechniqueId === t.id;
  const isSec = (player.secondaryTechniqueIds ?? []).includes(t.id);
  const isSecret = player.activeSecretArtId === t.id;
  const isKnown = isMain || isSec || isSecret || (player.knownTechniqueIds ?? []).includes(t.id);
  const inSeclusion = Boolean(player.seclusion?.active);

  const mainCheck = !isMain && isKnown ? canEquipTechnique(player, t, 'primary') : null;
  const secCheck = !isMain && !isSec && isKnown ? canEquipTechnique(player, t, 'secondary') : null;
  const secretCheck =
    !isMain && !isSecret && isKnown && t.role === 'bi_thuat'
      ? canEquipTechnique(player, t, 'secret_art')
      : null;

  const fusionRecipe = t.fusionRecipeId ? TECHNIQUE_FUSION_RECIPE_MAP[t.fusionRecipeId] : null;
  const fusionTarget = t.fusionResultId ? TECHNIQUE_MAP[t.fusionResultId] : null;
  const notes = comp.entry.comprehensionNotes ?? [];
  const manifestation = getPerfectedTechniqueManifestation(t.id);
  const perfUnlocked = isPerfectedTechniqueUnlocked(player, t.id);

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Chi tiết công pháp ${t.name}`}
    >
      <div
        className="animate-modal-in relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#3a4a57] bg-[#11161b] text-[#ede4d3] shadow-2xl sm:max-w-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="shrink-0 border-b border-[#2e3b46] px-4 py-3.5 sm:px-5"
          style={{ background: `linear-gradient(135deg, ${grade.bgColor}, rgba(17, 22, 27, 0.96))` }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h3 className="font-display text-lg font-bold text-[#f4ecdd] sm:text-xl" style={{ color: grade.color }}>
                  {t.name}
                </h3>
                {isMain && <span className="text-xs font-semibold text-[#f2d99b]">· Đang chủ tu</span>}
                {isSec && <span className="text-xs font-semibold text-[#4fd1b0]">· Đang phụ tu</span>}
                {isSecret && <span className="text-xs font-semibold text-[#cbb6ff]">· Bí thuật</span>}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#c8ba9f] font-tabular">
                <span style={{ color: grade.color }}>{comp.qualityMeta.label || badgeLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{TECHNIQUE_KIND_LABEL[kind]}</span>
                <span aria-hidden="true">·</span>
                <span>Hệ {elements.join(' · ')}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#f2d99b]">{INHERITANCE_TIER_META[tier].label}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng chi tiết công pháp"
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#3a4a57] bg-[#161e24] text-[#c8ba9f] hover:border-[#d4a853] hover:text-[#f4ecdd]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Independent scroll body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-xs sm:px-5">
          <p className="leading-relaxed text-[#c8ba9f]">{t.description}</p>

          {/* Stage 13: Archetype & Role-Adjusted Power Summary */}
          {(() => {
            const roleScore = computeRoleAdjustedTechniqueScore(t, { affinityMult: aff.elementalAffinityMultiplier });
            const heritage = SECT_HERITAGE_BY_TECH_ID[t.id];
            const ownedVols = player.unlockedTechniqueVolumes?.[t.id] ?? [];
            return (
              <div className="space-y-3">
                <div className="rounded-xl border border-[#2e3b46] bg-[#161e24]/80 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#f2d99b]">
                      Vai trò chuẩn hóa: {roleScore.archetypeLabel} ({roleScore.primaryDimensionLabel})
                    </span>
                    <span className="font-tabular font-semibold text-[#4fd1b0]">
                      Điểm chuyên môn: {roleScore.totalRoleScore}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] font-tabular sm:grid-cols-4">
                    <div className="rounded bg-[#0c0f12]/70 px-2 py-1 text-[#c8ba9f]">Tu luyện: <strong className="text-[#7ee3c7]">{roleScore.cultivationScore}</strong></div>
                    <div className="rounded bg-[#0c0f12]/70 px-2 py-1 text-[#c8ba9f]">Thực chiến: <strong className="text-[#f2d99b]">{roleScore.combatScore}</strong></div>
                    <div className="rounded bg-[#0c0f12]/70 px-2 py-1 text-[#c8ba9f]">Phòng ngự: <strong className="text-[#93c5fd]">{roleScore.defenseScore}</strong></div>
                    <div className="rounded bg-[#0c0f12]/70 px-2 py-1 text-[#c8ba9f]">Hỗ trợ: <strong className="text-[#cbb6ff]">{roleScore.supportScore}</strong></div>
                  </div>
                </div>

                {heritage && (
                  <div className="rounded-xl border border-[#d4a853]/45 bg-[#1b1610]/85 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#f2d99b]">
                        Truyền thừa đặc trưng 3 quyển · {heritage.sectName}
                      </span>
                      <span className="text-[11px] font-tabular text-[#7ee3c7]">
                        Đã mở: {ownedVols.length}/3 quyển
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                      {heritage.volumes.map((vol) => {
                        const unlocked = ownedVols.includes(vol.volumeKey);
                        return (
                          <div
                            key={vol.volumeKey}
                            className={`rounded-lg border p-2 text-[11px] ${
                              unlocked
                                ? 'border-[#2da687]/60 bg-[#10211d]/80'
                                : 'border-[#3a4a57]/70 bg-[#0c0f12]/70 opacity-85'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 font-semibold">
                              <span className={unlocked ? 'text-[#7ee3c7]' : 'text-[#ede4d3]'}>{vol.label}</span>
                              <span className={unlocked ? 'text-[#4fd1b0]' : 'text-[#9aa6b2]'}>
                                {unlocked ? 'Đã sở hữu' : 'Chưa mở'}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[10px] font-tabular text-[#f2d99b]">{vol.rangeLabel}</div>
                            <div className="mt-0.5 text-[10px] text-[#9aa6b2]">{vol.requirementText}</div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="text-[10px] text-[#9aa6b2]">
                      Ba quyển dùng chung 1 ID nền và giữ nguyên 100% tiến độ lĩnh ngộ khi nối tiếp lên quyển cao hơn.
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* A. Tổng quan Lĩnh ngộ (6 tầng, 0-100%, Hiệu quả hiện tại vs tối đa) */}
          <div className="rounded-xl border border-[#2e3b46] bg-[#161e24]/80 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#f2d99b]">
                <Sparkles className="h-4 w-4 text-[#d4a853]" />
                <span>A. Tổng quan Lĩnh ngộ (6 tầng · 0–100%)</span>
              </div>
              <span className="text-[11px] font-semibold font-tabular" style={{ color: comp.color }}>
                {comp.label} ({Math.round(comp.progress)}%)
              </span>
            </div>

            <ComprehensionProgressBar player={player} tech={t} currentDay={world.day} />

            <div className="grid grid-cols-1 gap-2 rounded-lg border border-[#24303a] bg-[#0c0f12]/70 p-2.5 text-[11px] font-tabular sm:grid-cols-2">
              <div className="flex justify-between gap-2">
                <span className="text-[#9aa6b2]">Phẩm cấp công pháp</span>
                <span className="font-semibold text-[#ede4d3]">{comp.qualityMeta.label}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#9aa6b2]">EXP lĩnh ngộ</span>
                <span className="font-semibold text-[#f2d99b]">
                  {Math.floor(comp.xpCurrent)} / {comp.xpRequired}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#9aa6b2]">Hiệu quả hiện tại</span>
                <span className="font-semibold text-[#4fd1b0]">
                  {kind === 'cultivation'
                    ? `×${comp.cultivationMult.toFixed(2)} hấp thu`
                    : `+${comp.combatEffectivenessPct}% uy lực chiêu thức`}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#9aa6b2]">Hiệu quả tối đa (Viên Mãn)</span>
                <span className="font-semibold text-[#fbbf24]">
                  {kind === 'cultivation' ? '×2.00 hấp thu' : '+150% uy lực chiêu thức'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {COMPREHENSION_LEVEL_ORDER.map((lv) => {
                const m = COMPREHENSION_LEVEL_META[lv];
                const reached = lv === 'vien_man' ? comp.isVienMan : comp.progress >= m.minProgress;
                const bonusLine =
                  kind === 'cultivation'
                    ? `${m.cultivationMultAtMin.toFixed(2)}× hấp thu`
                    : `+${m.combatPctAtMin}% chiêu thức`;
                return (
                  <div
                    key={lv}
                    className={`rounded-lg border px-2.5 py-2 text-[11px] ${
                      comp.level === lv
                        ? 'border-[#d4a853]/70 bg-[#251e14]'
                        : reached
                          ? 'border-[#2da687]/45 bg-[#11211d]/70'
                          : 'border-[#2e3b46]/70 bg-[#0c0f12]/70 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between font-tabular">
                      <span className="font-semibold" style={{ color: m.color }}>
                        {m.label} ({m.minProgress === 100 ? '100%' : `${m.minProgress}–${m.maxProgress}%`})
                      </span>
                      {reached && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#4fd1b0]" />}
                    </div>
                    <div className="mt-0.5 text-[#c8ba9f]">{bonusLine}</div>
                  </div>
                );
              })}
            </div>
            <div className="text-[11px] text-[#9aa6b2]">{comp.unlockHint}</div>
          </div>

          {/* Viên Mãn Dị Hóa (Huyền cấp trở lên) */}
          <div className="rounded-xl border border-[#d4a853]/35 bg-[#1b1610]/80 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#fbbf24]">
                <Sparkles className="h-4 w-4" />
                <span>Viên Mãn Dị Hóa</span>
              </div>
              <span
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                  !manifestation
                    ? 'border-[#3a4a57] bg-[#0c0f12] text-[#9aa6b2]'
                    : perfUnlocked
                      ? 'border-[#4fd1b0]/60 bg-[#10261f] text-[#7ee3c7]'
                      : 'border-[#d4a853]/50 bg-[#2a2115] text-[#f2d99b]'
                }`}
              >
                {!manifestation
                  ? 'Không kích hoạt (dưới Huyền cấp)'
                  : perfUnlocked
                    ? 'Đã thức tỉnh vĩnh viễn'
                    : 'Chưa mở khóa (đạt Viên Mãn)'}
              </span>
            </div>
            {!manifestation ? (
              <p className="text-[11px] text-[#9aa6b2]">
                Chỉ công pháp từ Huyền cấp trở lên mới sinh ra Hiệu quả đặc biệt hoặc Chiêu thức độc quyền khi đạt Viên Mãn.
              </p>
            ) : manifestation.cultivationEffect ? (
              <div className="space-y-1 text-[11px]">
                <div className="font-semibold text-[#f4ecdd]">{manifestation.cultivationEffect.title}</div>
                <p className="text-[#c8ba9f]">{manifestation.cultivationEffect.description}</p>
                <div className="flex flex-wrap gap-3 text-[10px] text-[#9aa6b2] font-tabular">
                  <span>Phạm vi: {manifestation.cultivationEffect.scope === 'permanent' ? 'Vĩnh viễn (1 lần)' : 'Khi đang trang bị'}</span>
                  <span>Nhóm cộng dồn: {manifestation.cultivationEffect.stackGroup} (trần {manifestation.cultivationEffect.maxStackCap})</span>
                </div>
              </div>
            ) : manifestation.exclusiveSkill ? (
              <div className="space-y-1 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#f4ecdd]">Chiêu độc quyền: {manifestation.exclusiveSkill.name}</span>
                  <span className="text-[10px] text-[#fbbf24] font-tabular">
                    Uy lực ×{manifestation.exclusiveSkill.powerMult.toFixed(2)} · {manifestation.exclusiveSkill.mpCost} MP
                  </span>
                </div>
                <p className="text-[#c8ba9f]">{manifestation.exclusiveSkill.description}</p>
                <p className="text-[10px] text-[#9aa6b2]">
                  {perfUnlocked
                    ? 'Có thể thi triển trong chiến đấu khi công pháp gốc đang được trang bị.'
                    : 'Đạt Viên Mãn để mở khóa vĩnh viễn; chỉ thi triển được khi trang bị công pháp gốc.'}
                </p>
              </div>
            ) : null}
          </div>

          {/* B. Khổ luyện (World Time Practice Time) */}
          <div className="rounded-xl border border-[#2e3b46] bg-[#161e24]/80 p-3.5 space-y-2.5 font-tabular">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#7ee3c7]">
                <Clock className="h-4 w-4 text-[#4fd1b0]" />
                <span>B. Khổ luyện (Thời gian World Time)</span>
              </div>
              <span
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                  comp.isCurrentlyPracticing
                    ? 'border-[#2da687]/60 bg-[#10211d] text-[#4fd1b0]'
                    : 'border-[#3a4a57] bg-[#0c0f12] text-[#9aa6b2]'
                }`}
              >
                {comp.isCurrentlyPracticing
                  ? `Đang tích lũy (${comp.activePracticeSlotLabel})`
                  : 'Tạm dừng (chưa trang bị)'}
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full border border-[#2e3b46] bg-[#0c0f12]">
              <div
                className="h-full bg-[#4fd1b0] transition-all duration-200"
                style={{ width: `${comp.practicePct}%` }}
              />
            </div>

            <div className="grid grid-cols-1 gap-1.5 text-[11px] sm:grid-cols-3">
              <div className="flex justify-between rounded bg-[#0c0f12]/70 px-2.5 py-1.5 sm:block">
                <span className="text-[#9aa6b2]">Đã khổ luyện:</span>{' '}
                <strong className="text-[#ede4d3]">{Math.floor(comp.practiceDaysCurrent)} ngày</strong>
              </div>
              <div className="flex justify-between rounded bg-[#0c0f12]/70 px-2.5 py-1.5 sm:block">
                <span className="text-[#9aa6b2]">Yêu cầu Viên Mãn:</span>{' '}
                <strong className="text-[#f2d99b]">{comp.practiceDaysRequired} ngày</strong>
              </div>
              <div className="flex justify-between rounded bg-[#0c0f12]/70 px-2.5 py-1.5 sm:block">
                <span className="text-[#9aa6b2]">Còn thiếu:</span>{' '}
                <strong className={comp.practiceDaysRemaining <= 0 ? 'text-[#4fd1b0]' : 'text-[#e59a54]'}>
                  {comp.practiceDaysRemaining <= 0 ? 'Đã đủ' : `${Math.ceil(comp.practiceDaysRemaining)} ngày`}
                </strong>
              </div>
            </div>
            <p className="text-[11px] text-[#9aa6b2]">
              Thời gian khổ luyện chỉ tăng theo ngày World Time trong game khi công pháp được trang bị ở ô Chủ tu, Phụ tu hoặc Bí thuật (không dùng đồng hồ máy và không cộng trùng nếu đổi slot).
            </p>
          </div>

          {/* C. Cơ duyên (Điều kiện đặc biệt) */}
          <div className="rounded-xl border border-[#2e3b46] bg-[#161e24]/80 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#cbb6ff]">
                <Compass className="h-4 w-4 text-[#a78bfa]" />
                <span>C. Cơ duyên &amp; Điều kiện Đặc biệt</span>
              </div>
              {comp.conditions.length > 0 && (
                <span className="text-[11px] font-tabular text-[#c8ba9f]">
                  Bắt buộc: {comp.mandatoryCompletedCount}/{comp.mandatoryTotalCount} · Tùy chọn: {comp.optionalCompletedCount}/{comp.optionalTotalCount}
                </span>
              )}
            </div>

            {comp.conditions.length === 0 ? (
              <p className="text-[11px] text-[#9aa6b2]">
                Công pháp phẩm cấp {comp.qualityMeta.label} (dưới Huyền cấp Cực phẩm) không yêu cầu Cơ duyên đặc biệt — chỉ cần đủ EXP lĩnh ngộ và Khổ luyện theo World Time để đạt Viên Mãn.
              </p>
            ) : (
              <div className="space-y-3">
                {comp.mandatoryConditions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#f2d99b]">
                      Điều kiện bắt buộc (cần hoàn thành toàn bộ để lên Viên Mãn):
                    </div>
                    <div className="space-y-2">
                      {comp.mandatoryConditions.map((cv) => (
                        <div
                          key={cv.spec.id}
                          className={`rounded-lg border p-2.5 text-[11px] space-y-1 ${
                            cv.completed
                              ? 'border-[#2da687]/55 bg-[#10211d]/75'
                              : 'border-[#a87f31]/45 bg-[#0c0f12]/80'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 font-semibold text-[#f4ecdd]">
                              {cv.completed ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#4fd1b0]" />
                              ) : (
                                <Lock className="h-3.5 w-3.5 shrink-0 text-[#e59a54]" />
                              )}
                              <span>[{CONDITION_CATEGORY_LABELS[cv.spec.category]}] {cv.spec.title}</span>
                            </div>
                            <span className={`font-tabular font-semibold ${cv.completed ? 'text-[#4fd1b0]' : 'text-[#f2d99b]'}`}>
                              {cv.current}/{cv.target} {cv.completed ? '· Hoàn thành' : ''}
                            </span>
                          </div>
                          <p className="text-[#c8ba9f]">{cv.spec.description}</p>
                          {!cv.completed && <p className="text-[10px] text-[#9aa6b2]">Gợi ý: {cv.spec.hint}</p>}
                          {!cv.completed && cv.spec.category === 'thien_tai_dia_bao' && onClaimConditionMaterial && isKnown && (
                            <div className="pt-1">
                              <button
                                type="button"
                                disabled={!cv.canClaimMaterialNow}
                                onClick={() => onClaimConditionMaterial(t.id, cv.spec.id)}
                                className="min-h-[38px] rounded-lg bg-[#d4a853] px-3 text-[11px] font-bold text-[#0c0b09] hover:bg-[#e8c474] disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                {cv.canClaimMaterialNow
                                  ? `Cảm ngộ kỳ vật (đang có ${cv.ownedItemQty}/${cv.target})`
                                  : `Cần thêm kỳ vật (đang có ${cv.ownedItemQty}/${cv.target})`}
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {comp.optionalConditions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#7ee3c7]">
                      Cơ duyên tùy chọn (mở thêm tâm đắc &amp; EXP phụ trợ, nhận thưởng tối đa 1 lần):
                    </div>
                    <div className="space-y-2">
                      {comp.optionalConditions.map((cv) => (
                        <div
                          key={cv.spec.id}
                          className={`rounded-lg border p-2.5 text-[11px] space-y-1 ${
                            cv.completed
                              ? 'border-[#2da687]/45 bg-[#10211d]/55'
                              : 'border-[#2e3b46] bg-[#0c0f12]/70'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#ede4d3]">
                              [{CONDITION_CATEGORY_LABELS[cv.spec.category]}] {cv.spec.title}
                            </span>
                            <span className={`font-tabular ${cv.completed ? 'text-[#4fd1b0]' : 'text-[#9aa6b2]'}`}>
                              {cv.current}/{cv.target} {cv.completed ? '· Đã lĩnh ngộ' : ''}
                            </span>
                          </div>
                          <p className="text-[#c8ba9f]">{cv.spec.description}</p>
                          {cv.spec.optionalReward && (
                            <p className="text-[10px] text-[#7ee3c7]">
                              Thưởng 1 lần: +{cv.spec.optionalReward.xpBonus} EXP lĩnh ngộ · +{cv.spec.optionalReward.enlightenmentPoints} Ngộ Đạo
                              {cv.optionalRewardClaimed ? ' (Đã nhận)' : ''}
                            </p>
                          )}
                          {!cv.completed && <p className="text-[10px] text-[#9aa6b2]">Gợi ý: {cv.spec.hint}</p>}
                          {!cv.completed && cv.spec.category === 'thien_tai_dia_bao' && onClaimConditionMaterial && isKnown && (
                            <div className="pt-1">
                              <button
                                type="button"
                                disabled={!cv.canClaimMaterialNow}
                                onClick={() => onClaimConditionMaterial(t.id, cv.spec.id)}
                                className="min-h-[38px] rounded-lg border border-[#4fd1b0]/60 bg-[#10211d] px-3 text-[11px] font-semibold text-[#7ee3c7] hover:bg-[#17332c] disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                {cv.canClaimMaterialNow
                                  ? `Cảm ngộ kỳ vật (đang có ${cv.ownedItemQty}/${cv.target})`
                                  : `Cần thêm kỳ vật (đang có ${cv.ownedItemQty}/${cv.target})`}
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {notes.length > 0 && (
              <div className="rounded-lg border border-[#24303a] bg-[#0c0f12]/70 p-2 text-[10px] text-[#c8ba9f] space-y-0.5">
                <div className="font-semibold text-[#7ee3c7]">Ghi chép tâm đắc đã lĩnh ngộ:</div>
                {notes.map((note, idx) => (
                  <div key={idx}>· {note}</div>
                ))}
              </div>
            )}
          </div>

          {/* D. Checklist điều kiện Viên Mãn (hiển thị cụ thể thiếu gì) */}
          <div className="rounded-xl border border-[#2e3b46] bg-[#161e24]/80 p-3.5 space-y-2 text-[11px]">
            <div className="flex items-center justify-between gap-2 font-semibold text-[#fbbf24]">
              <span>D. Kiểm tra điều kiện Viên Mãn (100%)</span>
              <span className={comp.isVienMan ? 'text-[#4fd1b0]' : 'text-[#e59a54]'}>
                {comp.isVienMan ? 'Đã Viên Mãn' : 'Chưa Viên Mãn'}
              </span>
            </div>
            <div className="space-y-1 font-tabular">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#c8ba9f]">1. EXP lĩnh ngộ</span>
                <span className={comp.xpCurrent >= comp.xpRequired ? 'text-[#4fd1b0]' : 'text-[#e59a54]'}>
                  {Math.floor(comp.xpCurrent)}/{comp.xpRequired} {comp.xpCurrent >= comp.xpRequired ? '✓' : ''}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#c8ba9f]">2. Thời gian khổ luyện (World Time)</span>
                <span className={comp.practiceDaysCurrent >= comp.practiceDaysRequired ? 'text-[#4fd1b0]' : 'text-[#e59a54]'}>
                  {Math.floor(comp.practiceDaysCurrent)}/{comp.practiceDaysRequired} ngày{' '}
                  {comp.practiceDaysCurrent >= comp.practiceDaysRequired ? '✓' : ''}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#c8ba9f]">3. Điều kiện đặc biệt bắt buộc</span>
                <span className={comp.mandatoryCompletedCount >= comp.mandatoryTotalCount ? 'text-[#4fd1b0]' : 'text-[#e59a54]'}>
                  {comp.mandatoryTotalCount === 0
                    ? 'Không yêu cầu ✓'
                    : `${comp.mandatoryCompletedCount}/${comp.mandatoryTotalCount} ${
                        comp.mandatoryCompletedCount >= comp.mandatoryTotalCount ? '✓' : ''
                      }`}
                </span>
              </div>
            </div>
            {!comp.isVienMan && comp.missingVienManReasons.length > 0 && (
              <div className="rounded-lg border border-[#a87f31]/40 bg-[#1b1610] p-2.5 text-[11px] text-[#f2d99b] space-y-0.5">
                <div className="font-semibold">Còn thiếu để đạt Viên Mãn:</div>
                {comp.missingVienManReasons.map((reason, idx) => (
                  <div key={idx}>· {reason}</div>
                ))}
              </div>
            )}
          </div>

          {/* Cultivation Inheritance & Affinity Breakdown */}
          <div className="rounded-xl border border-[#2e3b46] bg-[#161e24]/80 p-3.5 space-y-2.5 font-tabular">
            <div className="flex items-center gap-1.5 font-semibold text-[#f2d99b]">
              <BookOpen className="h-4 w-4 text-[#d4a853]" />
              <span>Truyền thừa &amp; Tương hợp Linh căn</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex justify-between gap-2 border-b border-[#24303a] pb-1.5">
                <span className="text-[#9aa6b2]">Yêu cầu tu luyện</span>
                <span className="font-semibold text-[#ede4d3]">{REALMS[t.minRealm ?? 0]?.name ?? 'Luyện Khí'}</span>
              </div>
              <div className="flex justify-between gap-2 border-b border-[#24303a] pb-1.5">
                <span className="text-[#9aa6b2]">Giới hạn truyền thừa</span>
                <span className="font-semibold text-[#4fd1b0]">{REALMS[maxRealm]?.name ?? `Cảnh giới ${maxRealm}`}</span>
              </div>
              <div className="flex justify-between gap-2 border-b border-[#24303a] pb-1.5">
                <span className="text-[#9aa6b2]">Hệ số gốc công pháp</span>
                <span className="font-semibold text-[#ede4d3]">×{aff.baseCultivationMultiplier.toFixed(2)}</span>
              </div>
              <div className="flex justify-between gap-2 border-b border-[#24303a] pb-1.5">
                <span className="text-[#9aa6b2]">Tương hợp linh căn ({aff.relationLabel})</span>
                <span
                  className={`font-semibold ${
                    aff.relation === 'conflicting'
                      ? 'text-[#df6464]'
                      : aff.relation === 'same' || aff.relation === 'generating'
                        ? 'text-[#4fd1b0]'
                        : 'text-[#ede4d3]'
                  }`}
                >
                  ×{aff.elementalAffinityMultiplier.toFixed(2)}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between pt-0.5 text-sm">
              <span className="font-medium text-[#c8ba9f]">Hiệu suất công pháp tổng hợp</span>
              <span className="font-bold text-[#4fd1b0]">×{aff.finalMultiplier.toFixed(2)}</span>
            </div>
            <p className="text-[11px] text-[#9aa6b2]">{aff.note}</p>
          </div>

          {/* Location environmental compatibility */}
          {loc && locAff && (
            <div className="rounded-xl border border-[#2e3b46] bg-[#161e24]/80 p-3.5 space-y-1.5 font-tabular">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#7ee3c7]">
                  <MapPin className="h-4 w-4 text-[#4fd1b0]" />
                  <span>Tương hợp tại {loc.name}</span>
                </span>
                <span
                  className={`font-bold ${
                    locAff.multiplier > 1.05
                      ? 'text-[#4fd1b0]'
                      : locAff.multiplier < 0.95
                        ? 'text-[#df6464]'
                        : 'text-[#ede4d3]'
                  }`}
                >
                  ×{locAff.multiplier.toFixed(2)} ({locAff.relationLabel})
                </span>
              </div>
              <p className="text-[11px] text-[#c8ba9f]">{locAff.note}</p>
            </div>
          )}

          {/* Stats & Skills */}
          <div className="rounded-xl border border-[#2e3b46] bg-[#161e24]/80 p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 font-semibold text-[#ede4d3]">
              <Swords className="h-4 w-4 text-[#df6464]" />
              <span>Chỉ số &amp; Chiêu thức</span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-tabular text-[#7ee3c7]">
              <span>Công: +{t.atkBonus}</span>
              <span>Thủ: +{t.defBonus}</span>
              <span>Linh lực: +{t.mpBonus}</span>
              <span>· {info.combatNote}</span>
              {info.utilityNote && <span>· {info.utilityNote}</span>}
            </div>
            {(t.skills ?? []).length > 0 && (
              <div className="space-y-1.5 pt-1">
                {t.skills.map((sk) => (
                  <div key={sk.id} className="rounded-lg border border-[#2e3b46]/75 bg-[#0c0f12]/80 p-2.5 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-tabular">
                      <span className="font-semibold text-[#f4ecdd]">{sk.name}</span>
                      <span className="text-[#4fd1b0]">
                        Uy lực ×{sk.powerMult.toFixed(2)} · Tiêu hao {sk.mpCost} MP
                        {(sk.cooldown ?? 0) > 0 ? ` · Hồi ${sk.cooldown} lượt` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-[#9aa6b2]">{sk.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Fusion lineage & world sources */}
          {(fusionRecipe || fusionTarget || t.isFusedTechnique) && (
            <div className="rounded-xl border border-[#a87f31]/55 bg-[#1b1610] p-3 text-[11px] space-y-1">
              <div className="font-semibold text-[#f2d99b]">Mối liên hệ Dung hợp</div>
              {t.isFusedTechnique ? (
                <div className="text-[#7ee3c7]">
                  Đây là Công pháp Dung hợp cấp cao, kết tinh từ nhiều truyền thừa nhánh Viên Mãn.
                </div>
              ) : (
                <div className="text-[#c8ba9f]">
                  Nhánh thuộc bộ dung hợp <strong className="text-[#f4ecdd]">{fusionRecipe?.name ?? t.techniqueFamilyId}</strong>
                  {fusionTarget ? ` → hợp thành "${fusionTarget.name}" khi mọi nhánh đạt Viên Mãn.` : '.'}
                </div>
              )}
            </div>
          )}

          {sources.length > 0 && (
            <div className="rounded-xl border border-[#2e3b46] bg-[#0c0f12]/70 p-3 text-[11px]">
              <div className="font-semibold text-[#c8ba9f]">Nguồn xuất hiện / Lịch luyện:</div>
              <div className="mt-1 text-[#9aa6b2]">{sources.join(' · ')}</div>
            </div>
          )}
        </div>

        {/* Action footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[#2e3b46] bg-[#12181d] px-4 py-3 sm:px-5">
          {onToggleCompare && isKnown && (
            <button
              type="button"
              onClick={() => onToggleCompare(t.id)}
              className={`min-h-[44px] rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                isCompared
                  ? 'border-[#4fd1b0] bg-[#144d3e]/40 text-[#7ee3c7]'
                  : 'border-[#3a4a57] bg-[#161e24] text-[#ede4d3] hover:border-[#d4a853]'
              }`}
            >
              {isCompared ? 'Bỏ khỏi so sánh' : 'Thêm vào so sánh'}
            </button>
          )}
          {onSwitchMain && isKnown && !isMain && t.role !== 'bi_thuat' && (
            <button
              type="button"
              disabled={inSeclusion || Boolean(mainCheck && !mainCheck.ok)}
              title={mainCheck?.reason ?? undefined}
              onClick={() => {
                onSwitchMain(t.id);
                onClose();
              }}
              className="min-h-[44px] rounded-lg bg-[#d4a853] px-4 text-xs font-bold text-[#0c0b09] hover:bg-[#e8c474] disabled:cursor-not-allowed disabled:opacity-45"
            >
              Chọn làm Chủ tu
            </button>
          )}
          {onToggleSecondary && isKnown && !isMain && t.role !== 'bi_thuat' && (
            <button
              type="button"
              disabled={inSeclusion || (!isSec && Boolean(secCheck && !secCheck.ok))}
              title={!isSec ? secCheck?.reason ?? undefined : undefined}
              onClick={() => onToggleSecondary(t.id)}
              className="min-h-[44px] rounded-lg border border-[#2da687]/70 bg-[#122e27] px-3.5 text-xs font-semibold text-[#7ee3c7] hover:bg-[#173d34] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isSec ? 'Gỡ phụ tu' : 'Đặt phụ tu'}
            </button>
          )}
          {onSetSecretArt && isKnown && !isMain && t.role === 'bi_thuat' && (
            <button
              type="button"
              disabled={inSeclusion || (!isSecret && Boolean(secretCheck && !secretCheck.ok))}
              title={!isSecret ? secretCheck?.reason ?? undefined : undefined}
              onClick={() => onSetSecretArt(isSecret ? null : t.id)}
              className="min-h-[44px] rounded-lg border border-[#8a6ad6]/70 bg-[#1f1933] px-3.5 text-xs font-semibold text-[#cbb6ff] hover:bg-[#2b2247] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isSecret ? 'Gỡ bí thuật' : 'Trang bị bí thuật'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-lg border border-[#3a4a57] px-4 text-xs font-semibold text-[#c8ba9f] hover:text-[#f4ecdd]"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
