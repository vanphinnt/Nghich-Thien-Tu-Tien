import React from 'react';
import {
  COMPREHENSION_LEVEL_META,
  COMPREHENSION_LEVEL_ORDER,
  getTechniqueComprehensionStatus,
} from '../../app/application/selectors/cultivationSelectors';
import { inferTechniqueKind } from '../../app/application/selectors/cultivationSelectors';
import type { PlayerState, TechniqueDef } from '../../types/game';

interface ComprehensionProgressBarProps {
  player: PlayerState;
  tech: TechniqueDef;
  currentDay?: number;
  compact?: boolean;
  showStages?: boolean;
}

export const ComprehensionProgressBar: React.FC<ComprehensionProgressBarProps> = ({
  player,
  tech,
  currentDay,
  compact = false,
  showStages = true,
}) => {
  const status = getTechniqueComprehensionStatus(player, tech);
  const kind = inferTechniqueKind(tech);
  const { entry } = status;
  const activeIdx = COMPREHENSION_LEVEL_ORDER.indexOf(status.level);
  const overallPct = Math.max(0, Math.min(100, Math.round(status.progress)));
  const dailyUsed =
    typeof currentDay === 'number' && entry.dailyGainDay === currentDay ? entry.dailyGainAmount ?? 0 : 0;

  const activeBonusText =
    kind === 'cultivation'
      ? `×${status.cultivationMult.toFixed(2)} (+${status.cultivationBonusPct}% hấp thu · tối đa 2.00×)`
      : `+${status.combatEffectivenessPct}% uy lực chiêu thức (tối đa +150%)`;

  return (
    <div className="space-y-1.5 font-tabular">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-x-1.5 text-[#ede4d3]">
          <span className="text-[#9aa6b2]">Lĩnh ngộ:</span>
          <span className="font-semibold" style={{ color: status.color }}>
            {status.label}
          </span>
          <span className="text-[#786b58]">·</span>
          <span className="text-[#f4ecdd] font-semibold">{overallPct}%</span>
          <span className="text-[#786b58]">·</span>
          <span className="text-[#c8ba9f]">
            {Math.floor(status.xpCurrent)}/{status.xpRequired} EXP
          </span>
        </div>
        <span className={status.isVienMan ? 'font-semibold text-[#fbbf24]' : 'text-[#7ee3c7]'}>
          {activeBonusText}
        </span>
      </div>

      {/* 6-tier segment progress bar */}
      <div
        className="grid grid-cols-6 gap-1"
        role="progressbar"
        aria-valuenow={overallPct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        {COMPREHENSION_LEVEL_ORDER.map((lv, idx) => {
          const meta = COMPREHENSION_LEVEL_META[lv];
          let fillPct = 0;
          if (idx < activeIdx || status.isVienMan) {
            fillPct = 100;
          } else if (idx === activeIdx) {
            if (lv === 'vien_man') {
              fillPct = 100;
            } else {
              const span = Math.max(1, meta.maxProgress + 1 - meta.minProgress);
              fillPct = Math.max(
                8,
                Math.min(100, Math.round(((status.progress - meta.minProgress) / span) * 100))
              );
            }
          }
          return (
            <div key={lv} className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-sm border border-[#2e3b46]/70 bg-[#0c0f12]">
                <div
                  className="h-full transition-all duration-200"
                  style={{
                    width: `${fillPct}%`,
                    backgroundColor: idx <= activeIdx ? status.color : 'transparent',
                  }}
                />
              </div>
              {showStages && !compact && (
                <div
                  className={`truncate text-[10px] ${
                    idx === activeIdx
                      ? 'font-semibold text-[#f4ecdd]'
                      : idx < activeIdx
                        ? 'text-[#7ee3c7]'
                        : 'text-[#6d7985]'
                  }`}
                >
                  {meta.shortLabel}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Practice Time & Special Conditions compact strip */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px] text-[#c8ba9f]">
        <span>
          Khổ luyện: <strong className="text-[#ede4d3]">{Math.floor(status.practiceDaysCurrent)}/{status.practiceDaysRequired}</strong> ngày
          <span className={status.isCurrentlyPracticing ? ' ml-1 text-[#4fd1b0]' : ' ml-1 text-[#9aa6b2]'}>
            ({status.isCurrentlyPracticing ? 'Đang tích lũy' : 'Tạm dừng'})
          </span>
        </span>
        {status.mandatoryTotalCount > 0 && (
          <span>
            Cơ duyên bắt buộc:{' '}
            <strong className={status.mandatoryCompletedCount >= status.mandatoryTotalCount ? 'text-[#4fd1b0]' : 'text-[#f2d99b]'}>
              {status.mandatoryCompletedCount}/{status.mandatoryTotalCount}
            </strong>
          </span>
        )}
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px] text-[#9aa6b2]">
          <span>
            {status.isVienMan
              ? 'Đã đạt Viên Mãn (100%) · Đủ điều kiện dung hợp (nếu có nhánh)'
              : status.xpNeededForNext && status.xpNeededForNext > 0
                ? `Cần thêm ${status.xpNeededForNext} EXP để lên ${status.nextLevelLabel}`
                : status.missingVienManReasons[0] ?? 'Đang tích lũy để lên Viên Mãn'}
          </span>
          {typeof currentDay === 'number' && (
            <span>
              Hôm nay: {Math.round(dailyUsed)}/{status.qualityMeta.dailyXpCap} EXP
            </span>
          )}
        </div>
      )}
    </div>
  );
};
