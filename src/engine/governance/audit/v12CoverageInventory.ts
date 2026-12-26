// ============================================================================
// THIÊN ĐẠO V1.2 – TRUTHFUL ECONOMY, TRANSACTION, REWARD & PROGRESSION COVERAGE
// Separate from V1.1 SUPPLY_SOURCE_INVENTORY (29 item/supply paths) so V1.1
// contract tests stay untouched while V1.2 reports honest per-domain coverage.
// A path is ONLY marked 'governed' when a governance check actually runs
// BEFORE commit!
// ============================================================================

import type { SourceControlStatus } from '../supply/sourceInventory';

export type V12CoverageCategory =
  | 'currency_source'
  | 'currency_sink'
  | 'resource_source'
  | 'resource_sink'
  | 'transaction'
  | 'reward'
  | 'exp'
  | 'breakthrough'
  | 'technique_mastery';

export interface V12CoverageEntry {
  id: string;
  category: V12CoverageCategory;
  label: string;
  filePath: string;
  symbol: string;
  status: SourceControlStatus;
  notes: string;
}

export const V12_COVERAGE_INVENTORY: readonly V12CoverageEntry[] = [
  // Currency & Transaction sinks/sources
  {
    id: 'v12_shop_buy',
    category: 'currency_sink',
    label: 'Mua hàng phường thị (trừ linh thạch + cộng item)',
    filePath: 'src/engine/simulation.ts',
    symbol: 'buyItem',
    status: 'governed',
    notes: 'Chạy qua governPlayerItemCommit V1.1 + governEconomyTransaction V1.2 trước commit.',
  },
  {
    id: 'v12_shop_sell',
    category: 'currency_source',
    label: 'Bán vật phẩm (trừ item + cộng linh thạch)',
    filePath: 'src/engine/simulation.ts',
    symbol: 'sellItem',
    status: 'governed',
    notes: 'Kiểm tra transaction & ledger V1.2 qua governEconomyTransaction trước/sau commit.',
  },
  {
    id: 'v12_sect_treasury_buy',
    category: 'currency_sink',
    label: 'Đổi đồ Tàng Bảo Các tông môn (trừ sectContrib)',
    filePath: 'src/engine/simulation.ts',
    symbol: 'buySectItem',
    status: 'governed',
    notes: 'Đã nối governPlayerItemCommit V1.1 + governEconomyTransaction V1.2.',
  },
  {
    id: 'v12_van_bao_buy',
    category: 'currency_sink',
    label: 'Mua hàng Vạn Bảo Thương Minh (trừ linh thạch, cộng org contrib)',
    filePath: 'src/engine/specialOrganizations.ts',
    symbol: 'buySpecialOrgGood',
    status: 'governed',
    notes: 'Đã nối governPlayerItemCommit V1.1 + governEconomyTransaction V1.2.',
  },
  {
    id: 'v12_auction_settle',
    category: 'transaction',
    label: 'Tất toán Đấu Giá Hội (escrow, hoàn cọc, giao hàng)',
    filePath: 'src/engine/livingWorld.ts',
    symbol: 'settleAuctionNow',
    status: 'governed',
    notes: 'Bảo vệ chống double-settle (auc.settled) + governPlayerItemCommit + ghi EconomicLedger V1.2.',
  },
  {
    id: 'v12_synthesis_convert',
    category: 'resource_sink',
    label: 'Hợp thành vật phẩm (trừ nguyên liệu + LT, hoàn phế liệu khi xịt)',
    filePath: 'src/engine/synthesisEngine.ts',
    symbol: 'performSynthesisAction',
    status: 'governed',
    notes: 'Đã nối governPlayerItemCommit V1.1 + ghi resource convert/failure refund vào EconomicLedger V1.2.',
  },
  {
    id: 'v12_salvage',
    category: 'currency_source',
    label: 'Phân giải trang bị & pháp bảo rèn đúc',
    filePath: 'src/engine/synthesisEngine.ts / deepCrafting.ts',
    symbol: 'salvageInventoryItemAction / salvageForgedEquipment',
    status: 'governed',
    notes: 'Cả phân giải túi đồ lẫn phân giải pháp bảo rèn đúc đều chạy qua governEconomyTransaction V1.2.1 với precondition/postcondition và rollback an toàn.',
  },
  {
    id: 'v12_deep_crafting',
    category: 'resource_sink',
    label: 'Luyện đan / luyện khí / phù / trận pháp',
    filePath: 'src/engine/deepCrafting.ts',
    symbol: 'craftAdvancedRecipe / formation actions',
    status: 'governed',
    notes: 'Cả 4 nhánh craftAdvancedRecipe (thất bại, luyện đan, luyện khí, phù/trận) và 4 action trận pháp đều qua governEconomyTransaction V1.2.1 + p4AddItem V1.1.',
  },
  {
    id: 'v12_npc_trade',
    category: 'transaction',
    label: 'Giao dịch mua đồ từ NPC',
    filePath: 'src/engine/simulation.ts',
    symbol: 'buyFromNpc',
    status: 'governed',
    notes: 'Bọc atomic cả ví/túi người chơi lẫn ví/kho NPC qua governPlayerItemCommit V1.1 + governEconomyTransaction V1.2.1 kèm đối chiếu số dư hậu kiểm.',
  },
  {
    id: 'v12_inn_purchase',
    category: 'currency_sink',
    label: 'Mua hàng, nghỉ ngơi & hỏi tin quán trọ',
    filePath: 'src/engine/innEngine.ts',
    symbol: 'buyFromInnShop / restAtInn / inquireInnRumor',
    status: 'governed',
    notes: 'buyFromInnShop, restAtInn và inquireInnRumor có phí đều chạy qua governEconomyTransaction V1.2.1 (+ governPlayerItemCommit V1.1 cho vật phẩm).',
  },
  {
    id: 'v12_cave_and_equip_sinks',
    category: 'currency_sink',
    label: 'Động phủ, duy trì định kỳ, cường hóa/tẩy luyện/khảm nạm/tu bổ/nâng phẩm',
    filePath: 'src/engine/caveAbode.ts / equipmentFoundation.ts / deepCrafting.ts / synthesisEngine.ts',
    symbol: 'cave sinks / enhance / refine / socket / appraise / repair / grade upgrade',
    status: 'governed',
    notes: 'Toàn bộ chi phí động phủ (kể cả phí duy trì hàng tháng có idempotency key), dược viên, 6 thao tác trang bị, tu bổ pháp bảo và nâng phẩm đều qua governEconomyTransaction V1.2.1.',
  },
  {
    id: 'v12_resource_gather_and_garden',
    category: 'resource_source',
    label: 'Thu thập nguyên liệu, dược viên, rơi đồ yêu thú',
    filePath: 'src/engine/caveAbode.ts / simulation.ts',
    symbol: 'harvestHerbPlot / addItemToInventory',
    status: 'governed',
    notes: 'Mọi đường cộng inventory đều đi qua governPlayerItemCommit V1.1 trước commit.',
  },
  {
    id: 'v12_quest_reward',
    category: 'reward',
    label: 'Trả thưởng nhiệm vụ (LT, cống hiến, danh vọng, EXP, item)',
    filePath: 'src/engine/questCore.ts',
    symbol: 'claimQuestRewardCore',
    status: 'governed',
    notes: 'Có claimTxId chống nhận lặp + governRewardSettlement V1.2 trước khi phát & ghi EconomicLedger.',
  },
  {
    id: 'v12_boss_and_roaming_boss_reward',
    category: 'reward',
    label: 'Phần thưởng Boss thường và Boss lưu động',
    filePath: 'src/engine/simulation.ts',
    symbol: 'settleFinishedCombat',
    status: 'governed',
    notes: 'Cả Boss thường (LT/danh vọng/EXP/item) và Boss lưu động (spawn-instance key theo cycleIndex/defeatedCount/arrivedDay) đều qua governRewardSettlement + governEconomyTransaction V1.2.1 trước commit.',
  },
  {
    id: 'v12_event_reward',
    category: 'reward',
    label: 'Phần thưởng sự kiện thế giới & hoạt động hẹn giờ',
    filePath: 'src/engine/simulation.ts',
    symbol: 'resolveEventChoice / advanceTime(activeActivity)',
    status: 'governed',
    notes: 'Cả nhánh w5_ev_*, legacy event và hoạt động hẹn giờ đều qua governRewardSettlement + governEconomyTransaction V1.2.1; chỉ đóng dấu completed/cooldown/history sau khi commit thành công.',
  },
  {
    id: 'v12_exp_cultivation',
    category: 'exp',
    label: 'Tick EXP tu luyện, bế quan (advanceTime / performCultivation)',
    filePath: 'src/engine/caveAbode.ts / simulation.ts',
    symbol: 'tickSeclusion / performCultivation',
    status: 'governed',
    notes: 'tickSeclusion dùng governExpTick với deterministic key từ ngày/mode/elapsedDays khi chạy trong advanceTime; performCultivation ghi cultivation_tick qua governEconomyTransaction V1.2.1.',
  },
  {
    id: 'v12_other_exp_callers',
    category: 'exp',
    label: 'Các điểm gọi grantPlayerExp phụ (di tích cổ, tâm ma, quái thường, đan dược)',
    filePath: 'src/engine/realmsRuins.ts / tribulationMind.ts / simulation.ts',
    symbol: 'grantPlayerExp (secondary callers)',
    status: 'audit_only',
    notes: 'Nằm ngoài 8 path ưu tiên của V1.2.1; giữ trung thực ở trạng thái audit_only cho đợt tiếp theo, chưa tính vào governed.',
  },
  {
    id: 'v12_breakthrough',
    category: 'breakthrough',
    label: 'Đột phá tiểu/đại cảnh giới & Đạo Cơ Trúc Cơ',
    filePath: 'src/engine/simulation.ts',
    symbol: 'attemptBreakthrough',
    status: 'governed',
    notes: 'Đã nối kiểm tra governBreakthrough V1.2 (realm/stage/foundationPath/materials/stones) + ghi EconomicLedger trước/sau commit.',
  },
  {
    id: 'v12_technique_mastery',
    category: 'technique_mastery',
    label: 'Học bí tịch & nối tiếp 3 quyển Hạ/Trung/Thượng',
    filePath: 'src/engine/items/techniqueManager.ts',
    symbol: 'learnTechniqueManual',
    status: 'governed',
    notes: 'Bảo toàn nguyên vẹn techniqueComprehension[techId] và ghi kiểm tra progression.technique_mastery_integrity V1.2.',
  },
  {
    id: 'v12_save_v5_legacy',
    category: 'transaction',
    label: 'Khôi phục tài sản từ bản lưu schema v5',
    filePath: 'src/engine/storage.ts',
    symbol: 'migrateSaveData',
    status: 'legacy',
    notes: 'Tài sản legacy được bảo toàn nguyên trạng, không bị thu hồi hoặc ghi lặp vào ledger.',
  },
];

export interface V12CoverageSummary {
  totalPaths: number;
  governed: number;
  auditOnly: number;
  legacy: number;
  bypass: number;
  unknown: number;
  coveragePct: number;
  byCategory: Record<V12CoverageCategory, { total: number; governed: number; auditOnly: number; legacy: number }>;
}

export function summarizeV12Coverage(
  entries: readonly V12CoverageEntry[] = V12_COVERAGE_INVENTORY
): V12CoverageSummary {
  let governed = 0;
  let auditOnly = 0;
  let legacy = 0;
  let bypass = 0;
  let unknown = 0;
  const byCategory = {} as V12CoverageSummary['byCategory'];
  for (const e of entries) {
    if (!byCategory[e.category]) {
      byCategory[e.category] = { total: 0, governed: 0, auditOnly: 0, legacy: 0 };
    }
    byCategory[e.category].total += 1;
    if (e.status === 'governed') {
      governed += 1;
      byCategory[e.category].governed += 1;
    } else if (e.status === 'audit_only') {
      auditOnly += 1;
      byCategory[e.category].auditOnly += 1;
    } else if (e.status === 'legacy') {
      legacy += 1;
      byCategory[e.category].legacy += 1;
    } else if (e.status === 'bypass') {
      bypass += 1;
    } else {
      unknown += 1;
    }
  }
  const activeDenom = entries.length - legacy;
  const coveragePct = activeDenom > 0 ? Number(((governed / activeDenom) * 100).toFixed(1)) : 0;
  return {
    totalPaths: entries.length,
    governed,
    auditOnly,
    legacy,
    bypass,
    unknown,
    coveragePct,
    byCategory,
  };
}
