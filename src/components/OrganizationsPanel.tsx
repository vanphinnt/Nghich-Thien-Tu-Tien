import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Coins,
  Eye,
  MapPin,
  Shield,
  Skull,
  Sparkles,
  Truck,
} from 'lucide-react';
import {
  ITEM_MAP,
  LOCATION_MAP,
  REALMS,
  SECT_MAP,
  WORLD_CONTINENT_MAP,
} from '../data/gameData';
import { SPECIAL_ORGANIZATIONS } from '../data/specialOrganizationsData';
import {
  ensureSpecialOrgWorldState,
  getIntelEffectivePrice,
} from '../app/application/selectors/worldSelectors';
import { ShopCatalogBrowser } from './ShopCatalogBrowser';
import type {
  NpcState,
  PlayerState,
  SpecialOrgId,
  WorldState,
} from '../types/game';

interface OrganizationsPanelProps {
  player: PlayerState;
  world: WorldState;
  npcs: NpcState[];
  onJoinOrg?: (orgId: SpecialOrgId) => void;
  onLeaveOrg?: (orgId: SpecialOrgId) => void;
  onPromoteOrg?: (orgId: SpecialOrgId) => void;
  onAcceptContract?: (contractId: string) => void;
  onAttemptContract?: (contractId: string) => void;
  onHireOrgAction?: (kind: 'bodyguard' | 'assassin_hit', targetNpcId?: string) => void;
  onBuyIntel?: (intelId: string) => void;
  onBuyOrgGood?: (itemId: string, qty: number) => void;
  onAcceptCaravan?: (missionId: string) => void;
  onOpenSecretAuction?: () => void;
  onNavigateToLocation?: (locationId: string) => void;
}

const CONFIDENCE_LABEL: Record<'rumor' | 'corroborated' | 'verified', { text: string; cls: string }> = {
  rumor: { text: 'Tin đồn', cls: 'border-[#e59a54]/50 bg-[#2e2012] text-[#f4c08a]' },
  corroborated: { text: 'Đối chiếu', cls: 'border-[#38bdf8]/50 bg-[#0d2230] text-[#7dd3fc]' },
  verified: { text: 'Xác thực', cls: 'border-[#4fd1b0]/50 bg-[#10261f] text-[#7ee3c7]' },
};

const SUPPLY_TAG_LABEL: Record<string, { text: string; cls: string }> = {
  du_da: { text: 'Dồi dào', cls: 'text-[#7ee3c7]' },
  binh_thuong: { text: 'Ổn định', cls: 'text-[#c8ba9f]' },
  khan_hiem: { text: 'Khan hiếm', cls: 'text-[#fbbf24]' },
  chien_su_tang_gia: { text: 'Chiến sự tăng giá', cls: 'text-[#f87171]' },
};

export const OrganizationsPanel: React.FC<OrganizationsPanelProps> = ({
  player,
  world,
  npcs,
  onJoinOrg,
  onLeaveOrg,
  onPromoteOrg,
  onAcceptContract,
  onAttemptContract,
  onHireOrgAction,
  onBuyIntel,
  onBuyOrgGood,
  onAcceptCaravan,
  onOpenSecretAuction,
  onNavigateToLocation,
}) => {
  const [selectedOrg, setSelectedOrg] = useState<SpecialOrgId>('thien_anh_cac');
  const [hitTargetId, setHitTargetId] = useState<string>('');

  const orgState = useMemo(
    () => ensureSpecialOrgWorldState(world, npcs),
    [world, npcs]
  );

  const curLoc = LOCATION_MAP[world.locationId];
  const aliveNpcs = useMemo(
    () => npcs.filter((n) => n.alive).slice(0, 20),
    [npcs]
  );

  const activeOrgDef = SPECIAL_ORGANIZATIONS.find((o) => o.id === selectedOrg) ?? SPECIAL_ORGANIZATIONS[0];
  const membership = player.specialOrgMemberships?.[selectedOrg];
  const atBranch = activeOrgDef.branches.some((b) => b.locationId === world.locationId);
  const localBranch = activeOrgDef.branches.find((b) => b.continentId === (curLoc?.continentId ?? 'chau_dong_lam')) ?? activeOrgDef.branches[0];
  const rankDef = membership ? activeOrgDef.ranks[membership.rank] : null;
  const nextRankDef = membership ? activeOrgDef.ranks[membership.rank + 1] : null;
  const isSuspended = Boolean(membership?.suspendedUntilDay && membership.suspendedUntilDay > world.day);

  const conflicts = player.conflictPenalties ?? orgState.conflictLog ?? [];

  return (
    <div className="space-y-4">
      {/* 3 Cross-World Special Organization Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {SPECIAL_ORGANIZATIONS.map((org) => {
          const mem = player.specialOrgMemberships?.[org.id];
          const isSelected = selectedOrg === org.id;
          const Icon =
            org.iconKey === 'shadow' ? Skull : org.iconKey === 'intel' ? Eye : Coins;
          return (
            <button
              key={org.id}
              type="button"
              onClick={() => setSelectedOrg(org.id)}
              className={`min-h-[88px] rounded-xl border p-3.5 text-left transition-colors ${
                isSelected
                  ? 'border-[#d4a853] bg-[#1d1812]'
                  : 'border-[#574534]/50 bg-[#111315] hover:border-[#8a7048]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                    style={{ backgroundColor: org.accentBg, color: org.themeColor }}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-bold text-[#f4ecdd]">
                      {org.name}
                    </div>
                    <div className="truncate text-[10px] text-[#9d8e76]">
                      1 Tổng đàn · 5 Phân đà
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                    mem
                      ? 'border-[#4fd1b0]/50 bg-[#10261f] text-[#7ee3c7]'
                      : 'border-[#574534]/60 bg-[#0c0b09] text-[#9d8e76]'
                  }`}
                >
                  {mem ? org.ranks[mem.rank]?.title ?? 'Thành viên' : 'Chưa gia nhập'}
                </span>
              </div>
              <p className="mt-2 line-clamp-2 text-[11px] text-[#c8ba9f]">
                {org.motto}
              </p>
            </button>
          );
        })}
      </div>

      {/* Selected Organization Detail */}
      <div className="surface-panel rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#574534]/40 pb-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-bold" style={{ color: activeOrgDef.themeColor }}>
                {activeOrgDef.name}
              </h3>
              <span className="rounded border border-[#574534]/60 bg-[#0c0b09] px-2 py-0.5 text-[10px] text-[#c8ba9f]">
                Tổ chức đặc biệt xuyên châu
              </span>
              {isSuspended && (
                <span className="rounded border border-[#f87171]/60 bg-[#2d1414] px-2 py-0.5 text-[10px] text-[#fca5a5]">
                  Đình chỉ đến ngày {membership?.suspendedUntilDay}
                </span>
              )}
            </div>
            <p className="text-xs text-[#c8ba9f]">{activeOrgDef.description}</p>
            <p className="text-[11px] text-[#7ee3c7]">{activeOrgDef.perksSummary}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {!membership ? (
              <>
                <button
                  type="button"
                  onClick={() => onJoinOrg?.(activeOrgDef.id)}
                  className="min-h-[44px] rounded-lg bg-[#d4a853] px-4 text-xs font-bold text-[#0c0b09] hover:bg-[#e8c474]"
                >
                  Gia nhập ({activeOrgDef.entryCostStones} LT)
                </button>
                {!atBranch && onNavigateToLocation && (
                  <button
                    type="button"
                    onClick={() => onNavigateToLocation(localBranch.locationId)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#574534] bg-[#181511] px-3 text-xs text-[#f2d99b] hover:border-[#d4a853]"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    <span>Tới phân đà gần nhất</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onPromoteOrg?.(activeOrgDef.id)}
                  disabled={!nextRankDef || isSuspended}
                  className="min-h-[44px] rounded-lg border border-[#4fd1b0]/60 bg-[#144d3e]/35 px-3.5 text-xs font-semibold text-[#7ee3c7] hover:bg-[#144d3e]/55 disabled:opacity-45"
                >
                  {nextRankDef
                    ? `Thăng: ${nextRankDef.title} (${nextRankDef.minContrib} CH)`
                    : 'Đỉnh cấp'}
                </button>
                <button
                  type="button"
                  onClick={() => onLeaveOrg?.(activeOrgDef.id)}
                  className="min-h-[44px] rounded-lg border border-[#df6464]/60 bg-[#2d1414]/40 px-3 text-xs font-semibold text-[#f39b9b] hover:bg-[#752727]/40"
                >
                  Rời hội
                </button>
              </>
            )}
          </div>
        </div>

        {/* Status Strip when member */}
        {membership && rankDef && (
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 font-tabular">
            <div className="rounded-lg border border-[#574534]/40 bg-[#0c0b09]/70 p-2.5">
              <div className="text-[10px] text-[#9d8e76]">Chức vị</div>
              <div className="font-semibold text-[#f2d99b]">{rankDef.title}</div>
            </div>
            <div className="rounded-lg border border-[#574534]/40 bg-[#0c0b09]/70 p-2.5">
              <div className="text-[10px] text-[#9d8e76]">Cống hiến</div>
              <div className="font-semibold text-[#7ee3c7]">{membership.contribution} CH</div>
            </div>
            <div className="rounded-lg border border-[#574534]/40 bg-[#0c0b09]/70 p-2.5">
              <div className="text-[10px] text-[#9d8e76]">Chiết khấu</div>
              <div className="font-semibold text-[#ede4d3]">{rankDef.discountPct}%</div>
            </div>
            <div className="rounded-lg border border-[#574534]/40 bg-[#0c0b09]/70 p-2.5">
              <div className="text-[10px] text-[#9d8e76]">Phi vụ hoàn tất</div>
              <div className="font-semibold text-[#ede4d3]">{membership.completedMissions}</div>
            </div>
          </div>
        )}

        {/* Branch network (1 HQ + 5 continent branches) */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[#f2d99b]">
            Mạng lưới Ngũ Châu (1 Tổng đàn + 5 Phân đà)
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {activeOrgDef.branches.map((b) => {
              const isHere = b.locationId === world.locationId;
              const contName = WORLD_CONTINENT_MAP[b.continentId]?.name ?? b.continentId;
              return (
                <button
                  key={b.locationId}
                  type="button"
                  onClick={() => onNavigateToLocation?.(b.locationId)}
                  className={`rounded-lg border p-2 text-left text-[11px] transition-colors ${
                    isHere
                      ? 'border-[#4fd1b0] bg-[#10261f]/60'
                      : 'border-[#574534]/40 bg-[#0c0b09]/60 hover:border-[#d4a853]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-semibold text-[#ede4d3]">
                    <span className="truncate">{contName}</span>
                    {b.isHeadquarters && <span className="shrink-0 text-[9px] text-[#fbbf24]">Tổng</span>}
                  </div>
                  <div className="truncate text-[10px] text-[#c8ba9f]">{b.branchName}</div>
                  <div className="truncate text-[10px] text-[#9d8e76]">{b.stewardNpcName}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* THIÊN ẢNH CÁC BODY */}
        {selectedOrg === 'thien_anh_cac' && (
          <div className="space-y-3 border-t border-[#574534]/35 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#fda4af]">
                <Skull className="h-4 w-4" />
                <span>Khế ước Ám Sát ({orgState.assassinationContracts.filter((c) => c.status === 'open' || c.status === 'accepted').length})</span>
              </div>
              {membership && (
                <button
                  type="button"
                  onClick={() => onHireOrgAction?.('bodyguard')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#d4a853]/60 bg-[#2a2115] px-3 text-[11px] font-semibold text-[#f2d99b] hover:bg-[#3a2d1b]"
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>Thuê ám vệ 30 ngày</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {orgState.assassinationContracts.slice(0, 6).map((c) => {
                const locName = LOCATION_MAP[c.targetLocationId]?.name ?? c.targetLocationId;
                const realmName = REALMS[c.targetRealmIndex]?.shortName ?? `CG ${c.targetRealmIndex}`;
                const targetFac = c.targetFactionId ? SECT_MAP[c.targetFactionId]?.name : null;
                return (
                  <div
                    key={c.id}
                    className="flex flex-col gap-2 rounded-lg border border-[#574534]/45 bg-[#0c0b09]/70 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#ede4d3]">
                        <span>{c.targetName}</span>
                        <span className="text-[10px] font-normal text-[#f2d99b]">({realmName})</span>
                        <span className="rounded border border-[#f43f5e]/40 bg-[#2d141b] px-1.5 py-0.5 text-[10px] text-[#fda4af]">
                          {c.difficulty === 'tuyet_mat' ? 'Tuyệt mật' : c.difficulty === 'thuong' ? 'Thượng' : c.difficulty === 'trung' ? 'Trung' : 'Hạ'}
                        </span>
                        {c.status !== 'open' && (
                          <span className="text-[10px] text-[#7ee3c7]">[{c.status}]</span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#c8ba9f] font-tabular">
                        Vị trí: {locName} · Hộ vệ: {c.guardStrength} · Thưởng: <strong className="text-[#f2d99b]">{c.rewardStones} LT</strong> · +{c.rewardContrib} CH
                        {targetFac ? ` · Thế lực: ${targetFac}` : ''}
                      </div>
                      {c.outcomeNote && <div className="text-[10px] text-[#9d8e76]">{c.outcomeNote}</div>}
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {c.status === 'open' && membership && (
                        <button
                          type="button"
                          onClick={() => onAcceptContract?.(c.id)}
                          className="min-h-[40px] rounded-lg bg-[#d4a853] px-3 text-[11px] font-bold text-[#0c0b09] hover:bg-[#e8c474]"
                        >
                          Nhận khế ước
                        </button>
                      )}
                      {c.status === 'accepted' && membership && (
                        <button
                          type="button"
                          onClick={() => onAttemptContract?.(c.id)}
                          className="min-h-[40px] rounded-lg bg-[#e11d48] px-3 text-[11px] font-bold text-white hover:bg-[#f43f5e]"
                        >
                          Hành thích ngay
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {membership && aliveNpcs.length > 0 && (
              <div className="rounded-lg border border-[#574534]/40 bg-[#0c0b09]/55 p-3 space-y-2">
                <div className="text-[11px] font-semibold text-[#f2d99b]">Thuê sát thủ Thiên Ảnh hạ sát mục tiêu</div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    value={hitTargetId || aliveNpcs[0]?.id || ''}
                    onChange={(e) => setHitTargetId(e.target.value)}
                    className="min-h-[40px] flex-1 rounded-lg border border-[#574534] bg-[#141210] px-2.5 text-xs text-[#ede4d3]"
                  >
                    {aliveNpcs.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name} ({REALMS[n.realmIndex]?.shortName ?? 'Tu sĩ'})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => onHireOrgAction?.('assassin_hit', hitTargetId || aliveNpcs[0]?.id)}
                    className="min-h-[40px] rounded-lg border border-[#f43f5e]/60 bg-[#3a121e] px-3.5 text-xs font-semibold text-[#fda4af] hover:bg-[#4e1828]"
                  >
                    Đặt khế ước ám sát
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* VẠN TRI CÁC BODY */}
        {selectedOrg === 'van_tri_cac' && (
          <div className="space-y-3 border-t border-[#574534]/35 pt-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7dd3fc]">
              <Eye className="h-4 w-4" />
              <span>Bảng Tình Báo Thế Giới (Dữ liệu thực, không spoil tương lai)</span>
            </div>
            <div className="space-y-2">
              {orgState.intelCatalog.map((intel) => {
                const conf = CONFIDENCE_LABEL[intel.confidenceTier];
                const disc = rankDef?.discountPct ?? 0;
                const price = getIntelEffectivePrice(intel, world.day, disc);
                const expired = intel.expiryDay <= world.day;
                return (
                  <div
                    key={intel.id}
                    className="flex flex-col gap-2 rounded-lg border border-[#574534]/45 bg-[#0c0b09]/70 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#ede4d3]">
                        <span>{intel.title}</span>
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] ${conf.cls}`}>
                          {conf.text} ({intel.confidencePct}%)
                        </span>
                      </div>
                      <div className="text-[11px] text-[#c8ba9f]">
                        {intel.purchased
                          ? intel.summary
                          : 'Nội dung chi tiết được phong ấn — mua để giải mã nguồn tin.'}
                      </div>
                      <div className="text-[10px] text-[#9d8e76] font-tabular">
                        Nguồn: {intel.sourceLabel} · Ghi nhận ngày {intel.createdDay} · Hết hạn ngày {intel.expiryDay}
                        {expired ? ' (Hết hạn)' : ''}
                      </div>
                    </div>
                    <div className="shrink-0">
                      {intel.purchased ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4fd1b0]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Đã giải mã
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!membership || expired}
                          onClick={() => onBuyIntel?.(intel.id)}
                          className="min-h-[40px] rounded-lg bg-[#38bdf8] px-3 text-[11px] font-bold text-[#08121a] hover:bg-[#7dd3fc] disabled:opacity-40"
                        >
                          Mua ({price} LT)
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* VẠN BẢO THƯƠNG MINH BODY */}
        {selectedOrg === 'van_bao_thuong_minh' && (
          <div className="space-y-4 border-t border-[#574534]/35 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#fbbf24]">
                <Coins className="h-4 w-4" />
                <span>Kho Liên Châu (Tồn kho hữu hạn · Biến động theo chiến sự)</span>
              </div>
              {membership && (
                <button
                  type="button"
                  onClick={() => onOpenSecretAuction?.()}
                  disabled={(membership.rank ?? 0) < 2}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#d4a853]/60 bg-[#2a2115] px-3 text-[11px] font-semibold text-[#f2d99b] hover:bg-[#3a2d1b] disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {orgState.secretAuctionActiveUntilDay && orgState.secretAuctionActiveUntilDay > world.day
                      ? `Mật thất đang mở (đến ngày ${orgState.secretAuctionActiveUntilDay})`
                      : 'Mở mật thất đấu giá (Bậc 2)'}
                  </span>
                </button>
              )}
            </div>

            <ShopCatalogBrowser
              entries={orgState.merchantGoods}
              getItem={(g) => ITEM_MAP[g.itemId]}
              getKey={(g) => g.itemId}
              getPrice={(g) => {
                const disc = rankDef?.discountPct ?? 0;
                return Math.max(10, Math.round(g.dynamicPrice * (1 - disc / 100)));
              }}
              priceUnitLabel="LT"
              listClassName="grid grid-cols-1 gap-2 sm:grid-cols-2"
              maxListClassName="max-h-96"
              renderItem={(g, item, finalPrice) => {
                const tag = SUPPLY_TAG_LABEL[g.supplyTag] ?? SUPPLY_TAG_LABEL.binh_thuong;
                const rankOk = (membership?.rank ?? -1) >= g.minOrgRank;
                return (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#574534]/45 bg-[#0c0b09]/70 p-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#ede4d3]">
                        {item.name}{' '}
                        {g.isSecretStock && <span className="text-[10px] text-[#e879f9]">· Mật</span>}
                      </div>
                      <div className="text-[10px] font-tabular text-[#9d8e76]">
                        Tồn: <strong className="text-[#ede4d3]">{g.qty}/{g.maxQty}</strong> ·{' '}
                        <span className={tag.cls}>{tag.text}</span> · Bậc {g.minOrgRank}+
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!membership || !rankOk || g.qty <= 0}
                      onClick={() => onBuyOrgGood?.(g.itemId, 1)}
                      className="min-h-[38px] shrink-0 rounded-lg bg-[#d4a853] px-2.5 text-[11px] font-bold text-[#0c0b09] hover:bg-[#e8c474] disabled:opacity-40"
                    >
                      {g.qty <= 0 ? 'Hết' : `${finalPrice} LT`}
                    </button>
                  </div>
                );
              }}
            />

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#f2d99b]">
                <Truck className="h-4 w-4" />
                <span>Nhiệm vụ Hộ Tống Thương Đoàn Xuyên Châu</span>
              </div>
              {orgState.caravanMissions.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-col gap-2 rounded-lg border border-[#574534]/45 bg-[#0c0b09]/70 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#ede4d3]">{m.cargoName}</div>
                    <div className="text-[11px] text-[#c8ba9f] font-tabular">
                      {WORLD_CONTINENT_MAP[m.fromContinentId]?.name ?? m.fromContinentId} →{' '}
                      {WORLD_CONTINENT_MAP[m.toContinentId]?.name ?? m.toContinentId} · {m.durationDays} ngày · Rủi ro cướp {m.riskPct}% · Thưởng {m.rewardStones} LT
                    </div>
                    {m.outcomeNote && <div className="text-[10px] text-[#9d8e76]">{m.outcomeNote}</div>}
                  </div>
                  <div className="shrink-0">
                    {m.status === 'open' ? (
                      <button
                        type="button"
                        disabled={!membership}
                        onClick={() => onAcceptCaravan?.(m.id)}
                        className="min-h-[38px] rounded-lg bg-[#d4a853] px-3 text-[11px] font-bold text-[#0c0b09] hover:bg-[#e8c474] disabled:opacity-40"
                      >
                        Nhận hộ tống
                      </button>
                    ) : (
                      <span className="text-[11px] font-semibold text-[#7ee3c7]">
                        {m.status === 'in_transit'
                          ? `Đang đi (đến ngày ${m.arrivalDay})`
                          : m.status === 'completed'
                            ? 'Hoàn tất'
                            : 'Bị cướp'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Conflict of Interest Ledger */}
      {conflicts.length > 0 && (
        <div className="rounded-xl border border-[#df6464]/45 bg-[#201212]/70 p-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#fca5a5]">
            <AlertTriangle className="h-4 w-4" />
            <span>Sổ Ghi Nhận Xung Đột Lợi Ích ({conflicts.length})</span>
          </div>
          <div className="space-y-1.5 text-[11px] text-[#e7d4d4]">
            {conflicts.slice(0, 5).map((rec) => (
              <div key={rec.id} className="rounded border border-[#df6464]/25 bg-[#0c0b09]/50 px-2.5 py-1.5">
                <span className="font-tabular text-[#f39b9b]">Ngày {rec.day}:</span> {rec.summary}
                {rec.bountyAdded > 0 && <span className="text-[#fbbf24]"> (+{rec.bountyAdded} LT truy nã)</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Helpful legend */}
      <div className="flex items-center gap-2 rounded-lg border border-[#574534]/35 bg-[#0c0b09]/50 px-3 py-2 text-[11px] text-[#9d8e76]">
        <Building2 className="h-3.5 w-3.5 shrink-0" />
        <span>
          Có thể đồng thời gia nhập cả 3 tổ chức đặc biệt song song với tối đa 1 tông môn tại mỗi châu vực. Hành động ám sát/bại lộ chống lại tông môn đang tham gia sẽ chịu phạt xung đột lợi ích.
        </span>
      </div>
    </div>
  );
};
